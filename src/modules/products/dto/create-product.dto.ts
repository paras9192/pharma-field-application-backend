import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export enum DosageForm {
  TABLET = 'TABLET',
  CAPSULE = 'CAPSULE',
  SYRUP = 'SYRUP',
  SUSPENSION = 'SUSPENSION',
  INJECTION = 'INJECTION',
  OINTMENT = 'OINTMENT',
  CREAM = 'CREAM',
  GEL = 'GEL',
  DROPS = 'DROPS',
  POWDER = 'POWDER',
  SACHET = 'SACHET',
  INHALER = 'INHALER',
  SPRAY = 'SPRAY',
  OTHER = 'OTHER',
}

export enum DrugSchedule {
  OTC = 'OTC',
  SCHEDULE_H = 'SCHEDULE_H',
  SCHEDULE_H1 = 'SCHEDULE_H1',
  SCHEDULE_X = 'SCHEDULE_X',
  OTHER = 'OTHER',
}

export class CreateProductDto {
  @ApiProperty({ example: 'Amoxicillin 500mg' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({ example: 'AMX-500-CAP', description: 'Unique product/SKU code' })
  @IsString()
  @MaxLength(64)
  productCode: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: DosageForm })
  @IsOptional()
  @IsEnum(DosageForm)
  dosageForm?: DosageForm;

  @ApiPropertyOptional({ example: 'Amoxicillin Trihydrate 500mg', description: 'Composition / salt name' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  composition?: string;

  @ApiPropertyOptional({ example: '10x10 capsules' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  packSize?: string;

  @ApiPropertyOptional({ example: 'STRIP', description: 'STRIP / BOTTLE / VIAL / BOX etc.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unitOfMeasure?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  manufacturer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  marketedBy?: string;

  @ApiPropertyOptional({ example: '30049099', description: 'HSN code for GST invoicing' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  hsnCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @ApiProperty({ example: 85.5, description: 'Base selling price (price to retailer)' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  rate: number;

  @ApiPropertyOptional({ example: 120, description: 'Maximum retail price' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  mrp?: number;

  @ApiPropertyOptional({ example: 12, description: 'GST percentage' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  gstRate?: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  inventory?: number;

  @ApiPropertyOptional({ example: 50, description: 'Stock level that triggers a low-stock alert' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reorderLevel?: number;

  @ApiPropertyOptional({ enum: DrugSchedule })
  @IsOptional()
  @IsEnum(DrugSchedule)
  drugSchedule?: DrugSchedule;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  prescriptionRequired?: boolean;

  @ApiPropertyOptional({ example: 'Store below 25°C, protect from light' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  storageInstructions?: string;

  @ApiPropertyOptional({ default: false, description: 'Whether reps may distribute this as a free sample' })
  @IsOptional()
  @IsBoolean()
  isSampleAllowed?: boolean;

  // ─── Raw Marg ERP "STOCK REPORT" (.xls) columns ──────────────────────────────

  @ApiPropertyOptional({ example: 'Pcs', description: '.xls "Unit"' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  unit?: string;

  @ApiPropertyOptional({ example: 34, description: '.xls "Current Stock" (raw, may be negative)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  currentStock?: number;

  @ApiPropertyOptional({ example: 0, description: '.xls Sales Scheme → Deal' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  salesSchemeDeal?: number;

  @ApiPropertyOptional({ example: 0, description: '.xls Sales Scheme → Free' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  salesSchemeFree?: number;

  @ApiPropertyOptional({ example: 5, description: '.xls Purc.Scheme → Deal' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  purchaseSchemeDeal?: number;

  @ApiPropertyOptional({ example: 1, description: '.xls Purc.Scheme → Free' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  purchaseSchemeFree?: number;

  @ApiPropertyOptional({ example: 93.8438, description: '.xls "Cost Price"' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  costPrice?: number;

  @ApiPropertyOptional({ example: 392.7, description: '.xls "Value" (stock valuation, may be negative)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  stockValue?: number;

  @ApiPropertyOptional({ example: 11, description: '.xls "Purchase Price"' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  purchasePrice?: number;

  @ApiPropertyOptional({ example: 49.22, description: '.xls "Sales Price"' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  salesPrice?: number;

  @ApiPropertyOptional({ example: 'BIO SCIENCES', description: '.xls "Company"' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;

  @ApiPropertyOptional({ example: 'A-12', description: '.xls "Rack No."' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  rackNo?: string;
}
