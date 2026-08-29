import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, NotEquals } from 'class-validator';

export class AdjustInventoryDto {
  @ApiProperty({
    example: 100,
    description: 'Signed delta to apply to current stock — positive to add, negative to remove',
  })
  @Type(() => Number)
  @IsInt()
  @NotEquals(0)
  delta: number;

  @ApiPropertyOptional({ example: 'Stock received from warehouse' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
