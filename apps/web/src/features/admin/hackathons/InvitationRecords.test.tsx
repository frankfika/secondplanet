import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { hackathonsApi, type HackathonInviterStatistics } from '../../../lib/hackathonsApi';
import { InvitationRecords } from './InvitationRecords';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: { getInvitationStatistics: vi.fn() },
}));

const statistics: HackathonInviterStatistics[] = [{
  inviter: { id: 'u1', name: '=邀请人', email: 'alice@example.com' },
  registeredCount: 1, cancelledCount: 1, rewardedCount: 1, awardedPoints: 10,
  registrations: [
    { userId: 'u2', name: 'Bob', email: 'bob@example.com', status: 'registered', registeredAt: '2026-11-28T00:00:00Z' },
    { userId: 'u3', name: '已取消用户', email: 'cancel@example.com', status: 'cancelled', registeredAt: '2026-11-28T00:00:00Z' },
  ],
}];

function renderRecords() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ToastProvider><InvitationRecords hackathonId="h1" /></ToastProvider></QueryClientProvider>);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hackathonsApi.getInvitationStatistics).mockResolvedValue(statistics);
});
afterEach(() => vi.restoreAllMocks());

describe('邀请统计', () => {
  it('按邀请人查看有效及取消报名明细，支持搜索', async () => {
    renderRecords();
    fireEvent.click(await screen.findByRole('button', { name: /查看名单/ }));
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('已取消用户')).toBeInTheDocument();
    expect(screen.getByText('有效报名包含已报名和已签到，已取消者单独统计。', { exact: false })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    expect(screen.getByText('未找到匹配的邀请人')).toBeInTheDocument();
  });

  it('统计失败明确报错并允许重试', async () => {
    vi.mocked(hackathonsApi.getInvitationStatistics).mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce(statistics);
    renderRecords();
    expect(await screen.findByText('邀请统计加载失败')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /重试/ }));
    expect(await screen.findByText('=邀请人')).toBeInTheDocument();
  });

  it('导出包含全部邀请人、取消明细并防止CSV公式注入', async () => {
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:test'; }) });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderRecords();
    await screen.findByText('=邀请人');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    fireEvent.click(screen.getByRole('button', { name: '导出报名明细' }));
    await waitFor(() => expect(blobs).toHaveLength(1));
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blobs[0]);
    });
    expect(text).toContain("'=邀请人");
    expect(text).toContain('已取消用户');
    expect(text).toContain('有效报名');
    expect(text).toContain('alice@example.com');
    expect(text.split('\r\n')).toHaveLength(3);
  });
});
