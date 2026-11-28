import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Edit3, FileCheck2, Plus, Send } from 'lucide-react';
import type { SubmissionStatus, UploadedFileMeta } from '@secondplanet/shared-types';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { Drawer } from '../../components/ui/Drawer';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../lib/apiError';
import { AttachmentUpload } from './AttachmentUpload';
import { participantApi, type ParticipantSubmission, type SubmissionPayload } from './participantApi';

const SUBMISSION_STATUS_META: Record<SubmissionStatus, { label: string; className: string }> = {
  draft: { label: '草稿', className: 'bg-neutral-200 text-neutral-700' },
  submitted: { label: '已提交', className: 'bg-brand-100 text-brand-900' },
  under_review: { label: '评审中', className: 'bg-info-100 text-info-700' },
  shortlisted: { label: '入围', className: 'bg-success-100 text-success-700' },
  winner: { label: '获奖', className: 'bg-cert-100 text-cert-700' },
  rejected: { label: '未通过', className: 'bg-danger-100 text-danger-700' },
};

/**
 * 新建作品时的队伍归属状态。
 *
 * resolved → 归属已确定(teamId 可能有值 = 队伍作品; undefined = 个人作品)
 * pending  → 队伍列表还没回来, 归属未知
 * failed   → 队伍列表加载失败, 归属未知
 *
 * 「未知」状态下绝不能新建作品: 后端 createSubmission 只在传了 teamId 时才校验成员关系,
 * 不传就一律当成个人作品 —— 队伍作品会静默降级, 队友拿不到获奖证书。
 */
export type TeamBinding =
  | { status: 'resolved'; teamId?: string }
  | { status: 'pending' }
  | { status: 'failed' };

/**
 * 队伍归属的唯一判定点(组件与单测共用同一份实现)。
 *
 * @param hostTeamId     宿主直接指定的队伍 id —— 有值就说明归属已确定
 * @param resolvedTeamId 从队伍列表里解析到的自己的队伍 id
 * @param teamInfoPending 队伍列表查询是否还在途
 * @param teamInfoFailed  队伍列表查询是否失败
 */
export function resolveTeamBinding(input: {
  hostTeamId?: string;
  resolvedTeamId?: string;
  teamInfoPending: boolean;
  teamInfoFailed: boolean;
}): TeamBinding {
  if (input.hostTeamId) return { status: 'resolved', teamId: input.hostTeamId };
  if (input.teamInfoFailed) return { status: 'failed' };
  if (input.teamInfoPending) return { status: 'pending' };
  return { status: 'resolved', teamId: input.resolvedTeamId };
}


