import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Download, UserCheck } from 'lucide-react';
import type { HackathonWithDetails, UploadedFileMeta } from '@secondplanet/shared-types';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../lib/apiError';
import { TeamSection } from './TeamSection';
import { SubmissionSection } from './SubmissionSection';
import { isActiveRegistration, isApproved, participantApi, REVIEW_LABELS, type ParticipantRegistration } from './participantApi';

export function ParticipantHub({ hackathon, onRegister }: { hackathon: HackathonWithDetails; onRegister: () => void }) {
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
      <EmptyParticipant title="登录后管理参赛事项" description="报名审核、组队和作品提交都会集中在这里。">
        <Link to={`/auth/login?from=${encodeURIComponent(location.pathname + location.search)}`} className="inline-flex items-center gap-2 bg-neutral-900 px-5 py-3 text-xs font-bold text-neutral-0">登录并返回 <ArrowRight className="w-4 h-4" /></Link>
      </EmptyParticipant>
    );
  }

  if (!internal) {
    return <EmptyParticipant title="本活动使用外部报名" description="请通过活动页面提供的外部链接完成登记；站内无需组队或提交作品。" />;
  }

  if (isLoading) return <p className="py-16 text-center text-sm text-neutral-600 dark:text-neutral-400">加载参赛信息…</p>;

  if (!active) {
    const deadlinePassed = !!hackathon.registerDeadline && new Date(hackathon.registerDeadline).getTime() < Date.now();
    // 与 RegistrationFlow / 后端 register() 对齐: 评审中/已结束/已取消一律关闭报名入口
    const statusClosed = hackathon.status === 'judging' || hackathon.status === 'finished' || hackathon.status === 'cancelled';
    const closed = deadlinePassed || statusClosed;
    const closedTitle = statusClosed
      ? hackathon.status === 'judging' ? '评审中，报名已关闭' : hackathon.status === 'finished' ? '活动已结束' : '活动已取消'
      : '报名已截止';
    return (
      <EmptyParticipant title={closed ? closedTitle : '先完成报名，再开始构建'} description="提交报名后，可在这里查看审核结果。审核通过即可组队和提交作品。">
        {!closed && <Button onClick={onRegister}>填写报名信息 <ArrowRight className="w-4 h-4" /></Button>}
      </EmptyParticipant>
    );
  }

  return (
    <div className="space-y-6">
      <RegistrationSummary registration={active} onDownload={download} />
      {isApproved(active) && (
        <>
          <TeamSection hackathonId={hackathon.id} maxTeamSize={hackathon.maxTeamSize} />
          <SubmissionSection hackathonId={hackathon.id} deadline={hackathon.submissionDeadline || hackathon.endDate} />
        </>
      )}
    </div>
  );
}

function RegistrationSummary({ registration, onDownload }: { registration: ParticipantRegistration; onDownload: (fieldId: string) => void }) {
  const review = registration.reviewStatus;
  const fields = registration.formSnapshot ?? [];
  return (
    <section className="border-2 border-neutral-900 bg-neutral-0 dark:bg-neutral-900" aria-labelledby="registration-summary-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-900 dark:border-neutral-700 p-5">
        <div className="flex items-center gap-3">
          <UserCheck className="w-5 h-5" />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-600 dark:text-neutral-400">/ Registration</div>
            <h2 id="registration-summary-title" className="font-bold">我的报名</h2>
          </div>
        </div>
        <span className="bg-neutral-900 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-neutral-0">{review ? REVIEW_LABELS[review] : '报名成功'}</span>
      </div>
      <div className="p-5">
        {registration.reviewNote && <p className="mb-4 border-l-2 border-neutral-900 bg-neutral-100 dark:bg-neutral-900 p-3 text-sm">审核备注：{registration.reviewNote}</p>}
        {!!fields.length && (
          <dl className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const answer = registration.answers?.[field.id];
              if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
              const file = !Array.isArray(answer) && typeof answer !== 'string' ? answer as UploadedFileMeta : null;
              return (
                <div key={field.id}>
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-neutral-600 dark:text-neutral-400">{field.label}</dt>
                  <dd className="mt-1 text-sm whitespace-pre-line">
                    {file ? (
                      <button type="button" onClick={() => onDownload(field.id)} className="inline-flex items-center gap-2 font-bold underline underline-offset-2"><Download className="w-3.5 h-3.5" />{file.name}</button>
                    ) : Array.isArray(answer) ? answer.join('、') : typeof answer === 'string' ? answer : ''}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </section>
  );
}

function EmptyParticipant({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="border-2 border-dashed border-neutral-400 bg-neutral-0 dark:bg-neutral-900 px-6 py-16 text-center">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">{description}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
