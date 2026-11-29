import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HackathonChannel } from '@prisma/client';
import { CreateHackathonDto, UpdateHackathonDto } from './hackathons.dto';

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
