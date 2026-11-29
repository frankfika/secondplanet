import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, Copy, Image as ImageIcon, Loader2, RotateCcw, Sparkles, UserPlus } from 'lucide-react';
import type { HackathonFormField, HackathonWithDetails } from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useAuthStore } from '../../stores/authStore';
import { Drawer } from '../../components/ui/Drawer';
import { useToast } from '../../components/auth/Toast';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { AttachmentUpload } from './AttachmentUpload';
import { useMyHackathonInviteLink } from './useMyHackathonInviteLink';
import { cn } from '../../lib/cn';
import {
  isActiveRegistration,
  isApproved,
  participantApi,
  REVIEW_LABELS,
  type ParticipantRegistration,
  type RegistrationAnswer,
  type RegistrationAnswers,
} from './participantApi';

interface RegistrationFlowProps {
  hackathon: HackathonWithDetails;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenParticipation: () => void;
  inviteToken?: string;
  /** 打开「专属邀请海报」入口(复用详情页已挂载的邀请抽屉) */
  onOpenShareCode: () => void;
}

export function RegistrationFlow({
  hackathon,
  open,
  onOpenChange,
  onOpenParticipation,
  inviteToken,
  onOpenShareCode,
}: RegistrationFlowProps) {
  const user = useAuthStore((state) => state.user);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { data: registration, isLoading } = useQuery({
    queryKey: ['hackathon-registration', hackathon.id],
    queryFn: () => participantApi.getMyRegistration(hackathon.id),
    enabled: !!user && !!hackathon.id,
  });
  const cancelMutation = useApiMutation({
    mutationFn: () => hackathonsApi.cancelRegistration(hackathon.id),
    successMessage: '已取消报名',
    invalidateKeys: [
      ['hackathon-registration', hackathon.id],
      ['hackathon', hackathon.id],
    ],
  });

  const activeRegistration = isActiveRegistration(registration) ? registration : null;
  const closed = !!hackathon.registerDeadline && new Date(hackathon.registerDeadline).getTime() < Date.now();
  // 已取消/已结束/评审中的活动不再开放任何报名入口(避免外部 CTA 把用户带去失效页面)
  const openForRegistration = hackathon.status !== 'cancelled' && hackathon.status !== 'finished' && hackathon.status !== 'judging';
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const initialPrefill = useMemo(() => {
    if (!user?.name) return undefined;
    const prefill: RegistrationAnswers = {};
    (hackathon.registrationFields ?? []).forEach((f) => {
      if (/nickname|name|姓名|昵称|称呼/i.test(`${f.id} ${f.label}`)) {
        prefill[f.id] = user.name;
      }
    });
    return Object.keys(prefill).length ? prefill : undefined;
  }, [hackathon.registrationFields, user?.name]);
  // 深链报名: /hackathons/:id?register=1 —— 已登录直接弹表单; 未登录先登录/注册,
  // loginHref 里的 from 强制带上 register=1, 登录回跳后这里的 effect 会自动把表单弹开。
  const registerSearch = useMemo(() => {
    const params = new URLSearchParams(location.search);
    if (!closed && openForRegistration) params.set('register', '1');
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [closed, location.search, openForRegistration]);
  const loginHref = `/auth/login?from=${encodeURIComponent(location.pathname + registerSearch)}`;
  useEffect(() => {
    const wantRegister = new URLSearchParams(location.search).get('register') === '1';
    if (!wantRegister || !user || isLoading) return;
    const next = new URLSearchParams(location.search);
    next.delete('register');
    setSearchParams(next, { replace: true });
    if (!activeRegistration && !closed && openForRegistration) onOpenChange(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, user, isLoading]);

  return (
    <>
      <div className="flex flex-col gap-3">
        {isLoading ? (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600">正在读取报名状态…</div>
        ) : activeRegistration ? (
          <RegistrationStatus
            hackathon={hackathon}
            registration={activeRegistration}
            onOpenParticipation={onOpenParticipation}
            onOpenShareCode={onOpenShareCode}
            onCancelRegistration={activeRegistration.status !== 'cancelled' ? () => setConfirmCancel(true) : undefined}
          />
        ) : user ? (
          <button
            type="button"
            disabled={closed || !openForRegistration}
            onClick={() => onOpenChange(true)}
            className="inline-flex w-full md:w-auto md:min-w-[200px] h-11 items-center justify-center gap-2 rounded-full bg-neutral-900 text-neutral-0 px-6 font-semibold text-sm hover:bg-neutral-800 transition-colors disabled:bg-neutral-100 disabled:text-neutral-500 disabled:cursor-not-allowed"
          >
            <span>{!openForRegistration ? '报名未开放' : closed ? '报名已截止' : registration?.status === 'cancelled' ? '重新报名' : '立即报名'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : closed || !openForRegistration ? (
          <button
            type="button"
            disabled
            className="inline-flex w-full md:w-auto md:min-w-[200px] h-11 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 px-6 font-semibold text-sm cursor-not-allowed"
          >
            <span>{!openForRegistration ? '报名未开放' : '报名已截止'}</span>
          </button>
        ) : (
          <Link to={loginHref} className="inline-flex w-full md:w-auto md:min-w-[200px] h-11 items-center justify-center gap-2 rounded-full bg-neutral-900 text-neutral-0 px-6 font-semibold text-sm hover:bg-neutral-800 transition-colors">
            <span>立即报名</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}

        {openForRegistration && hackathon.registrationUrl && (
          <a href={hackathon.registrationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors">
            <span>{hackathon.registrationLabel || '访问活动外部页面'}</span><ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      <Drawer open={open} onClose={() => onOpenChange(false)} title={`拿票报名 · ${hackathon.title}`} width={520}>
        <RegistrationForm
          hackathonId={hackathon.id}
          fields={hackathon.registrationFields ?? []}
          variant="quick"
          initialPrefill={initialPrefill}
          inviteToken={inviteToken}
          enableDraft
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </Drawer>
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancelMutation.mutateAsync().then(() => undefined)}
        title="确认取消报名？"
        description="取消后需要重新报名，已提交的作品可能受影响。"
        confirmText="确认取消"
      />
    </>
  );
}

function RegistrationStatus({
  hackathon,
  registration,
  onOpenParticipation,
  onOpenShareCode,
  onCancelRegistration,
}: {
  hackathon: HackathonWithDetails;
  registration: ParticipantRegistration;
  onOpenParticipation: () => void;
  onOpenShareCode: () => void;
  onCancelRegistration?: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const approved = isApproved(registration);
  const review = registration.reviewStatus;
  const label = review ? REVIEW_LABELS[review] : '报名成功';
  const entries = useMemo(() => {
    const fields = registration.formSnapshot ?? [];
    return fields
      .map((field) => {
        const answer = registration.answers?.[field.id];
        if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
        const text = Array.isArray(answer)
          ? answer.join('、')
          : typeof answer === 'string'
            ? answer
            : typeof answer === 'number'
              ? String(answer)
              : answer.name;
        return { id: field.id, label: field.label, text };
      })
      .filter((item): item is { id: string; label: string; text: string } => !!item);
  }, [registration.answers, registration.formSnapshot]);

  return (
    <div className="rounded-2xl bg-brand-50/80 border border-brand-100 px-4 py-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-sm text-neutral-900">
          <CheckCircle2 className="w-4 h-4 text-brand-900 shrink-0" />
          <span>{approved ? '已拿到入场票' : `已报名 · ${label}`}</span>
        </div>

        {(entries.length > 0 || onCancelRegistration) && (
          <div className="flex items-center gap-3 text-xs">
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                aria-expanded={showDetails}
                className="font-medium text-neutral-600 hover:text-neutral-900 transition-colors"
              >
                {showDetails ? '收起' : '详情'}
              </button>
            )}
            {onCancelRegistration && (
              <button
                type="button"
                onClick={onCancelRegistration}
                className="text-neutral-500 dark:text-neutral-600 hover:text-neutral-900 underline underline-offset-4 transition-colors"
              >
                取消
              </button>
            )}
          </div>
        )}
      </div>

      {registration.reviewNote && (
        <p className="border-l-2 border-brand-300 pl-3 text-xs text-neutral-700">
          审核备注：{registration.reviewNote}
        </p>
      )}

      {approved && (
        <button
          type="button"
          onClick={onOpenParticipation}
          className="inline-flex w-full h-10 items-center justify-center gap-2 rounded-full bg-neutral-900 text-neutral-0 px-4 text-sm font-semibold hover:bg-neutral-800 transition-colors"
        >
          去提交作品 <ArrowRight className="w-4 h-4" />
        </button>
      )}

      {showDetails && entries.length > 0 && (
        <dl className="pt-2.5 border-t border-brand-100 space-y-2 text-xs">
          {entries.map((entry) => (
            <div key={entry.id} className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4">
              <dt className="text-neutral-500 shrink-0">{entry.label}</dt>
              <dd className="font-medium text-neutral-900 sm:text-right break-words whitespace-pre-line">{entry.text}</dd>
            </div>
          ))}
        </dl>
      )}

      {hackathon.allowInvitations && hackathon.status !== 'cancelled' && (
        <InviteFriendsBlock hackathon={hackathon} onOpenShareCode={onOpenShareCode} />
      )}
    </div>
  );
}

/**
 * 报名成功后的「邀请好友」区块
 * —— 专属分享链接(含本人 invite token) + 复制 + 二维码海报入口, 链接缺失时自动创建。
 */
function InviteFriendsBlock({
  hackathon,
  onOpenShareCode,
}: {
  hackathon: HackathonWithDetails;
  onOpenShareCode: () => void;
}) {
  const { showToast } = useToast();
  const user = useAuthStore((state) => state.user);
  const [copied, setCopied] = useState(false);

  const {
    linkInvite,
    shareUrl,
    isLoading,
    isError,
    isEnsuring,
    isCreateError,
    ensureLink,
    retry,
  } = useMyHackathonInviteLink({
    hackathonId: hackathon.id,
    enabled: !!user && !!hackathon.id && !!hackathon.allowInvitations && hackathon.status !== 'cancelled',
  });

  const rewardPoints = hackathon.inviteRewardPoints ?? 0;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('邀请链接已复制', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('请手动全选复制链接', 'error');
    }
  }

  return (
    <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 px-3.5 py-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
          <UserPlus className="w-4 h-4 text-brand-900 shrink-0" />
          <span>邀请好友</span>
        </div>
        {hackathon.inviteRewardEnabled && rewardPoints > 0 && (
          <span className="inline-flex items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-900">
            好友报名成功 +{rewardPoints} 积分
          </span>
        )}
      </div>
      <p className="text-xs text-neutral-600 leading-relaxed">
        把下方专属链接或海报分享给好友，好友报名成功后会自动关联到你。
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs text-neutral-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>正在生成专属邀请链接…</span>
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-500/30 bg-danger-100/70 px-3 py-2 text-xs text-danger-700">
          <span>邀请链接加载失败，请稍后重试。</span>
          <button
            type="button"
            onClick={retry}
            className="shrink-0 font-semibold underline underline-offset-2 hover:text-neutral-900"
          >
            重试
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="专属邀请链接"
              value={isEnsuring && !linkInvite ? '正在生成邀请链接…' : shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 h-10 rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-xs font-mono text-neutral-700 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
            <button
              type="button"
              onClick={handleCopy}
              disabled={!linkInvite}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-neutral-900 text-neutral-0 px-4 text-xs font-semibold hover:bg-neutral-800 transition-colors disabled:bg-neutral-100 disabled:text-neutral-500 disabled:cursor-not-allowed"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>复制</span>
                </>
              )}
            </button>
          </div>

          {isCreateError && !linkInvite && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-500/30 bg-danger-100/70 px-3 py-2 text-xs text-danger-700">
              <span>专属邀请链接生成失败，请稍后重试。</span>
              <button
                type="button"
                onClick={ensureLink}
                className="shrink-0 font-semibold underline underline-offset-2 hover:text-neutral-900"
              >
                重试生成
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenShareCode}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-brand-300 bg-brand-50/80 px-3.5 text-xs font-semibold text-brand-900 hover:bg-brand-100/70 transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>二维码海报</span>
            </button>
            <span className="text-[11px] text-neutral-500">生成专属海报，可下载或分享到社交平台</span>
          </div>
        </>
      )}
    </section>
  );
}

const DRAFT_PREFIX = 'sp_hackathon_reg_draft_';

function isAnswerEmpty(value: RegistrationAnswer | undefined): boolean {
  return (
    value == null ||
    (typeof value === 'string'
      ? !value.trim()
      : typeof value === 'number'
        ? false
        : Array.isArray(value)
          ? value.length === 0
          : !value.key)
  );
}

function readDraftAnswers(key: string): RegistrationAnswers | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as RegistrationAnswers)
      : null;
  } catch {
    return null;
  }
}

