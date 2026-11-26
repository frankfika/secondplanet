import './home-flow.css';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Seo } from '../../components/Seo';
import { Skeleton } from '../../components/ui/Skeleton';
import { buttonClassName } from '../../components/ui/Button';
import { QueryErrorState } from '../../components/QueryErrorState';
import { DAILY_PULSE_POSTS } from '../../components/AiTwitterPulseCard';
import { CourseMatchCard } from './CourseMatchCard';
import { OpenCsgXFeed } from './OpenCsgXFeed';
import {
  CourseCanvasView,
  DegreeCanvasView,
  HackathonCanvasView,
  InlineAuthPanel,
  InstructorCanvasView,
  MySpaceCanvasView,
  type LearnerMemory,
} from './CanvasDetailViews';
import api from '../../lib/api';
import { chatApi, streamChatMessage, stripSourceMarkers, type ChatSource } from '../../lib/chatApi';
import { instructorsApi, type InstructorSummary } from '../../lib/instructorsApi';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../lib/cn';

const MEMORY_STORAGE_KEY = 'sp_learner_memory';

const DEFAULT_MEMORY: LearnerMemory = {
  background: '有开发经验，正在转向 AI 应用工程',
  tracks: ['AI Agent', 'RAG 检索'],
  pace: '每周 6–10 小时',
  notes: ['偏好动手跑通真实项目', '关注近期黑客松组队'],
};

function loadLearnerMemory(): LearnerMemory {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return DEFAULT_MEMORY;
    const parsed = JSON.parse(raw) as Partial<LearnerMemory>;
    return {
      background: parsed.background || DEFAULT_MEMORY.background,
      tracks: Array.isArray(parsed.tracks) && parsed.tracks.length > 0 ? parsed.tracks : DEFAULT_MEMORY.tracks,
      pace: parsed.pace || DEFAULT_MEMORY.pace,
      notes: Array.isArray(parsed.notes) ? parsed.notes : DEFAULT_MEMORY.notes,
    };
  } catch {
    return DEFAULT_MEMORY;
  }
}

// =============================================================
// 数据类型定义
// =============================================================
interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  duration: string;
  instructor: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  costType: 'free' | 'paid' | 'charity';
  price: number;
  tags: string;
  rating: number;
  reviewCount: number;
}

interface Degree {
  id: string;
  title: string;
  description: string;
  icon: string;
  price: number;
  costType: 'free' | 'paid' | 'charity';
  courses?: Array<{ id: string; title: string; stepNumber: number }>;
  stats?: { courseCount: number; totalLessons: number; estimatedHours: number; totalLearners: number };
}

interface Hackathon {
  id: string;
  title: string;
  description: string;
  status: 'upcoming' | 'active' | 'judging' | 'finished' | 'cancelled';
  startDate: string | Date;
  endDate: string | Date;
  registerDeadline?: string | Date | null;
  location?: string | null;
  maxTeamSize: number;
  minTeamSize: number;
  _count?: { registrations?: number };
  myRegistration?: { id: string; status: string; reviewStatus?: string | null } | null;
}

interface SiteStats {
  activeLearners: number;
  totalCourses: number;
  totalProjects: number;
  totalDegrees: number;
  activeHackathonCount: number;
  currentTermLabel: string;
  featuredCourse: {
    id: string;
    title: string;
    description: string;
    level: string;
    duration: string;
    instructor: string;
    tags: string;
    thumbnail: string;
    // 后端实际返回 enrollmentCount / chapterCount / moduleCount
    enrollmentCount: number;
    chapterCount: number;
    moduleCount: number;
  } | null;
}

interface MyEnrollment {
  id: string;
  enrolledAt: string;
  courseId?: string | null;
  degreeId?: string | null;
  course: {
    id: string;
    title: string;
    thumbnail: string;
    duration: string;
    instructor: string;
    level: string;
  } | null;
  degree?: {
    id: string;
    title: string;
  } | null;
}

type DirectoryTab = 'hackathons' | 'courses' | 'instructors' | 'degrees' | 'updates';
type CanvasViewMode = 'list' | 'hackathon' | 'course' | 'instructor' | 'degree' | 'me' | 'auth';

interface CanvasRecommendationChip {
  label: string;
  meta: string;
  mode: 'hackathon' | 'course' | 'instructor' | 'degree';
  id: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pending?: boolean;
  streaming?: boolean;
  showMatcher?: boolean;
  chips?: CanvasRecommendationChip[];
}

// =============================================================
// 倒计时 Hook
// =============================================================
function useCountdown(startDate: string | Date, endDate?: string | Date, deadline?: string | Date | null) {
  return useMemo(() => {
    const start = new Date(startDate).getTime();
    const end = endDate ? new Date(endDate).getTime() : start + 7 * 24 * 3600 * 1000;
    const registerEnd = deadline ? new Date(deadline).getTime() : undefined;
    const now = Date.now();

    let target: number;
    let label: string;
    let ended = false;
    if (now < start) {
      target = start;
      label = '距开始';
    } else if (registerEnd !== undefined && now < registerEnd) {
      target = registerEnd;
      label = '距报名截止';
    } else if (now < end) {
      target = end;
      label = '距截止';
    } else {
      target = now;
      label = '已结束';
      ended = true;
    }
    const diff = Math.max(0, target - now);
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    return { days, hours, label, ended };
  }, [startDate, endDate, deadline]);
}

