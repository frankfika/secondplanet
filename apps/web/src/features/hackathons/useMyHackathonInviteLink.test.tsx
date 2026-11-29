import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { useMyHackathonInviteLink } from './useMyHackathonInviteLink';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: { listInvitations: vi.fn(), createInvitation: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', name: 'Alice', email: 'a@test.dev', role: 'student' } });
  vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([]);
  vi.mocked(hackathonsApi.createInvitation).mockImplementation(async (hackathonId) => ({
    id: hackathonId + useAuthStore.getState().user!.id,
    hackathonId,
    inviterId: useAuthStore.getState().user!.id,
    token: hackathonId + useAuthStore.getState().user!.id,
    status: 'pending',
    createdAt: new Date().toISOString(),
  }));
});

it('creates a fresh link when navigating to another activity without remounting', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook(({ id }) => useMyHackathonInviteLink({ hackathonId: id, enabled: true }), {
    initialProps: { id: 'h1' }, wrapper,
  });
  await waitFor(() => expect(result.current.shareUrl).toContain('?invite=h1u1'));
  rerender({ id: 'h2' });
  expect(result.current.linkInvite).toBeNull();
  await waitFor(() => expect(result.current.shareUrl).toContain('/h2?invite=h2u1'));
});

it('does not reuse the previous account invitation after switching accounts', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useMyHackathonInviteLink({ hackathonId: 'h1', enabled: true }), { wrapper });
  await waitFor(() => expect(result.current.shareUrl).toContain('?invite=h1u1'));
  act(() => useAuthStore.setState({ user: { id: 'u2', name: 'Bob', email: 'b@test.dev', role: 'student' } }));
  expect(result.current.linkInvite).toBeNull();
  await waitFor(() => expect(result.current.shareUrl).toContain('?invite=h1u2'));
});
