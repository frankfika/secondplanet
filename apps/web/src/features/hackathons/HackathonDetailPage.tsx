import { useRegistrationClock } from './useRegistrationClock';
import { formatRegistrationDeadline, isHackathonRegistrationOpen } from './registrationAvailability';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Share2, UserPlus, X } from 'lucide-react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { AnnouncementList } from './AnnouncementList';
import { HackathonInviteDrawer } from './HackathonInviteDrawer';
import {
  isRealCoverImage,
  resolveHackathonArtwork,
  resolveHackathonPortraitArtwork,
} from '../home/WorkspaceCovers';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { useI18n } from '../../lib/cms';
import { MarkdownContent } from '../../components/MarkdownContent';
import { markdownSummary } from '../../lib/markdownSummary';
import { Seo } from '../../components/Seo';
import { QueryErrorState } from '../../components/QueryErrorState';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { RegistrationFlow } from './RegistrationFlow';
import { formatHackathonLocation } from './HackathonPosterTicket';
import { SubmissionSection } from './SubmissionSection';
import { HackathonChannelBadge } from './HackathonChannelBadge';
import { isActiveRegistration, participantApi } from './participantApi';

function parsePrizeDescriptions(raw?: string | null): { title?: string; body: string }[] {
  const lines = (raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*\d.、\s]+(?=\S)/, '').trim())
    .filter(Boolean);
  return lines.map((line) => {
    const m = line.match(/^(.+?)[：:]\s*(.+)$/);
    return m ? { title: m[1].trim(), body: m[2].trim() } : { body: line };
  });
}

function splitLines(raw?: string | null): string[] {
  return (raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.、)])\s*/, '').trim())
    .filter(Boolean);
}

