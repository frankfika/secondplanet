import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HackathonChannel } from '@prisma/client';
import { CreateHackathonDto, UpdateHackathonDto, CreateSubmissionDto } from './hackathons.dto';

function baseCreateInput() {
  return {
    title: 'AI Hack 2026',
    description: 'desc',
    startDate: '2026-08-01T00:00:00.000Z',
    endDate: '2026-08-15T00:00:00.000Z',
  };
}

describe('CreateHackathonDto channel', () => {
  it('接受合法渠道值 open / partner', async () => {
    for (const channel of [HackathonChannel.open, HackathonChannel.partner]) {
      const dto = plainToInstance(CreateHackathonDto, { ...baseCreateInput(), channel });
      await expect(validate(dto)).resolves.toHaveLength(0);
      expect(dto.channel).toBe(channel);
    }
  });

  it('未传 channel 时合法（由数据库默认 open）', async () => {
    const dto = plainToInstance(CreateHackathonDto, baseCreateInput());
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.channel).toBeUndefined();
  });

  it('拒绝非法渠道值', async () => {
    const dto = plainToInstance(CreateHackathonDto, {
      ...baseCreateInput(),
      channel: 'internal',
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(['channel']);
  });
});

describe('UpdateHackathonDto channel', () => {
  it('接受合法渠道值，且可部分更新', async () => {
    const dto = plainToInstance(UpdateHackathonDto, { channel: HackathonChannel.partner });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('拒绝非法渠道值', async () => {
    const dto = plainToInstance(UpdateHackathonDto, { channel: 'vip' });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(['channel']);
  });
});

describe('作品提交配置与精选活动配置', () => {
  it('校验配置结构及举办方式，拒绝残缺字段配置', async () => {
    const valid = plainToInstance(UpdateHackathonDto, {
      isFeatured: true, featuredOrder: 2, eventFormat: 'hybrid',
      submissionConfig: { enabled: true, fields: Object.fromEntries(
        ['demoUrl', 'repoUrl', 'videoUrl', 'attachments'].map((key) => [key, { enabled: true, required: false }]),
      ) },
    });
    expect(await validate(valid)).toHaveLength(0);
    const invalid = plainToInstance(UpdateHackathonDto, {
      eventFormat: 'unknown', featuredOrder: -1,
      submissionConfig: { enabled: true, fields: {} },
    });
    expect((await validate(invalid)).map((error) => error.property))
      .toEqual(expect.arrayContaining(['eventFormat', 'featuredOrder', 'submissionConfig']));
  });
});

describe('网盘作品DTO', () => {
  it('拒绝非HTTP链接及过长提取码，允许null清空', async () => {
    const base = { title: '作品', description: '说明' };
    const invalid = plainToInstance(CreateSubmissionDto, {
      ...base, materialsUrl: 'javascript:alert(1)', materialsAccessCode: 'x'.repeat(101),
    });
    expect((await validate(invalid)).map((error) => error.property))
      .toEqual(expect.arrayContaining(['materialsUrl', 'materialsAccessCode']));
    expect(await validate(plainToInstance(CreateSubmissionDto, {
      ...base, materialsUrl: null, materialsAccessCode: null,
    }))).toHaveLength(0);
  });
});
