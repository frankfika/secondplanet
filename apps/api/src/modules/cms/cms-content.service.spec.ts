/**
 * cms-content.service.spec.ts — CMS admin 写路径的字段契约测试
 *
 * 任务 1 (P1-2 2026-11-27) 的验收:
 *   (a) 创建 industry 带 description + methodology 能落库
 *   (b) 创建 testimonial 带 title 能落库
 *   (c) 发送已删除的非法字段不会 500 且被忽略
 *   (d) popular-search 的 clickCount 能落库
 *
 * 另外加一条反射式契约测试: 每个 resource 的 DTO 声明的字段 == Prisma 模型里
 * 真正可写的标量列 —— 防止 DTO 与表列再次漂移 (这次事故的根因)。
 */
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { getMetadataStorage } from 'class-validator';
import { Prisma } from '@prisma/client';
import { Logger } from '@nestjs/common';
import { CmsContentService } from './cms-content.service';
import { CmsI18nService } from './cms-i18n.service';
import {
  CreateIndustryDto,
  UpdateIndustryDto,
  CreateTestimonialDto,
  UpdateTestimonialDto,
  CreatePopularSearchDto,
  UpdatePopularSearchDto,
  CreateCourseCategoryDto,
  UpdateCourseCategoryDto,
  CreateHotKeywordDto,
  UpdateHotKeywordDto,
  CreateTopNavItemDto,
  UpdateTopNavItemDto,
  CreateFooterColumnDto,
  UpdateFooterColumnDto,
  CreateEnterpriseMethodDto,
  UpdateEnterpriseMethodDto,
  CreateQuickPromptDto,
  UpdateQuickPromptDto,
  CreateAuthProviderDto,
  UpdateAuthProviderDto,
  CreateI18nMessageDto,
  UpdateI18nMessageDto,
} from './cms-admin.dto';

// ---------------------------------------------------------------------------
// Prisma 模型反射 (从生成的 client 拿真实列, schema 一改测试就会红)
// ---------------------------------------------------------------------------

type DmmfField = {
  name: string;
  kind: string;
  isList: boolean;
  isRequired: boolean;
  isUpdatedAt?: boolean;
  hasDefaultValue: boolean;
  isPrimaryKey?: boolean;
  relationName?: string;
};

type DmmfModel = {
  name: string;
  fields: DmmfField[];
  primaryKey?: { name?: string; fields: string[] } | null;
};

function dmmfModels(): DmmfModel[] {
  return (Prisma as unknown as {
    dmmf: { datamodel: { models: DmmfModel[] } };
  }).dmmf.datamodel.models;
}

function modelFields(modelName: string): DmmfField[] {
  const model = dmmfModels().find((m) => m.name === modelName);
  if (!model) throw new Error(`prisma model not found: ${modelName}`);
  return model.fields;
}

/**
 * 主键列 (Update DTO 不含主键 —— 主键来自路由)。
 * 单字段主键在 DMMF 里是 primaryKey=null + 字段上的 isPrimaryKey 标记;
 * 复合主键在 primaryKey.fields 里。
 */
function primaryKeyColumns(modelName: string): string[] {
  const model = dmmfModels().find((m) => m.name === modelName);
  if (!model) return [];
  const composite = model.primaryKey?.fields ?? [];
  // 单字段主键: prisma 约定主键列名就叫 id
  const single = model.fields.some((f) => f.name === 'id') && !composite.includes('id')
    ? ['id']
    : [];
  return Array.from(new Set([...composite, ...single]));
}

/**
 * 模型里"admin 可以写"的标量列:
 *  - 排除关系字段
 *  - 排除 id (仅当它是带默认值的自增主键) / createdAt / updatedAt
 *  - 其余全部可写 (含 isActive / orderIndex 这种有 DB 默认值的列)
 */
function writableColumns(modelName: string): string[] {
  return modelFields(modelName)
    .filter((f) => f.kind !== 'object' || f.relationName === undefined)
    .filter((f) => f.relationName === undefined)
    .filter((f) => !(f.name === 'id' && f.hasDefaultValue))
    .filter((f) => f.name !== 'createdAt' && f.name !== 'updatedAt')
    .map((f) => f.name)
    .sort();
}

