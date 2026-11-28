/**
 * CmsI18nService — i18n_messages 表的纯 Prisma 封装
 *
 * P1-2 契约修复 (2026-11-27): 写入口改成「DTO → Prisma data」显式映射,
 * 只传表里真实存在的列 (key / locale / value / category), 多余字段丢弃 + warn。
 */
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { mapDtoToPrismaData } from './cms-content.mapper';
import type { CreateI18nMessageDto, UpdateI18nMessageDto } from './cms-admin.dto';

@Injectable()
export class CmsI18nService {
  private readonly logger = new Logger(CmsI18nService.name);

  constructor(private readonly prisma: PrismaService) {}

  listMessages(locale?: string, category?: 'common' | 'auth' | 'course' | 'hackathon' | 'degree' | 'enterprise' | 'admin') {
    return this.prisma.i18nMessage.findMany({
      where: {
        ...(locale ? { locale } : {}),
        ...(category ? { category } : {}),
      },
      orderBy: [{ category: 'asc' }, { key: 'asc' }],
    });
  }

  createMessage(dto: CreateI18nMessageDto) {
    const { data, dropped } = mapDtoToPrismaData(dto, (d) => {
      const create: Prisma.I18nMessageCreateInput = {
        key: d.key,
        locale: d.locale,
        value: d.value,
        // category 是 prisma enum 列; 空串已在 DTO 层归一成 undefined → 走 DB 默认 'common'
        ...(d.category !== undefined ? { category: d.category } : {}),
      };
      return create;
    });
    if (dropped.length > 0) {
      this.logger.warn(
        `[cms] i18n_message: 丢弃未映射字段 ${dropped.map((key) => `"${key}"`).join(', ')} (表里没有对应列)`,
      );
    }
    return this.prisma.i18nMessage.create({ data });
  }

  updateMessage(key: string, locale: string, dto: UpdateI18nMessageDto) {
    const { data, dropped } = mapDtoToPrismaData(dto, (d) => {
      const update: Prisma.I18nMessageUpdateInput = {
        ...(d.value !== undefined ? { value: d.value } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
      };
      return update;
    });
    if (dropped.length > 0) {
      this.logger.warn(
        `[cms] i18n_message: 丢弃未映射字段 ${dropped.map((k) => `"${k}"`).join(', ')} (表里没有对应列)`,
      );
    }
    return this.prisma.i18nMessage.update({
      where: { key_locale: { key, locale } },
      data,
    });
  }

  deleteMessage(key: string, locale: string) {
    return this.prisma.i18nMessage.delete({ where: { key_locale: { key, locale } } });
  }
}
