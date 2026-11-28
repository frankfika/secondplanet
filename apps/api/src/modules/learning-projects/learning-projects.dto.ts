import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CourseLevel } from '@prisma/client';
import {
  DEFAULT_LEARNING_PREFERENCES,
  LEARNING_DEPTHS,
  LEARNING_EXPLANATION_STYLES,
  LEARNING_GOAL_TYPES,
  LEARNING_LANGUAGES,
  type ExplanationStyle,
  type LearningDepth,
  type LearningGoalType,
  type LearningLanguage,
} from '@secondplanet/shared-types';
import { DEFAULT_COMPACT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../common/pagination';

/**
 * preferences 的枚举与缺省值来自 @secondplanet/shared-types 的 zod schema
 * (唯一事实源), 这里不再各抄一份 enum —— 之前 class-validator / zod / service
 * 各写一份, 值恰好一致但改一处即漂移。
 */
export class LearningPreferencesDto {
  @IsOptional()
  @IsIn(LEARNING_EXPLANATION_STYLES)
  explanationStyle?: ExplanationStyle = DEFAULT_LEARNING_PREFERENCES.explanationStyle;

  @IsOptional()
  @IsIn(LEARNING_DEPTHS)
  depth?: LearningDepth = DEFAULT_LEARNING_PREFERENCES.depth;

  @IsOptional()
  @IsIn(LEARNING_GOAL_TYPES)
  goalType?: LearningGoalType = DEFAULT_LEARNING_PREFERENCES.goalType;

  @IsOptional()
  @IsIn(LEARNING_LANGUAGES)
  language?: LearningLanguage = DEFAULT_LEARNING_PREFERENCES.language;

  @IsOptional()
  @IsBoolean()
  includeMath?: boolean = DEFAULT_LEARNING_PREFERENCES.includeMath;

  @IsOptional()
  @IsBoolean()
  includeCode?: boolean = DEFAULT_LEARNING_PREFERENCES.includeCode;
}

export class CreateLearningProjectDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 500)
  question!: string;

  @IsOptional()
  @IsIn(LEARNING_GOAL_TYPES)
  goalType?: LearningGoalType;

  @IsOptional()
  @IsEnum(CourseLevel)
  targetLevel?: CourseLevel;

  @IsOptional()
  @IsInt()
  @Min(20)
  @Max(2400)
  availableMinutes?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => LearningPreferencesDto)
  preferences?: LearningPreferencesDto;
}

export class ListLearningProjectsDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit = DEFAULT_COMPACT_PAGE_SIZE;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  archived = false;
}

export class UpdateProjectActivityDto {
  @IsString()
  @Length(1, 64)
  lessonId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  blockId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  blockOffset?: number | null;

  @IsDateString({ strict: true })
  occurredAt!: string;
}

export class ApproveCoursePlanDto {
  @IsInt()
  @Min(1)
  planVersion!: number;
}
