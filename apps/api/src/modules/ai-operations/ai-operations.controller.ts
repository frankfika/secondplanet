import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AiOperationsAlertService } from './ai-operations-alert.service';
import { AiOperationsService } from './ai-operations.service';
import { AiRuntimeControlService } from './ai-runtime-control.service';
import { UpdatePersonalCoursesRuntimeDto, UpdatePlatformBudgetRuntimeDto } from './ai-runtime-control.dto';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../common/pagination';

interface AdminRequest { user: { userId: string; role: UserRole }; ip?: string }

@ApiTags('admin-ai-operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.admin)
@Controller('admin/ai-operations')
export class AiOperationsController {
  constructor(
    private readonly operations: AiOperationsService,
    private readonly alerts: AiOperationsAlertService,
    private readonly runtime: AiRuntimeControlService,
  ) {}

  @Get('metrics')
  @ApiOperation({ summary: '读取 AI 队列、失败、Provider 与成本运维指标（仅管理员）' })
  @ApiQuery({ name: 'windowMinutes', required: false, type: Number, example: 60 })
  @ApiResponse({ status: 200, description: '不包含 prompt 或生成内容的聚合运维指标' })
  metrics(@Query('windowMinutes', new ParseIntPipe({ optional: true })) windowMinutes = 60) {
    return this.operations.metrics(Math.min(1440, Math.max(1, windowMinutes)));
  }

  @Get('dlq')
  @ApiOperation({ summary: '列出最终失败任务（数据库持久化 DLQ，仅管理员）' })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 50 })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiResponse({ status: 200, description: '仅返回任务元数据和错误码，不返回输入/输出内容' })
  dlq(
    @Query('limit', new ParseIntPipe({ optional: true })) limit = DEFAULT_PAGE_SIZE,
    @Query('cursor') cursor?: string,
  ) {
    return this.operations.listDlq(Math.min(MAX_PAGE_SIZE, Math.max(1, limit)), cursor);
  }

  @Post('dlq/:jobId/replay')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: '按原任务用户预算创建一个安全的新执行（仅管理员）' })
  @ApiResponse({ status: 202, description: '返回新执行任务状态；并发重放由执行号唯一约束去重' })
  @ApiResponse({ status: 404, description: '任务不存在或不是最终失败状态' })
  replay(@Param('jobId') jobId: string, @Req() req: AdminRequest) {
    return this.operations.replay(jobId, req.user.userId);
  }

  @Post('alerts/evaluate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '立即计算告警并按 Redis 冷却键去重（仅管理员）' })
  @ApiResponse({ status: 200, description: '返回是否投递、触发原因和采样指标' })
  evaluateAlerts() {
    return this.alerts.evaluate();
  }

  @Get('runtime-control')
  @ApiOperation({ summary: '读取 AI 个人课程与平台预算运行时开关（仅管理员）' })
  @ApiResponse({ status: 200, description: '返回两个独立开关和 CAS updatedAt' })
  runtimeControl() {
    return this.runtime.get();
  }

  @Patch('runtime-control/personal-courses')
  @ApiOperation({ summary: 'CAS 人工关闭或恢复全部 AI 个人课程（仅管理员）' })
  @ApiResponse({ status: 200, description: '返回更新后的运行时控制状态' })
  @ApiResponse({ status: 409, description: 'AI_RUNTIME_CONTROL_STALE' })
  setPersonalCourses(
    @Body() body: UpdatePersonalCoursesRuntimeDto,
    @Req() req: AdminRequest,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.runtime.setPersonalCourses(body, {
      userId: req.user.userId, ipAddress: req.ip, userAgent,
    });
  }

  @Patch('runtime-control/platform-budget')
  @ApiOperation({ summary: 'CAS 单独关闭或恢复平台 Provider 预算，不影响 BYOK（仅管理员）' })
  @ApiResponse({ status: 200, description: '返回更新后的运行时控制状态' })
  @ApiResponse({ status: 409, description: 'AI_RUNTIME_CONTROL_STALE' })
  setPlatformBudget(
    @Body() body: UpdatePlatformBudgetRuntimeDto,
    @Req() req: AdminRequest,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.runtime.setPlatformBudget(body, {
      userId: req.user.userId, ipAddress: req.ip, userAgent,
    });
  }
}
