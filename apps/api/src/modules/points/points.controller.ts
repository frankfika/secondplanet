import { Controller, Get, Query, Res, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { PointsService } from './points.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('points')
@Controller({ path: 'points', version: '1' })
export class PointsController {
  constructor(private readonly pointsService: PointsService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取我的积分、等级与最近流水' })
  async getMyPoints(@Request() req: any) {
    return this.pointsService.getUserPoints(req.user.userId);
  }

  @Get('transactions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '全站积分流水（管理员）' })
  async listTransactions(
    @Query('userId') userId?: string,
    @Query('refType') refType?: string,
    @Query('includeRevoked') includeRevoked?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.pointsService.listTransactions({
      userId: userId || undefined,
      refType: refType || undefined,
      includeRevoked: includeRevoked === 'true',
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('transactions/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.admin)
  @ApiBearerAuth()
  @ApiOperation({ summary: '导出积分流水 CSV（管理员）' })
  async exportTransactions(
    @Query('userId') userId: string | undefined,
    @Query('refType') refType: string | undefined,
    @Query('includeRevoked') includeRevoked: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csv = await this.pointsService.exportTransactionsCsv({
      userId: userId || undefined,
      refType: refType || undefined,
      includeRevoked: includeRevoked === 'true',
    });
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="point-transactions.csv"',
    });
    return csv;
  }
}
