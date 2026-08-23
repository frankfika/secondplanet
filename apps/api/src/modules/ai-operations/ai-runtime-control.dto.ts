import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsISO8601, IsString, MaxLength, ValidateIf } from 'class-validator';

export class UpdatePersonalCoursesRuntimeDto {
  @ApiProperty()
  @IsBoolean()
  disabled: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @ValidateIf((value: UpdatePersonalCoursesRuntimeDto) => value.disabled)
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiProperty({ description: 'GET runtime-control 返回的 updatedAt，用于 CAS' })
  @IsISO8601({ strict: true })
  expectedUpdatedAt: string;
}

export class UpdatePlatformBudgetRuntimeDto {
  @ApiProperty()
  @IsBoolean()
  disabled: boolean;

  @ApiProperty({ description: 'GET runtime-control 返回的 updatedAt，用于 CAS' })
  @IsISO8601({ strict: true })
  expectedUpdatedAt: string;
}
