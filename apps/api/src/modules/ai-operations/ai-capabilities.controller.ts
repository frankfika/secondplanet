import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('ai-capabilities')
@Controller('ai-personal-courses')
export class AiCapabilitiesController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('capabilities')
  @ApiOperation({ summary: '读取 AI 自建课程公共能力开关（不含敏感配置）' })
  @ApiResponse({ status: 200, schema: {
    type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } },
  } })
  async getCapabilities() {
    if (this.config.get<boolean>('AI_PERSONAL_COURSES_ENABLED') !== true) {
      return { enabled: false };
    }
    const runtime = await this.prisma.aiRuntimeControl.findUnique({
      where: { id: 1 }, select: { personalCoursesDisabled: true },
    });
    return { enabled: runtime?.personalCoursesDisabled !== true };
  }
}
