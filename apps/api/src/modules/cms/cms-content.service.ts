/**
 * CmsContentService — 10 个 list resource 的纯 Prisma 封装
 *
 * 覆盖: industries / enterprise_methods / testimonials / quick_prompts
 *       course_categories / popular_searches / hot_keywords
 *       auth_providers / top_nav_items / footer_columns
 *
 * P1-2 契约修复 (2026-11-27):
 *   以前 create/update 是把整个 DTO 原样塞进 prisma.create/update, DTO 声明了
 *   表里没有的列就会 Prisma Unknown argument → 500。现在每个写入口都走
 *   「DTO → Prisma data」显式映射 (cms-content.mapper.ts):
 *     - 只传表里真实存在的列
 *     - DTO 上多出来的字段一律丢弃 + warn 日志
 *     - undefined 不写进 data (create 走 DB default, update 不覆盖已有值)
 */
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, QuickPromptScope, HotKeywordScope } from '@prisma/client';
import {
  mapDtoToPrismaData,
  toOptionalJson,
  toRequiredJsonArray,
} from './cms-content.mapper';
import type {
  CreateAuthProviderDto,
  UpdateAuthProviderDto,
  CreateCourseCategoryDto,
  UpdateCourseCategoryDto,
  CreateEnterpriseMethodDto,
  UpdateEnterpriseMethodDto,
  CreateFooterColumnDto,
  UpdateFooterColumnDto,
  CreateHotKeywordDto,
  UpdateHotKeywordDto,
  CreateIndustryDto,
  UpdateIndustryDto,
  CreatePopularSearchDto,
  UpdatePopularSearchDto,
  CreateQuickPromptDto,
  UpdateQuickPromptDto,
  CreateTestimonialDto,
  UpdateTestimonialDto,
  CreateTopNavItemDto,
  UpdateTopNavItemDto,
} from './cms-admin.dto';

