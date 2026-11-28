import { Body, Controller, Delete, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AiConfigService, UpdateAiConfigDto } from './ai-config.service';
import { AiModelGatewayService } from '../ai-model-gateway/ai-model-gateway.service';

@ApiTags('ai-config')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'ai/config', version: '1' })
export class AiUserConfigController {
  constructor(
    private readonly aiConfig: AiConfigService,
    private readonly gateway: AiModelGatewayService,
  ) {}

  @Get('providers')
  list(@Request() req: { user: { userId: string } }) {
    return this.aiConfig.listForUser(req.user.userId);
  }

  @Put('providers')
  upsert(@Request() req: { user: { userId: string } }, @Body() dto: UpdateAiConfigDto) {
    return this.aiConfig.upsertForUser(req.user.userId, dto);
  }

  @Delete('providers/:provider')
  async remove(@Request() req: { user: { userId: string } }, @Param('provider') provider: string) {
    await this.aiConfig.removeForUser(req.user.userId, provider);
    return { ok: true };
  }

  @Throttle({ short: { limit: 1, ttl: 3000 }, medium: { limit: 10, ttl: 60000 } })
  @Post('providers/:provider/verify')
  verify(
    @Request() req: { user: { userId: string } },
    @Param('provider') provider: string,
  ) {
    return this.gateway.verifyUserProvider(req.user.userId, provider);
  }
}
