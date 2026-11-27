import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Download, UserCheck } from 'lucide-react';
import type { HackathonWithDetails, UploadedFileMeta } from '@secondplanet/shared-types';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../lib/apiError';
import { SubmissionSection } from './SubmissionSection';
import {
  isActiveRegistration,
  isApproved,
  participantApi,
  REVIEW_LABELS,
  type ParticipantRegistration,
} from './participantApi';

export function ParticipantHub({
  hackathon,
  onRegister,
}: {
  hackathon: HackathonWithDetails;
  onRegister: () => void;
  embeddedInCanvas?: boolean;
  activeCanvasTab?: 'overview' | 'team' | 'submission';
  onSelectCanvasTab?: (tab: 'overview' | 'team' | 'submission') => void;
  onRequireAuth?: (reason: string) => void;
}) {
  const user = useAuthStore((state) => state.user);
  const { showToast } = useToast();
  const internal = hackathon.registrationMode === 'internal';
  const { data: registration, isLoading } = useQuery({
    queryKey: ['hackathon-registration', hackathon.id],
    queryFn: () => participantApi.getMyRegistration(hackathon.id),
    enabled: !!user && internal && !!hackathon.id,
  });
  const active = isActiveRegistration(registration) ? registration : null;

  const download = async (fieldId: string) => {
    if (!active) return;
    try {
      const { downloadUrl } = await participantApi.getRegistrationAttachmentUrl(hackathon.id, active.id, fieldId);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
    } catch (error) {
      showToast(extractErrorMessage(error), 'error');
    }
  };

  const location = useLocation();
  if (!user) {
    return (
      <EmptyParticipant title="登录后管理参赛事项" description="报名状态和作品提交都会集中在这里。">
        <Link
          to={`/auth/login?from=${encodeURIComponent(location.pathname + location.search)}`}
          className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-6 py-3 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 transition-colors shadow-sm"
        >
          登录并返回 <ArrowRight className="w-4 h-4" />
        </Link>
      </EmptyParticipant>
    );
  }

  if (!internal) {
    return <EmptyParticipant title="本活动使用外部报名" description="请通过活动页面提供的外部链接完成登记；站内无需提交作品。" />;
  }

  if (isLoading) return <p className="py-10 text-center text-sm text-neutral-600">加载参赛信息…</p>;

  if (!active) {
    const deadlinePassed = !!hackathon.registerDeadline && new Date(hackathon.registerDeadline).getTime() < Date.now();
    const statusClosed = hackathon.status === 'judging' || hackathon.status === 'finished' || hackathon.status === 'cancelled';
    const closed = deadlinePassed || statusClosed;
    const closedTitle = statusClosed
      ? hackathon.status === 'judging' ? '评审中，报名已关闭' : hackathon.status === 'finished' ? '活动已结束' : '活动已取消'
      : '报名已截止';
    return (
      <EmptyParticipant title={closed ? closedTitle : '先拿票报名，再提交作品'} description="提交报名后，审核通过即可直接在这里提交作品。">
        {!closed && (
          <Button onClick={onRegister}>
            填写报名信息 <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </EmptyParticipant>
    );
  }

  const approved = isApproved(active);

  return (
    <div className="space-y-6">
      <RegistrationSummary registration={active} onDownload={download} />
      {approved && (
        <SubmissionSection
          hackathonId={hackathon.id}
          deadline={hackathon.submissionDeadline || hackathon.endDate}
        />
      )}
    </div>
  );
}

function RegistrationSummary({
  registration,
  onDownload,
}: {
  registration: ParticipantRegistration;
  onDownload: (fieldId: string) => void;
}) {
  const review = registration.reviewStatus;
  const fields = registration.formSnapshot ?? [];

  return (
    <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm" aria-labelledby="registration-summary-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <UserCheck className="w-4 h-4 text-brand-700" />
          <h2 id="registration-summary-title" className="text-base font-semibold text-neutral-900">
            我的报名信息
          </h2>
        </div>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          {review ? REVIEW_LABELS[review] : '已拿到入场票'}
        </span>
      </div>

      {registration.reviewNote && (
        <p className="mt-3 rounded-r-xl border-l-2 border-brand-500 bg-brand-50/70 p-3 text-sm text-neutral-800">
          审核备注：{registration.reviewNote}
        </p>
      )}

      {!!fields.length && (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {fields.map((field) => {
            const answer = registration.answers?.[field.id];
            if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
            const file = !Array.isArray(answer) && typeof answer !== 'string' ? (answer as UploadedFileMeta) : null;
            return (
              <div key={field.id} className="rounded-xl bg-neutral-50 border border-neutral-200/60 p-3">
                <dt className="text-xs font-medium text-neutral-500">{field.label}</dt>
                <dd className="mt-1 text-sm font-medium text-neutral-900 whitespace-pre-line">
                  {file ? (
                    <button
                      type="button"
                      onClick={() => onDownload(field.id)}
                      className="inline-flex items-center gap-1.5 font-semibold text-brand-700 underline underline-offset-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {file.name}
                    </button>
                  ) : Array.isArray(answer) ? (
                    answer.join('、')
                  ) : typeof answer === 'string' ? (
                    answer
                  ) : (
                    ''
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

function EmptyParticipant({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 px-6 py-12 text-center">
      <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-neutral-600">{description}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