export function HackathonDetailPage() {
  useRegistrationClock();
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [posterFallback, setPosterFallback] = useState(false);
  const [posterZoomOpen, setPosterZoomOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const copyShareLink = async () => {
    const url = `${window.location.origin}/hackathons/${hackathon.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      try {
        if (!document.execCommand('copy')) throw new Error();
      } catch {
        showToast('复制失败，请检查剪贴板权限', 'error');
        return;
      } finally {
        textarea.remove();
      }
    }
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2000);
    showToast('活动链接已复制', 'success');
  };
  const [zoomVariant, setZoomVariant] = useState<'portrait' | 'landscape'>('portrait');
  const participationRef = useRef<HTMLDivElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingScrollToParticipation, setPendingScrollToParticipation] = useState(false);
  const inviteToken = searchParams.get('invite')?.trim() || '';

  const { data: hackathon, isLoading, isError, error, refetch } = useQuery<HackathonWithDetails>({
    queryKey: ['hackathon', id],
    queryFn: () => hackathonsApi.getById(id!),
    enabled: !!id,
    retry: 0,
  });

  const { data: announcements } = useQuery({
    queryKey: ['hackathon-announcements', id],
    queryFn: () => hackathonsApi.getAnnouncements(id!),
    enabled: !!id,
  });

  const { data: invitePreview } = useQuery({
    queryKey: ['hackathon-invite-preview', inviteToken],
    queryFn: () =>
      typeof hackathonsApi.getInvitationByToken === 'function'
        ? hackathonsApi.getInvitationByToken(inviteToken)
        : Promise.resolve(null),
    enabled: !!inviteToken,
    retry: 0,
  });

  const user = useAuthStore((state) => state.user);
  const { data: registration } = useQuery({
    queryKey: ['hackathon-registration', id, user?.id],
    queryFn: () => participantApi.getMyRegistration(id!),
    enabled: !!user && !!id,
  });
  const registered = isActiveRegistration(registration);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab !== 'participation') return;
    setPendingScrollToParticipation(true);
    const next = new URLSearchParams(searchParams);
    next.delete('tab');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pendingScrollToParticipation || !registered) return;
    setPendingScrollToParticipation(false);
    requestAnimationFrame(() =>
      participationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }, [pendingScrollToParticipation, registered]);

  useEffect(() => {
    setPosterFallback(false);
    setPosterZoomOpen(false);
  }, [hackathon?.portraitBannerUrl, hackathon?.bannerUrl, id]);

  useEffect(() => {
    if (!posterZoomOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPosterZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [posterZoomOpen]);

  const { t } = useI18n();
  const prizeItems = useMemo(() => parsePrizeDescriptions(hackathon?.prizes), [hackathon?.prizes]);

  if (isError) {
    // 404 = 活动不存在或已下架（后端对已下架活动一律 404），不能显示成「请检查网络」。
    // 其余错误交给 QueryErrorState 按 status 分流（401/403/429/5xx/网络异常）。
    const status = (error as { response?: { status?: number } } | null | undefined)?.response?.status;
    if (status === 404) {
      return (
        <div className="text-center py-32">
          <p className="text-2xl font-bold tracking-tight">{t('hackathon.not_found', '黑客松不存在')}</p>
          <p className="mt-2 text-sm text-neutral-600">该活动可能已下架，或链接已失效。</p>
          <Link to="/hackathons" className="mt-4 inline-flex items-center gap-1.5 text-sm text-brand-900 hover:underline">
            返回黑客松列表
          </Link>
        </div>
      );
    }
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="无法加载黑客松详情"
        />
      </div>
    );
  }

  if (isLoading) {
    return <div className="text-center py-32 text-neutral-600">{t('common.loading', '加载中...')}</div>;
  }

  if (!hackathon) {
    return (
      <div className="text-center py-32">
        <p className="text-2xl font-bold tracking-tight">{t('hackathon.not_found', '黑客松不存在')}</p>
        <Link to="/hackathons" className="mt-4 inline-flex items-center gap-1.5 text-sm text-brand-900 hover:underline">
          返回黑客松列表
        </Link>
      </div>
    );
  }

  const canInvite = Boolean(hackathon.allowInvitations && hackathon.registrationMode !== 'external' && hackathon.status !== 'cancelled');
  const startDate = new Date(hackathon.startDate);
  const endDate = new Date(hackathon.endDate);
  const regUrl = hackathon.registrationUrl;
  const regLabel = (hackathon.registrationLabel || '').trim() || '前往外部页面报名';
  const deadline = new Date(hackathon.registerDeadline || hackathon.endDate);
  const registrationOpenNow = isHackathonRegistrationOpen(hackathon);
  const registrations = hackathon._count?.registrations ?? 0;
  const submissionItems = splitLines(hackathon.submissionRequirements);
  const rulesItems = splitLines(hackathon.rules);

  const customPortrait = isRealCoverImage(hackathon.portraitBannerUrl)
    ? hackathon.portraitBannerUrl.trim()
    : null;
  const posterSrc = !posterFallback && customPortrait
    ? customPortrait
    : resolveHackathonPortraitArtwork(hackathon.title);
  const customBanner = isRealCoverImage(hackathon.bannerUrl) ? hackathon.bannerUrl.trim() : null;
  const landscapePosterSrc = customBanner ?? resolveHackathonArtwork(hackathon.title);

  const dateRange = `${startDate.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })} – ${endDate.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })}`;
  const metaParts = [
    `活动时间：${dateRange}`,
    formatHackathonLocation(hackathon),
    registrations > 0 ? `${registrations} 人已报名` : null,
  ].filter(Boolean);

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo
        title={hackathon.title}
        description={hackathon.description ? markdownSummary(hackathon.description).slice(0, 200) : '黑客松详情'}
        path={`/hackathons/${hackathon.id}`}
        image={hackathon.bannerUrl || undefined}
        type="article"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: hackathon.title,
          description: hackathon.description,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          eventStatus: hackathon.status === 'cancelled'
            ? 'https://schema.org/EventCancelled'
            : 'https://schema.org/EventScheduled',
          eventAttendanceMode: hackathon.eventFormat === 'offline'
            ? 'https://schema.org/OfflineEventAttendanceMode'
            : hackathon.eventFormat === 'hybrid'
              ? 'https://schema.org/MixedEventAttendanceMode'
              : hackathon.eventFormat === 'online' || !hackathon.location
                ? 'https://schema.org/OnlineEventAttendanceMode'
                // eventFormat 未设置时按「填了地点 = 线下」推断，避免线下活动被标成纯线上
                : 'https://schema.org/OfflineEventAttendanceMode',
          location: hackathon.location
            ? { '@type': 'Place', name: hackathon.location }
            : { '@type': 'VirtualLocation', url: hackathon.registrationUrl || undefined },
          organizer: { '@type': 'Organization', name: 'SecondPlanet' },
        }}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
        <Link
          to="/hackathons"
          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>全部黑客松</span>
        </Link>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
          {/* 1. 海报（支持点击放大预览） */}
          <div className="md:col-span-4 md:col-start-1 md:row-start-1">
            <button
              type="button"
              onClick={() => {
                setZoomVariant('portrait');
                setPosterZoomOpen(true);
              }}
              aria-label={`查看大图海报：${hackathon.title}`}
              className="group relative block w-full md:max-w-[320px] aspect-[16/9] md:aspect-[3/4] max-h-[220px] md:max-h-[400px] rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-200/70 text-left focus:outline-none focus:ring-2 focus:ring-brand-500/40 shadow-sm"
            >
              <img
                src={posterSrc}
                alt={hackathon.title}
                onError={() => {
                  if (!posterFallback && customPortrait) setPosterFallback(true);
                }}
                className="w-full h-full object-contain md:object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              <span className="absolute right-2.5 bottom-2.5 rounded-full bg-neutral-950/75 text-ink-fg px-3 py-1 text-[11px] font-medium transition-opacity">
                查看横 / 竖海报
              </span>
            </button>
          </div>

          {/* 2. 主内容：标题 + 一行元信息 + 直接报名按钮 + 简明文字 */}
          <main className="md:col-span-8 md:col-start-5 md:row-start-1 md:row-span-2 space-y-6 min-w-0">
            <div>
              {invitePreview && invitePreview.hackathon?.id === hackathon.id && (
                <div className="mb-4 rounded-2xl border border-brand-300/80 bg-brand-50/80 px-4 py-3 flex items-start gap-2.5">
                  <UserPlus className="w-4 h-4 text-brand-900 shrink-0 mt-0.5" />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-neutral-900">
                      {invitePreview.inviter.name} 邀请你参加这场黑客松
                    </p>
                    {invitePreview.message && (
                      <p className="mt-0.5 text-xs text-neutral-600 leading-relaxed">
                        “{invitePreview.message}”
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-900 leading-tight">
                  {hackathon.title}
                </h1>
                <HackathonChannelBadge channel={hackathon.channel} />
                <button
                  type="button"
                  onClick={() => canInvite ? setInviteOpen(true) : void copyShareLink()}
                  title={canInvite ? '分享与邀请' : '复制活动链接'}
                  className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-brand-500 hover:text-brand-700 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {linkCopied ? '链接已复制' : canInvite ? '分享 / 邀请' : '分享'}
                </button>
              </div>
              {hackathon.tagline?.trim() && (
                <p className="mt-3 text-base text-neutral-700 leading-relaxed">{hackathon.tagline.trim()}</p>
              )}
              <p className="mt-3 text-sm text-neutral-500 tabular-nums">{metaParts.join(' · ')}</p>

              <div className="mt-5">
                <div className={registered ? 'space-y-3' : 'flex flex-col sm:flex-row sm:items-start gap-2.5'}>
                  {hackathon.registrationMode === 'internal' ? (
                    <RegistrationFlow
                      hackathon={hackathon}
                      open={registrationOpen}
                      onOpenChange={setRegistrationOpen}
                      inviteToken={inviteToken || undefined}
                    />
                  ) : regUrl && registrationOpenNow ? (
                    <a
                      href={regUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full md:w-auto md:min-w-[200px] h-11 items-center justify-center gap-2 rounded-full bg-neutral-900 text-neutral-0 px-6 font-semibold text-sm hover:bg-neutral-800 transition-colors"
                    >
                      <span>{regLabel}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </a>
                  ) : (
                    <p className="rounded-2xl bg-neutral-0 border border-neutral-200 px-4 py-3 text-sm text-neutral-600">
                      {!registrationOpenNow
                        ? hackathon.registerStartAt && new Date(hackathon.registerStartAt).getTime() > Date.now() ? '报名尚未开始，请留意报名开始时间。' : deadline && deadline.getTime() <= Date.now() ? '报名已截止，请留意后续活动安排。' : '报名已关闭，请留意主办方公告。'
                        : '报名入口暂未开放，请留意公告。'}
                    </p>
                  )}


                </div>

                <p className="mt-2 text-xs text-neutral-500 text-center sm:text-left tabular-nums">
                    {formatRegistrationDeadline(hackathon)}
                </p>
                {!registrationOpenNow && (
                  <p className="mt-2 text-xs text-neutral-600">当前仅可查看活动详情，不能新增报名；已报名用户仍可查看参赛信息。</p>
                )}
              </div>
            </div>

            {user && registered && (
              <div id="participation" ref={participationRef} className="scroll-mt-24 space-y-6">
                <SubmissionSection
                  key={user.id}
                  hackathonId={hackathon.id}
                  deadline={hackathon.submissionDeadline || hackathon.endDate}
                  submissionConfig={hackathon.submissionConfig}
                  activityStatus={hackathon.status}
                />
              </div>
            )}

            <div className="border-t border-neutral-200/70 pt-6 space-y-6">
              <section>
                <h2 className="text-base font-semibold text-neutral-900 mb-2">活动说明</h2>
                <MarkdownContent>{hackathon.description}</MarkdownContent>
              </section>

              {(rulesItems.length > 0 || submissionItems.length > 0) && (
                <section>
                  <h2 className="text-base font-semibold text-neutral-900 mb-2">规则与交付</h2>
                  {rulesItems.length > 0 && (
                    <ol className="space-y-1.5 text-sm text-neutral-600 leading-relaxed list-decimal pl-5 marker:text-neutral-500">
                      {rulesItems.map((rule, i) => (
                        <li key={`${rule}-${i}`}>{rule}</li>
                      ))}
                    </ol>
                  )}
                  <ul className="mt-2.5 space-y-1.5 text-sm text-neutral-600 leading-relaxed list-disc pl-5 marker:text-neutral-300">
                    {(submissionItems.length ? submissionItems : ['截止前提交可运行演示与代码仓库。']).map(
                      (item, i) => (
                        <li key={`${item}-${i}`}>{item}</li>
                      ),
                    )}
                  </ul>
                </section>
              )}

              {announcements && announcements.length > 0 && (
                <section>
                  <h2 className="text-base font-semibold text-neutral-900 mb-2.5">公告</h2>
                  <AnnouncementList announcements={announcements} />
                </section>
              )}
            </div>
          </main>

          {/* 3. 奖项说明（桌面端左栏下方，手机端页面底部） */}
          {prizeItems.length > 0 && (
            <aside className="md:col-span-4 md:col-start-1 md:row-start-2 border-t border-neutral-200/70 pt-6 md:border-t-0 md:pt-0">
              <section>
                <h2 className="text-sm font-semibold text-neutral-900 mb-3">奖项说明</h2>
                <div className="space-y-3">
                  {prizeItems.map((item, i) => (
                    <div key={`${item.body}-${i}`} className="border-l-2 border-neutral-200 pl-3">
                      {item.title && (
                        <div className="text-sm font-medium text-neutral-900">{item.title}</div>
                      )}
                      <p className={item.title ? 'mt-0.5 text-sm text-neutral-600 leading-relaxed' : 'text-sm text-neutral-600 leading-relaxed'}>
                        {item.body}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          )}
        </div>
      </div>

      {canInvite && (
        <HackathonInviteDrawer
          hackathon={hackathon}
          open={inviteOpen}
          onClose={() => setInviteOpen(false)}
        />
      )}

      {posterZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${hackathon.title} 活动海报`}
          onClick={() => setPosterZoomOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-neutral-950/85 p-4 sm:p-8 backdrop-blur-sm gap-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex items-center gap-2 rounded-full bg-neutral-900/95 border border-neutral-800 p-1 shadow-lg"
          >
            <button
              type="button"
              onClick={() => setZoomVariant('portrait')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                zoomVariant === 'portrait'
                  ? 'bg-brand-700 text-ink-fg'
                  : 'text-ink-fg/75 hover:text-ink-fg'
              }`}
            >
              竖版海报 (3:4)
            </button>
            <button
              type="button"
              onClick={() => setZoomVariant('landscape')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                zoomVariant === 'landscape'
                  ? 'bg-brand-700 text-ink-fg'
                  : 'text-ink-fg/75 hover:text-ink-fg'
              }`}
            >
              横版海报 (16:10)
            </button>
          </div>
          <a
            href={zoomVariant === 'portrait' ? posterSrc : landscapePosterSrc}
            download={`${hackathon.title}-${zoomVariant}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="rounded-full bg-neutral-0 px-4 py-2 text-sm font-semibold text-neutral-900"
          >保存海报 / 打开原图</a>
          <p className="text-xs text-neutral-0">若浏览器打开原图，请右键或长按保存，再发送给好友或发布朋友圈。</p>
          <button
            type="button"
            onClick={() => setPosterZoomOpen(false)}
            aria-label="关闭海报预览"
            className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900/90 text-neutral-0 hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomVariant === 'portrait' ? posterSrc : landscapePosterSrc}
            alt={hackathon.title}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[65vh] max-w-full sm:max-w-4xl w-auto rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
