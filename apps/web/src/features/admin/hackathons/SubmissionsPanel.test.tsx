import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { SubmissionsPanel } from './SubmissionsPanel';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import type { Submission } from '@secondplanet/shared-types';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getAllSubmissions: vi.fn(),
    judgeSubmission: vi.fn(),
  },
}));

const submission: Submission = {
  id: 's1',
  hackathonId: 'h1',
  title: '作品 A',
  description: '一个 AI Agent Demo',
  status: 'submitted',
  score: null,
  feedback: null,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SubmissionsPanel hackathonId="h1" />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('SubmissionsPanel — 作品评审', () => {
  beforeEach(() => {
    vi.mocked(hackathonsApi.getAllSubmissions).mockReset();
    vi.mocked(hackathonsApi.judgeSubmission).mockReset();
  });

  it('列出作品并把评分提交到评审接口', async () => {
    vi.mocked(hackathonsApi.getAllSubmissions).mockResolvedValue([submission]);
    vi.mocked(hackathonsApi.judgeSubmission).mockResolvedValue({ ...submission, score: 88, status: 'under_review' });

    renderPanel();

    expect(await screen.findByText('作品 A')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '评审' }));
    fireEvent.change(screen.getByLabelText(/评分/), { target: { value: '88' } });
    fireEvent.change(screen.getByLabelText('评语'), { target: { value: '完成度高' } });
    fireEvent.click(screen.getByRole('button', { name: '提交评审' }));

    // 二次确认后才真正提交
    expect(hackathonsApi.judgeSubmission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '确认提交' }));

    await waitFor(() =>
      expect(hackathonsApi.judgeSubmission).toHaveBeenCalledWith('h1', 's1', {
        score: 88,
        feedback: '完成度高',
        status: 'under_review',
      }),
    );
  });

  it('作品列表加载失败时给出重试入口', async () => {
    vi.mocked(hackathonsApi.getAllSubmissions).mockRejectedValue(new Error('boom'));

    renderPanel();

    expect(await screen.findByText('作品加载失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  });
});
