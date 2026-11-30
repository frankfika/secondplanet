import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRegistrationClock } from './useRegistrationClock';
import { isHackathonRegistrationOpen } from './registrationAvailability';

afterEach(() => vi.useRealTimers());

it('closes registration on an already open page when the deadline passes', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
  const event = { status: 'active' as const, endDate: '2030-01-01T00:00:01Z' };
  const { result, unmount } = renderHook(() => {
    useRegistrationClock();
    return isHackathonRegistrationOpen(event);
  });
  expect(result.current).toBe(true);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current).toBe(false);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