// =============================================================
// 基于记忆 + 当前阅读上下文的轻对话引擎（只做判断和打开右侧画布，不塞长表单）
// =============================================================
function buildPersonalChatReply(
  query: string,
  memory: LearnerMemory,
  catalog: {
    courses: Course[];
    hackathons: Hackathon[];
    degrees: Degree[];
    instructors: InstructorSummary[];
  },
  activeItemTitle?: string,
): { text: string; chips: CanvasRecommendationChip[] } {
  const q = query.trim().toLowerCase();
  const trackSummary = memory.tracks.join(' / ');

  if (q.includes('今日') || q.includes('ai 精选') || q.includes('前沿') || q.includes('x ')) {
    const top = DAILY_PULSE_POSTS[0];
    const matchedCourse = catalog.courses.find((c) => c.title.toLowerCase().includes('agent') || c.title.toLowerCase().includes('mcp'));
    return {
      text: `今天的 @SecondPlanetAI 每日重点是「${top.tag}」：\n${top.summary}\n工程落地建议：${top.takeaway}`,
      chips: matchedCourse
        ? [{ label: `在右侧打开《${matchedCourse.title}》`, meta: `${matchedCourse.instructor} · ${matchedCourse.duration}`, mode: 'course', id: matchedCourse.id }]
        : [],
    };
  }

  if (q.includes('黑客松') || q.includes('报名') || q.includes('赛题') || q.includes('组队')) {
    const chips: CanvasRecommendationChip[] = catalog.hackathons.slice(0, 2).map((h) => ({
      label: h.title,
      meta: `${h.location || '线上'} · ${h._count?.registrations ?? 0} 人报名`,
      mode: 'hackathon',
      id: h.id,
    }));
    const mainTitle = catalog.hackathons[0]?.title;
    return {
      text: mainTitle
        ? `结合你「${memory.background}」的背景，优先推荐直接报名「${mainTitle}」。你可以在右侧完整看到赛制、组队人数并提交报名表——填表过程中随时在这里问我切题思路。`
        : '近期赛事正在排期更新，稍后可留意右侧黑客松目录。',
      chips,
    };
  }

  if (q.includes('讲师') || q.includes('老师')) {
    const chips: CanvasRecommendationChip[] = catalog.instructors.slice(0, 3).map((i) => ({
      label: i.name,
      meta: i.title ?? '一线工程讲师',
      mode: 'instructor',
      id: i.slug,
    }));
    return {
      text: '站内讲师均来自一线 AI 工程团队，点击下方任意一位即可在右侧查看完整履历与全部主讲课程：',
      chips,
    };
  }

  if (q.includes('学位') || q.includes('路径') || q.includes('体系')) {
    const chips: CanvasRecommendationChip[] = catalog.degrees.slice(0, 3).map((d) => ({
      label: d.title,
      meta: `${d.stats?.courseCount ?? 0} 门课 · ${d.stats?.estimatedHours ?? 0}h`,
      mode: 'degree',
      id: d.id,
    }));
    return {
      text: `按你「${memory.pace}」的投入节奏，学位会把关联课程串成作品集。点下方任意学位即可在右侧看全部课程顺序：`,
      chips,
    };
  }

  // 默认按 query + memory + activeContext 推荐课程并可在右侧打开
  const keywords = [
    ...q.split(/[\s,，、；;]+/).filter((t) => t.length >= 2),
    ...memory.tracks.map((t) => t.toLowerCase()),
  ];

  const scored = catalog.courses
    .map((c) => {
      const hay = `${c.title} ${c.description} ${c.tags} ${c.instructor}`.toLowerCase();
      let score = c.costType === 'free' ? 2 : 0;
      for (const kw of keywords) {
        if (hay.includes(kw)) score += 6;
      }
      if (q.includes('免费') && c.costType === 'free') score += 10;
      if (activeItemTitle && hay.includes(activeItemTitle.slice(0, 6).toLowerCase())) score += 4;
      return { course: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const chips: CanvasRecommendationChip[] = scored.map(({ course }) => ({
    label: course.title,
    meta: `${course.instructor} · ${course.duration}`,
    mode: 'course',
    id: course.id,
  }));

  return {
    text: activeItemTitle
      ? `关于你右侧正在看的《${activeItemTitle}》，结合你「${memory.background}」和「${trackSummary}」偏好，可以重点对照下方关联课程推进实战；有具体章节疑问直接发给我即可。`
      : `结合你「${memory.background}」与「${trackSummary}」偏好（${memory.pace}），先挑下面这几门最贴近你当前阶段的实战课，点任意一条在右侧直接展开完整大纲并报名：`,
    chips,
  };
}

// =============================================================
// 主组件：个人学习悬浮工作区（4 档响应式 + 零外链 + 单一视觉焦点）
// =============================================================
const DIRECTORY_TABS: Array<{ key: DirectoryTab; label: string }> = [
  { key: 'hackathons', label: '黑客松' },
  { key: 'courses', label: '课程' },
  { key: 'instructors', label: '讲师' },
  { key: 'degrees', label: '学位' },
  { key: 'updates', label: '动态' },
];

export function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatSessionIdRef = useRef<string | null>(null);

  // URL 参数驱动右侧画布状态（支持浏览器前进/后退/分享，全程停在 /）
  const rawTab = searchParams.get('tab') as DirectoryTab | null;
  const activeTab: DirectoryTab =
    rawTab && ['hackathons', 'courses', 'instructors', 'degrees', 'updates'].includes(rawTab)
      ? rawTab
      : 'hackathons';
  const rawView = searchParams.get('view') as CanvasViewMode | null;
  const viewMode: CanvasViewMode =
    rawView && ['list', 'hackathon', 'course', 'instructor', 'degree', 'me', 'auth'].includes(rawView)
      ? rawView
      : 'list';
  const selectedId = searchParams.get('id') ?? '';

  const [filterText, setFilterText] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);
  const [paneLayout, setPaneLayout] = useState<'split' | 'chat-only' | 'canvas-only'>('split');
  const [inspireOpen, setInspireOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'chat' | 'canvas'>('chat');

  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [autoOpenSignupForId, setAutoOpenSignupForId] = useState<string | null>(null);
  const [returnTargetAfterAuth, setReturnTargetAfterAuth] = useState<{
    tab: DirectoryTab;
    view: CanvasViewMode;
    id?: string;
    autoOpenSignup?: boolean;
  } | null>(null);

  const [memory, setMemory] = useState<LearnerMemory>(loadLearnerMemory);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sp_update_alerts_enabled') === '1';
    } catch {
      return false;
    }
  });

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  // 数据拉取（完全沿用原有 API 契约）
  const statsQuery = useQuery({
    queryKey: ['site', 'stats'],
    queryFn: async () => {
      const { data } = await api.get<SiteStats>('/api/v1/site/stats');
      return data;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const enrollmentsQuery = useQuery({
    queryKey: ['home', 'my-enrollment', user?.id],
    queryFn: async () => {
      const { data } = await api.get<MyEnrollment[]>('/api/v1/enrollments/me');
      return data;
    },
    enabled: !!user,
    retry: 1,
    staleTime: 60_000,
  });

  const coursesQuery = useQuery({
    queryKey: ['home', 'courses'],
    queryFn: async () => {
      const { data } = await api.get<Course[]>('/api/v1/courses?sort=popular');
      return data;
    },
    retry: 1,
    staleTime: 60_000,
  });

  const hackathonsQuery = useQuery({
    queryKey: ['home', 'hackathons', user?.id],
    queryFn: async () => {
      const now = Date.now();
      const upcoming = await hackathonsApi.getAll({ status: 'upcoming' });
      const active = (await hackathonsApi.getAll({ status: 'active' }))
        .filter((h) => now <= new Date(h.endDate).getTime())
        .sort(
          (a, b) =>
            new Date(a.registerDeadline ?? a.startDate).getTime() -
            new Date(b.registerDeadline ?? b.startDate).getTime(),
        );
      return [...active, ...upcoming] as Hackathon[];
    },
    retry: 1,
    staleTime: 60_000,
  });

  const degreesQuery = useQuery({
    queryKey: ['home', 'degrees'],
    queryFn: async () => {
      const { data } = await api.get<Degree[]>('/api/v1/degrees');
      return data;
    },
    retry: 1,
    staleTime: 60_000,
  });

  const instructorsQuery = useQuery({
    queryKey: ['home', 'instructors'],
    queryFn: () => instructorsApi.list({ limit: 20, sort: 'orderIndex' }),
    retry: 1,
    staleTime: 60_000,
  });

  const courses = coursesQuery.data ?? [];
  const hackathons = hackathonsQuery.data ?? [];
  const degrees = degreesQuery.data ?? [];
  const instructors = instructorsQuery.data?.items ?? [];
  const mainHackathon = hackathons[0];
  const mainCountdown = useCountdown(
    mainHackathon?.startDate ?? new Date(),
    mainHackathon?.endDate,
    mainHackathon?.registerDeadline,
  );

  // URL 状态导航 helper（全站零跳页，全部在当前 / 完成）
  const setCanvasRoute = useCallback(
    (next: { tab?: DirectoryTab; view?: CanvasViewMode; id?: string }) => {
      const params = new URLSearchParams(searchParams);
      if (next.tab) params.set('tab', next.tab);
      if (next.view && next.view !== 'list') params.set('view', next.view);
      else params.delete('view');
      if (next.id) params.set('id', next.id);
      else params.delete('id');
      setSearchParams(params);
      setPaneLayout((prev) => (prev === 'chat-only' ? 'split' : prev));
      setMobilePane('canvas');
    },
    [searchParams, setSearchParams],
  );

  const openEntityInCanvas = useCallback(
    (mode: 'hackathon' | 'course' | 'instructor' | 'degree', id: string) => {
      const tabMap: Record<typeof mode, DirectoryTab> = {
        hackathon: 'hackathons',
        course: 'courses',
        instructor: 'instructors',
        degree: 'degrees',
      };
      setCanvasRoute({ tab: tabMap[mode], view: mode, id });
    },
    [setCanvasRoute],
  );

  const resetToLanding = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setMessages([]);
    setPaneLayout('split');
    setInspireOpen(false);
    setMobilePane('chat');
    setSearchParams({});
  }, [setSearchParams]);

  const updateMemory = useCallback((updater: (prev: LearnerMemory) => LearnerMemory) => {
    setMemory((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleAlerts = () => {
    const next = !alertsEnabled;
    setAlertsEnabled(next);
    try {
      localStorage.setItem('sp_update_alerts_enabled', next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleRequireAuth = useCallback(
    (reason: string, options?: { autoOpenSignup?: boolean }) => {
      setAuthReason(reason);
      setReturnTargetAfterAuth({
        tab: activeTab,
        view: viewMode === 'auth' ? 'list' : viewMode,
        id: selectedId || undefined,
        autoOpenSignup: options?.autoOpenSignup,
      });
      setCanvasRoute({ view: 'auth' });
    },
    [activeTab, selectedId, setCanvasRoute, viewMode],
  );

  // 当前右侧查看的条目标题（用于左栏动态感知上下文）
  const activeContextTitle = useMemo(() => {
    if (viewMode === 'course' && selectedId) {
      return courses.find((c) => c.id === selectedId)?.title ?? statsQuery.data?.featuredCourse?.title;
    }
    if (viewMode === 'hackathon' && selectedId) {
      return hackathons.find((h) => h.id === selectedId)?.title;
    }
    if (viewMode === 'instructor' && selectedId) {
      return instructors.find((i) => i.slug === selectedId)?.name;
    }
    if (viewMode === 'degree' && selectedId) {
      return degrees.find((d) => d.id === selectedId)?.title;
    }
    return undefined;
  }, [courses, degrees, hackathons, instructors, selectedId, statsQuery.data?.featuredCourse?.title, viewMode]);

  const scrollChatBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      const el = chatScrollRef.current;
      if (el && typeof el.scrollTo === 'function') {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    });
  }, []);

  const openMatcherInChat = useCallback(() => {
    const stamp = Date.now();
    setMessages((prev) => [
      ...prev,
      { id: `u-m-${stamp}`, role: 'user', text: '30 秒帮我匹配学习方向' },
      {
        id: `a-m-${stamp}`,
        role: 'assistant',
        text: '选好这 3 个问题，我会把结论自动存进你的学习记忆，并挑出最适合的课程与黑客松：',
        showMatcher: true,
      },
    ]);
    setMobilePane('chat');
    scrollChatBottom();
  }, [scrollChatBottom]);

  const ask = useCallback(
    async (rawText: string) => {
      const q = rawText.trim();
      if (!q || streaming) return;

      if (q.includes('30 秒') || q.includes('3 步') || q.includes('匹配路线') || q.includes('帮我选方向')) {
        setInput('');
        openMatcherInChat();
        return;
      }

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const userId = `u-${Date.now()}`;
      const botId = `a-${Date.now() + 1}`;
      setInput('');
      setStreaming(true);
      setMobilePane('chat');
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text: q },
        { id: botId, role: 'assistant', text: '', pending: true, streaming: true },
      ]);
      scrollChatBottom();

      // 已登录：带上记忆上下文和当前右栏焦点，走真实 SSE 对话流
      if (user) {
        try {
          let sessionId = chatSessionIdRef.current;
          if (!sessionId) {
            const session = await chatApi.createSession(q.slice(0, 32));
            sessionId = session.sessionId;
            chatSessionIdRef.current = sessionId;
          }
          const contextNote = `（用户学习记忆：${memory.background}；关注：${memory.tracks.join('、')}；节奏：${memory.pace}${activeContextTitle ? `；当前右侧正在查看：《${activeContextTitle}》` : ''}）`;
          let accumulated = '';
          let done = false;
          let streamErr: string | null = null;

          await streamChatMessage(
            sessionId,
            `${q}\n${contextNote}`,
            {
              onDelta: (text) => {
                accumulated += text;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === botId
                      ? { ...m, pending: false, streaming: true, text: stripSourceMarkers(accumulated) }
                      : m,
                  ),
                );
              },
              onDone: (ev) => {
                done = true;
                const local = buildPersonalChatReply(q, memory, { courses, hackathons, degrees, instructors }, activeContextTitle);
                const sseChips: CanvasRecommendationChip[] = (ev.sources ?? [])
                  .filter((s: ChatSource) => s.type === 'course' || s.type === 'degree' || s.type === 'hackathon')
                  .map((s: ChatSource) => ({
                    label: s.title,
                    meta: s.type === 'course' ? '课程' : s.type === 'degree' ? '学位' : '黑客松',
                    mode: s.type as 'course' | 'degree' | 'hackathon',
                    id: s.id,
                  }));
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === botId
                      ? {
                          ...m,
                          pending: false,
                          streaming: false,
                          text: stripSourceMarkers(ev.content || accumulated) || local.text,
                          chips: sseChips.length > 0 ? sseChips : local.chips,
                        }
                      : m,
                  ),
                );
              },
              onError: (ev) => {
                streamErr = ev.message || '回答失败';
              },
            },
            ac.signal,
          );
          if (streamErr) throw new Error(streamErr);
          if (done) {
            setStreaming(false);
            scrollChatBottom();
            return;
          }
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') {
            setMessages((prev) =>
              prev.map((m) => (m.id === botId ? { ...m, pending: false, streaming: false } : m)),
            );
            setStreaming(false);
            return;
          }
        }
      }

      // 访客态或未配置 AI Key 时：基于个人记忆 + 真实站内数据平滑流式回复
      const local = buildPersonalChatReply(q, memory, { courses, hackathons, degrees, instructors }, activeContextTitle);
      const chars = Array.from(local.text);
      let idx = 0;
      const step = Math.max(2, Math.ceil(chars.length / 20));

      const pump = () => {
        if (ac.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, pending: false, streaming: false } : m)),
          );
          setStreaming(false);
          return;
        }
        idx = Math.min(chars.length, idx + step);
        const partial = chars.slice(0, idx).join('');
        const finished = idx >= chars.length;

        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId
              ? {
                  ...m,
                  pending: false,
                  streaming: !finished,
                  text: partial,
                  ...(finished ? { chips: local.chips } : {}),
                }
              : m,
          ),
        );
        if (finished) {
          setStreaming(false);
          scrollChatBottom();
        } else {
          window.setTimeout(pump, 16);
        }
      };

      window.setTimeout(pump, 100);
    },
    [activeContextTitle, courses, degrees, hackathons, instructors, memory, openMatcherInChat, scrollChatBottom, streaming, user],
  );

  // `/` 快捷聚焦，Esc 中断流
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && streaming) {
        abortRef.current?.abort();
        return;
      }
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [streaming]);

  // 已参与 / 已报名的条目集合（登录后自动置顶展示）
  const enrollments = useMemo(() => enrollmentsQuery.data ?? [], [enrollmentsQuery.data]);
  const enrolledCourseIds = useMemo(
    () => new Set(enrollments.map((e) => e.course?.id ?? e.courseId).filter(Boolean) as string[]),
    [enrollments],
  );
  const enrolledDegreeIds = useMemo(
    () => new Set(enrollments.map((e) => e.degree?.id ?? e.degreeId).filter(Boolean) as string[]),
    [enrollments],
  );
  const myInstructorNames = useMemo(
    () => new Set(enrollments.map((e) => e.course?.instructor).filter(Boolean) as string[]),
    [enrollments],
  );
  const registeredHackathonMap = useMemo(() => {
    const map = new Map<string, { status: string; reviewStatus?: string | null }>();
    for (const h of hackathons) {
      if (h.myRegistration && h.myRegistration.status === 'registered') {
        map.set(h.id, h.myRegistration);
      }
    }
    return map;
  }, [hackathons]);

  const primaryCourseEnrollment = useMemo(() => enrollments.find((e) => !!e.course) ?? null, [enrollments]);
  const primaryRegisteredHackathon = useMemo(
    () => hackathons.find((h) => registeredHackathonMap.has(h.id)) ?? null,
    [hackathons, registeredHackathonMap],
  );
  const primaryRegisteredCountdown = useCountdown(
    primaryRegisteredHackathon?.startDate ?? new Date(),
    primaryRegisteredHackathon?.endDate,
    primaryRegisteredHackathon?.registerDeadline,
  );

  // 过滤右侧简洁目录行（已报名 / 在学 / 跟学过的条目自动排到最前）
  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    let rows: Array<{
      id: string;
      mode: 'hackathon' | 'course' | 'instructor' | 'degree';
      title: string;
      meta: string;
      participated: boolean;
      badge?: string;
    }> = [];

    if (activeTab === 'hackathons') {
      const list = q
        ? hackathons.filter((h) => `${h.title} ${h.location ?? ''}`.toLowerCase().includes(q))
        : hackathons;
      rows = list.map((h) => {
        const reg = registeredHackathonMap.get(h.id);
        const badge = reg
          ? reg.reviewStatus === 'pending'
            ? '已报名 · 待审核'
            : reg.reviewStatus === 'rejected'
              ? '需补充报名'
              : '已报名'
          : undefined;
        return {
          id: h.id,
          mode: 'hackathon' as const,
          title: h.title,
          meta: `${h.status === 'active' ? '进行中' : '即将开放'} · ${h._count?.registrations ?? 0} 人报名`,
          participated: !!reg,
          badge,
        };
      });
    } else if (activeTab === 'courses') {
      const list = q
        ? courses.filter((c) => `${c.title} ${c.instructor} ${c.tags}`.toLowerCase().includes(q))
        : courses;
      rows = list.map((c) => {
        const isEnrolled = enrolledCourseIds.has(c.id);
        return {
          id: c.id,
          mode: 'course' as const,
          title: c.title,
          meta: `${c.instructor} · ${c.duration} · ${c.costType === 'free' ? '免费' : `¥${Number(c.price).toFixed(0)}`}`,
          participated: isEnrolled,
          badge: isEnrolled ? '在学' : undefined,
        };
      });
    } else if (activeTab === 'instructors') {
      const list = q
        ? instructors.filter((i) => `${i.name} ${i.title ?? ''} ${i.company ?? ''}`.toLowerCase().includes(q))
        : instructors;
      rows = list.map((i) => {
        const followed = myInstructorNames.has(i.name);
        return {
          id: i.slug,
          mode: 'instructor' as const,
          title: i.name,
          meta: `${i.title ?? '工程讲师'}${i.company ? ` · ${i.company}` : ''}`,
          participated: followed,
          badge: followed ? '我跟学过' : undefined,
        };
      });
    } else {
      const list = q ? degrees.filter((d) => d.title.toLowerCase().includes(q)) : degrees;
      rows = list.map((d) => {
        const joined = enrolledDegreeIds.has(d.id);
        return {
          id: d.id,
          mode: 'degree' as const,
          title: d.title,
          meta: `${d.stats?.courseCount ?? 0} 门课 · ${d.stats?.estimatedHours ?? 0}h`,
          participated: joined,
          badge: joined ? '已加入' : undefined,
        };
      });
    }

    return [...rows].sort((a, b) => Number(b.participated) - Number(a.participated));
  }, [
    activeTab,
    courses,
    degrees,
    enrolledCourseIds,
    enrolledDegreeIds,
    filterText,
    hackathons,
    instructors,
    myInstructorNames,
    registeredHackathonMap,
  ]);

  const myRows = useMemo(() => (user ? filteredRows.filter((r) => r.participated) : []), [filteredRows, user]);
  const discoverRows = useMemo(
    () => (user ? filteredRows.filter((r) => !r.participated) : filteredRows),
    [filteredRows, user],
  );
  const visibleDiscoverRows = showAllRows ? discoverRows : discoverRows.slice(0, 4);

  const activeSectionTitle: Record<DirectoryTab, string> = {
    hackathons: '黑客松',
    courses: '实战课程',
    instructors: '一线讲师',
    degrees: '系统学位',
    updates: '官方动态',
  };

  const myGroupTitle: Record<DirectoryTab, string> = {
    hackathons: '我报名的黑客松',
    courses: '我在学的课程',
    instructors: '我跟学的讲师',
    degrees: '我在读的学位',
    updates: '官方动态',
  };

  // 右侧画布主体渲染（宽屏右栏 / 窄屏单栏切换共用唯一 DOM 实例，跨断点零状态丢失）
  const renderRightCanvas = () => (
    <div className="sp-right-pane">
      {/* 居中磨砂胶囊导航 + 左侧展开对话（仅左侧收起时） / 右侧收起右侧（仅双栏时） */}
      <div className="sp-right-topbar">
        <div className="sp-desktop-only items-center justify-start justify-self-start">
          {paneLayout === 'canvas-only' && (
            <button
              type="button"
              onClick={() => setPaneLayout('split')}
              aria-label="展开对话"
              title="恢复双栏"
              className="sp-pill-toggle-btn sp-desktop-only"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-brand-700" />
              <span>展开对话</span>
            </button>
          )}
        </div>
        <div className="sp-glass-tabs" role="tablist" aria-label="发现目录切换">
          {DIRECTORY_TABS.map((t) => {
            const active = viewMode === 'list' && activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilterText('');
                  setShowAllRows(false);
                  setCanvasRoute({ tab: t.key, view: 'list' });
                }}
                className={cn(
                  'px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors',
                  active
                    ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900',
                )}
              >
                {t.label}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={viewMode === 'me'}
            onClick={() => setCanvasRoute({ view: 'me' })}
            className={cn(
              'px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors',
              viewMode === 'me'
                ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900',
            )}
          >
            我的
          </button>
        </div>

        <div className="sp-desktop-only items-center justify-end gap-1.5 justify-self-end">
          {paneLayout === 'split' && (
            <button
              type="button"
              onClick={() => setPaneLayout('chat-only')}
              aria-label="收起右侧"
              title="收起右侧，专注对话"
              className="sp-circle-btn"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="sp-right-scroll sp-scroll">
        {viewMode === 'list' && activeTab === 'updates' && (
          <div className="sp-right-content-width">
            <OpenCsgXFeed
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
            />
          </div>
        )}

        {viewMode === 'list' && activeTab !== 'updates' && (
          <div className="sp-pane-enter space-y-5 sp-right-content-width">
            {/* 区块标题 + 轻量搜索筛选 */}
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-neutral-900 tracking-tight">
                {activeSectionTitle[activeTab]}
              </h2>
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="筛选…"
                aria-label="筛选当前目录"
                className="w-32 sm:w-44 px-3 py-1.5 rounded-full bg-neutral-0/80 border border-neutral-0/90 text-xs text-neutral-900 outline-none focus:border-brand-500 shadow-sm"
              />
            </div>

            {!user && (
              <div className="sp-login-hint-bar">
                <span className="truncate">登录后自动置顶你报名的黑客松与在学课程</span>
                <button
                  type="button"
                  onClick={() => handleRequireAuth('登录后可将你报名的黑客松与在学课程自动置顶显示')}
                  className="text-xs font-semibold text-brand-700 hover:underline shrink-0"
                >
                  立即登录 ›
                </button>
              </div>
            )}

            {/* 已参与条目置顶区（登录后且有报名/在学记录时优先展示在最前面） */}
            {user && myRows.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-brand-700 px-1">
                  <span className="font-semibold">{myGroupTitle[activeTab]}</span>
                  <span className="font-mono">{myRows.length} 项</span>
                </div>
                <div className="sp-glass-group">
                  {myRows.map((row) => (
                    <button
                      key={`my-${row.mode}-${row.id}`}
                      type="button"
                      onClick={() => openEntityInCanvas(row.mode, row.id)}
                      className="sp-list-row"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="sp-row-title text-sm font-semibold text-neutral-900 truncate transition-colors">
                            {row.title}
                          </span>
                          {row.badge && <span className="sp-status-badge">{row.badge}</span>}
                        </div>
                        <div className="text-xs text-neutral-500 font-mono mt-0.5 truncate">{row.meta}</div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 1. 今日焦点卡（已参与用户优先显示进行中赛事/在学课程） */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-neutral-600 px-1">
                {activeTab === 'hackathons' && user && primaryRegisteredHackathon
                  ? '我的参赛焦点'
                  : user && primaryCourseEnrollment?.course
                    ? '继续我的学习'
                    : '今日焦点'}
              </div>
              {activeTab === 'hackathons' && user && primaryRegisteredHackathon ? (
                <div className="sp-focal-card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5 text-brand-700 font-semibold">
                      <span className="sp-live-dot" />
                      <span>已报名 · 参赛准备中</span>
                    </span>
                    <span className="text-neutral-500">
                      {primaryRegisteredCountdown.ended
                        ? '已结束'
                        : `${primaryRegisteredCountdown.label} ${primaryRegisteredCountdown.days} 天 ${primaryRegisteredCountdown.hours} 小时`}
                    </span>
                  </div>
                  <h1 className="text-xl font-bold tracking-tight text-neutral-900 leading-snug">
                    {primaryRegisteredHackathon.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-600 line-clamp-2 leading-relaxed">
                    {primaryRegisteredHackathon.description}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openEntityInCanvas('hackathon', primaryRegisteredHackathon.id)}
                      className={buttonClassName({ variant: 'primary', size: 'md' })}
                    >
                      进入参赛工作台
                    </button>
                    <span className="text-xs text-neutral-500 font-mono">
                      {primaryRegisteredHackathon._count?.registrations ?? 0} 人已报名 ·{' '}
                      {primaryRegisteredHackathon.location || '线上'}
                    </span>
                  </div>
                </div>
              ) : user && primaryCourseEnrollment?.course ? (
                <div className="sp-focal-card space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-brand-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="sp-live-dot" />
                      <span>最近学到</span>
                    </span>
                    <span className="text-neutral-500">{primaryCourseEnrollment.course.duration}</span>
                  </div>
                  <h1 className="text-xl font-bold tracking-tight text-neutral-900 leading-snug">
                    {primaryCourseEnrollment.course.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-600">
                    主讲：{primaryCourseEnrollment.course.instructor} · 随时继续看章节，或在左侧向小星发问
                  </p>
                  <div className="pt-1 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openEntityInCanvas('course', primaryCourseEnrollment.course!.id)}
                      className={buttonClassName({ variant: 'primary', size: 'md' })}
                    >
                      继续学习
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaneLayout((prev) => (prev === 'canvas-only' ? 'split' : prev));
                        void ask(`我上次在学《${primaryCourseEnrollment.course!.title}》，帮我回顾关键思路`);
                      }}
                      className="text-xs font-medium text-neutral-500 hover:text-brand-700 transition-colors"
                    >
                      让小星串讲回顾 ›
                    </button>
                  </div>
                </div>
              ) : hackathonsQuery.isLoading ? (
                <div className="sp-focal-card">
                  <Skeleton variant="rectangle" className="h-32 w-full rounded-xl" />
                </div>
              ) : mainHackathon ? (
                <div className="sp-focal-card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5 text-brand-700 font-semibold">
                      <span className="sp-live-dot" />
                      <span>黑客松开放中</span>
                    </span>
                    <span className="text-neutral-500">
                      {mainCountdown.ended
                        ? '已结束'
                        : `${mainCountdown.label} ${mainCountdown.days} 天 ${mainCountdown.hours} 小时`}
                    </span>
                  </div>

                  <h1 className="text-xl font-bold tracking-tight text-neutral-900 leading-snug">
                    {mainHackathon.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-600 line-clamp-2 leading-relaxed">
                    {mainHackathon.description}
                  </p>

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoOpenSignupForId(mainHackathon.id);
                        openEntityInCanvas('hackathon', mainHackathon.id);
                      }}
                      className={buttonClassName({ variant: 'primary', size: 'md' })}
                    >
                      立即报名
                    </button>
                    <span className="text-xs text-neutral-500 font-mono">
                      {mainHackathon._count?.registrations ?? 0} 人已报名 · {mainHackathon.location || '线上'}
                    </span>
                  </div>
                </div>
              ) : statsQuery.data?.featuredCourse ? (
                <div className="sp-focal-card space-y-3">
                  <div className="text-xs font-mono text-brand-700 font-semibold">推荐实战课</div>
                  <h1 className="text-xl font-bold text-neutral-900">
                    {statsQuery.data.featuredCourse.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-600 line-clamp-2">
                    {statsQuery.data.featuredCourse.description}
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => openEntityInCanvas('course', statsQuery.data!.featuredCourse!.id)}
                      className={buttonClassName({ variant: 'primary', size: 'md' })}
                    >
                      查看完整大纲
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* 2. 柔白分组浮层目录（其余发现条目） */}
            {(discoverRows.length > 0 || filteredRows.length === 0 || (activeTab === 'courses' && coursesQuery.isError)) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-neutral-600 px-1">
                  <span className="font-medium">
                    {user && myRows.length > 0 ? `探索更多${activeSectionTitle[activeTab]}` : `全部${activeSectionTitle[activeTab]}`}
                  </span>
                  {discoverRows.length > 0 && <span className="font-mono text-neutral-500">{discoverRows.length} 项</span>}
                </div>

                {activeTab === 'courses' && coursesQuery.isError ? (
                  <QueryErrorState error={coursesQuery.error} onRetry={() => void coursesQuery.refetch()} />
                ) : filteredRows.length === 0 ? (
                  <div className="sp-glass-group py-8 text-center text-xs text-neutral-500">当前筛选下暂无条目</div>
                ) : (
                  <div className="sp-glass-group">
                    {visibleDiscoverRows.map((row) => (
                      <button
                        key={`${row.mode}-${row.id}`}
                        type="button"
                        onClick={() => openEntityInCanvas(row.mode, row.id)}
                        className="sp-list-row"
                      >
                        <div className="min-w-0">
                          <div className="sp-row-title text-sm font-semibold text-neutral-900 truncate transition-colors">
                            {row.title}
                          </div>
                          <div className="text-xs text-neutral-500 font-mono mt-0.5 truncate">{row.meta}</div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                      </button>
                    ))}

                    {discoverRows.length > 4 && (
                      <div className="px-3.5 py-2 border-t border-neutral-200/45">
                        <button
                          type="button"
                          onClick={() => setShowAllRows((v) => !v)}
                          className="text-xs font-medium text-brand-700 hover:underline"
                        >
                          {showAllRows ? '收起列表' : `展开全部 ${discoverRows.length} 项`}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {viewMode === 'course' && selectedId && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <CourseCanvasView
              courseId={selectedId}
              isCanvasMaximized={paneLayout === 'canvas-only'}
              onToggleCanvasMaximize={() =>
                setPaneLayout((prev) => (prev === 'canvas-only' ? 'split' : 'canvas-only'))
              }
              onBack={() => {
                setPaneLayout('split');
                setCanvasRoute({ tab: 'courses', view: 'list' });
              }}
              onOpenInstructor={(slug) => openEntityInCanvas('instructor', slug)}
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
              onRequireAuth={handleRequireAuth}
              onEnrolled={(title) =>
                updateMemory((prev) => ({
                  ...prev,
                  notes: [`已加入课程：《${title}》`, ...prev.notes.filter((n) => !n.includes(title))].slice(0, 6),
                }))
              }
            />
          </div>
        )}

        {viewMode === 'hackathon' && selectedId && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <HackathonCanvasView
              hackathonId={selectedId}
              autoOpenSignup={autoOpenSignupForId === selectedId}
              onConsumeAutoOpen={() => setAutoOpenSignupForId(null)}
              learnerMemory={memory}
              onBack={() => {
                setAutoOpenSignupForId(null);
                setPaneLayout('split');
                setCanvasRoute({ tab: 'hackathons', view: 'list' });
              }}
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
              onRequireAuth={handleRequireAuth}
              onRegistered={(title) => {
                void queryClient.invalidateQueries({ queryKey: ['home', 'hackathons'] });
                updateMemory((prev) => ({
                  ...prev,
                  notes: [`已报名黑客松：${title}`, ...prev.notes.filter((n) => !n.includes(title))].slice(0, 6),
                }));
              }}
            />
          </div>
        )}

        {viewMode === 'instructor' && selectedId && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <InstructorCanvasView
              slug={selectedId}
              onBack={() => {
                setPaneLayout('split');
                setCanvasRoute({ tab: 'instructors', view: 'list' });
              }}
              onOpenCourse={(courseId) => openEntityInCanvas('course', courseId)}
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
            />
          </div>
        )}

        {viewMode === 'degree' && selectedId && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <DegreeCanvasView
              degreeId={selectedId}
              onBack={() => {
                setPaneLayout('split');
                setCanvasRoute({ tab: 'degrees', view: 'list' });
              }}
              onOpenCourse={(courseId) => openEntityInCanvas('course', courseId)}
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
            />
          </div>
        )}

        {viewMode === 'me' && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <MySpaceCanvasView
              memory={memory}
              updateMemory={updateMemory}
              alertsEnabled={alertsEnabled}
              onToggleAlerts={toggleAlerts}
              onBack={() => {
                setPaneLayout('split');
                setCanvasRoute({ view: 'list' });
              }}
              onOpenCourse={(courseId) => openEntityInCanvas('course', courseId)}
              onOpenAuth={() => handleRequireAuth('登录后可将选课与偏好记录跨设备保留')}
              onAskAbout={(prompt) => {
                setPaneLayout('split');
                setMobilePane('chat');
                void ask(prompt);
              }}
            />
          </div>
        )}

        {viewMode === 'auth' && (
          <div className="sp-detail-surface sp-pane-enter sp-right-content-width">
            <InlineAuthPanel
              reason={authReason}
              onSuccess={() => {
                const target = returnTargetAfterAuth;
                setReturnTargetAfterAuth(null);
                if (target && target.view !== 'list' && target.id) {
                  if (target.autoOpenSignup && target.view === 'hackathon') {
                    setAutoOpenSignupForId(target.id);
                  }
                  setCanvasRoute({ tab: target.tab, view: target.view, id: target.id });
                } else {
                  setCanvasRoute({ view: 'me' });
                }
              }}
              onCancel={() => {
                const target = returnTargetAfterAuth;
                setReturnTargetAfterAuth(null);
                if (target) {
                  setCanvasRoute({ tab: target.tab, view: target.view, id: target.id });
                } else {
                  setCanvasRoute({ view: 'list' });
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="sp-shell text-neutral-900">
      <Seo
        title="SecondPlanet — 个人 AI 学习空间"
        description="用实战课程与真实黑客松，把 AI 能力做成看得见的作品。"
        path="/"
      />

      {/* ============================================================
       * 窗外极简顶部品牌栏（小 Logo + 窄屏切换 + 我的/登录）
       * ============================================================ */}
      <header className="sp-brand-bar">
        <button
          type="button"
          onClick={resetToLanding}
          className="inline-flex items-center gap-2 text-xs font-medium text-neutral-600 hover:text-neutral-900 transition-colors"
          aria-label="SecondPlanet 回到初始对话"
        >
          <span className="w-5 h-5 rounded-full bg-brand-700 text-ink-fg flex items-center justify-center">
            <Sparkles className="w-3 h-3" />
          </span>
          <span className="tracking-tight font-semibold text-neutral-800">SecondPlanet</span>
        </button>

        {/* 手机端（< 860px）：对话 | 发现 双态原生切换 */}
        <div className="min-[860px]:hidden inline-flex items-center rounded-full bg-neutral-0 border border-neutral-200/80 p-0.5 text-xs shadow-sm">
          <button
            type="button"
            onClick={() => setMobilePane('chat')}
            className={cn(
              'px-3 py-1 rounded-full transition-colors',
              mobilePane === 'chat' ? 'bg-neutral-900 text-neutral-0 font-semibold' : 'text-neutral-600',
            )}
          >
            对话
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('canvas')}
            className={cn(
              'px-3 py-1 rounded-full transition-colors',
              mobilePane === 'canvas' ? 'bg-neutral-900 text-neutral-0 font-semibold' : 'text-neutral-600',
            )}
          >
            发现
          </button>
        </div>

        {/* 右侧：唯一「我的 / 登录」入口 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCanvasRoute({ view: 'me' })}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-0 border border-neutral-200/80 text-xs font-medium text-neutral-700 hover:border-brand-500 shadow-sm transition-colors"
          >
            {user ? (
              <>
                <span className="w-4 h-4 rounded-full bg-brand-700 text-ink-fg text-[10px] font-bold flex items-center justify-center">
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span>{user.name}</span>
              </>
            ) : (
              <span>我的 / 登录</span>
            )}
          </button>
        </div>
      </header>

      {/* ============================================================
       * 居中左右双圆角悬浮面板（>=860px 默认并排，左右右上角与课程播放器互为 toggle）
       * ============================================================ */}
      <div
        className={cn(
          'sp-window',
          paneLayout === 'chat-only' && 'is-right-collapsed',
          paneLayout === 'canvas-only' && 'is-left-collapsed',
          mobilePane === 'chat' ? 'is-mobile-chat' : 'is-mobile-canvas',
        )}
      >
        {/* 左栏：轻盈个人对话流（柔雾底色 + 悬浮白卡片） */}
        <section className="sp-left-pane" aria-label="AI 个人学习对话">
          <div className="sp-left-header">
            <div />
            <div className="sp-companion-pill">
              <span className="w-5 h-5 rounded-full bg-brand-700 text-ink-fg flex items-center justify-center">
                <Sparkles className="w-3 h-3" />
              </span>
              <span>小星</span>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={resetToLanding}
                  aria-label="新对话"
                  title="新对话"
                  className="sp-circle-btn"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              {paneLayout === 'chat-only' ? (
                <button
                  type="button"
                  onClick={() => setPaneLayout('split')}
                  aria-label="展开右侧"
                  title="展开右侧工作区"
                  className="sp-pill-toggle-btn sp-desktop-only"
                >
                  <PanelRightOpen className="w-3.5 h-3.5 text-brand-700" />
                  <span>展开右侧</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPaneLayout('canvas-only')}
                  aria-label="收起左侧"
                  title="收起左侧，放大右侧"
                  className="sp-circle-btn sp-desktop-only"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div ref={chatScrollRef} className="sp-scroll flex-1 min-h-0 overflow-y-auto flex flex-col">
            {messages.length === 0 ? (
              <div className="sp-left-inner flex-1 flex flex-col justify-center">
                {/* 精简引导开场：1 句轻量问候 + 1 条 30 秒匹配路线入口 */}
                <div className="sp-feed-card">
                  <p className="text-sm text-neutral-900 leading-relaxed">
                    {user
                      ? `你好，${user.name}。今天想学什么，或者聊聊哪个方向？`
                      : '你好，我是小星。告诉我你想学什么，我帮你挑课或规划路线。'}
                  </p>

                  <button
                    type="button"
                    onClick={openMatcherInChat}
                    className="sp-inline-action-card"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 truncate">
                          30 秒匹配我的学习路线
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                          根据基础与每周时间，筛出最适合的方向
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="sp-left-inner space-y-4">
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex flex-col items-end">
                      <div className="sp-msg-user">{m.text}</div>
                    </div>
                  ) : (
                    <div key={m.id} className="space-y-2.5">
                      <div className="sp-msg-assistant">
                        {m.pending ? (
                          <span className="sp-dots" aria-label="小星思考中">
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : (
                          <p className="whitespace-pre-line">
                            {m.text}
                            {m.streaming && <span className="sp-caret" aria-hidden="true" />}
                          </p>
                        )}
                      </div>

                      {m.showMatcher && (
                        <CourseMatchCard
                          courses={courses}
                          hackathons={hackathons}
                          onComplete={(summary) =>
                            updateMemory((prev) => ({
                              ...prev,
                              background: summary.stageLabel,
                              pace: summary.paceLabel.split(' · ')[0] || prev.pace,
                              notes: [`已测评主攻：${summary.trackLabel}`, ...prev.notes].slice(0, 5),
                            }))
                          }
                          onAskPlan={(prompt) => void ask(prompt)}
                        />
                      )}

                      {m.chips && m.chips.length > 0 && (
                        <div className="space-y-1.5 pt-0.5">
                          {m.chips.map((chip) => (
                            <button
                              key={`${chip.mode}-${chip.id}`}
                              type="button"
                              onClick={() => openEntityInCanvas(chip.mode, chip.id)}
                              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-neutral-0 hover:bg-brand-50/70 border border-neutral-200/70 text-left shadow-sm transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-neutral-900 truncate">{chip.label}</div>
                                <div className="text-[11px] text-neutral-500 font-mono truncate">{chip.meta}</div>
                              </div>
                              <span className="text-[11px] font-medium text-brand-700 shrink-0">打开详情 ›</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ),
                )}
              </div>
            )}
          </div>

          {/* 左栏底部：右上角「+ 灵感」悬浮胶囊 + 柔白输入框 */}
          <div className="sp-left-composer-area shrink-0 space-y-2">
            {inspireOpen && (
              <div className="flex flex-wrap gap-1.5 px-1">
                <button
                  type="button"
                  onClick={() => {
                    setInspireOpen(false);
                    openMatcherInChat();
                  }}
                  className="sp-brief-pill"
                >
                  30 秒匹配路线
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspireOpen(false);
                    setCanvasRoute({ tab: 'hackathons', view: 'list' });
                    void ask('最近有哪些黑客松适合我参加并直接报名？');
                  }}
                  className="sp-brief-pill"
                >
                  带我挑黑客松并报名
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspireOpen(false);
                    setCanvasRoute({ tab: 'courses', view: 'list' });
                    void ask('推荐一门适合我的实战课');
                  }}
                  className="sp-brief-pill"
                >
                  推荐适合我的实战课
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-1">
              {activeContextTitle ? (
                <button
                  type="button"
                  onClick={() => void ask(`围绕我现在看的《${activeContextTitle}》，给我几条实操建议`)}
                  className="text-xs text-brand-700 font-medium hover:underline truncate max-w-[240px]"
                >
                  聊聊《{activeContextTitle}》
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setInspireOpen((v) => !v)}
                className="sp-inspire-pill"
              >
                <Sparkles className="w-3 h-3 text-brand-700" />
                <span>灵感</span>
              </button>
            </div>

            <form
              className="sp-pill-composer"
              onSubmit={(e) => {
                e.preventDefault();
                if (streaming) {
                  abortRef.current?.abort();
                  return;
                }
                void ask(input);
              }}
            >
              <button
                type="button"
                onClick={() => setInspireOpen((v) => !v)}
                aria-label="展开快捷灵感"
                className="text-neutral-400 hover:text-brand-700 transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>

              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                placeholder={
                  activeContextTitle
                    ? `问小星关于《${activeContextTitle}》的问题…`
                    : '和小星聊聊选课、学习路线或黑客松…'
                }
                aria-label="向小星发送消息"
              />

              <button
                type="submit"
                className="sp-send-orb"
                disabled={!streaming && !input.trim()}
                aria-label={streaming ? '停止生成' : '发送消息'}
                title={streaming ? '停止生成' : '发送消息'}
              >
                {streaming ? <Square className="w-3.5 h-3.5" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </section>

        {/* 右栏画布唯一 DOM 实例 */}
        <section className="sp-pane-canvas-slot min-w-0 min-h-0 h-full overflow-hidden" aria-label="发现与完整操作画布">
          {renderRightCanvas()}
        </section>
      </div>
    </div>
  );
}
