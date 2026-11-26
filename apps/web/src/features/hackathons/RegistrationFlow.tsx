import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import type { HackathonFormField, HackathonWithDetails } from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useAuthStore } from '../../stores/authStore';
import { Drawer } from '../../components/ui/Drawer';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { AttachmentUpload } from './AttachmentUpload';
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
}

export function RegistrationFlow({ hackathon, open, onOpenChange, onOpenParticipation }: RegistrationFlowProps) {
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
  // 深链报名: /hackathons/:id?register=1 —— 已登录直接弹表单; 未登录先登录/注册,
  // loginHref 里的 from 保留 register=1, 登录回跳后这里的 effect 会接着把表单弹开。
  const loginHref = `/auth/login?from=${encodeURIComponent(location.pathname + location.search)}`;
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
          <div className="rounded-2xl border border-ink-fg/20 bg-neutral-0/10 px-4 py-3 text-xs text-brand-50">正在读取报名状态…</div>
        ) : activeRegistration ? (
          <RegistrationStatus registration={activeRegistration} onOpenParticipation={onOpenParticipation} />
        ) : user ? (
          <button
            type="button"
            disabled={closed || !openForRegistration}
            onClick={() => onOpenChange(true)}
            className="inline-flex items-center justify-between gap-6 rounded-full bg-neutral-0 text-brand-900 px-6 py-3.5 font-semibold text-sm hover:bg-brand-50 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>{!openForRegistration ? '报名未开放' : closed ? '报名已截止' : registration?.status === 'cancelled' ? '重新报名' : '立即报名'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <a href={loginHref} className="inline-flex items-center justify-between gap-6 rounded-full bg-neutral-0 text-brand-900 px-6 py-3.5 font-semibold text-sm hover:bg-brand-50 transition-colors shadow-sm">
            <span>{!openForRegistration ? '报名未开放' : closed ? '报名已截止' : '登录后报名'}</span><ArrowRight className="w-4 h-4" />
          </a>
        )}

        {openForRegistration && hackathon.registrationUrl && (
          <a href={hackathon.registrationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-between rounded-full border border-ink-fg/30 px-4 py-2.5 text-xs font-medium text-brand-50 hover:bg-neutral-0/10 transition-colors">
            <span>{hackathon.registrationLabel || '访问活动外部页面'}</span><ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        )}
        {activeRegistration && activeRegistration.status !== 'cancelled' && (
          <button type="button" onClick={() => setConfirmCancel(true)} className="self-start inline-flex items-center min-h-[32px] px-2 -ml-1 text-xs font-medium text-brand-100 hover:text-ink-fg underline underline-offset-4">
            取消报名
          </button>
        )}
      </div>

      <Drawer open={open} onClose={() => onOpenChange(false)} title={`报名 · ${hackathon.title}`} width={560}>
        <RegistrationForm
          hackathonId={hackathon.id}
          fields={hackathon.registrationFields ?? []}
          onSuccess={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </Drawer>
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancelMutation.mutateAsync().then(() => undefined)}
        title="确认取消报名？"
        description="取消后需要重新提交报名；已创建的队伍和作品可能受影响。"
        confirmText="确认取消"
      />
    </>
  );
}

function RegistrationStatus({ registration, onOpenParticipation }: { registration: ParticipantRegistration; onOpenParticipation: () => void }) {
  const approved = isApproved(registration);
  const review = registration.reviewStatus;
  const label = review ? REVIEW_LABELS[review] : '报名成功';
  return (
    <div className="rounded-2xl border border-ink-fg/25 bg-neutral-0/10 backdrop-blur-sm p-4">
      <div className="flex items-center gap-2 font-semibold text-sm text-ink-fg">
        <CheckCircle2 className="w-4 h-4" /> 报名状态 · {label}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-brand-50">
        {approved ? '你已获得参赛资格，可以组队并提交作品。' : review === 'rejected' ? '本次报名未通过审核。' : review === 'waitlisted' ? '你目前在候补名单中，请留意审核通知。' : '报名已提交，审核结果将在这里更新。'}
      </p>
      {registration.reviewNote && <p className="mt-3 border-l-2 border-ink-fg/40 pl-3 text-xs text-brand-50">审核备注：{registration.reviewNote}</p>}
      {approved && (
        <button type="button" onClick={onOpenParticipation} className="mt-4 inline-flex w-full items-center justify-between rounded-full bg-neutral-0 text-brand-900 px-5 py-2.5 text-xs font-semibold hover:bg-brand-50 transition-colors shadow-sm">
          进入参赛中心 <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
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
  enableDraft = false,
  onAskAiAssist,
}: {
  hackathonId: string;
  fields: HackathonFormField[];
  onSuccess: () => void;
  onCancel?: () => void;
  variant?: 'default' | 'canvas';
  initialPrefill?: RegistrationAnswers;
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
    mutationFn: (payload: RegistrationAnswers) => participantApi.register(hackathonId, payload),
    successMessage: '报名已提交',
    invalidateKeys: [
      ['hackathon-registration', hackathonId],
      ['hackathon', hackathonId],
      ['home', 'hackathons'],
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

  return (
    // noValidate: 关闭浏览器原生校验提示(英文气泡), 统一走下方中文行内错误 + aria-invalid
    <form onSubmit={submit} noValidate className={isCanvas ? 'space-y-4' : 'p-5 space-y-5'}>
      {/* 实时必填进度条 + 草稿/预填状态提示 */}
      {fields.length > 0 && (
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
                className="h-full rounded-full bg-brand-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {fields.length === 0 && <p className="rounded-xl border border-neutral-200 bg-neutral-50 dark:bg-neutral-100 p-4 text-sm text-neutral-700">组织者未设置附加问题，确认提交即可完成报名。</p>}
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
          提交报名
        </Button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="w-full py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 dark:hover:text-neutral-50 transition-colors">
            取消
          </button>
        )}
      </div>
    </form>
  );
}

const inputClass = 'w-full rounded-xl border border-neutral-300 bg-neutral-0 dark:bg-neutral-100 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500';

function RegistrationField({ hackathonId, field, value, error, variant = 'default', onAskAiAssist, onChange }: {
  hackathonId: string;
  field: HackathonFormField;
  value: RegistrationAnswer | undefined;
  error?: string;
  variant?: 'default' | 'canvas';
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
          {selected.length > 0 && <span className="ml-2 font-mono text-[11px] font-normal text-brand-900">已选 {selected.length} 项</span>}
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
                    : 'border-neutral-200 bg-neutral-0 dark:bg-neutral-100 text-neutral-700 hover:border-brand-300',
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
                {isChecked && <Check className="w-3.5 h-3.5 text-brand-700 shrink-0" />}
              </label>
            );
          })}
        </div>
        {error && <p id={describedBy} role="alert" className="mt-1 text-xs text-danger-700">{error}</p>}
      </fieldset>
    );
  }

  // 在工作区画布中：选项不超过 6 个的单选题渲染为一触即选胶囊，免去系统下拉菜单
  if (variant === 'canvas' && field.type === 'select' && field.options && field.options.length > 0 && field.options.length <= 6) {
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
                    ? 'border-brand-500 bg-brand-900 text-ink-fg font-semibold shadow-sm dark:bg-brand-700 dark:text-neutral-950'
                    : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-brand-300 hover:text-brand-700',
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
            <div className="mt-1 flex justify-end text-[11px] font-mono text-neutral-400">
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
