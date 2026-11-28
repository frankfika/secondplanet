/**
 * SubmissionsPanel — 黑客松「作品 / 评审」面板 (P1-3 / P1-4)
 *
 * 评审链路此前只有后端接口, 前端没有入口:
 *   - 作品列表: GET  /api/v1/hackathons/:id/submissions/all  (管理员)
 *   - 提交评审: POST /api/v1/hackathons/:id/submissions/:submissionId/judge
 *
 * 评分 0-100; 评审结果为 winner 时后端自动签发「黑客松证书」, 所以提交前二次确认。
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useApiMutation } from '../../../hooks/useApiMutation';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import {
  AdminField,
  AdminPanel,
  AdminSelect,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';
import type { Submission, SubmissionStatus } from '@secondplanet/shared-types';

/** 后端 getAllSubmissions 会带上 team / user / scoredBy, shared-types 的 Submission 只声明了 scoredBy */
type AdminSubmission = Submission & {
  team?: { id: string; name: string } | null;
  user?: { id: string; name: string; avatarUrl?: string | null } | null;
};

const STATUS_OPTIONS: Array<{ value: SubmissionStatus; label: string }> = [
  { value: 'under_review', label: '评审中' },
  { value: 'shortlisted', label: '入围' },
  { value: 'winner', label: '获奖(自动发证书)' },
  { value: 'rejected', label: '未通过' },
];

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  submitted: '已提交',
  under_review: '评审中',
  shortlisted: '入围',
  winner: '获奖',
  rejected: '未通过',
};

interface ReviewDraft {
  score: string;
  feedback: string;
  status: SubmissionStatus;
}

export function SubmissionsPanel({ hackathonId }: { hackathonId: string }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReviewDraft>({ score: '', feedback: '', status: 'under_review' });
  const [pendingSubmit, setPendingSubmit] = useState<{ submission: AdminSubmission; draft: ReviewDraft } | null>(null);

  const { data: submissions, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-hackathon-submissions', hackathonId],
    queryFn: async () => (await hackathonsApi.getAllSubmissions(hackathonId)) as AdminSubmission[],
  });

  const judgeMutation = useApiMutation({
    mutationFn: ({ submissionId, payload }: { submissionId: string; payload: { score: number; feedback?: string; status?: SubmissionStatus } }) =>
      hackathonsApi.judgeSubmission(hackathonId, submissionId, payload),
    successMessage: '评审已提交',
    invalidateKeys: [['admin-hackathon-submissions', hackathonId]],
    onSuccess: () => {
      setEditingId(null);
      setDraft({ score: '', feedback: '', status: 'under_review' });
    },
  });

  const beginReview = (submission: AdminSubmission) => {
    const initialStatus = STATUS_OPTIONS.some((opt) => opt.value === submission.status)
      ? submission.status
      : 'under_review';
    setEditingId(submission.id);
    setDraft({
      score: submission.score == null ? '' : String(submission.score),
      feedback: submission.feedback ?? '',
      status: initialStatus,
    });
  };

  return (
    <AdminPanel title={`作品 / 评审 (${submissions?.length ?? 0})`}>
      {isLoading ? (
        <div className="py-12 text-center text-sm text-neutral-500">加载作品中...</div>
      ) : isError ? (
        <div className="py-12 text-center">
          <p className="text-sm text-danger-700 mb-3">作品加载失败</p>
          <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} onClick={() => refetch()}>重试</button>
        </div>
      ) : (submissions?.length ?? 0) > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-neutral-0">
          <div className="min-w-[720px] grid grid-cols-12 gap-3 px-4 py-3 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
            <div className="col-span-4">作品</div>
            <div className="col-span-2">状态</div>
            <div className="col-span-1">评分</div>
            <div className="col-span-3">评语 / 评审人</div>
            <div className="col-span-2 text-right">操作</div>
          </div>
          {submissions?.map((submission) => (
            <div key={submission.id} className="min-w-[720px] grid grid-cols-12 gap-3 px-4 py-3.5 border-b border-neutral-100 last:border-b-0 items-start text-sm hover:bg-neutral-50/70 transition-colors">
              <div className="col-span-4 min-w-0">
                <div className="font-semibold text-neutral-900 truncate">{submission.title}</div>
                <div className="text-xs text-neutral-500 truncate">
                  {submission.team?.name ?? submission.user?.name ?? '个人作品'}
                </div>
              </div>
              <div className="col-span-2">
                <span className="inline-flex items-center rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold">
                  {STATUS_LABELS[submission.status] ?? submission.status}
                </span>
              </div>
              <div className="col-span-1 font-mono text-xs text-neutral-700 tabular-nums">
                {submission.score ?? '—'}
              </div>
              <div className="col-span-3 min-w-0">
                <div className="text-xs text-neutral-600 truncate">{submission.feedback || '—'}</div>
                {submission.scoredBy?.name && (
                  <div className="text-[11px] text-neutral-500 truncate">
                    评审人: {submission.scoredBy.name}
                  </div>
                )}
              </div>
              <div className="col-span-2 text-right">
                <button
                  type="button"
                  onClick={() => beginReview(submission)}
                  className="rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-900 hover:bg-brand-50 transition-colors"
                >
                  {submission.scoredAt ? '重新评审' : '评审'}
                </button>
              </div>
              {editingId === submission.id && (
                <div className="col-span-12 space-y-3 pt-2">
                  <div className="grid md:grid-cols-2 gap-3">
                    <AdminField
                      label="评分 (0-100)"
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={draft.score}
                      onChange={(score) => setDraft({ ...draft, score })}
                    />
                    <AdminSelect
                      label="评审结果"
                      value={draft.status}
                      onChange={(status) => setDraft({ ...draft, status: status as SubmissionStatus })}
                      options={STATUS_OPTIONS}
                    />
                  </div>
                  <AdminField
                    label="评语"
                    value={draft.feedback}
                    onChange={(feedback) => setDraft({ ...draft, feedback })}
                    multiline
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingSubmit({ submission, draft })}
                      disabled={judgeMutation.isPending || draft.score === ''}
                      className={ADMIN_ACTION_BUTTON_CLASS}
                    >
                      提交评审
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className={ADMIN_OUTLINE_BUTTON_CLASS}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="py-12 text-center text-sm text-neutral-500">暂无作品</div>
      )}

      <ConfirmDialog
        open={!!pendingSubmit}
        onClose={() => setPendingSubmit(null)}
        onConfirm={async () => {
          const target = pendingSubmit;
          setPendingSubmit(null);
          if (!target) return;
          const score = Number(target.draft.score);
          if (!Number.isFinite(score) || score < 0 || score > 100) return;
          await judgeMutation.mutateAsync({
            submissionId: target.submission.id,
            payload: {
              score,
              feedback: target.draft.feedback.trim() || undefined,
              status: target.draft.status,
            },
          });
        }}
        title="确认提交该作品的评审？"
        description={
          pendingSubmit
            ? `「${pendingSubmit.submission.title}」将记为 ${pendingSubmit.draft.score} 分 / ${STATUS_LABELS[pendingSubmit.draft.status] ?? pendingSubmit.draft.status}。${
                pendingSubmit.draft.status === 'winner' ? '获奖会立即签发黑客松证书。' : ''
              }`
            : ''
        }
        variant={pendingSubmit?.draft.status === 'winner' ? 'warning' : 'info'}
        confirmText="确认提交"
      />
    </AdminPanel>
  );
}