export function SubmissionSection({
  hackathonId,
  deadline,
  embeddedInCanvas = false,
  teamId,
}: {
  hackathonId: string;
  deadline: string | Date;
  embeddedInCanvas?: boolean;
  teamId?: string;
}) {
  const user = useAuthStore((state) => state.user);
  const [editor, setEditor] = useState<ParticipantSubmission | 'new' | null>(null);
  /**
   * 只有「队伍 id 由本组件自己解析」时才需要查队伍列表:
   * 宿主直接传 teamId 时归属已经确定, 不必查(也不会有竞态)。
   */
  const needsTeamLookup = teamId === undefined && !!user;
  const { data: teams, isError: teamsFailed, refetch: refetchTeams } = useQuery({
    queryKey: ['hackathon-teams', hackathonId],
    queryFn: () => participantApi.getTeams(hackathonId),
    enabled: needsTeamLookup,
  });
  const teamList = Array.isArray(teams) ? teams : [];
  const myTeam = user
    ? teamList.find(
        (team) =>
          team.captainId === user.id ||
          team.members?.some((member) => member.userId === user.id),
      )
    : undefined;
  /**
   * 队伍归属是否已经确定 —— 本组件竞态修复的核心判据。
   *
   * 后端 createSubmission 只在「传了 teamId」时才校验成员关系, 不传就一律当成个人作品
   * (apps/api/src/modules/hackathons/hackathons.service.ts createSubmission)。
   * 于是: 队伍列表还没返回(查询在途)或查询失败时点「新建草稿」, 作品会**静默**变成
   * 个人作品 —— 队友拿不到获奖证书, 界面上却没有任何提示。
   *
   * 所以队伍信息没拿到手之前:
   *   ① 不允许打开新建编辑器(按钮禁用 + 明确提示);
   *   ② 万一编辑器已经打开(队伍查询在途中失败等), 保存时也要拦住, 绝不发缺 teamId 的请求。
   */
  const teamInfoPending = needsTeamLookup && teams === undefined && !teamsFailed;
  const teamInfoFailed = needsTeamLookup && teams === undefined && teamsFailed;
  const teamBinding = resolveTeamBinding({
    hostTeamId: teamId,
    resolvedTeamId: myTeam?.id,
    teamInfoPending,
    teamInfoFailed,
  });
  const teamInfoUnknown = teamBinding.status !== 'resolved';

  const { data: submissions = [], isLoading } = useQuery({
    queryKey: ['hackathon-submissions', hackathonId],
    queryFn: () => participantApi.getMySubmissions(hackathonId),
  });
  const invalidateKeys = [['hackathon-submissions', hackathonId], ['hackathon', hackathonId]];
  const saveMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: SubmissionPayload }) => id
      ? participantApi.updateSubmission(hackathonId, id, payload)
      : participantApi.createSubmission(hackathonId, payload),
    successMessage: '作品草稿已保存',
    invalidateKeys,
    onSuccess: () => setEditor(null),
  });
  const submitMutation = useApiMutation({
    mutationFn: (id: string) => participantApi.updateSubmission(hackathonId, id, { status: 'submitted' }),
    successMessage: '作品已提交',
    invalidateKeys,
  });
  const { showToast } = useToast();
  const canEdit = new Date(deadline).getTime() >= Date.now();

  /**
   * 保存作品 —— teamId 的归属逻辑只在这里有一份实现。
   *
   * ① 新建作品且队伍归属尚未确定 → 直接报错拦下, 绝不发「缺 teamId」的请求
   *    (那会让后端把队伍作品当成个人作品, 队友拿不到证书);
   * ② 新建作品且归属已确定 → 带上 teamId(个人作品则确实不带, 那才是正确语义);
   * ③ 编辑已有作品 → 不改写 teamId, 作品归属早已落库。
   */
  const handleSave = (id: string | undefined, payload: SubmissionPayload) => {
    if (!id && teamBinding.status !== 'resolved') {
      showToast(
        teamBinding.status === 'failed'
          ? '队伍信息加载失败，无法确认作品归属，请重新加载后再保存'
          : '队伍信息尚未加载完成，无法确认作品归属，请稍后再保存',
        'error',
      );
      return;
    }
    // 只有归属已确定时才可能有队伍 id(个人作品则确实不带 —— 那才是正确语义)
    const teamIdForNew = teamBinding.status === 'resolved' ? teamBinding.teamId : undefined;
    saveMutation.mutate({
      id,
      payload: {
        ...payload,
        ...(id || !teamIdForNew ? {} : { teamId: teamIdForNew }),
      },
    });
  };

  const download = async (submissionId: string, index: number) => {
    try {
      const { downloadUrl } = await participantApi.getSubmissionAttachmentUrl(hackathonId, submissionId, index);
      openDownload(downloadUrl);
    } catch (error) {
      showToast(extractErrorMessage(error), 'error');
    }
  };

  return (
    <section
      className={
        embeddedInCanvas
          ? 'space-y-4'
          : 'rounded-2xl border border-neutral-200 bg-neutral-0 shadow-sm overflow-hidden'
      }
      aria-labelledby="submission-section-title"
    >
      <div
        className={
          embeddedInCanvas
            ? 'flex items-center justify-between gap-3'
            : 'flex items-center justify-between gap-4 border-b border-neutral-200 bg-brand-50/60 px-6 py-4'
        }
      >
        <div>
          <h2 id="submission-section-title" className={embeddedInCanvas ? 'text-sm font-bold text-neutral-900' : 'text-lg font-semibold tracking-tight text-neutral-900'}>我的作品</h2>
        </div>
        {canEdit && (
          <Button size="sm" disabled={teamInfoUnknown} onClick={() => setEditor('new')}>
            <Plus className="w-4 h-4" /> 新建草稿
          </Button>
        )}
      </div>
      <div className={embeddedInCanvas ? '' : 'p-6'}>
        <p className="mb-4 text-xs text-neutral-600">{canEdit ? '截止前可保存草稿、编辑并提交；附件仅你和组织者可下载。' : '提交已截止，作品现为只读状态。'}</p>
        {teamBinding.status === 'pending' && (
          <p className="mb-4 text-xs text-neutral-600">正在加载队伍信息…，加载完成后才能新建作品。</p>
        )}
        {teamBinding.status === 'failed' && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700"
          >
            <span>队伍信息加载失败，无法确认作品归属，暂不能新建作品。</span>
            <button
              type="button"
              onClick={() => refetchTeams()}
              className="font-semibold underline underline-offset-2"
            >
              重新加载队伍信息
            </button>
          </div>
        )}
        {embeddedInCanvas && editor ? (
          <div className="mb-4 rounded-2xl border border-brand-300/70 bg-neutral-50/70">
            <div className="flex items-center justify-between px-4 pt-4">
              <h3 className="text-sm font-semibold text-neutral-900">
                {editor === 'new' ? '新建作品草稿' : '编辑作品'}
              </h3>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="text-xs text-neutral-500 hover:text-neutral-800"
              >
                取消
              </button>
            </div>
            <SubmissionEditor
              key={editor === 'new' ? 'new' : editor.id}
              hackathonId={hackathonId}
              submission={editor === 'new' ? null : editor}
              saving={saveMutation.isPending}
              onSave={handleSave}
              onDownload={download}
              onCancel={() => setEditor(null)}
            />
          </div>
        ) : null}

        {isLoading ? <p className="text-sm text-neutral-600">加载作品中…</p> : submissions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 p-8 text-center">
            <FileCheck2 className="mx-auto mb-3 w-6 h-6 text-brand-900" />
            <p className="text-sm text-neutral-600">还没有作品草稿。</p>
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((submission) => {
              const statusMeta = SUBMISSION_STATUS_META[submission.status] ?? {
                label: submission.status,
                className: 'bg-neutral-200 text-neutral-700',
              };
              const isSubmissionEditable = submission.status === 'draft' || submission.status === 'submitted';
              return (
              <article key={submission.id} className="rounded-2xl border border-neutral-200 bg-neutral-50/50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className={`inline-block rounded-full px-3 py-0.5 text-xs font-semibold ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                    <h3 className="mt-3 text-xl font-semibold tracking-tight text-neutral-900">{submission.title}</h3>
                  </div>
                  {canEdit && isSubmissionEditable && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditor(submission)}><Edit3 className="w-3.5 h-3.5" /> 编辑</Button>
                      {submission.status === 'draft' && <Button size="sm" isLoading={submitMutation.isPending && submitMutation.variables === submission.id} onClick={() => submitMutation.mutate(submission.id)}><Send className="w-3.5 h-3.5" /> 提交作品</Button>}
                    </div>
                  )}
                </div>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-700">{submission.description}</p>
                <SubmissionLinks submission={submission} />
                {!!submission.attachments?.length && (
                  <ul className="mt-4 rounded-xl border border-neutral-200 divide-y divide-neutral-200 bg-neutral-0">
                    {submission.attachments?.map((file, index) => (
                      <li key={file.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <span className="truncate">{file.name}</span>
                        <button type="button" onClick={() => download(submission.id, index)} className="shrink-0 font-semibold text-brand-900 underline underline-offset-2">下载附件</button>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
              );
            })}
          </div>
        )}
      </div>
      {!embeddedInCanvas && (
        <Drawer open={!!editor} onClose={() => setEditor(null)} title={editor === 'new' ? '新建作品草稿' : '编辑作品'} width={640}>
          {editor && (
            <SubmissionEditor
              key={editor === 'new' ? 'new' : editor.id}
              hackathonId={hackathonId}
              submission={editor === 'new' ? null : editor}
              saving={saveMutation.isPending}
              onSave={handleSave}
              onDownload={download}
            />
          )}
        </Drawer>
      )}
    </section>
  );
}