@Injectable()
export class CmsContentService {
  private readonly logger = new Logger(CmsContentService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 统一的写入口: 显式映射 DTO → Prisma data, 丢弃未映射字段并打 warn。
   * 绝不把整个 DTO 塞进 prisma.create/update。
   */
  private toPrismaData<TDto extends object, TData extends object>(
    resource: string,
    dto: TDto,
    build: (dto: TDto) => TData,
  ): TData {
    const { data, dropped } = mapDtoToPrismaData(dto, build);
    if (dropped.length > 0) {
      this.logger.warn(
        `[cms] ${resource}: 丢弃未映射字段 ${dropped.map((key) => `"${key}"`).join(', ')} (表里没有对应列)`,
      );
    }
    return data;
  }

  // ---- industries ----

  listIndustries(scope?: { isActive?: boolean }) {
    return this.prisma.industry.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createIndustry(dto: CreateIndustryDto) {
    const data = this.toPrismaData('industry', dto, (d) => {
      const create: Prisma.IndustryCreateInput = {
        key: d.key,
        label: d.label,
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.icon !== undefined ? { icon: d.icon } : {}),
        ...(d.methodology !== undefined
          ? { methodology: toOptionalJson(d.methodology) }
          : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return create;
    });
    return this.prisma.industry.create({ data });
  }

  updateIndustry(id: string, dto: UpdateIndustryDto) {
    const data = this.toPrismaData('industry', dto, (d) => {
      const update: Prisma.IndustryUpdateInput = {
        ...(d.key !== undefined ? { key: d.key } : {}),
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.icon !== undefined ? { icon: d.icon } : {}),
        ...(d.methodology !== undefined
          ? { methodology: toOptionalJson(d.methodology) }
          : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return update;
    });
    return this.prisma.industry.update({ where: { id }, data });
  }

  deleteIndustry(id: string) {
    return this.prisma.industry.delete({ where: { id } });
  }

  // ---- enterprise_methods ----

  listEnterpriseMethods(scope?: { isActive?: boolean }) {
    return this.prisma.enterpriseMethod.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createEnterpriseMethod(dto: CreateEnterpriseMethodDto) {
    const data = this.toPrismaData('enterprise_method', dto, (d) => {
      const create: Prisma.EnterpriseMethodCreateInput = {
        num: d.num,
        title: d.title,
        // desc / bullets 在表里是必填列, DTO 允许省略 → 这里兜底避免 Prisma 报 missing → 500
        desc: d.desc ?? '',
        bullets: toRequiredJsonArray(d.bullets),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return create;
    });
    return this.prisma.enterpriseMethod.create({ data });
  }

  updateEnterpriseMethod(id: string, dto: UpdateEnterpriseMethodDto) {
    const data = this.toPrismaData('enterprise_method', dto, (d) => {
      const update: Prisma.EnterpriseMethodUpdateInput = {
        ...(d.num !== undefined ? { num: d.num } : {}),
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.desc !== undefined ? { desc: d.desc } : {}),
        ...(d.bullets !== undefined ? { bullets: toRequiredJsonArray(d.bullets) } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return update;
    });
    return this.prisma.enterpriseMethod.update({ where: { id }, data });
  }

  deleteEnterpriseMethod(id: string) {
    return this.prisma.enterpriseMethod.delete({ where: { id } });
  }

  // ---- testimonials ----

  listTestimonials(scope?: { isActive?: boolean }) {
    return this.prisma.testimonial.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createTestimonial(dto: CreateTestimonialDto) {
    const data = this.toPrismaData('testimonial', dto, (d) => {
      const create: Prisma.TestimonialCreateInput = {
        name: d.name,
        // title 在表里是必填列 (语义 = 学员身份), DTO 允许省略 → 兜底空串
        title: d.title ?? '',
        quote: d.quote,
        ...(d.avatar !== undefined ? { avatar: d.avatar } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return create;
    });
    return this.prisma.testimonial.create({ data });
  }

  updateTestimonial(id: string, dto: UpdateTestimonialDto) {
    const data = this.toPrismaData('testimonial', dto, (d) => {
      const update: Prisma.TestimonialUpdateInput = {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.quote !== undefined ? { quote: d.quote } : {}),
        ...(d.avatar !== undefined ? { avatar: d.avatar } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return update;
    });
    return this.prisma.testimonial.update({ where: { id }, data });
  }

  deleteTestimonial(id: string) {
    return this.prisma.testimonial.delete({ where: { id } });
  }

  // ---- quick_prompts ----

  listQuickPrompts(scope?: { isActive?: boolean; promptScope?: string }) {
    const where: Prisma.QuickPromptWhereInput = {};
    if (scope?.isActive !== undefined) where.isActive = scope.isActive;
    if (scope?.promptScope) where.scope = scope.promptScope as QuickPromptScope;
    return this.prisma.quickPrompt.findMany({
      where,
      orderBy: { orderIndex: 'asc' },
    });
  }

  createQuickPrompt(dto: CreateQuickPromptDto) {
    const data = this.toPrismaData('quick_prompt', dto, (d) => {
      const create: Prisma.QuickPromptCreateInput = {
        ...(d.emoji !== undefined ? { emoji: d.emoji } : {}),
        label: d.label,
        promptText: d.promptText,
        ...(d.scope !== undefined ? { scope: d.scope } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return create;
    });
    return this.prisma.quickPrompt.create({ data });
  }

  updateQuickPrompt(id: string, dto: UpdateQuickPromptDto) {
    const data = this.toPrismaData('quick_prompt', dto, (d) => {
      const update: Prisma.QuickPromptUpdateInput = {
        ...(d.emoji !== undefined ? { emoji: d.emoji } : {}),
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.promptText !== undefined ? { promptText: d.promptText } : {}),
        ...(d.scope !== undefined ? { scope: d.scope } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return update;
    });
    return this.prisma.quickPrompt.update({ where: { id }, data });
  }

  deleteQuickPrompt(id: string) {
    return this.prisma.quickPrompt.delete({ where: { id } });
  }

  // ---- course_categories ----

  listCourseCategories(scope?: { isActive?: boolean }) {
    return this.prisma.courseCategory.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createCourseCategory(dto: CreateCourseCategoryDto) {
    const data = this.toPrismaData('course_category', dto, (d) => {
      const create: Prisma.CourseCategoryCreateInput = {
        key: d.key,
        label: d.label,
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return create;
    });
    return this.prisma.courseCategory.create({ data });
  }

  updateCourseCategory(id: string, dto: UpdateCourseCategoryDto) {
    const data = this.toPrismaData('course_category', dto, (d) => {
      const update: Prisma.CourseCategoryUpdateInput = {
        ...(d.key !== undefined ? { key: d.key } : {}),
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return update;
    });
    return this.prisma.courseCategory.update({ where: { id }, data });
  }

  deleteCourseCategory(id: string) {
    return this.prisma.courseCategory.delete({ where: { id } });
  }

  // ---- popular_searches ----

  listPopularSearches(scope?: { isActive?: boolean }) {
    return this.prisma.popularSearch.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createPopularSearch(dto: CreatePopularSearchDto) {
    const data = this.toPrismaData('popular_search', dto, (d) => {
      const create: Prisma.PopularSearchCreateInput = {
        keyword: d.keyword,
        ...(d.clickCount !== undefined ? { clickCount: d.clickCount } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return create;
    });
    return this.prisma.popularSearch.create({ data });
  }

  updatePopularSearch(id: string, dto: UpdatePopularSearchDto) {
    const data = this.toPrismaData('popular_search', dto, (d) => {
      const update: Prisma.PopularSearchUpdateInput = {
        ...(d.keyword !== undefined ? { keyword: d.keyword } : {}),
        ...(d.clickCount !== undefined ? { clickCount: d.clickCount } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return update;
    });
    return this.prisma.popularSearch.update({ where: { id }, data });
  }

  deletePopularSearch(id: string) {
    return this.prisma.popularSearch.delete({ where: { id } });
  }

  // ---- hot_keywords ----

  listHotKeywords(scope?: { isActive?: boolean; keywordScope?: string }) {
    const where: Prisma.HotKeywordWhereInput = {};
    if (scope?.isActive !== undefined) where.isActive = scope.isActive;
    if (scope?.keywordScope) where.scope = scope.keywordScope as HotKeywordScope;
    return this.prisma.hotKeyword.findMany({
      where,
      orderBy: { orderIndex: 'asc' },
    });
  }

  createHotKeyword(dto: CreateHotKeywordDto) {
    const data = this.toPrismaData('hot_keyword', dto, (d) => {
      const create: Prisma.HotKeywordCreateInput = {
        keyword: d.keyword,
        ...(d.scope !== undefined ? { scope: d.scope } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return create;
    });
    return this.prisma.hotKeyword.create({ data });
  }

  updateHotKeyword(id: string, dto: UpdateHotKeywordDto) {
    const data = this.toPrismaData('hot_keyword', dto, (d) => {
      const update: Prisma.HotKeywordUpdateInput = {
        ...(d.keyword !== undefined ? { keyword: d.keyword } : {}),
        ...(d.scope !== undefined ? { scope: d.scope } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return update;
    });
    return this.prisma.hotKeyword.update({ where: { id }, data });
  }

  deleteHotKeyword(id: string) {
    return this.prisma.hotKeyword.delete({ where: { id } });
  }

  // ---- auth_providers ----

  /**
   * 公开端点列表 — 严格 select 排除 `config` 字段,防止 OAuth client_secret /
   * redirect_url 泄露给任意访问者。Admin 路径走 listAuthProviders 全量。
   * (P0 安全加固 2026-07-23)
   */
  listAuthProvidersPublic() {
    return this.prisma.authProvider.findMany({
      where: { isActive: true },
      orderBy: { orderIndex: 'asc' },
      select: {
        id: true,
        label: true,
        icon: true,
        isActive: true,
        orderIndex: true,
        // config 故意不 select — admin 才有权限看
      },
    });
  }

  listAuthProviders() {
    return this.prisma.authProvider.findMany({
      orderBy: { orderIndex: 'asc' },
    });
  }

  createAuthProvider(dto: CreateAuthProviderDto) {
    const data = this.toPrismaData('auth_provider', dto, (d) => {
      const create: Prisma.AuthProviderCreateInput = {
        id: d.id,
        label: d.label,
        // icon 在表里是必填列 → 兜底默认值
        icon: d.icon ?? 'KeyRound',
        ...(d.config !== undefined ? { config: toOptionalJson(d.config) } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return create;
    });
    return this.prisma.authProvider.create({ data });
  }

  updateAuthProvider(id: string, dto: UpdateAuthProviderDto) {
    const data = this.toPrismaData('auth_provider', dto, (d) => {
      const update: Prisma.AuthProviderUpdateInput = {
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.icon !== undefined ? { icon: d.icon } : {}),
        ...(d.config !== undefined ? { config: toOptionalJson(d.config) } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
      };
      return update;
    });
    return this.prisma.authProvider.update({ where: { id }, data });
  }

  deleteAuthProvider(id: string) {
    return this.prisma.authProvider.delete({ where: { id } });
  }

  // ---- top_nav_items ----

  listTopNavItems(scope?: { isActive?: boolean }) {
    return this.prisma.topNavItem.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createTopNavItem(dto: CreateTopNavItemDto) {
    const data = this.toPrismaData('top_nav_item', dto, (d) => {
      const create: Prisma.TopNavItemCreateInput = {
        label: d.label,
        path: d.path,
        ...(d.icon !== undefined ? { icon: d.icon } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return create;
    });
    return this.prisma.topNavItem.create({ data });
  }

  updateTopNavItem(id: string, dto: UpdateTopNavItemDto) {
    const data = this.toPrismaData('top_nav_item', dto, (d) => {
      const update: Prisma.TopNavItemUpdateInput = {
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.path !== undefined ? { path: d.path } : {}),
        ...(d.icon !== undefined ? { icon: d.icon } : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return update;
    });
    return this.prisma.topNavItem.update({ where: { id }, data });
  }

  deleteTopNavItem(id: string) {
    return this.prisma.topNavItem.delete({ where: { id } });
  }

  // ---- footer_columns ----

  listFooterColumns(scope?: { isActive?: boolean }) {
    return this.prisma.footerColumn.findMany({
      where: scope?.isActive !== undefined ? { isActive: scope.isActive } : {},
      orderBy: { orderIndex: 'asc' },
    });
  }

  createFooterColumn(dto: CreateFooterColumnDto) {
    const data = this.toPrismaData('footer_column', dto, (d) => {
      const create: Prisma.FooterColumnCreateInput = {
        title: d.title,
        // links 在表里是必填 Json 列 → 省略时兜底空数组
        links: toRequiredJsonArray(d.links?.map((link) => ({
          label: link.label,
          path: link.path,
        }))),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return create;
    });
    return this.prisma.footerColumn.create({ data });
  }

  updateFooterColumn(id: string, dto: UpdateFooterColumnDto) {
    const data = this.toPrismaData('footer_column', dto, (d) => {
      const update: Prisma.FooterColumnUpdateInput = {
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.links !== undefined
          ? {
              links: toRequiredJsonArray(
                d.links.map((link) => ({ label: link.label, path: link.path })),
              ),
            }
          : {}),
        ...(d.orderIndex !== undefined ? { orderIndex: d.orderIndex } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      };
      return update;
    });
    return this.prisma.footerColumn.update({ where: { id }, data });
  }

  deleteFooterColumn(id: string) {
    return this.prisma.footerColumn.delete({ where: { id } });
  }
}
