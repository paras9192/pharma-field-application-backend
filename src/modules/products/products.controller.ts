import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { CreateProductDto, DosageForm } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../../common/enums/role.enum';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { S3Service } from '../../common/s3/s3.service';
import { AttachFilesDto } from '../../common/s3/dto/attach-files.dto';
import { UploadPurpose } from '../../common/s3/upload.constants';

@ApiTags('Products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('products')
export class ProductsController {
  constructor(
    private productsService: ProductsService,
    private s3: S3Service,
  ) {}

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Add a new product (admin only)' })
  create(@Body() dto: CreateProductDto, @CurrentUser() currentUser: any) {
    return this.productsService.create(dto, currentUser.id);
  }

  @Post('import')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] },
  })
  @ApiOperation({
    summary:
      'Bulk import / sync products from a Marg ERP stock report (.xls). ' +
      'Upserts by product code — new codes created, existing ones get stock + prices refreshed. Admin only.',
  })
  importXls(
    @UploadedFile(
      new ParseFilePipe({
        validators: [new MaxFileSizeValidator({ maxSize: 15 * 1024 * 1024 })],
        fileIsRequired: true,
      }),
    )
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
    @CurrentUser() currentUser: any,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No file uploaded — send it as multipart field "file"');
    }
    return this.productsService.importFromXls(file.buffer, currentUser.id);
  }

  @Get()
  @ApiOperation({ summary: 'List products' })
  @ApiQuery({ name: 'isActive', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'dosageForm', required: false, enum: DosageForm })
  @ApiQuery({ name: 'lowStock', required: false, enum: ['true'], description: 'Only products at or below their reorder level' })
  findAll(
    @Query() query: PaginationDto & { isActive?: string; dosageForm?: string; lowStock?: string },
  ) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get product details' })
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Update a product (admin only)' })
  update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser() currentUser: any) {
    return this.productsService.update(id, dto, currentUser.id);
  }

  @Patch(':id/inventory')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Adjust stock by a signed delta (admin only)' })
  adjustInventory(
    @Param('id') id: string,
    @Body() dto: AdjustInventoryDto,
    @CurrentUser() currentUser: any,
  ) {
    return this.productsService.adjustInventory(id, dto, currentUser.id);
  }

  @Delete(':id')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Deactivate a product (admin only)' })
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }

  @Post(':id/images')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({
    summary:
      'Attach product images already uploaded to S3 (keys from POST /uploads/presign, purpose "products")',
  })
  async uploadImages(
    @Param('id') id: string,
    @Body() dto: AttachFilesDto,
    @CurrentUser() currentUser: any,
  ) {
    await this.s3.verifyUploads(
      UploadPurpose.PRODUCTS,
      currentUser.id,
      dto.files.map((f) => f.key),
    );
    const mapped = dto.files.map((f) => ({
      path: this.s3.urlForKey(f.key),
      filename: f.filename,
    }));
    return this.productsService.addImages(id, mapped, currentUser.id);
  }

  @Delete(':id/images/:imageId')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Delete a product image (admin only)' })
  deleteImage(
    @Param('id') id: string,
    @Param('imageId', ParseIntPipe) imageId: number,
  ) {
    return this.productsService.deleteImage(id, imageId);
  }
}