export function RegistrationForm({
  hackathonId,
  fields,
  onSuccess,
  onCancel,
  variant = 'default',
  initialPrefill,
  inviteToken,
  enableDraft = false,
  onAskAiAssist,
}: {
  hackathonId: string;
  fields: HackathonFormField[];
  onSuccess: () => void;
  onCancel?: () => void;
  variant?: 'default' | 'canvas' | 'quick';
  initialPrefill?: RegistrationAnswers;
  inviteToken?: string;
  enableDraft?: boolean;
  onAskAiAssist?: (fieldLabel: string) => void;
}) {
  const draftKey = `${DRAFT_PREFIX}${hackathonId}`;
  const [{ initialAnswers, restoredFromDraft, prefilledAny }] = useState(() => {
    const saved = enableDraft ? readDraftAnswers(draftKey) : null;
    const base: RegistrationAnswers = {};
    let didPrefill = false;
    if (initialPrefill) {
      fields.forEach((f) => {
        const pre = initialPrefill[f.id];
        if (!isAnswerEmpty(pre) && (!saved || isAnswerEmpty(saved[f.id]))) {
          base[f.id] = pre;
          didPrefill = true;
        }
      });
    }
    const merged: RegistrationAnswers = saved ? { ...base, ...saved } : base;
    const hasDraft = !!saved && Object.values(saved).some((v) => !isAnswerEmpty(v));
    return { initialAnswers: merged, restoredFromDraft: hasDraft, prefilledAny: didPrefill };
  });

  const [answers, setAnswers] = useState<RegistrationAnswers>(initialAnswers);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showDraftNote, setShowDraftNote] = useState(restoredFromDraft);

  useEffect(() => {
    if (!enableDraft) return;
    try {
      const hasAny = Object.values(answers).some((v) => !isAnswerEmpty(v));
      if (hasAny) localStorage.setItem(draftKey, JSON.stringify(answers));
      else localStorage.removeItem(draftKey);
    } catch {
      // ignore storage errors
    }
  }, [answers, draftKey, enableDraft]);

  const mutation = useApiMutation({
    mutationFn: (payload: RegistrationAnswers) =>
      participantApi.register(hackathonId, payload, inviteToken),
    successMessage: '报名已提交',
    invalidateKeys: [
      ['hackathon-registration', hackathonId],
      ['hackathon', hackathonId],
      ['home', 'hackathons'],
      ['profile', 'hackathon-invitations'],
      ['hackathon-invite-preview'],
    ],
    onSuccess: () => {
      if (enableDraft) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      onSuccess();
    },
  });

  const requiredFields = useMemo(() => fields.filter((f) => f.required), [fields]);
  const completedRequired = useMemo(
    () => requiredFields.filter((f) => !isAnswerEmpty(answers[f.id])).length,
    [answers, requiredFields],
  );
  const progressPct =
    requiredFields.length > 0 ? Math.round((completedRequired / requiredFields.length) * 100) : 100;

  const setAnswer = (id: string, value: RegistrationAnswer) => {
    setAnswers((current) => ({ ...current, [id]: value }));
    setErrors((current) => ({ ...current, [id]: '' }));
  };

  const resetFormDraft = () => {
    setAnswers({});
    setErrors({});
    setShowDraftNote(false);
    if (enableDraft) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    fields.forEach((field) => {
      const value = answers[field.id];
      const empty = isAnswerEmpty(value);
      if (field.required && empty) nextErrors[field.id] = `请填写${field.label}`;
      if (typeof value === 'string' && field.maxLength && value.length > field.maxLength) nextErrors[field.id] = `最多输入 ${field.maxLength} 个字符`;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    mutation.mutate(answers);
  };

  const isCanvas = variant === 'canvas';
  const isQuick = variant === 'quick';
  const showProgressBar = fields.length > 0 && !isQuick;

  return (
    // noValidate: 关闭浏览器原生校验提示(英文气泡), 统一走下方中文行内错误 + aria-invalid
    <form onSubmit={submit} noValidate className={isCanvas ? 'space-y-4' : 'p-5 space-y-5'}>
      {/* 实时必填进度条 + 草稿/预填状态提示 */}
      {showProgressBar && (
        <div className="space-y-2 rounded-xl bg-neutral-50 border border-neutral-200/70 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-neutral-700">
              {requiredFields.length === 0
                ? '本报名表无强制必填项'
                : completedRequired === requiredFields.length
                  ? `已就绪（${completedRequired} / ${requiredFields.length} 项必填已完成）`
                  : `填写进度：${completedRequired} / ${requiredFields.length} 项必填`}
            </span>
            <div className="flex items-center gap-2.5 text-[11px]">
              {showDraftNote && (
                <span className="text-brand-900 font-medium">已恢复草稿</span>
              )}
              {!showDraftNote && prefilledAny && (
                <span className="text-brand-900">已按资料预填</span>
              )}
              {(showDraftNote || Object.values(answers).some((v) => !isAnswerEmpty(v))) && enableDraft && (
                <button
                  type="button"
                  onClick={resetFormDraft}
                  className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>清空重填</span>
                </button>
              )}
            </div>
          </div>
          {requiredFields.length > 0 && (
            <div className="h-1.5 rounded-full bg-neutral-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-brand-500 transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {fields.length === 0 && <p className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">组织者未设置附加问题，确认提交即可完成报名。</p>}
      {fields.map((field) => (
        <RegistrationField
          key={field.id}
          hackathonId={hackathonId}
          field={field}
          value={answers[field.id]}
          error={errors[field.id]}
          variant={variant}
          onAskAiAssist={onAskAiAssist}
          onChange={(value) => setAnswer(field.id, value)}
        />
      ))}
      <div className="pt-1 space-y-2">
        <Button type="submit" fullWidth size="lg" isLoading={mutation.isPending}>
          {isQuick ? '确认报名' : '提交报名'}
        </Button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="w-full py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 transition-colors">
            取消
          </button>
        )}
      </div>
    </form>
  );
}

const inputClass = 'w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500';

function RegistrationField({ hackathonId, field, value, error, variant = 'default', onAskAiAssist, onChange }: {
  hackathonId: string;
  field: HackathonFormField;
  value: RegistrationAnswer | undefined;
  error?: string;
  variant?: 'default' | 'canvas' | 'quick';
  onAskAiAssist?: (fieldLabel: string) => void;
  onChange: (value: RegistrationAnswer) => void;
}) {
  const describedBy = error ? `${field.id}-error` : undefined;
  const common = {
    id: field.id,
    name: field.id,
    required: field.required,
    'aria-invalid': !!error,
    'aria-describedby': describedBy,
  };

  if (field.type === 'file') {
    const files = value && !Array.isArray(value) && typeof value !== 'string' && typeof value !== 'number' ? [value] : [];
    return (
      <AttachmentUpload
        hackathonId={hackathonId}
        scope="hackathon-application-file"
        label={field.label}
        files={files}
        required={field.required}
        error={error}
        onUploaded={(file) => onChange(file)}
        onRemove={() => onChange(null)}
      />
    );
  }

  if (field.type === 'multiselect') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset aria-describedby={describedBy}>
        <legend className="mb-2 text-xs font-semibold text-neutral-800">
          {field.label}
          {field.required && <span className="ml-1 text-danger-500" aria-hidden="true">*</span>}
          {selected.length > 0 && <span className="ml-2 text-[11px] font-normal text-brand-900">已选 {selected.length} 项</span>}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {field.options?.map((option) => {
            const isChecked = selected.includes(option);
            return (
              <label
                key={option}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm cursor-pointer transition-colors',
                  isChecked
                    ? 'border-brand-500 bg-brand-50/85 text-brand-900 font-medium'
                    : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-brand-300',
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    name={field.id}
                    value={option}
                    checked={isChecked}
                    aria-invalid={!!error}
                    onChange={() => onChange(isChecked ? selected.filter((item) => item !== option) : [...selected, option])}
                  />
                  <span className="truncate">{option}</span>
                </span>
                {isChecked && <Check className="w-3.5 h-3.5 text-brand-900 shrink-0" />}
              </label>
            );
          })}
        </div>
        {error && <p id={describedBy} role="alert" className="mt-1 text-xs text-danger-700">{error}</p>}
      </fieldset>
    );
  }

  // 在 quick / canvas 模式中：选项不超过 6 个的单选题渲染为一触即选胶囊，免去系统下拉菜单
  if ((variant === 'canvas' || variant === 'quick') && field.type === 'select' && field.options && field.options.length > 0 && field.options.length <= 6) {
    const currentVal = typeof value === 'string' ? value : '';
    return (
      <fieldset aria-describedby={describedBy}>
        <legend className="mb-2 text-xs font-semibold text-neutral-800">
          {field.label}{field.required && <span className="ml-1 text-danger-500" aria-hidden="true">*</span>}
        </legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={field.label}>
          {field.options.map((option) => {
            const active = currentVal === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={active}
                aria-invalid={!!error}
                onClick={() => onChange(option)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-colors',
                  active
                    ? 'border-brand-500 bg-brand-900 text-ink-fg font-semibold shadow-sm'
                    : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-brand-300 hover:text-brand-900',
                )}
              >
                {active && <Check className="w-3 h-3" />}
                <span>{option}</span>
              </button>
            );
          })}
        </div>
        {error && <p id={describedBy} role="alert" className="mt-1.5 text-xs text-danger-700">{error}</p>}
      </fieldset>
    );
  }

  const textVal = typeof value === 'string' ? value : '';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <label htmlFor={field.id} className="text-xs font-semibold text-neutral-800">
          {field.label}{field.required && <span className="ml-1 text-danger-500" aria-hidden="true">*</span>}
        </label>
        {field.type === 'textarea' && variant === 'canvas' && onAskAiAssist && (
          <button
            type="button"
            onClick={() => onAskAiAssist(field.label)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-900 hover:underline"
          >
            <Sparkles className="w-3 h-3" />
            <span>让小星帮我梳理思路</span>
          </button>
        )}
      </div>
      {field.type === 'textarea' ? (
        <div>
          <textarea
            {...common}
            className={`${inputClass} min-h-24 resize-y`}
            placeholder={field.placeholder}
            maxLength={field.maxLength}
            value={textVal}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.maxLength && (
            <div className="mt-1 flex justify-end text-[11px] tabular-nums text-neutral-500">
              {textVal.length} / {field.maxLength}
            </div>
          )}
        </div>
      ) : field.type === 'select' ? (
        <select {...common} className={inputClass} value={textVal} onChange={(event) => onChange(event.target.value)}>
          <option value="">{field.placeholder || '请选择'}</option>
          {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : (
        <input
          {...common}
          type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'}
          className={inputClass}
          placeholder={field.placeholder}
          maxLength={field.maxLength}
          value={typeof value === 'number' ? String(value) : textVal}
          onChange={(event) => onChange(field.type === 'number' ? (event.target.value === '' ? null : Number(event.target.value)) : event.target.value)}
        />
      )}
      {error && <p id={describedBy} role="alert" className="mt-1 text-xs text-danger-700">{error}</p>}
    </div>
  );
}
