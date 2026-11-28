/**
 * adminCmsContracts.ts — 白标后台通用编辑器(ListCrudTab)的「resource → 可提交字段」契约
 *
 * 为什么需要 (P1-4 2026-11-27):
 *   后端 /api/v1/admin/cms/* 的 Create*Dto / Update*Dto 用 class-validator 声明了
 *   **精确**的字段集合, 且全局 ValidationPipe 带 forbidNonWhitelisted ——
 *   客户端多发一个字段(哪怕表里有这列, 但 DTO 没声明)就直接 400。
 *   之前的通用编辑器对**每个** resource 都提交 isActive + orderIndex, 于是
 *   i18n_messages / date_format_templates 这类没有这两列的 resource 每次保存必 400;
 *   反过来, Update*Dto 比 Create*Dto 少几个不可变字段(i18n 的 key/locale、
 *   date_format_templates 的 scope/locale、auth_providers 的 id), 一起发也会 400。
 *
 * 这里把「每个 resource 允许提交哪些字段」写成一张显式表(create / update 分开),
 * 前端按表裁剪 payload, 保证与 DTO **完全一致(不多不少)**。
 *
 * 字段来源(与后端 DTO 一一对应, 改动时两边同步):
 *   apps/api/src/modules/cms/cms-admin.dto.ts
 */

/** 一个 resource 的字段契约 */
export interface CmsResourceContract {
  /** 创建请求允许提交的字段(== API Create*Dto 声明的字段) */
  readonly create: readonly string[];
  /** 更新请求允许提交的字段(== API Update*Dto 声明的字段) */
  readonly update: readonly string[];
}

export const CMS_RESOURCE_CONTRACTS: Readonly<Record<string, CmsResourceContract>> = {
  industries: {
    create: ['key', 'label', 'description', 'icon', 'methodology', 'isActive', 'orderIndex'],
    update: ['key', 'label', 'description', 'icon', 'methodology', 'isActive', 'orderIndex'],
  },
  testimonials: {
    create: ['name', 'title', 'quote', 'avatar', 'isActive', 'orderIndex'],
    update: ['name', 'title', 'quote', 'avatar', 'isActive', 'orderIndex'],
  },
  'enterprise-methods': {
    create: ['num', 'title', 'desc', 'bullets', 'isActive', 'orderIndex'],
    update: ['num', 'title', 'desc', 'bullets', 'isActive', 'orderIndex'],
  },
  'quick-prompts': {
    create: ['emoji', 'label', 'promptText', 'scope', 'isActive', 'orderIndex'],
    update: ['emoji', 'label', 'promptText', 'scope', 'isActive', 'orderIndex'],
  },
  'course-categories': {
    create: ['key', 'label', 'orderIndex', 'isActive'],
    update: ['key', 'label', 'orderIndex', 'isActive'],
  },
  'popular-searches': {
    create: ['keyword', 'clickCount', 'orderIndex', 'isActive'],
    update: ['keyword', 'clickCount', 'orderIndex', 'isActive'],
  },
  'hot-keywords': {
    create: ['keyword', 'orderIndex', 'scope', 'isActive'],
    update: ['keyword', 'orderIndex', 'scope', 'isActive'],
  },
  'auth-providers': {
    // id 只在创建时可写(Update*Dto 不声明, 写了必 400)
    create: ['id', 'label', 'icon', 'config', 'orderIndex', 'isActive'],
    update: ['label', 'icon', 'config', 'orderIndex', 'isActive'],
  },
  'top-nav': {
    create: ['label', 'path', 'icon', 'orderIndex', 'isActive'],
    update: ['label', 'path', 'icon', 'orderIndex', 'isActive'],
  },
  'footer-columns': {
    create: ['title', 'orderIndex', 'links', 'isActive'],
    update: ['title', 'orderIndex', 'links', 'isActive'],
  },
  // i18n_messages 表只有 key / locale / value / category —— 没有 is_active / order_index
  'i18n/messages': {
    create: ['key', 'locale', 'value', 'category'],
    update: ['value', 'category'],
  },
  // date_format_templates 同理: 只有 scope / locale / template
  'date-format-templates': {
    create: ['scope', 'locale', 'template'],
    update: ['template'],
  },
};

export type CmsCrudOperation = 'create' | 'update';

/**
 * 取 resource 的字段契约。未知 resource 退化成「只提交渲染出来的字段」,
 * 不会多发 isActive / orderIndex。
 */
export function getCmsResourceContract(
  resource: string,
  fallbackFields: readonly string[] = [],
): CmsResourceContract {
  return (
    CMS_RESOURCE_CONTRACTS[resource] ?? {
      create: [...fallbackFields],
      update: [...fallbackFields],
    }
  );
}

/**
 * 按契约裁剪 payload —— 只保留该 resource 该操作允许的字段。
 *
 * @param contract   resource 的字段契约
 * @param operation  create / update
 * @param source     表单草稿(新增行或编辑行)
 * @param jsonFields 类型为 json 的字段名: 留空表示「不填」, 不发给后端
 *                   (数组类字段发空串会被 @IsArray 拒绝)
 */
export function buildCmsCrudPayload(
  contract: CmsResourceContract,
  operation: CmsCrudOperation,
  source: Record<string, unknown>,
  jsonFields: readonly string[] = [],
): Record<string, unknown> {
  const allowed = operation === 'create' ? contract.create : contract.update;
  const payload: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = source[key];
    if (value === undefined) continue;
    if (value === '' && jsonFields.includes(key)) continue;
    payload[key] = value;
  }
  return payload;
}

/** 该 resource 是否有「启用」列(表里有 is_active) */
export function supportsCmsActiveColumn(contract: CmsResourceContract): boolean {
  return contract.create.includes('isActive');
}

/** 该 resource 是否有「排序」列(表里有 order_index) */
export function supportsCmsOrderColumn(contract: CmsResourceContract): boolean {
  return contract.create.includes('orderIndex');
}
