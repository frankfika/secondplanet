import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams, useParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit2, FileText, Gavel, ListChecks, Plus, Save, Sparkles, Trash2, Trophy, UserPlus, Users, X } from 'lucide-react';
import type { HackathonChannel, HackathonStatus } from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { HackathonStatusBadge } from '../hackathons/HackathonStatusBadge';
import { HackathonChannelBadge } from '../hackathons/HackathonChannelBadge';
import {
  HACKATHON_PORTRAIT_POSTER_PRESETS,
  HACKATHON_POSTER_PRESETS,
  isRealCoverImage,
} from '../home/WorkspaceCovers';
import { useApiMutation } from '../../hooks/useApiMutation';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import { extractErrorMessage } from '../../lib/apiError';
import { FileUploadButton } from '../../components/admin/FileUploadButton';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { useToast } from '../../components/auth/Toast';
import {
  AdminPageHeader,
  AdminField,
  AdminPanel,
  AdminSelect,
  ADMIN_CARD_CLASS,
  ADMIN_INPUT_CLASS,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from './components/AdminForm';
import { RegistrationFormBuilder, validateRegistrationFields } from './hackathons/RegistrationFormBuilder';
import { RegistrationsPanel } from './hackathons/RegistrationsPanel';
import { InvitationsPanel } from './hackathons/InvitationsPanel';
import { SponsorsPanel, JudgesPanel } from './hackathons/JudgesSponsorsPanel';
import { SubmissionsPanel } from './hackathons/SubmissionsPanel';
import type { AdminHackathon, RegistrationField, RegistrationMode } from './hackathons/types';

const STATUS_OPTIONS: HackathonStatus[] = ['upcoming', 'active', 'judging', 'finished', 'cancelled'];
const STATUS_LABELS: Record<HackathonStatus, string> = {
  upcoming: '报名中',
  active: '进行中',
  judging: '评审中',
  finished: '已结束',
  cancelled: '已取消',
};
const WORKSPACES = [
  { key: 'basic', label: '基础信息', icon: FileText },
  { key: 'registration', label: '报名表', icon: ListChecks },
  { key: 'registrations', label: '报名审核', icon: ListChecks },
  { key: 'invitations', label: '人员邀请', icon: UserPlus },
  { key: 'sponsors', label: '赞助商', icon: Users },
  { key: 'judges', label: '评委', icon: Gavel },
  { key: 'submissions', label: '作品/评审', icon: Trophy },
] as const;
type Workspace = (typeof WORKSPACES)[number]['key'];

function toDateTimeLocal(iso?: string | Date | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toISOString(local?: string) {
  if (!local) return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function emptyForm() {
  return {
    title: '', tagline: '', description: '', bannerUrl: '', portraitBannerUrl: '',
    status: 'upcoming' as HackathonStatus,
    channel: 'open' as HackathonChannel,
    startDate: '', endDate: '', registerDeadline: '', submissionDeadline: '',
    location: '', rules: '', submissionRequirements: '', prizes: '',
    registrationMode: 'internal' as RegistrationMode, registrationFields: [] as RegistrationField[],
    registrationUrl: '', registrationLabel: '',
    allowInvitations: false, inviteRewardEnabled: false, inviteRewardPoints: 0,
    inviteRewardText: '', inviteRewardMaxCount: '' as string,
  };
}

interface PosterPreset {
  readonly label: string;
  readonly url: string;
}

interface PosterSlotEditorProps {
  title: string;
  fieldLabel: string;
  uploadLabel: string;
  previewAlt: string;
  scope: 'hackathon-banner' | 'hackathon-portrait-banner';
  refId?: string;
  value: string;
  previewFrameClass: string;
  presets: readonly PosterPreset[];
  extraPresetAction?: ReactNode;
  onChange: (url: string) => void;
  onSelectPreset: (preset: PosterPreset, index: number) => void;
}

function PosterSlotEditor({
  title,
  fieldLabel,
  uploadLabel,
  previewAlt,
  scope,
  refId,
  value,
  previewFrameClass,
  presets,
  extraPresetAction,
  onChange,
  onSelectPreset,
}: PosterSlotEditorProps) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
      <div className="text-xs font-bold tracking-tight text-neutral-900">{title}</div>
      <AdminField label={fieldLabel} value={value} onChange={onChange} />
      <FileUploadButton
        scope={scope}
        refId={refId}
        label={uploadLabel}
        accept="image/*"
        existingUrl={value}
        onUploaded={onChange}
        onClear={() => onChange('')}
      />
      {isRealCoverImage(value) ? (
        <div className={`${previewFrameClass} rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100`}>
          <img src={value} alt={previewAlt} className="w-full h-full object-cover" />
        </div>
      ) : (
        <div className={`${previewFrameClass} rounded-xl border border-dashed border-neutral-300 bg-neutral-100/70 flex items-center justify-center px-3 text-center text-[11px] text-neutral-500`}>
          暂未配置图片，可上传或选择预设
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <span className="text-[11px] font-medium text-neutral-500">预设海报：</span>
        {presets.map((preset, index) => (
          <button
            key={preset.url}
            type="button"
            onClick={() => onSelectPreset(preset, index)}
            className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
              value === preset.url
                ? 'border-neutral-900 bg-neutral-900 text-neutral-0'
                : 'border-neutral-300 bg-neutral-0 text-neutral-700 hover:border-neutral-900'
            }`}
          >
            {preset.label}
          </button>
        ))}
        {extraPresetAction}
      </div>
    </div>
  );
}

export function AdminHackathonsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>('basic');
  const [form, setForm] = useState(emptyForm);
  const [pendingCancel, setPendingCancel] = useState<AdminHackathon | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminHackathon | null>(null);
  const routeParams = useParams<{ id: string }>();
  const navigate = useNavigate();
  const editId = searchParams.get('edit') ?? routeParams.id ?? null;

  const { data: hackathons, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hackathons'],
    queryFn: () => hackathonsApi.getAll(),
  });

  useEffect(() => {
    if (editId && hackathons) {
      const hackathon = hackathons.find((item) => item.id === editId);
      if (hackathon) startEdit(hackathon);
      setSearchParams({}, { replace: true });
    }
  }, [editId, hackathons, setSearchParams]);

  const createMutation = useMutation({
    mutationFn: (payload: ReturnType<typeof buildPayload>) => hackathonsApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      startEdit(created, 'registration');
      showToast('黑客松已创建，请继续配置报名表单；报名截止时间与海报在「基础信息」里设置', 'success');
    },
    onError: (error: { response?: { data?: { message?: string } } }) => showToast(error?.response?.data?.message ?? '创建失败', 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReturnType<typeof buildPayload> }) => hackathonsApi.update(id, payload),
    onSuccess: (updated, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathon', id] });
      startEdit(updated);
      showToast('黑客松设置已保存', 'success');
    },
    onError: (error: { response?: { data?: { message?: string } } }) => showToast(error?.response?.data?.message ?? '保存失败', 'error'),
  });

  const cancelMutation = useApiMutation({
    mutationFn: (id: string) => hackathonsApi.update(id, { status: 'cancelled' }),
    successMessage: '黑客松已取消，报名与作品记录已保留',
    invalidateKeys: [['admin-hackathons'], ['hackathons']],
    onSuccess: (_, id) => {
      if (editingId === id) setForm((current) => ({ ...current, status: 'cancelled' }));
    },
  });

  // P1-2: 后台缺少删除入口, 管理员只能取消活动, 没法清理「建错了还没人报名」的活动。
  //
  // 注意后端守卫语义(不要改): 只要存在报名记录(含已取消)/ 队伍 / 作品,
  // DELETE 一律 400 —— 外键 onDelete: Cascade 会把报名行连同 answers 与
  // formSnapshot 一起清空, 报名数据零丢失优先于「活动删得掉」。
  // 所以这里把后端返回的中文原因原样透出, 而不是自己编一句「删除失败」。
  const deleteMutation = useApiMutation({
    mutationFn: (id: string) => hackathonsApi.delete(id),
    successMessage: '黑客松已删除',
    invalidateKeys: [['admin-hackathons'], ['hackathons']],
    // 关闭默认 toast(errorMessage: false), 下面 onError 用 extractErrorMessage
    // 拿后端原文(报名记录 / 队伍 / 作品 的具体阻断原因)。
    errorMessage: false,
    onError: (err: unknown) => {
      showToast(extractErrorMessage(err, '删除黑客松失败，请稍后重试'), 'error', 6000);
    },
  });

  function startEdit(hackathon: AdminHackathon, tab: Workspace = 'basic') {
    setEditingId(hackathon.id);
    setIsCreating(true);
    setWorkspace(tab);
    navigate(`/admin/hackathons/${hackathon.id}`);
    setForm({
      title: hackathon.title,
      tagline: hackathon.tagline || '',
      description: hackathon.description,
      bannerUrl: hackathon.bannerUrl || '',
      portraitBannerUrl: hackathon.portraitBannerUrl || '',
      status: hackathon.status,
      channel: hackathon.channel ?? 'open',
      startDate: toDateTimeLocal(hackathon.startDate),
      endDate: toDateTimeLocal(hackathon.endDate),
      registerDeadline: toDateTimeLocal(hackathon.registerDeadline),
      submissionDeadline: toDateTimeLocal(hackathon.submissionDeadline),
      location: hackathon.location || '',
      rules: hackathon.rules || '',
      submissionRequirements: hackathon.submissionRequirements || '',
      prizes: hackathon.prizes || '',
      registrationMode: hackathon.registrationMode ?? (hackathon.registrationUrl ? 'external' : 'internal'),
      registrationFields: (hackathon.registrationFields ?? []).map((field) => ({ ...field, options: field.options ? [...field.options] : undefined })),
      registrationUrl: hackathon.registrationUrl || '',
      registrationLabel: hackathon.registrationLabel || '',
      allowInvitations: Boolean(hackathon.allowInvitations),
      inviteRewardEnabled: Boolean(hackathon.inviteRewardEnabled),
      inviteRewardPoints: hackathon.inviteRewardPoints ?? 0,
      inviteRewardText: hackathon.inviteRewardText || '',
      inviteRewardMaxCount:
        hackathon.inviteRewardMaxCount != null ? String(hackathon.inviteRewardMaxCount) : '',
    });
  }

  function resetForm() {
    setEditingId(null);
    setIsCreating(false);
    setWorkspace('basic');
    setForm(emptyForm());
    navigate('/admin/hackathons');
  }

  function buildPayload() {
    const maxCountRaw = form.inviteRewardMaxCount.trim();
    return {
      ...form,
      tagline: form.tagline.trim() || null,
      portraitBannerUrl: form.portraitBannerUrl.trim() || null,
      startDate: toISOString(form.startDate)!,
      endDate: toISOString(form.endDate)!,
      registerDeadline: toISOString(form.registerDeadline) || null,
      submissionDeadline: toISOString(form.submissionDeadline) || null,
      allowInvitations: Boolean(form.allowInvitations),
      inviteRewardEnabled: Boolean(form.allowInvitations && form.inviteRewardEnabled),
      inviteRewardPoints: Number(form.inviteRewardPoints) || 0,
      inviteRewardText: form.inviteRewardText.trim() || null,
      inviteRewardMaxCount: maxCountRaw ? Number(maxCountRaw) || 0 : null,
    };
  }

  function handleSave() {
    if (!form.title.trim() || !form.description.trim()) {
      showToast('请填写标题和活动介绍', 'error');
      return;
    }
    const start = new Date(form.startDate);
    const end = new Date(form.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      showToast('请填写有效时间，结束时间必须晚于开始时间', 'error');
      return;
    }
    if (form.registerDeadline && new Date(form.registerDeadline) > end) {
      showToast('报名截止时间不能晚于活动结束时间', 'error');
      return;
    }
    if (form.submissionDeadline && (new Date(form.submissionDeadline) < start || new Date(form.submissionDeadline) > end)) {
      showToast('作品提交截止时间必须位于活动周期内', 'error');
      return;
    }
    if (form.registrationMode === 'external' && !form.registrationUrl.trim()) {
      showToast('外部报名方式需要填写外链 URL', 'error');
      return;
    }
    const fieldError = validateRegistrationFields(form.registrationFields);
    if (form.registrationMode === 'internal' && fieldError) {
      showToast(fieldError, 'error');
      return;
    }
    const payload = buildPayload();
    if (editingId) updateMutation.mutate({ id: editingId, payload });
    else createMutation.mutate(payload);
  }

  const saving = createMutation.isPending || updateMutation.isPending;
  const matchedLandscapeIndex = HACKATHON_POSTER_PRESETS.findIndex((preset) => preset.url === form.bannerUrl);
  const pairedPortraitPreset =
    matchedLandscapeIndex >= 0 ? HACKATHON_PORTRAIT_POSTER_PRESETS[matchedLandscapeIndex] : undefined;

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Hackathons"
        title="黑客松管理"
        actions={
          <button
            type="button"
            onClick={() => (isCreating ? resetForm() : setIsCreating(true))}
            className={ADMIN_ACTION_BUTTON_CLASS}
          >
            {isCreating ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {isCreating ? '关闭编辑器' : '新增黑客松'}
          </button>
        }
      />

      {isCreating && (
        <section className={`${ADMIN_CARD_CLASS} overflow-hidden mb-8`}>
          <div className="px-5 md:px-6 pt-5">
            <div className="text-sm font-semibold text-neutral-900 mb-3">
              {editingId ? `编辑 · ${form.title}` : '新增黑客松'}
            </div>
            <Tabs
              value={workspace}
              onChange={(key) => setWorkspace(key as Workspace)}
              ariaLabel="黑客松工作区"
              idPrefix="admin-hackathon"
              items={WORKSPACES.map((item) => ({ ...item, disabled: !editingId && ['registrations', 'invitations', 'sponsors', 'judges', 'submissions'].includes(item.key) }))}
              className="flex gap-1 overflow-x-auto border-b border-neutral-200/80"
              itemClassName={(_, active) => `shrink-0 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors disabled:opacity-40 ${active ? 'border-brand-700 text-brand-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}
            />
          </div>
          <div className="p-5 md:p-6">
            <TabPanel value={workspace} tabKey="basic" idPrefix="admin-hackathon">
              <form onSubmit={(event: FormEvent) => { event.preventDefault(); handleSave(); }} className="space-y-5">
                <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
                  <AdminField label="标题" value={form.title} onChange={(title) => setForm({ ...form, title })} required />
                  <AdminField label="地点" value={form.location} onChange={(location) => setForm({ ...form, location })} />
                  <AdminSelect label="流程状态" value={form.status} onChange={(status) => setForm({ ...form, status: status as HackathonStatus })} options={STATUS_OPTIONS.map((status) => ({ value: status, label: STATUS_LABELS[status] }))} />
                  <AdminSelect label="渠道" value={form.channel} onChange={(channel) => setForm({ ...form, channel: channel as HackathonChannel })} options={[{ value: 'open', label: '自由报名' }, { value: 'partner', label: '合作' }]} />
                </div>

                <div className="rounded-xl border border-brand-300 bg-brand-50/60 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="hackathon-tagline-input" className="text-xs font-semibold text-brand-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-brand-900" />
                      一句话超强吸引台词（Hook / Slogan）
                    </label>
                    <span className="text-[11px] font-mono font-semibold text-brand-900">
                      {form.tagline.length} / 120
                    </span>
                  </div>
                  <input
                    id="hackathon-tagline-input"
                    type="text"
                    maxLength={120}
                    value={form.tagline}
                    onChange={(event) => setForm((current) => ({ ...current, tagline: event.target.value }))}
                    placeholder="例如：48 小时写一个能自主调用工具的 AI Agent，把你的想法直接推向生产！"
                    className={ADMIN_INPUT_CLASS}
                  />
                  <div className="rounded-xl bg-neutral-950 text-ink-fg border-l-4 border-l-brand-500 px-4 py-2.5">
                    <div className="text-[11px] font-semibold text-brand-300 mb-1">
                      主舞台实时预览
                    </div>
                    <p className={`text-sm leading-relaxed ${form.tagline.trim() ? 'text-ink-fg font-medium' : 'text-ink-fg/60'}`}>
                      {form.tagline.trim() || '在上方输入一句话台词，实时预览首页与活动主舞台的视觉呈现效果'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-200/80 bg-neutral-0 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-neutral-900">
                        双尺寸活动海报配置（横版 16:10 + 竖版 3:4）
                      </h4>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        横版用于桌面卡片与首页焦距，竖版用于详情页主视觉、移动端与二维码邀请海报。
                      </p>
                    </div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <PosterSlotEditor
                      title="横版主海报（16:10 · 桌面卡片与首页焦距）"
                      fieldLabel="横版海报 URL (16:10)"
                      uploadLabel="上传横版海报"
                      previewAlt="横版活动海报预览"
                      scope="hackathon-banner"
                      refId={editingId ?? undefined}
                      value={form.bannerUrl}
                      previewFrameClass="aspect-[16/10] h-28"
                      presets={HACKATHON_POSTER_PRESETS}
                      onChange={(bannerUrl) => setForm((current) => ({ ...current, bannerUrl }))}
                      onSelectPreset={(preset, index) => {
                        const matchedPortrait = HACKATHON_PORTRAIT_POSTER_PRESETS[index];
                        setForm((current) => ({
                          ...current,
                          bannerUrl: preset.url,
                          portraitBannerUrl:
                            !current.portraitBannerUrl && matchedPortrait
                              ? matchedPortrait.url
                              : current.portraitBannerUrl,
                        }));
                      }}
                      extraPresetAction={
                        pairedPortraitPreset && form.portraitBannerUrl !== pairedPortraitPreset.url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((current) => ({
                                ...current,
                                portraitBannerUrl: pairedPortraitPreset.url,
                              }))
                            }
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium border border-brand-500 bg-brand-50 text-brand-900 hover:bg-brand-100 transition-colors"
                          >
                            同时匹配对应竖版
                          </button>
                        ) : null
                      }
                    />
                    <PosterSlotEditor
                      title="竖版海报（3:4 · 详情页主视觉 / 移动端 / 二维码邀请海报）"
                      fieldLabel="竖版海报 URL (3:4)"
                      uploadLabel="上传竖版海报"
                      previewAlt="竖版活动海报预览"
                      scope="hackathon-portrait-banner"
                      refId={editingId ?? undefined}
                      value={form.portraitBannerUrl}
                      previewFrameClass="aspect-[3/4] h-36"
                      presets={HACKATHON_PORTRAIT_POSTER_PRESETS}
                      onChange={(portraitBannerUrl) =>
                        setForm((current) => ({ ...current, portraitBannerUrl }))
                      }
                      onSelectPreset={(preset) =>
                        setForm((current) => ({ ...current, portraitBannerUrl: preset.url }))
                      }
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <AdminField label="开始时间" type="datetime-local" value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} required />
                  <AdminField label="结束时间" type="datetime-local" value={form.endDate} onChange={(endDate) => setForm({ ...form, endDate })} required />
                  <AdminField label="报名截止（留空则活动全程可报名）" type="datetime-local" value={form.registerDeadline} onChange={(registerDeadline) => setForm({ ...form, registerDeadline })} />
                  <AdminField label="作品提交截止" type="datetime-local" value={form.submissionDeadline} onChange={(submissionDeadline) => setForm({ ...form, submissionDeadline })} />
                </div>
                <AdminField label="活动介绍" value={form.description} onChange={(description) => setForm({ ...form, description })} multiline required />
                <AdminField label="比赛规则" value={form.rules} onChange={(rules) => setForm({ ...form, rules })} multiline />
                <AdminField label="提交要求（逐行填写）" value={form.submissionRequirements} onChange={(submissionRequirements) => setForm({ ...form, submissionRequirements })} multiline placeholder="作品 Demo 链接\n代码仓库链接\n3 分钟以内演示视频" />
                <AdminField label="奖项说明" value={form.prizes} onChange={(prizes) => setForm({ ...form, prizes })} multiline placeholder={"描述获奖权益与激励内容，例如：\n最佳工程奖：云端算力额度、官方专访与首页推荐\n优秀入围项目：官方电子证书与社区纪念周边"} />
                <div className="flex gap-2 pt-2"><button type="submit" disabled={saving} className={ADMIN_ACTION_BUTTON_CLASS}><Save className="w-4 h-4" />{editingId ? '保存基础信息' : '创建黑客松'}</button><button type="button" onClick={resetForm} className={ADMIN_OUTLINE_BUTTON_CLASS}>取消</button></div>
              </form>
            </TabPanel>
            <TabPanel value={workspace} tabKey="registration" idPrefix="admin-hackathon">
              <RegistrationFormBuilder mode={form.registrationMode} fields={form.registrationFields} registrationUrl={form.registrationUrl} registrationLabel={form.registrationLabel} saving={saving} onModeChange={(registrationMode) => setForm({ ...form, registrationMode })} onFieldsChange={(registrationFields) => setForm({ ...form, registrationFields })} onUrlChange={(registrationUrl) => setForm({ ...form, registrationUrl })} onLabelChange={(registrationLabel) => setForm({ ...form, registrationLabel })} onSave={handleSave} />
            </TabPanel>
            <TabPanel value={workspace} tabKey="registrations" idPrefix="admin-hackathon">{editingId && <RegistrationsPanel hackathonId={editingId} />}</TabPanel>
            <TabPanel value={workspace} tabKey="invitations" idPrefix="admin-hackathon">
              {editingId ? (
                <InvitationsPanel
                  hackathonId={editingId}
                  hackathonTitle={form.title}
                  allowInvitations={form.allowInvitations}
                  inviteRewardEnabled={form.inviteRewardEnabled}
                  inviteRewardPoints={form.inviteRewardPoints}
                  inviteRewardText={form.inviteRewardText}
                  inviteRewardMaxCount={
                    form.inviteRewardMaxCount.trim() ? Number(form.inviteRewardMaxCount) || 0 : null
                  }
                  onConfigSaved={() => {
                    queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
                  }}
                />
              ) : (
                <p>请先保存基础信息</p>
              )}
            </TabPanel>
            <TabPanel value={workspace} tabKey="sponsors" idPrefix="admin-hackathon">{editingId ? <SponsorsPanel hackathonId={editingId} /> : <p>请先保存基础信息</p>}</TabPanel>
            <TabPanel value={workspace} tabKey="judges" idPrefix="admin-hackathon">{editingId ? <JudgesPanel hackathonId={editingId} /> : <p>请先保存基础信息</p>}</TabPanel>
            <TabPanel value={workspace} tabKey="submissions" idPrefix="admin-hackathon">{editingId ? <SubmissionsPanel hackathonId={editingId} /> : <p>请先保存基础信息</p>}</TabPanel>
          </div>
        </section>
      )}

      <AdminPanel title={`全部黑客松 (${hackathons?.length ?? 0})`} subtitle="点击标题或「管理」进入单个黑客松的报名审核、人员邀请、作品评审等面板">
        {isError ? (
          <QueryErrorState
            error={error}
            onRetry={refetch}
            title="加载黑客松列表失败"
            className="border-0 py-10"
          />
        ) : isLoading ? <div className="p-12 text-center text-sm text-neutral-500">加载中...</div> : hackathons?.length ? (
          <div role="table" aria-label="黑客松列表" className="overflow-x-auto -mx-5 md:-mx-6 px-5 md:px-6">
            <div role="row" className="min-w-[760px] grid grid-cols-12 gap-4 px-3 py-3 rounded-t-xl bg-neutral-50 border-y border-neutral-200/80 text-xs font-semibold text-neutral-500">
              <div role="columnheader" className="col-span-1">#</div>
              <div role="columnheader" className="col-span-3">标题</div>
              <div role="columnheader" className="col-span-1">渠道</div>
              <div role="columnheader" className="col-span-2">状态</div>
              <div role="columnheader" className="col-span-2">时间</div>
              <div role="columnheader" className="col-span-2">邀请设置</div>
              <div role="columnheader" className="col-span-1 text-right">操作</div>
            </div>
            {hackathons.map((hackathon, index) => (
              <div key={hackathon.id} role="row" className="min-w-[760px] grid grid-cols-12 gap-4 px-3 py-4 items-center text-sm border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50/80 transition-colors">
                <div role="cell" className="col-span-1 text-xs font-medium text-neutral-500 tabular-nums">{String(index + 1).padStart(2, '0')}</div>
                <div role="cell" title={hackathon.title} className="col-span-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => startEdit(hackathon)}
                    className="font-semibold text-neutral-900 truncate hover:text-brand-700 hover:underline underline-offset-2 text-left w-full"
                  >
                    {hackathon.title}
                  </button>
                  {hackathon.tagline && (
                    <p className="text-xs text-brand-900 line-clamp-1 mt-0.5">{hackathon.tagline}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {[
                      { ok: isRealCoverImage(hackathon.bannerUrl), yes: '横版✓', no: '横版未配' },
                      { ok: isRealCoverImage(hackathon.portraitBannerUrl), yes: '竖版✓', no: '竖版未配' },
                    ].map((badge) => (
                      <span
                        key={badge.yes}
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          badge.ok
                            ? 'bg-success-100 text-success-700'
                            : 'bg-neutral-100 text-neutral-500'
                        }`}
                      >
                        {badge.ok ? badge.yes : badge.no}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-xs">
                    <span className="text-neutral-400">管理：</span>
                    {([
                      ['registrations', '报名审核'],
                      ['invitations', '人员邀请'],
                      ['registration', '报名表'],
                      ['submissions', '作品/评审'],
                    ] as const).map(([tab, label]) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => startEdit(hackathon, tab)}
                        className="font-medium text-brand-700 hover:text-brand-800 hover:underline underline-offset-2"
                      >
                        {label}
                      </button>
                    ))}
                    <a
                      href={`/hackathons/${hackathon.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-neutral-500 hover:text-neutral-700 hover:underline underline-offset-2"
                    >
                      公开页 ↗
                    </a>
                  </div>
                </div>
                <div role="cell" className="col-span-1"><HackathonChannelBadge channel={hackathon.channel} /></div>
                <div role="cell" className="col-span-2"><HackathonStatusBadge status={hackathon.status} /></div>
                <div role="cell" className="col-span-2 text-xs text-neutral-600 tabular-nums">{new Date(hackathon.startDate).toLocaleDateString('zh-CN')} - {new Date(hackathon.endDate).toLocaleDateString('zh-CN')}</div>
                <div role="cell" className="col-span-2">
                  {hackathon.allowInvitations ? (
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${hackathon.inviteRewardEnabled ? 'bg-brand-50 text-brand-900' : 'bg-neutral-100 text-neutral-700'}`}>
                      {hackathon.inviteRewardEnabled ? `邀请有奖 +${hackathon.inviteRewardPoints ?? 0}` : '允许邀请'}
                    </span>
                  ) : (
                    <span className="text-xs text-neutral-500">未开启</span>
                  )}
                </div>
                <div role="cell" className="col-span-1 flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(hackathon)}
                    className="p-2 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                    title="管理"
                    aria-label={`管理 ${hackathon.title}`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  {hackathon.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setPendingCancel(hackathon)}
                      className="p-2 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-danger-700 hover:bg-danger-100 transition-colors"
                      title="取消活动"
                      aria-label={`取消活动 ${hackathon.title}`}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingDelete(hackathon)}
                    className="p-2 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-danger-700 hover:bg-danger-100 transition-colors"
                    title="删除活动"
                    aria-label={`删除活动 ${hackathon.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : <div className="p-16 text-center text-sm text-neutral-500">暂无黑客松</div>}
      </AdminPanel>

      <ConfirmDialog
        open={!!pendingCancel}
        onClose={() => setPendingCancel(null)}
        onConfirm={async () => { if (pendingCancel) await cancelMutation.mutateAsync(pendingCancel.id); }}
        title="确认取消该黑客松?"
        description={pendingCancel ? `「${pendingCancel.title}」将标记为已取消，不再开放参与；报名和作品记录会保留供查询。` : ''}
        variant="warning"
        confirmText="确认取消"
      />

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          try {
            await deleteMutation.mutateAsync(id);
          } catch {
            // 后端 400(存在报名/队伍/作品)的原因已由 onError toast 原样透出,
            // 这里吞掉异常让弹层正常关闭, 避免卡在一个没法确认的 loading 弹窗上。
          }
        }}
        title="确认删除该黑客松?"
        description={
          pendingDelete
            ? `「${pendingDelete.title}」将被永久删除且不可恢复。若该活动已有报名记录、队伍或作品，系统会拒绝删除 —— 那种情况请改用「取消活动」下架。`
            : ''
        }
        variant="danger"
        confirmText="确认删除"
      />
    </div>
  );
}
