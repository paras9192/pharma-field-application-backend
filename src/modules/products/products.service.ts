import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { S3Service } from '../../common/s3/s3.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { PaginationDto, paginate, buildPaginatedResponse } from '../../common/dto/pagination.dto';
import { parseStockXls, ParsedProduct } from './stock-xls.parser';

const PRODUCT_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  updatedBy: { select: { id: true, name: true } },
  images: {
    select: {
      id: true,
      url: true,
      filename: true,
      createdAt: true,
      uploadedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private s3: S3Service,
  ) {}

  async create(dto: CreateProductDto, createdById: string) {
    const exists = await this.prisma.product.findUnique({
      where: { productCode: dto.productCode },
      select: { id: true },
    });
    if (exists) throw new BadRequestException('A product with this product code already exists');

    return this.prisma.product.create({
      data: { ...dto, createdById },
      include: PRODUCT_INCLUDE,
    });
  }

  async findAll(
    query: PaginationDto & { isActive?: string; dosageForm?: string; lowStock?: string },
  ) {
    const { page = 1, limit = 20, search, isActive, dosageForm, lowStock } = query;
    const { skip, take } = paginate(page, limit);

    const where: any = {};

    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (dosageForm) where.dosageForm = dosageForm;

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { productCode: { contains: search, mode: 'insensitive' } },
        { composition: { contains: search, mode: 'insensitive' } },
        { manufacturer: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take,
        include: PRODUCT_INCLUDE,
        orderBy: { name: 'asc' },
      }),
      this.prisma.product.count({ where }),
    ]);

    // `reorderLevel` comparison can't be expressed in a plain Prisma filter,
    // so honour ?lowStock=true after fetching the page.
    const filtered =
      lowStock === 'true'
        ? data.filter((p) => p.reorderLevel != null && p.inventory <= p.reorderLevel)
        : data;

    return buildPaginatedResponse(filtered, lowStock === 'true' ? filtered.length : total, page, limit);
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: PRODUCT_INCLUDE,
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async update(id: string, dto: UpdateProductDto, updatedById: string) {
    await this.findOne(id);

    if (dto.productCode) {
      const clash = await this.prisma.product.findFirst({
        where: { productCode: dto.productCode, NOT: { id } },
        select: { id: true },
      });
      if (clash) throw new BadRequestException('A product with this product code already exists');
    }

    return this.prisma.product.update({
      where: { id },
      data: { ...dto, updatedById },
      include: PRODUCT_INCLUDE,
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.product.update({ where: { id }, data: { isActive: false } });
    return { message: 'Product deactivated successfully' };
  }

  async adjustInventory(id: string, dto: AdjustInventoryDto, updatedById: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: { inventory: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const newQty = product.inventory + dto.delta;
    if (newQty < 0) throw new BadRequestException('Adjustment would drive stock below zero');

    return this.prisma.product.update({
      where: { id },
      data: { inventory: newQty, updatedById },
      include: PRODUCT_INCLUDE,
    });
  }

  /**
   * Bulk import / sync from a Marg ERP stock-report .xls.
   * Upserts by `productCode`: new codes are created, existing ones have their
   * stock + prices (and name / company) refreshed. Nothing is ever deleted.
   */
  async importFromXls(buffer: Buffer, userId: string) {
    const parsed = parseStockXls(buffer);

    // De-dup within the file — last occurrence of a code wins.
    const byCode = new Map<string, ParsedProduct>();
    for (const p of parsed.rows) byCode.set(p.productCode, p);
    const entries = [...byCode.values()];

    const existing = new Set(
      (
        await this.prisma.product.findMany({
          where: { productCode: { in: [...byCode.keys()] } },
          select: { productCode: true },
        })
      ).map((x) => x.productCode),
    );

    let created = 0;
    let updated = 0;
    const errors: Array<{ productCode: string; error: string }> = [];

    const BATCH = 25;
    for (let i = 0; i < entries.length; i += BATCH) {
      await Promise.all(
        entries.slice(i, i + BATCH).map(async (p) => {
          const common = {
            name: p.name,
            packSize: p.packSize ?? undefined,
            unitOfMeasure: p.unitOfMeasure ?? undefined,
            inventory: p.inventory,
            rate: p.rate,
            mrp: p.mrp ?? undefined,
            marketedBy: p.marketedBy ?? undefined,
            manufacturer: p.manufacturer ?? undefined,
            dosageForm: p.dosageForm ?? undefined,

            // Raw Marg stock-report columns, stored 1:1.
            unit: p.unit ?? undefined,
            currentStock: p.currentStock ?? undefined,
            salesSchemeDeal: p.salesSchemeDeal ?? undefined,
            salesSchemeFree: p.salesSchemeFree ?? undefined,
            purchaseSchemeDeal: p.purchaseSchemeDeal ?? undefined,
            purchaseSchemeFree: p.purchaseSchemeFree ?? undefined,
            costPrice: p.costPrice ?? undefined,
            stockValue: p.stockValue ?? undefined,
            purchasePrice: p.purchasePrice ?? undefined,
            salesPrice: p.salesPrice ?? undefined,
            company: p.company ?? undefined,
            rackNo: p.rackNo ?? undefined,
          };
          try {
            const isNew = !existing.has(p.productCode);
            await this.prisma.product.upsert({
              where: { productCode: p.productCode },
              create: { productCode: p.productCode, createdById: userId, ...common },
              update: { updatedById: userId, ...common },
            });
            if (isNew) created++;
            else updated++;
          } catch (e: any) {
            errors.push({ productCode: p.productCode, error: e?.message ?? 'unknown error' });
          }
        }),
      );
    }

    return {
      reportDate: parsed.reportDate,
      totalDataRows: parsed.totalDataRows,
      uniqueCodes: byCode.size,
      created,
      updated,
      skipped: parsed.skipped,
      errorCount: errors.length,
      errors: errors.slice(0, 50),
    };
  }

  async addImages(
    id: string,
    files: Array<{ path: string; filename: string }>,
    uploadedById: string,
  ) {
    await this.findOne(id);

    await this.prisma.productImage.createMany({
      data: files.map((f) => ({
        productId: id,
        url: f.path,
        filename: f.filename,
        uploadedById,
      })),
    });

    return this.findOne(id);
  }

  async deleteImage(productId: string, imageId: number) {
    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!image) throw new NotFoundException('Image not found on this product');

    await this.s3.deleteObject(image.url).catch(() => {});
    await this.prisma.productImage.delete({ where: { id: imageId } });
    return { message: 'Image deleted' };
  }
}
