import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Download, Lock, UserCheck } from 'lucide-react';
import type { HackathonWithDetails, UploadedFileMeta } from '@secondplanet/shared-types';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../lib/apiError';
import { cn } from '../../lib/cn';
import { TeamSection } from './TeamSection';
import { SubmissionSection } from './SubmissionSection';
import { isActiveRegistration, isApproved, participantApi, REVIEW_LABELS, type ParticipantRegistration } from './participantApi';

export function ParticipantHub({
  hackathon,
  onRegister,
  embeddedInCanvas = false,
  activeCanvasTab,
  onSelectCanvasTab,
  onRequireAuth,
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
  const [internalTab, setInternalTab] = useState<'overview' | 'team' | 'submission'>('overview');
  const canvasSection = activeCanvasTab ?? internalTab;
  const setCanvasSection = onSelectCanvasTab ?? setInternalTab;
  const controlledExternally = activeCanvasTab !== undefined;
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
        {onRequireAuth ? (
          <Button onClick={() => onRequireAuth('登录后管理你的黑客松报名、组队与作品提交')}>
            登录并返回 <ArrowRight className="w-4 h-4" />
          </Button>
        ) : (
          <Link to={`/auth/login?from=${encodeURIComponent(location.pathname + location.search)}`} className="inline-flex items-center gap-2 rounded-full bg-brand-900 px-6 py-3 text-xs font-semibold text-ink-fg hover:bg-brand-700 dark:bg-brand-700 dark:text-neutral-950 dark:hover:bg-brand-500 transition-colors shadow-sm">登录并返回 <ArrowRight className="w-4 h-4" /></Link>
        )}
      </EmptyParticipant>
    );
  }

  if (!internal) {
    return <EmptyParticipant title="本活动使用外部报名" description="请通过活动页面提供的外部链接完成登记；站内无需组队或提交作品。" />;
  }

  if (isLoading) return <p className="py-16 text-center text-sm text-neutral-600">加载参赛信息…</p>;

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

  const approved = isApproved(active);

  if (embeddedInCanvas) {
    return (
      <div className="space-y-4">
        {!controlledExternally && (
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-neutral-100 p-1 text-xs">
            {[
              { key: 'overview' as const, label: '1. 报名凭证', locked: false },
              { key: 'team' as const, label: '2. 组队协作', locked: !approved },
              { key: 'submission' as const, label: '3. 作品提交', locked: !approved },
            ].map((tab) => {
              const selected = canvasSection === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setCanvasSection(tab.key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors',
                    selected
                      ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm'
                      : 'text-neutral-600 hover:text-neutral-900',
                  )}
                >
                  {tab.locked && <Lock className="w-3 h-3 text-neutral-400" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {canvasSection === 'overview' && (
          <div className="space-y-4">
            <RegistrationSummary registration={active} onDownload={download} flat />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 border border-neutral-200/70 px-3.5 py-2.5 text-xs">
              {approved ? (
                <>
                  <span className="text-neutral-700">已获参赛资格，可直接创建或加入队伍并提交作品。</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setCanvasSection('team')}
                      className="font-semibold text-brand-900 hover:underline"
                    >
                      去组队 ›
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasSection('submission')}
                      className="font-semibold text-brand-900 hover:underline"
                    >
                      去提交作品 ›
                    </button>
                  </div>
                </>
              ) : (
                <span className="text-neutral-600">
                  {active.reviewStatus === 'rejected'
                    ? '当前报名未通过审核，如有疑问请联系主办方。'
                    : '报名已提交，审核通过后「组队协作」与「作品提交」将自动解锁。'}
                </span>
              )}
            </div>
          </div>
        )}

        {canvasSection === 'team' && (
          approved ? (
            <TeamSection hackathonId={hackathon.id} maxTeamSize={hackathon.maxTeamSize} embeddedInCanvas />
          ) : (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-xs text-neutral-600 space-y-2">
              <div className="font-semibold text-neutral-800">报名审核通过后即可创建或加入队伍</div>
              <p>当前报名状态：{active.reviewStatus ? REVIEW_LABELS[active.reviewStatus] : '审核中'}</p>
            </div>
          )
        )}

        {canvasSection === 'submission' && (
          approved ? (
            <SubmissionSection
              hackathonId={hackathon.id}
              deadline={hackathon.submissionDeadline || hackathon.endDate}
              embeddedInCanvas
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-xs text-neutral-600 space-y-2">
              <div className="font-semibold text-neutral-800">报名审核通过后可在线提交作品草稿与演示地址</div>
              <p>截止时间前支持随时修改保存，并在正式截止前点击提交。</p>
            </div>
          )
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <RegistrationSummary registration={active} onDownload={download} />
      {approved && (
        <>
          <TeamSection hackathonId={hackathon.id} maxTeamSize={hackathon.maxTeamSize} />
          <SubmissionSection hackathonId={hackathon.id} deadline={hackathon.submissionDeadline || hackathon.endDate} />
        </>
      )}
    </div>
  );
}

function RegistrationSummary({ registration, onDownload, flat = false }: { registration: ParticipantRegistration; onDownload: (fieldId: string) => void; flat?: boolean }) {
  const review = registration.reviewStatus;
  const fields = registration.formSnapshot ?? [];

  if (flat) {
    return (
      <div className="space-y-3.5" aria-labelledby="registration-summary-title">
        <h3 id="registration-summary-title" className="sr-only">我的报名</h3>
        {registration.reviewNote && (
          <p className="rounded-r-xl border-l-2 border-brand-500 bg-brand-50/70 px-3.5 py-2.5 text-xs text-neutral-800">
            审核备注：{registration.reviewNote}
          </p>
        )}
        {!!fields.length && (
          <dl className="grid gap-2.5 sm:grid-cols-2">
            {fields.map((field) => {
              const answer = registration.answers?.[field.id];
              if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
              const file = !Array.isArray(answer) && typeof answer !== 'string' ? answer as UploadedFileMeta : null;
              return (
                <div key={field.id} className="rounded-xl bg-neutral-50/90 border border-neutral-200/60 px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium text-neutral-500">{field.label}</dt>
                  <dd className="mt-0.5 text-sm font-medium text-neutral-900 whitespace-pre-line">
                    {file ? (
                      <button type="button" onClick={() => onDownload(field.id)} className="inline-flex items-center gap-1.5 font-semibold text-brand-900 underline underline-offset-2"><Download className="w-3.5 h-3.5" />{file.name}</button>
                    ) : Array.isArray(answer) ? answer.join('、') : typeof answer === 'string' ? answer : ''}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-neutral-0 dark:bg-neutral-100 shadow-sm overflow-hidden" aria-labelledby="registration-summary-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-700 bg-brand-50/60 px-6 py-4">
        <div className="flex items-center gap-3">
          <UserCheck className="w-5 h-5 text-brand-700" />
          <div>
            <div className="text-[11px] font-mono text-brand-900">Registration</div>
            <h2 id="registration-summary-title" className="font-semibold text-neutral-900">我的报名</h2>
          </div>
        </div>
        <span className="rounded-full bg-brand-900 px-3.5 py-1 text-xs font-semibold text-ink-fg dark:bg-brand-700 dark:text-neutral-950">{review ? REVIEW_LABELS[review] : '报名成功'}</span>
      </div>
      <div className="p-6">
        {registration.reviewNote && <p className="mb-4 rounded-r-xl border-l-2 border-brand-500 bg-brand-50/70 p-3 text-sm text-neutral-800">审核备注：{registration.reviewNote}</p>}
        {!!fields.length && (
          <dl className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const answer = registration.answers?.[field.id];
              if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
              const file = !Array.isArray(answer) && typeof answer !== 'string' ? answer as UploadedFileMeta : null;
              return (
                <div key={field.id} className="rounded-xl bg-neutral-50 border border-neutral-200/70 p-3.5">
                  <dt className="text-xs font-medium text-neutral-500">{field.label}</dt>
                  <dd className="mt-1 text-sm font-medium text-neutral-900 whitespace-pre-line">
                    {file ? (
                      <button type="button" onClick={() => onDownload(field.id)} className="inline-flex items-center gap-2 font-semibold text-brand-900 underline underline-offset-2"><Download className="w-3.5 h-3.5" />{file.name}</button>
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
    <div className="rounded-3xl border border-dashed border-neutral-300 bg-neutral-0 dark:bg-neutral-100 px-6 py-16 text-center shadow-sm">
      <h2 className="text-2xl font-semibold tracking-tight text-neutral-900">{title}</h2>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-neutral-600">{description}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
