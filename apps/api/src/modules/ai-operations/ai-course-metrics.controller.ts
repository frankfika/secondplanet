import { Controller, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AiOperationsService } from './ai-operations.service';

/** Canonical frozen-plan metrics route; the broader operations controller remains compatible. */
@ApiTags('admin-ai-operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.admin)
@Controller('admin')
export class AiCourseMetricsController {
  constructor(private readonly operations: AiOperationsService) {}

  @Get('ai-course-metrics')
  @ApiOperation({ summary: 'AI 自建课程生产指标（冻结契约，仅管理员）' })
  @ApiQuery({ name: 'windowMinutes', required: false, type: Number, example: 60 })
  @ApiResponse({ status: 200, description: '队列时延、失败、重试、stranded、Provider 错误和成本聚合' })
  metrics(@Query('windowMinutes', new ParseIntPipe({ optional: true })) windowMinutes = 60) {
    return this.operations.metrics(Math.min(1440, Math.max(1, windowMinutes)));
  }
}
