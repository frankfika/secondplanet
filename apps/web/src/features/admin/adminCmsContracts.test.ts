/**
 * 白标后台通用编辑器的「resource → 提交字段」契约测试 (P1-4)
 *
 * 背景: 后端 /api/v1/admin/cms/* 的 DTO 用 class-validator 声明精确字段集,
 * 全局 ValidationPipe 带 forbidNonWhitelisted —— 前端多发一个字段就是 400。
 * 之前的通用编辑器对每个 resource 都发 isActive + orderIndex, 导致
 * i18n_messages / date_format_templates 等 tab 保存必 400。
 *
 * 这里断言: 每个 resource 的 create / update payload 字段集合与后端 DTO **完全一致**。
 */
import { describe, expect, it } from 'vitest';
import {
  CMS_RESOURCE_CONTRACTS,
  buildCmsCrudPayload,
  getCmsResourceContract,
  supportsCmsActiveColumn,
  supportsCmsOrderColumn,
  type CmsResourceContract,
} from './adminCmsContracts';

/** 一个「后端 DTO 声明了什么」的期望值 —— 与 apps/api/.../cms-admin.dto.ts 对齐 */
const EXPECTED: Record<string, { create: string[]; update: string[] }> = {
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
  'i18n/messages': {
    create: ['key', 'locale', 'value', 'category'],
    update: ['value', 'category'],
  },
  'date-format-templates': {
    create: ['scope', 'locale', 'template'],
    update: ['template'],
  },
};

describe('CMS resource 字段契约', () => {
  it.each(Object.entries(EXPECTED))(
    '%s 的 create / update 允许字段与后端 DTO 一致',
    (resource, expected) => {
      const contract = CMS_RESOURCE_CONTRACTS[resource];
      expect(contract).toBeDefined();
      expect([...contract.create].sort()).toEqual([...expected.create].sort());
      expect([...contract.update].sort()).toEqual([...expected.update].sort());
    },
  );

  it.each(Object.entries(EXPECTED))(
    '%s 保存时提交的字段集合 == DTO 允许集合(不多不少)',
    (resource, expected) => {
      const contract = CMS_RESOURCE_CONTRACTS[resource];
      // 模拟一行真实数据(含后端额外返回的 id / 时间戳等只读字段)
      const row: Record<string, unknown> = {
        id: 'row-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        key: 'k',
        label: 'L',
        description: 'd',
        icon: 'i',
        methodology: { steps: ['a'] },
        name: 'n',
        title: 't',
        quote: 'q',
        avatar: 'a',
        num: '01',
        desc: 'ed',
        bullets: ['b1'],
        emoji: '💡',
        promptText: 'p',
        scope: 'courses',
        clickCount: 3,
        keyword: 'kw',
        id2: 'x',
        config: { clientId: 'cid' },
        path: '/x',
        links: [{ label: 'l', path: '/l' }],
        locale: 'zh-CN',
        value: 'v',
        category: 'common',
        template: 'yyyy-MM-dd',
        isActive: true,
        orderIndex: 3,
      };

      const updatePayload = buildCmsCrudPayload(contract, 'update', row, ['methodology', 'bullets', 'links', 'config']);
      expect(Object.keys(updatePayload).sort()).toEqual([...expected.update].sort());

      const createPayload = buildCmsCrudPayload(contract, 'create', row, ['methodology', 'bullets', 'links', 'config']);
      expect(Object.keys(createPayload).sort()).toEqual([...expected.create].sort());
    },
  );

  it('i18n/messages 更新时不提交 key / locale / isActive / orderIndex', () => {
    const contract = CMS_RESOURCE_CONTRACTS['i18n/messages'];
    const payload = buildCmsCrudPayload(contract, 'update', {
      key: 'error.403.title',
      locale: 'zh-CN',
      value: '无权限',
      category: 'common',
      isActive: true,
      orderIndex: 1,
    });
    expect(payload).toEqual({ value: '无权限', category: 'common' });
  });

  it('date-format-templates 更新时只提交 template', () => {
    const contract = CMS_RESOURCE_CONTRACTS['date-format-templates'];
    const payload = buildCmsCrudPayload(contract, 'update', {
      scope: 'global',
      locale: 'zh-CN',
      template: 'yyyy-MM-dd',
      isActive: true,
      orderIndex: 2,
    });
    expect(payload).toEqual({ template: 'yyyy-MM-dd' });
  });

  it('auth-providers 更新时不提交 id(只创建可写)', () => {
    const contract = CMS_RESOURCE_CONTRACTS['auth-providers'];
    const payload = buildCmsCrudPayload(contract, 'update', {
      id: 'google',
      label: 'Google',
      icon: 'Chrome',
      isActive: true,
      orderIndex: 1,
    });
    expect(payload).toEqual({ label: 'Google', icon: 'Chrome', isActive: true, orderIndex: 1 });
  });

  it('json 字段留空时直接不发(数组类字段发空串会被 @IsArray 拒绝)', () => {
    const contract: CmsResourceContract = CMS_RESOURCE_CONTRACTS['enterprise-methods'];
    const payload = buildCmsCrudPayload(contract, 'create', {
      num: '01',
      title: 'T',
      desc: 'D',
      bullets: '',
      isActive: true,
      orderIndex: 1,
    }, ['bullets']);
    expect(payload).toEqual({ num: '01', title: 'T', desc: 'D', isActive: true, orderIndex: 1 });
  });

  it('未知 resource 退化为「只发渲染字段」, 不会多发 isActive / orderIndex', () => {
    const contract = getCmsResourceContract('unknown-resource', ['name', 'value']);
    expect([...contract.create]).toEqual(['name', 'value']);
    expect([...contract.update]).toEqual(['name', 'value']);
    expect(supportsCmsActiveColumn(contract)).toBe(false);
    expect(supportsCmsOrderColumn(contract)).toBe(false);
  });

  it('有 isActive / orderIndex 列的 resource 才有「启用 / 排序」列', () => {
    expect(supportsCmsActiveColumn(CMS_RESOURCE_CONTRACTS.industries)).toBe(true);
    expect(supportsCmsOrderColumn(CMS_RESOURCE_CONTRACTS.industries)).toBe(true);
    expect(supportsCmsActiveColumn(CMS_RESOURCE_CONTRACTS['i18n/messages'])).toBe(false);
    expect(supportsCmsOrderColumn(CMS_RESOURCE_CONTRACTS['i18n/messages'])).toBe(false);
    expect(supportsCmsActiveColumn(CMS_RESOURCE_CONTRACTS['date-format-templates'])).toBe(false);
    expect(supportsCmsOrderColumn(CMS_RESOURCE_CONTRACTS['date-format-templates'])).toBe(false);
  });
});