/**
 * DTO 实例上真正声明的属性 (去掉 constructor)。
 *
 * 用 class-validator 的 metadata storage 读 —— 它记录了每个带校验装饰器的属性名,
 * 正好等于 "全局 ValidationPipe whitelist 会保留的字段集合"。
 */
function dtoProperties(dtoClass: new () => object): string[] {
  const metadatas = getMetadataStorage().getTargetValidationMetadatas(
    dtoClass,
    undefined as unknown as string,
    false,
    false,
  );
  const names = metadatas
    .map((meta) => meta.propertyName)
    .filter((name): name is string => typeof name === 'string');
  return Array.from(new Set(names)).sort();
}

// ---------------------------------------------------------------------------
// mock prisma
// ---------------------------------------------------------------------------

function createMockPrisma() {
  const delegate = () => ({
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation((args: any) => Promise.resolve(args)),
    update: jest.fn().mockImplementation((args: any) => Promise.resolve(args)),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    delete: jest.fn().mockImplementation((args: any) => Promise.resolve(args)),
    count: jest.fn().mockResolvedValue(0),
  });
  return {
    industry: delegate(),
    enterpriseMethod: delegate(),
    testimonial: delegate(),
    quickPrompt: delegate(),
    courseCategory: delegate(),
    popularSearch: delegate(),
    hotKeyword: delegate(),
    authProvider: delegate(),
    topNavItem: delegate(),
    footerColumn: delegate(),
    i18nMessage: delegate(),
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

function createService(prisma: MockPrisma) {
  return new CmsContentService(prisma as never);
}

/** 与 main.ts 全局 ValidationPipe 同样的配置 */
function createPipe() {
  return new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
}

// ---------------------------------------------------------------------------
// 反射式契约: DTO 字段 == 表列
// ---------------------------------------------------------------------------

describe('CMS DTO ↔ Prisma 表列契约', () => {
  const contracts: Array<[string, string, new () => object, new () => object]> = [
    ['industries', 'Industry', CreateIndustryDto, UpdateIndustryDto],
    ['enterprise_methods', 'EnterpriseMethod', CreateEnterpriseMethodDto, UpdateEnterpriseMethodDto],
    ['testimonials', 'Testimonial', CreateTestimonialDto, UpdateTestimonialDto],
    ['quick_prompts', 'QuickPrompt', CreateQuickPromptDto, UpdateQuickPromptDto],
    ['course_categories', 'CourseCategory', CreateCourseCategoryDto, UpdateCourseCategoryDto],
    ['popular_searches', 'PopularSearch', CreatePopularSearchDto, UpdatePopularSearchDto],
    ['hot_keywords', 'HotKeyword', CreateHotKeywordDto, UpdateHotKeywordDto],
    ['auth_providers', 'AuthProvider', CreateAuthProviderDto, UpdateAuthProviderDto],
    ['top_nav_items', 'TopNavItem', CreateTopNavItemDto, UpdateTopNavItemDto],
    ['footer_columns', 'FooterColumn', CreateFooterColumnDto, UpdateFooterColumnDto],
  ];

  it.each(contracts)('%s: Create/Update DTO 的字段与表列完全一致', (_label, model, create, update) => {
    const columns = writableColumns(model);
    // Create DTO = 全部可写列; Update DTO 去掉主键列 (主键来自路由)
    const primaryKey = primaryKeyColumns(model);
    expect(dtoProperties(create)).toEqual(columns);
    expect(dtoProperties(update)).toEqual(
      columns.filter((column) => !primaryKey.includes(column)),
    );
  });

  it('i18n_messages: DTO 的字段与表列完全一致 (category 是 enum, 没有 description)', () => {
    const columns = writableColumns('I18nMessage');
    const primaryKey = primaryKeyColumns('I18nMessage');
    expect(dtoProperties(CreateI18nMessageDto)).toEqual(columns);
    expect(dtoProperties(UpdateI18nMessageDto)).toEqual(
      columns.filter((column) => !primaryKey.includes(column)),
    );
  });
});

// ---------------------------------------------------------------------------
// 任务 1 (a) industry: description + methodology 能落库
// 任务 1 (b) testimonial: title 能落库
// 任务 1 (d) popular-search: clickCount 能落库
// ---------------------------------------------------------------------------

describe('CmsContentService 写路径的字段映射', () => {
  let prisma: MockPrisma;
  let service: CmsContentService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = createService(prisma);
  });

  it('任务1(a): 创建 industry 时 description + methodology 都能落库', async () => {
    await service.createIndustry({
      key: 'ai',
      label: 'AI',
      description: '人工智能行业方案',
      icon: 'Bot',
      methodology: { steps: ['采集', '训练'] },
      isActive: true,
      orderIndex: 3,
    } as CreateIndustryDto);

    expect(prisma.industry.create).toHaveBeenCalledTimes(1);
    const data = prisma.industry.create.mock.calls[0][0].data;
    expect(data.description).toBe('人工智能行业方案');
    expect(data.methodology).toEqual({ steps: ['采集', '训练'] });
    expect(data.orderIndex).toBe(3);
    // 旧字段名不能再出现
    expect(data).not.toHaveProperty('desc');
    expect(data).not.toHaveProperty('bullets');
  });

  it('任务1(b): 创建 testimonial 时 title 能落库 (旧字段 role/company 已删除)', async () => {
    await service.createTestimonial({
      name: 'Alice',
      title: 'CTO',
      quote: '很好用',
      avatar: 'https://example.com/a.png',
      isActive: true,
      orderIndex: 2,
    } as CreateTestimonialDto);

    const data = prisma.testimonial.create.mock.calls[0][0].data;
    expect(data.title).toBe('CTO');
    expect(data).not.toHaveProperty('role');
    expect(data).not.toHaveProperty('company');
  });

  it('任务1(d): 创建 popular-search 时 clickCount 能落库', async () => {
    await service.createPopularSearch({
      keyword: 'llm',
      clickCount: 42,
      isActive: true,
      orderIndex: 7,
    } as CreatePopularSearchDto);

    const data = prisma.popularSearch.create.mock.calls[0][0].data;
    expect(data.clickCount).toBe(42);
    expect(data).not.toHaveProperty('order');
  });

  it('任务1(c): 发送已删除的非法字段不会 500, 被忽略并打 warn 日志', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    // 模拟"客户端还在发旧字段" (desc / bullets 是表里没有的列)
    const dirty = {
      key: 'ai',
      label: 'AI',
      desc: '旧字段',
      bullets: ['x'],
      isActive: true,
      orderIndex: 1,
    } as unknown as CreateIndustryDto;

    await expect(service.createIndustry(dirty)).resolves.toBeDefined();

    const data = prisma.industry.create.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('desc');
    expect(data).not.toHaveProperty('bullets');
    expect(data.key).toBe('ai');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"desc"'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"bullets"'));
    warn.mockRestore();
  });

  it('写入 prisma 的 data 只含表里真实存在的列', async () => {
    await service.createIndustry({
      key: 'ai',
      label: 'AI',
      description: 'd',
      methodology: { a: 1 },
      isActive: true,
      orderIndex: 1,
    } as CreateIndustryDto);
    await service.createTestimonial({
      name: 'A',
      title: 'CTO',
      quote: 'q',
    } as CreateTestimonialDto);
    await service.createPopularSearch({
      keyword: 'k',
      clickCount: 1,
    } as CreatePopularSearchDto);
    await service.createTopNavItem({
      label: 'Home',
      path: '/',
    } as CreateTopNavItemDto);
    await service.createFooterColumn({
      title: '产品',
      links: [{ label: '文档', path: '/docs' }],
    } as CreateFooterColumnDto);
    await service.createEnterpriseMethod({
      num: '01',
      title: '诊断',
    } as CreateEnterpriseMethodDto);
    await service.createCourseCategory({
      key: 'ai',
      label: 'AI',
    } as CreateCourseCategoryDto);
    await service.createHotKeyword({
      keyword: 'llm',
    } as CreateHotKeywordDto);
    await service.createQuickPrompt({
      label: '解释',
      promptText: 'p',
    } as CreateQuickPromptDto);
    await service.createAuthProvider({
      id: 'google',
      label: 'Google',
    } as CreateAuthProviderDto);

    const cases: Array<[string, string]> = [
      ['industry', 'Industry'],
      ['testimonial', 'Testimonial'],
      ['popularSearch', 'PopularSearch'],
      ['topNavItem', 'TopNavItem'],
      ['footerColumn', 'FooterColumn'],
      ['enterpriseMethod', 'EnterpriseMethod'],
      ['courseCategory', 'CourseCategory'],
      ['hotKeyword', 'HotKeyword'],
      ['quickPrompt', 'QuickPrompt'],
      ['authProvider', 'AuthProvider'],
    ];

    for (const [delegate, model] of cases) {
      const data = (prisma as any)[delegate].create.mock.calls[0][0].data;
      const columns = writableColumns(model);
      for (const key of Object.keys(data)) {
        expect(columns).toContain(key);
      }
    }
  });

  it('update 走同一套映射, 且 undefined 字段不会写进 data', async () => {
    await service.updateIndustry('ind-1', { label: '新名字' } as UpdateIndustryDto);
    const data = prisma.industry.update.mock.calls[0][0].data;
    expect(data).toEqual({ label: '新名字' });
  });

  it('i18n_message: 多余字段被丢弃, category 落到 enum 列', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const i18n = new CmsI18nService(prisma as never);

    await i18n.createMessage({
      key: 'nav.home',
      locale: 'zh-CN',
      value: '首页',
      category: 'common',
      description: '旧字段',
    } as unknown as CreateI18nMessageDto);

    const data = prisma.i18nMessage.create.mock.calls[0][0].data;
    expect(data.value).toBe('首页');
    expect(data.category).toBe('common');
    expect(data).not.toHaveProperty('description');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"description"'));
    warn.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// web 端真实 payload 能通过全局 ValidationPipe (whitelist + forbidNonWhitelisted)
// ---------------------------------------------------------------------------

describe('web 端 AdminSettingsPage 的 payload 能通过校验', () => {
  const pipe = createPipe();

  async function validate<T>(metatype: new () => T, payload: Record<string, unknown>) {
    return pipe.transform(payload, { type: 'body', metatype: metatype as never });
  }

  it('industries / testimonials / popular-searches 的 payload 都能落库', async () => {
    await expect(
      validate(CreateIndustryDto, {
        key: 'ai',
        label: 'AI',
        description: '行业说明',
        icon: 'Bot',
        methodology: { steps: ['a'] },
        isActive: true,
        orderIndex: 1,
      }),
    ).resolves.toBeDefined();

    await expect(
      validate(CreateTestimonialDto, {
        name: 'Alice',
        title: 'CTO',
        quote: '很好用',
        avatar: 'https://example.com/a.png',
        isActive: true,
        orderIndex: 2,
      }),
    ).resolves.toBeDefined();

    await expect(
      validate(CreatePopularSearchDto, {
        keyword: 'llm',
        clickCount: 12,
        isActive: true,
        orderIndex: 3,
      }),
    ).resolves.toBeDefined();
  });

  it('被删除的旧字段 (desc / bullets / role / company / order / key) 不再被 DTO 接受', async () => {
    // DTO 不再声明 → 全局 ValidationPipe (forbidNonWhitelisted) 直接 400, 不会 500
    await expect(
      validate(CreateIndustryDto, { key: 'ai', label: 'AI', desc: 'x', bullets: ['y'] }),
    ).rejects.toBeDefined();

    await expect(
      validate(CreateTestimonialDto, { name: 'A', quote: 'q', role: 'CTO', company: 'X' }),
    ).rejects.toBeDefined();

    await expect(
      validate(CreateCourseCategoryDto, { key: 'ai', label: 'AI', order: 1 }),
    ).rejects.toBeDefined();

    await expect(
      validate(CreateTopNavItemDto, { key: 'home', label: 'Home', path: '/', order: 1 }),
    ).rejects.toBeDefined();
  });
});