function SubmissionEditor({ hackathonId, submission, saving, onSave, onDownload, onCancel }: {
  hackathonId: string;
  submission: ParticipantSubmission | null;
  saving: boolean;
  onSave: (id: string | undefined, payload: SubmissionPayload) => void;
  onDownload: (submissionId: string, index: number) => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(submission?.title ?? '');
  const [description, setDescription] = useState(submission?.description ?? '');
  const [demoUrl, setDemoUrl] = useState(submission?.demoUrl ?? '');
  const [repoUrl, setRepoUrl] = useState(submission?.repoUrl ?? '');
  const [videoUrl, setVideoUrl] = useState(submission?.videoUrl ?? '');
  const [attachments, setAttachments] = useState<UploadedFileMeta[]>(submission?.attachments ?? []);

  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});

  const save = (event: FormEvent) => {
    event.preventDefault();
    // 中文行内错误, 不依赖浏览器原生校验气泡(英文, 且不播报给读屏)
    const errors: { title?: string; description?: string } = {};
    if (!title.trim()) errors.title = '请填写作品标题';
    if (!description.trim()) errors.description = '请填写作品介绍';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    // teamId 由父组件(SubmissionSection)统一决定: 新建时要么带上队伍 id,
    // 要么在队伍归属未知时被拦下 —— 编辑器自己不猜, 避免静默降级成个人作品。
    onSave(submission?.id, {
      title: title.trim(),
      description: description.trim(),
      demoUrl: demoUrl.trim() || undefined,
      repoUrl: repoUrl.trim() || undefined,
      videoUrl: videoUrl.trim() || undefined,
      attachments,
    });
  };

  return (
    <form onSubmit={save} noValidate className="space-y-5 p-5">
      <EditorInput label="作品标题" required value={title} onChange={(value) => { setTitle(value); setFieldErrors((e) => ({ ...e, title: undefined })); }} maxLength={120} error={fieldErrors.title} />
      <label className="block text-xs font-semibold text-neutral-800">作品介绍 *
        <textarea required aria-invalid={!!fieldErrors.description} aria-describedby={fieldErrors.description ? 'submission-desc-error' : undefined} maxLength={5000} value={description} onChange={(event) => { setDescription(event.target.value); setFieldErrors((e) => ({ ...e, description: undefined })); }} className="mt-2 min-h-36 w-full resize-y rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2.5 text-sm font-normal outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500" />
        {fieldErrors.description && <span id="submission-desc-error" role="alert" className="mt-1 block text-xs font-normal text-danger-700">{fieldErrors.description}</span>}
      </label>
      <EditorInput label="演示地址" type="url" value={demoUrl} onChange={setDemoUrl} placeholder="https://…" />
      <EditorInput label="代码仓库" type="url" value={repoUrl} onChange={setRepoUrl} placeholder="https://…" />
      <EditorInput label="视频地址" type="url" value={videoUrl} onChange={setVideoUrl} placeholder="https://…" />
      <AttachmentUpload
        hackathonId={hackathonId}
        scope="submission-attachment"
        label="私有附件"
        files={attachments}
        multiple
        onUploaded={(file) => setAttachments((current) => [...current.filter((item) => item.key !== file.key), file])}
        onRemove={(key) => setAttachments((current) => current.filter((file) => file.key !== key))}
        onDownload={submission ? (_, index) => onDownload(submission.id, index) : undefined}
      />
      <Button type="submit" size="lg" fullWidth isLoading={saving}>{submission?.status === 'submitted' ? '保存修改' : '保存草稿'}</Button>
      {submission?.status !== 'submitted' && <p className="text-center text-xs text-neutral-600">保存后，在作品卡片点击“提交作品”完成正式提交。</p>}
      {onCancel && (
        <button type="button" onClick={onCancel} className="w-full py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-800">
          收起编辑器
        </button>
      )}
    </form>
  );
}

function EditorInput({ label, value, onChange, error, ...props }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; maxLength?: number; placeholder?: string; error?: string }) {
  const errorId = `${label}-error`;
  return (
    <label className="block text-xs font-semibold text-neutral-800">{label}{props.required && ' *'}
      <input {...props} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} className="mt-2 w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2.5 text-sm font-normal outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500" />
      {error && <span id={errorId} role="alert" className="mt-1 block text-xs font-normal text-danger-700">{error}</span>}
    </label>
  );
}

function SubmissionLinks({ submission }: { submission: ParticipantSubmission }) {
  const links = [
    ['演示', submission.demoUrl],
    ['代码', submission.repoUrl],
    ['视频', submission.videoUrl],
  ].filter((item): item is [string, string] => !!item[1]);
  if (!links.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {links.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-brand-500 hover:text-brand-900 transition-colors">{label}<ArrowUpRight className="w-3 h-3" /></a>)}
    </div>
  );
}

function openDownload(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
}
