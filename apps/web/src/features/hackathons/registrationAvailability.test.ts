import { afterEach, describe, expect, it, vi } from 'vitest';
import { registrationClosedLabel, formatRegistrationDeadline, isHackathonRegistrationOpen } from './registrationAvailability';

afterEach(() => vi.useRealTimers());

describe('registration availability', () => {
  it('uses event end when no deadline is configured and closes at the exact deadline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const event = { status: 'active' as const, endDate: '2030-01-01T00:00:00Z' };
    expect(isHackathonRegistrationOpen(event)).toBe(false);
    expect(isHackathonRegistrationOpen({ ...event, endDate: '2030-01-01T00:00:01Z' })).toBe(true);
    expect(isHackathonRegistrationOpen({ ...event, endDate: '2031-01-01', registerDeadline: event.endDate })).toBe(false);
  });
  it('allows registration during the event until its deadline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const event = { status: 'active' as const, endDate: '2030-02-01', registerDeadline: '2030-01-15' };
    expect(isHackathonRegistrationOpen(event)).toBe(true);
    for (const status of ['finished', 'cancelled', 'judging'] as const) {
      expect(isHackathonRegistrationOpen({ ...event, status })).toBe(false);
    }
    expect(isHackathonRegistrationOpen({ ...event, registerDeadline: 'invalid' })).toBe(false);
  });
});


it('keeps the registration cutoff distinct from event end and displays Beijing time', () => {
  vi.useFakeTimers();
  const event = { status: 'active' as const, endDate: '2027-02-23T12:34:00.000Z', registerDeadline: '2026-11-29T12:34:00.000Z' };
  vi.setSystemTime(new Date('2026-11-29T12:33:59Z'));
  expect(isHackathonRegistrationOpen(event)).toBe(true);
  vi.setSystemTime(new Date('2026-11-29T12:34:00Z'));
  expect(isHackathonRegistrationOpen(event)).toBe(false);
  expect(formatRegistrationDeadline(event)).toContain('2026/11/29 20:34');
  expect(formatRegistrationDeadline(event)).toContain('北京时间');
  expect(formatRegistrationDeadline({ ...event, registerDeadline: null })).toContain('随活动结束');
});

it('blocks before registration starts and opens at the exact start time', () => {
  vi.useFakeTimers();
  const event = { status: 'upcoming' as const, registerStartAt: '2030-01-10T00:00:00Z', endDate: '2030-03-01' };
  vi.setSystemTime(new Date('2030-01-09T23:59:59Z'));
  expect(isHackathonRegistrationOpen(event)).toBe(false);
  expect(registrationClosedLabel(event)).toBe('报名尚未开始');
  expect(formatRegistrationDeadline(event)).toContain('报名开始：2030/01/10 08:00');
  vi.setSystemTime(new Date(event.registerStartAt));
  expect(isHackathonRegistrationOpen(event)).toBe(true);
});
