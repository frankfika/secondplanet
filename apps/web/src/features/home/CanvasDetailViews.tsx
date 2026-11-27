import { useContext, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  BellRing,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GraduationCap,
  Heart,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  Sparkles,
  Sun,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { NanoDegreeWithPath } from '@secondplanet/shared-types';
import api from '../../lib/api';
import { AuthContext } from '../../lib/auth/AuthContext';
import { extractErrorMessage } from '../../lib/apiError';
import { parseStringList } from '../../lib/courseTags';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { instructorsApi } from '../../lib/instructorsApi';
import { isDirectVideoUrl, normalizeEmbeddedVideoUrl } from '../../lib/videoUrl';
import { useAuthStore } from '../../stores/authStore';
import { useTheme, useThemeStore } from '../../stores/themeStore';
import { useWebAssistantStore } from '../../stores/webAssistantStore';
import { buttonClassName } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { PurchaseModal } from '../degrees/PurchaseModal';
import { ParticipantHub } from '../hackathons/ParticipantHub';
import { RegistrationForm } from '../hackathons/RegistrationFlow';
import { isActiveRegistration, isApproved, participantApi, REVIEW_LABELS } from '../hackathons/participantApi';
import {
  BOOKMARK_STORAGE_KEY,
  DAILY_PULSE_POSTS,
  LIKE_STORAGE_KEY,
} from '../../components/AiTwitterPulseCard';
import { cn } from '../../lib/cn';
import { CourseCoverArt } from './WorkspaceCovers';

export interface LearnerMemory {
  background: string;
  tracks: string[];
  pace: string;
  notes: string[];
}

export const BACKGROUND_PRESETS = [
  '刚入门 AI 应用，希望快速跑通首个项目',
  '有开发经验，正在转向 AI 应用工程',
  '已在做大模型项目，希望深挖架构与微调',
];

export const TRACK_OPTIONS = ['AI Agent', 'RAG 检索', '微调部署', '多模态应用', '黑客松实战'];
export const PACE_OPTIONS = ['每周 3–5 小时', '每周 6–10 小时', '每周 10+ 小时'];

interface CanvasLesson {
  id: string;
  title: string;
  description?: string;
  videoUrl?: string;
  isPreview?: boolean;
  orderIndex: number;
}

interface CanvasChapter {
  id: string;
  title: string;
  description?: string;
  orderIndex: number;
  lessons: CanvasLesson[];
}

interface CanvasCourseDetail {
  id: string;
  title: string;
  description: string;
  learningPoints?: string;
  tags?: string | null;
  instructor: string;
  level: string;
  duration: string;
  costType: 'free' | 'paid' | 'charity';
  price: number;
  chapters?: CanvasChapter[];
  courseLinks?: Array<{
    id: string;
    role: string;
    instructor: { id: string; slug: string; name: string; title?: string | null; avatarUrl?: string | null };
  }>;
}

interface EnrollmentRow {
  id: string;
  courseId?: string;
  course?: { id: string; title: string; instructor: string; duration: string; level: string } | null;
}

function readStoredSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

// =============================================================
// 0. 顶部统一返回条（所有 Canvas 子视图共享）
// =============================================================
export function CanvasSubHeader({
  label,
  onBack,
  onAsk,
}: {
  label: string;
  onBack: () => void;
  onAsk?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-neutral-200/70">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-brand-700 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>返回目录</span>
      </button>
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono text-neutral-400">{label}</span>
        {onAsk && (
          <button
            type="button"
            onClick={onAsk}
            className="text-xs font-medium text-brand-700 hover:underline"
          >
            问问小星
          </button>
        )}
      </div>
    </div>
  );
}

// =============================================================
// 1. 原地登录 / 注册面板（成功后自动续接未完动作，零跳页）
// =============================================================
export function InlineAuthPanel({
  reason,
  onSuccess,
  onCancel,
  embedded = false,
}: {
  reason?: string;
  onSuccess: () => void;
  onCancel?: () => void;
  embedded?: boolean;
}) {
  const authCtx = useContext(AuthContext);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authCtx) {
      setError('当前环境未挂载认证上下文');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        if (!name.trim()) {
          setError('请输入昵称或姓名');
          setSubmitting(false);
          return;
        }
        await api.post('/api/v1/auth/register', {
          email: email.trim(),
          password,
          name: name.trim(),
        });
      }
      await authCtx.signIn({ kind: 'local', email: email.trim(), password });
      onSuccess();
    } catch (err) {
      setError(extractErrorMessage(err, mode === 'login' ? '邮箱或密码有误，请重试' : '注册失败，请检查邮箱或密码强度'));
    } finally {
      setSubmitting(false);
    }
  };

  const formContent = (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-neutral-900">
          {mode === 'login' ? '登录 SecondPlanet' : '注册学习账号'}
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          {reason || '登录后即可提交黑客松报名、保存课程进度，并在完成后继续刚才的操作。'}
        </p>
      </div>

      <div className="inline-flex rounded-full bg-neutral-100 p-1 text-xs">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={cn(
            'px-4 py-1 rounded-full transition-colors',
            mode === 'login' ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm' : 'text-neutral-600',
          )}
        >
          登录
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
          }}
          className={cn(
            'px-4 py-1 rounded-full transition-colors',
            mode === 'register' ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm' : 'text-neutral-600',
          )}
        >
          注册新账号
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {mode === 'register' && (
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">姓名 / 昵称</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="怎么称呼你"
              className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 border border-neutral-200 text-sm text-neutral-900 outline-none focus:border-brand-500"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">邮箱</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 border border-neutral-200 text-sm text-neutral-900 outline-none focus:border-brand-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">密码</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? '至少 6 位密码' : '输入密码'}
            className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 border border-neutral-200 text-sm text-neutral-900 outline-none focus:border-brand-500"
          />
        </div>

        {error && <p className="text-xs text-danger-700 bg-danger-100/70 px-3 py-2 rounded-xl">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {submitting ? '正在处理…' : mode === 'login' ? '登录并继续' : '注册并继续'}
          </button>

          {import.meta.env.DEV && mode === 'login' && (
            <button
              type="button"
              onClick={() => {
                setEmail('student@test.com');
                setPassword('123456');
              }}
              className="text-xs text-brand-700 hover:underline font-mono"
            >
              填入演示账号
            </button>
          )}
        </div>
      </form>
    </div>
  );

  if (embedded) {
    return formContent;
  }

  return (
    <div className="sp-pane-enter">
      <CanvasSubHeader label="账号登录与继续" onBack={onCancel ?? (() => {})} />

      <div className="sp-focal-card max-w-md mx-auto">
        {formContent}
      </div>
    </div>
  );
}

// =============================================================
// 2. 完整课程详情 + 全量章节试看 + 一键加入 / 购买弹窗
// =============================================================
export function CourseCanvasView({
  courseId,
  onBack,
  onOpenInstructor,
  onAskAbout,
  onRequireAuth,
  onEnrolled,
  isCanvasMaximized,
  onToggleCanvasMaximize,
}: {
  courseId: string;
  onBack: () => void;
  onOpenInstructor: (slug: string, name: string) => void;
  onAskAbout: (prompt: string) => void;
  onRequireAuth: (reason: string) => void;
  onEnrolled: (title: string) => void;
  isCanvasMaximized?: boolean;
  onToggleCanvasMaximize?: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [openChapterIds, setOpenChapterIds] = useState<Set<string>>(new Set());
  const [activeLesson, setActiveLesson] = useState<CanvasLesson | null>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const courseQuery = useQuery({
    queryKey: ['course', courseId],
    queryFn: async () => {
      const { data } = await api.get<CanvasCourseDetail>(`/api/v1/courses/${courseId}`);
      return data;
    },
    retry: 1,
    staleTime: 60_000,
  });

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', 'me'],
    queryFn: async () => {
      const { data } = await api.get<EnrollmentRow[]>('/api/v1/enrollments/me');
      return data;
    },
    enabled: !!user,
    retry: 0,
    staleTime: 60_000,
  });

  const enrollFreeMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/enrollments/courses/${courseId}/free`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['enrollments', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['home', 'my-enrollment'] });
      if (courseQuery.data?.title) {
        onEnrolled(courseQuery.data.title);
      }
    },
  });

  const course = courseQuery.data;
  const enrolled = !!enrollmentsQuery.data?.some((e) => e.courseId === courseId || e.course?.id === courseId);
  const points = parseStringList(course?.learningPoints);
  const chapters = course?.chapters ?? [];

  const toggleChapter = (id: string) => {
    setOpenChapterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (courseQuery.isLoading) {
    return (
      <div className="sp-pane-enter space-y-4">
        <CanvasSubHeader label="课程详情" onBack={onBack} />
        <Skeleton variant="rectangle" className="h-44 w-full rounded-2xl" />
        <Skeleton variant="text" count={5} />
      </div>
    );
  }

  if (!course) {
    return (
      <div className="sp-pane-enter">
        <CanvasSubHeader label="课程详情" onBack={onBack} />
        <div className="sp-focal-card text-center py-8 text-sm text-neutral-600">暂未找到该课程详情。</div>
      </div>
    );
  }

  const instructorSlug = course.courseLinks?.[0]?.instructor?.slug;
  const handlePrimaryAction = () => {
    if (!user) {
      onRequireAuth(`登录后即可一键加入《${course.title}》并记录学习进度`);
      return;
    }
    if (enrolled) {
      const firstLesson = chapters[0]?.lessons?.[0];
      if (firstLesson) {
        setOpenChapterIds((prev) => new Set(prev).add(chapters[0].id));
        setActiveLesson(firstLesson);
      }
      return;
    }
    if (course.costType === 'paid') {
      setPurchaseOpen(true);
      return;
    }
    enrollFreeMutation.mutate();
  };

  return (
    <div className="sp-pane-enter space-y-5">
      <CanvasSubHeader
        label="完整课程"
        onBack={onBack}
        onAsk={() => onAskAbout(`结合我的背景，拆解《${course.title}》适合我重点攻克哪些章节？`)}
      />

      {/* 唯一视觉焦点头卡片 */}
      <div className="sp-focal-card space-y-3.5">
        <CourseCoverArt
          variant="detail"
          title={course.title}
          tags={course.tags ?? course.level}
          topicLabel={parseStringList(course.tags)[0] || course.level}
          priceLabel={
            course.costType === 'free'
              ? '免费课程'
              : course.costType === 'charity'
                ? '公益课程'
                : `¥${Number(course.price).toFixed(0)}`
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 font-mono">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-brand-700" />
            <Clock className="w-3.5 h-3.5 text-neutral-400" />
            <span>
              {course.level} · {course.duration} · {chapters.length} 章
            </span>
          </span>
          <span className="font-semibold text-brand-700">
            {course.costType === 'free'
              ? '免费课程'
              : course.costType === 'charity'
                ? '公益课程'
                : `¥${Number(course.price).toFixed(0)}`}
          </span>
        </div>

        <h2 className="text-xl font-bold text-neutral-900 leading-snug">{course.title}</h2>
        <p className="text-sm text-neutral-600 leading-relaxed">{course.description}</p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {instructorSlug ? (
            <button
              type="button"
              onClick={() => onOpenInstructor(instructorSlug, course.instructor)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:text-brand-700"
            >
              <UserIcon className="w-3.5 h-3.5 text-brand-700" />
              <span>主讲：{course.instructor} ›</span>
            </button>
          ) : (
            <span className="text-xs text-neutral-500">主讲：{course.instructor}</span>
          )}

          <button
            type="button"
            disabled={enrollFreeMutation.isPending}
            onClick={handlePrimaryAction}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {enrollFreeMutation.isPending
              ? '正在加入…'
              : enrolled
                ? '已加入 · 打开首节课时'
                : !user
                  ? '登录并加入课程'
                  : course.costType === 'paid'
                    ? `立即购买 · ¥${Number(course.price).toFixed(0)}`
                    : '免费加入学习'}
          </button>
        </div>
      </div>

      {/* 完整学习目标 */}
      {points.length > 0 && (
        <div className="px-1 space-y-2">
          <h3 className="text-xs font-semibold text-neutral-700">学完这门课你将掌握</h3>
          <ul className="sp-two-col text-xs text-neutral-700">
            {points.map((pt, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0 mt-0.5" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 原地课时试看 / 内容查看器 */}
      {activeLesson && (
        <div className="sp-focal-card space-y-2.5 border-brand-300">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-brand-700 truncate">
              当前查看课时 · {activeLesson.title}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onToggleCanvasMaximize && (
                <button
                  type="button"
                  onClick={onToggleCanvasMaximize}
                  className="sp-desktop-only items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-50 border border-neutral-200/80 text-[11px] font-medium text-neutral-700 hover:text-brand-700 hover:border-brand-500 transition-colors"
                >
                  {isCanvasMaximized ? (
                    <>
                      <Minimize2 className="w-3 h-3" />
                      <span>恢复双栏</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3" />
                      <span>全宽播放</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveLesson(null)}
                className="text-xs text-neutral-400 hover:text-neutral-700"
              >
                收起
              </button>
            </div>
          </div>
          {activeLesson.description && (
            <p className="text-xs text-neutral-600 leading-relaxed">{activeLesson.description}</p>
          )}
          {activeLesson.videoUrl ? (
            isDirectVideoUrl(activeLesson.videoUrl) ? (
              <video
                controls
                className={cn(
                  'w-full rounded-xl bg-neutral-950',
                  isCanvasMaximized ? 'max-h-[62vh]' : 'max-h-64',
                )}
                src={activeLesson.videoUrl}
              />
            ) : (
              <iframe
                title={activeLesson.title}
                src={normalizeEmbeddedVideoUrl(activeLesson.videoUrl)}
                className="w-full aspect-video rounded-xl border border-neutral-200"
                allowFullScreen
              />
            )
          ) : (
            <div className="rounded-xl bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600">
              本课时以图文与代码实践为主，你可以随时在左侧问小星讲解这一节的核心步骤。
            </div>
          )}
        </div>
      )}

      {/* 全量章节大纲（折叠展开，不截断） */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold text-neutral-700">全部课程大纲（{chapters.length} 章）</h3>
          <button
            type="button"
            onClick={() =>
              setOpenChapterIds((prev) =>
                prev.size === chapters.length ? new Set() : new Set(chapters.map((c) => c.id)),
              )
            }
            className="text-[11px] text-brand-700 hover:underline"
          >
            {openChapterIds.size === chapters.length ? '全部收起' : '全部展开'}
          </button>
        </div>

        <div className="divide-y divide-neutral-200/70 border-y border-neutral-200/70">
          {chapters.map((ch, idx) => {
            const expanded = openChapterIds.has(ch.id) || (idx === 0 && openChapterIds.size === 0);
            return (
              <div key={ch.id} className="py-2.5">
                <button
                  type="button"
                  onClick={() => toggleChapter(ch.id)}
                  className="w-full flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-semibold text-neutral-900 hover:text-brand-700"
                >
                  <span>
                    {/^第\s*\d+\s*章/.test(ch.title.trim()) ? ch.title : `第 ${idx + 1} 章 · ${ch.title}`}
                  </span>
                  <ChevronDown
                    className={cn('w-4 h-4 text-neutral-400 transition-transform', expanded && 'rotate-180')}
                  />
                </button>
                {expanded && ch.lessons && (
                  <div className="mt-2 pl-3 space-y-1">
                    {ch.lessons.map((lesson, lIdx) => {
                      const canPreview = lesson.isPreview || enrolled || course.costType !== 'paid';
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => {
                            if (!canPreview) {
                              handlePrimaryAction();
                              return;
                            }
                            setActiveLesson(lesson);
                          }}
                          className="w-full flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg text-left text-xs text-neutral-700 hover:bg-neutral-0/80 transition-colors"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Play className="w-3 h-3 text-brand-700 shrink-0" />
                            <span className="truncate">
                              {/^\d+\.\d+\s*/.test(lesson.title.trim())
                                ? lesson.title
                                : `${idx + 1}.${lIdx + 1} ${lesson.title}`}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono text-brand-700 shrink-0">
                            {lesson.isPreview ? '试看' : canPreview ? '查看' : '报名后解锁'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {purchaseOpen && (
        <PurchaseModal
          open={purchaseOpen}
          onClose={() => setPurchaseOpen(false)}
          type="course"
          itemId={course.id}
          title={course.title}
          price={Number(course.price)}
          costType={course.costType}
        />
      )}
    </div>
  );
}

// =============================================================
// 3. 完整黑客松详情 + 原地报名表 + 组队提交闭环
// =============================================================
export function HackathonCanvasView({
  hackathonId,
  onBack,
  onAskAbout,
  onRequireAuth,
  onRegistered,
  autoOpenSignup = false,
  onConsumeAutoOpen,
  learnerMemory,
}: {
  hackathonId: string;
  onBack: () => void;
  onAskAbout: (prompt: string) => void;
  onRequireAuth: (reason: string, options?: { autoOpenSignup?: boolean }) => void;
  onRegistered: (title: string) => void;
  autoOpenSignup?: boolean;
  onConsumeAutoOpen?: () => void;
  learnerMemory?: LearnerMemory;
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [showSignupForm, setShowSignupForm] = useState(false);
  const [sectionTab, setSectionTab] = useState<'overview' | 'team' | 'submission' | 'rules'>('overview');

  const detailQuery = useQuery({
    queryKey: ['hackathon', hackathonId],
    queryFn: () => hackathonsApi.getById(hackathonId),
    retry: 1,
    staleTime: 30_000,
  });

  const regQuery = useQuery({
    queryKey: ['hackathon-registration', hackathonId],
    queryFn: () => participantApi.getMyRegistration(hackathonId),
    enabled: !!user && !!hackathonId,
    retry: 0,
    staleTime: 30_000,
  });

  const cancelMutation = useMutation({
    mutationFn: () => hackathonsApi.cancelRegistration(hackathonId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['hackathon-registration', hackathonId] });
      void queryClient.invalidateQueries({ queryKey: ['hackathon', hackathonId] });
      void queryClient.invalidateQueries({ queryKey: ['home', 'hackathons'] });
      setShowSignupForm(false);
    },
  });

  const detail = detailQuery.data;
  const activeReg = isActiveRegistration(regQuery.data) ? regQuery.data : null;

  const closed =
    !!detail &&
    ((!!detail.registerDeadline && new Date(detail.registerDeadline).getTime() < Date.now()) ||
      detail.status === 'cancelled' ||
      detail.status === 'finished' ||
      detail.status === 'judging');

  useEffect(() => {
    if (!autoOpenSignup || !detail) return;
    if (user && !activeReg && !closed && !regQuery.isLoading) {
      setShowSignupForm(true);
      onConsumeAutoOpen?.();
    } else if (!user || activeReg || closed) {
      onConsumeAutoOpen?.();
    }
  }, [activeReg, autoOpenSignup, closed, detail, onConsumeAutoOpen, regQuery.isLoading, user]);

  // 基于当前用户账号与学习记忆生成安全预填值
  const smartPrefill = useMemo(() => {
    const prefill: Record<string, string | string[]> = {};
    if (!detail?.registrationFields) return prefill;
    for (const f of detail.registrationFields) {
      const hint = `${f.id} ${f.label}`.toLowerCase();
      if (user?.name && (hint.includes('name') || hint.includes('nick') || hint.includes('姓名') || hint.includes('昵称'))) {
        prefill[f.id] = user.name;
      } else if (learnerMemory?.tracks?.length && f.options?.length) {
        const matched = f.options.filter((opt) =>
          learnerMemory.tracks.some((t) => opt.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(opt.toLowerCase())),
        );
        if (f.type === 'select' && matched[0]) prefill[f.id] = matched[0];
        if (f.type === 'multiselect' && matched.length > 0) prefill[f.id] = matched;
      }
    }
    return prefill;
  }, [detail?.registrationFields, learnerMemory?.tracks, user?.name]);

  if (detailQuery.isLoading) {
    return (
      <div className="sp-pane-enter space-y-4">
        <CanvasSubHeader label="黑客松详情" onBack={onBack} />
        <Skeleton variant="rectangle" className="h-44 w-full rounded-2xl" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="sp-pane-enter">
        <CanvasSubHeader label="黑客松详情" onBack={onBack} />
        <div className="sp-focal-card text-center py-8 text-sm text-neutral-600">暂未找到该场黑客松信息。</div>
      </div>
    );
  }

  const startStr = new Date(detail.startDate).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  const endStr = new Date(detail.endDate).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  const deadlineStr = detail.registerDeadline
    ? new Date(detail.registerDeadline).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
    : '开赛前';

  const approved = isApproved(activeReg);
  const statusText =
    detail.status === 'active'
      ? '进行中'
      : detail.status === 'upcoming'
        ? '即将开放'
        : detail.status === 'finished' || detail.status === 'judging'
          ? '已结束'
          : detail.status;
  const regBadgeText = activeReg?.reviewStatus ? REVIEW_LABELS[activeReg.reviewStatus] : '已报名';

  const handleOpenSignup = () => {
    if (!user) {
      onRequireAuth(`登录后将自动展开《${detail.title}》报名表，已填内容也会自动保存`, { autoOpenSignup: true });
      return;
    }
    setSectionTab('overview');
    setShowSignupForm(true);
  };

  const hasExtraRules = !!(detail.prizes || detail.rules || detail.submissionRequirements);
  const tabs: Array<{ key: 'overview' | 'team' | 'submission' | 'rules'; label: string; locked?: boolean }> = activeReg
    ? [
        { key: 'overview', label: '报名信息' },
        { key: 'team', label: '组队协作', locked: !approved },
        { key: 'submission', label: '作品提交', locked: !approved },
        ...(hasExtraRules ? [{ key: 'rules' as const, label: '赛制与奖项' }] : []),
      ]
    : [
        { key: 'overview', label: '报名参赛' },
        ...(hasExtraRules ? [{ key: 'rules' as const, label: '赛制与奖项' }] : []),
      ];

  const activeTabSafe = tabs.some((t) => t.key === sectionTab) ? sectionTab : 'overview';

  return (
    <div className="sp-pane-enter space-y-5">
      <CanvasSubHeader
        label="黑客松完整流程"
        onBack={onBack}
        onAsk={() => onAskAbout(`帮我分析《${detail.title}》的赛题切入点和组队建议`)}
      />

      {/* 无嵌套边框的扁平头部信息区 */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 font-mono">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-brand-700" />
            <span className="text-brand-700 font-semibold">{statusText}</span>
            <span>·</span>
            <MapPin className="w-3 h-3" />
            <span>{detail.location || '线上'}</span>
            <span>·</span>
            <span>{detail._count?.registrations ?? 0} 人已报名</span>
            <span>·</span>
            <span>{startStr}–{endStr}</span>
            <span>·</span>
            <span>{detail.minTeamSize}–{detail.maxTeamSize} 人组队</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-neutral-900 leading-snug">{detail.title}</h2>
          {activeReg && (
            <div className="flex items-center gap-3 shrink-0">
              <span className="sp-status-badge">{regBadgeText}</span>
              {activeReg.status !== 'cancelled' && (
                <button
                  type="button"
                  disabled={cancelMutation.isPending}
                  onClick={() => cancelMutation.mutate()}
                  className="text-xs text-neutral-400 hover:text-danger-700 transition-colors"
                >
                  {cancelMutation.isPending ? '取消中…' : '取消报名'}
                </button>
              )}
            </div>
          )}
        </div>

        <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-line">{detail.description}</p>
      </div>

      {/* 全页面唯一内部分段栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/70 pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-neutral-100 p-1 text-xs">
          {tabs.map((t) => {
            const selected = activeTabSafe === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSectionTab(t.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 transition-colors',
                  selected
                    ? 'bg-neutral-0 text-neutral-900 font-semibold shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900',
                )}
              >
                {t.locked && <Lock className="w-3 h-3 text-neutral-400" />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* 主行动已集中在下方报名 CTA 卡; 这里只在非报名 tab(赛制与奖项)保留入口, 避免同一页两个相同的报名按钮 */}
        {!activeReg && !showSignupForm && activeTabSafe !== 'overview' && (
          <button
            type="button"
            disabled={closed}
            onClick={handleOpenSignup}
            className={buttonClassName({ variant: 'primary', size: 'sm' })}
          >
            {closed ? '报名已关闭' : !user ? '登录并填写报名表' : '立即填写报名表'}
          </button>
        )}
      </div>

      {/* Tab 1A: 未报名 -> 引导概览或扁平填表区 */}
      {!activeReg && activeTabSafe === 'overview' && (
        user && showSignupForm ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">填写参赛报名表</h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">草稿实时保存，提交后直接解锁组队与作品提交</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignupForm(false)}
                className="text-xs text-neutral-400 hover:text-neutral-700"
              >
                收起
              </button>
            </div>
            <RegistrationForm
              hackathonId={detail.id}
              fields={detail.registrationFields ?? []}
              variant="canvas"
              enableDraft
              initialPrefill={smartPrefill}
              onAskAiAssist={(fieldLabel) =>
                onAskAbout(`我要报名《${detail.title}》，请帮我围绕我的背景写一段简短清晰的「${fieldLabel}」，控制在 150 字以内`)
              }
              onSuccess={() => {
                setShowSignupForm(false);
                setSectionTab('overview');
                void queryClient.invalidateQueries({ queryKey: ['hackathon-registration', detail.id] });
                void queryClient.invalidateQueries({ queryKey: ['hackathon', detail.id] });
                void queryClient.invalidateQueries({ queryKey: ['home', 'hackathons'] });
                onRegistered(detail.title);
              }}
              onCancel={() => setShowSignupForm(false)}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-50 border border-neutral-200/70 px-4 py-3.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-neutral-900">
                  {closed ? '本次赛事当前已停止新报名' : `报名截止：${deadlineStr}`}
                </div>
                <div className="text-xs text-neutral-500">
                  站内 1 分钟填表直报 · 支持 {detail.minTeamSize}–{detail.maxTeamSize} 人组队与在线提交作品
                </div>
              </div>
              {!closed && (
                <button
                  type="button"
                  onClick={handleOpenSignup}
                  className={buttonClassName({ variant: 'primary', size: 'md' })}
                >
                  {!user ? '登录并填写报名表' : '立即填写报名表'}
                </button>
              )}
            </div>
          </div>
        )
      )}

      {/* Tab 1B/2/3: 已报名 -> 无边框嵌入式参赛工作台 */}
      {activeReg && (activeTabSafe === 'overview' || activeTabSafe === 'team' || activeTabSafe === 'submission') && (
        <ParticipantHub
          hackathon={detail}
          embeddedInCanvas
          activeCanvasTab={activeTabSafe}
          onSelectCanvasTab={(nextTab) => setSectionTab(nextTab)}
          onRequireAuth={(reason) => onRequireAuth(reason)}
          onRegister={() => setShowSignupForm(true)}
        />
      )}

      {/* Tab 4: 赛制、奖项与提交要求 */}
      {activeTabSafe === 'rules' && (
        <div className="space-y-3 text-xs sm:text-sm text-neutral-700 leading-relaxed">
          {detail.prizes && (
            <div className="rounded-xl bg-brand-50/55 border border-brand-100 p-3.5 whitespace-pre-line">
              <div className="font-semibold text-brand-900 mb-1">赛事奖项</div>
              {detail.prizes}
            </div>
          )}
          {detail.rules && (
            <div className="rounded-xl bg-neutral-50 border border-neutral-200/70 p-3.5 whitespace-pre-line">
              <div className="font-semibold text-neutral-900 mb-1">参赛规则</div>
              {detail.rules}
            </div>
          )}
          {detail.submissionRequirements && (
            <div className="rounded-xl bg-neutral-50 border border-neutral-200/70 p-3.5 whitespace-pre-line">
              <div className="font-semibold text-neutral-900 mb-1">提交材料清单</div>
              {detail.submissionRequirements}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================
// 4. 完整讲师详情（原地展示 + 点击课程直接进 CourseCanvasView）
// =============================================================
export function InstructorCanvasView({
  slug,
  onBack,
  onOpenCourse,
  onAskAbout,
}: {
  slug: string;
  onBack: () => void;
  onOpenCourse: (courseId: string) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const detailQuery = useQuery({
    queryKey: ['instructor', slug],
    queryFn: () => instructorsApi.getBySlug(slug),
    retry: 1,
    staleTime: 60_000,
  });

  const detail = detailQuery.data;

  if (detailQuery.isLoading) {
    return (
      <div className="sp-pane-enter space-y-4">
        <CanvasSubHeader label="讲师主页" onBack={onBack} />
        <Skeleton variant="rectangle" className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="sp-pane-enter">
        <CanvasSubHeader label="讲师主页" onBack={onBack} />
        <div className="sp-focal-card text-center py-8 text-sm text-neutral-600">暂未找到该讲师信息。</div>
      </div>
    );
  }

  return (
    <div className="sp-pane-enter space-y-5">
      <CanvasSubHeader
        label="讲师履历"
        onBack={onBack}
        onAsk={() => onAskAbout(`基于我的背景，帮我挑一门 ${detail.name} 老师最适合我先学的课`)}
      />

      <div className="sp-focal-card space-y-3.5">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-full bg-brand-700 text-ink-fg text-lg font-bold flex items-center justify-center shrink-0 overflow-hidden">
            {detail.avatarUrl ? (
              <img src={detail.avatarUrl} alt={detail.name} className="w-full h-full object-cover" />
            ) : (
              detail.name.charAt(0)
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-neutral-900">{detail.name}</h2>
            <p className="text-xs sm:text-sm text-neutral-500">
              {detail.title ?? '一线工程讲师'}
              {detail.company ? ` · ${detail.company}` : ''}
              {detail.yearsOfExperience ? ` · ${detail.yearsOfExperience} 年经验` : ''}
            </p>
          </div>
        </div>

        {detail.bio && <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-line">{detail.bio}</p>}

        {detail.expertiseLinks && detail.expertiseLinks.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {detail.expertiseLinks.map((el) => (
              <span
                key={el.expertise.id}
                className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-xs text-neutral-700"
              >
                {el.expertise.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {detail.courseLinks && detail.courseLinks.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-neutral-700 px-1 mb-2">主讲课程</h3>
          {detail.courseLinks.map((cl) => (
            <button
              key={cl.id}
              type="button"
              onClick={() => onOpenCourse(cl.course.id)}
              className="sp-list-row"
            >
              <div className="min-w-0">
                <div className="sp-row-title text-sm font-semibold text-neutral-900 truncate transition-colors">
                  {cl.course.title}
                </div>
                <div className="text-xs text-neutral-500 font-mono">
                  {cl.course.level} · {cl.course.duration}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// =============================================================
// 5. 完整学位路径详情（原地展示 + 点击课程直接进 CourseCanvasView）
// =============================================================
export function DegreeCanvasView({
  degreeId,
  onBack,
  onOpenCourse,
  onAskAbout,
}: {
  degreeId: string;
  onBack: () => void;
  onOpenCourse: (courseId: string) => void;
  onAskAbout: (prompt: string) => void;
}) {
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const degreeQuery = useQuery({
    queryKey: ['degree', degreeId],
    queryFn: async () => {
      const { data } = await api.get<NanoDegreeWithPath>(`/api/v1/degrees/${degreeId}`);
      return data;
    },
    retry: 1,
    staleTime: 60_000,
  });

  const degree = degreeQuery.data;

  if (degreeQuery.isLoading) {
    return (
      <div className="sp-pane-enter space-y-4">
        <CanvasSubHeader label="学位路径" onBack={onBack} />
        <Skeleton variant="rectangle" className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  if (!degree) {
    return (
      <div className="sp-pane-enter">
        <CanvasSubHeader label="学位路径" onBack={onBack} />
        <div className="sp-focal-card text-center py-8 text-sm text-neutral-600">暂未找到该学位信息。</div>
      </div>
    );
  }

  return (
    <div className="sp-pane-enter space-y-5">
      <CanvasSubHeader
        label="学位能力图谱"
        onBack={onBack}
        onAsk={() => onAskAbout(`根据我的基础，学完「${degree.title}」一般需要几周？`)}
      />

      <div className="sp-focal-card space-y-3">
        <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
          <span className="inline-flex items-center gap-1.5 text-brand-700 font-semibold">
            <GraduationCap className="w-4 h-4" />
            <span>系统化能力学位</span>
          </span>
          <span>
            {degree.stats?.courseCount ?? 0} 门课 · 约 {degree.stats?.estimatedHours ?? 0} 小时
          </span>
        </div>
        <h2 className="text-xl font-bold text-neutral-900">{degree.title}</h2>
        <p className="text-sm text-neutral-600 leading-relaxed">{degree.description}</p>

        {degree.costType === 'paid' && (
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => setPurchaseOpen(true)}
              className={buttonClassName({ variant: 'primary', size: 'md' })}
            >
              加入完整学位 · ¥{Number(degree.price).toFixed(0)}
            </button>
          </div>
        )}
      </div>

      {degree.courses && degree.courses.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-neutral-700 px-1 mb-2">修读路径顺序</h3>
          {degree.courses.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onOpenCourse(c.id)}
              className="sp-list-row"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-mono text-brand-700 font-semibold shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="sp-row-title text-sm font-semibold text-neutral-900 truncate transition-colors">
                  {c.title}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {purchaseOpen && (
        <PurchaseModal
          open={purchaseOpen}
          onClose={() => setPurchaseOpen(false)}
          type="degree"
          itemId={degree.id}
          title={degree.title}
          price={Number(degree.price)}
          costType={degree.costType}
        />
      )}
    </div>
  );
}

// =============================================================
// 6. 原地「我的空间」：账号、已学课程、记忆偏好、每日简报、主题切换
// =============================================================
export function MySpaceCanvasView({
  memory,
  updateMemory,
  alertsEnabled,
  onToggleAlerts,
  onBack,
  onOpenCourse,
  onOpenAuth,
  onAskAbout,
}: {
  memory: LearnerMemory;
  updateMemory: (updater: (prev: LearnerMemory) => LearnerMemory) => void;
  alertsEnabled: boolean;
  onToggleAlerts: () => void;
  onBack: () => void;
  onOpenCourse: (courseId: string) => void;
  onOpenAuth: () => void;
  onAskAbout: (prompt: string) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const authCtx = useContext(AuthContext);
  const theme = useTheme();
  const toggleTheme = useThemeStore((s) => s.toggle);
  const [newNote, setNewNote] = useState('');
  const [bookmarks, setBookmarks] = useState<Set<string>>(() => readStoredSet(BOOKMARK_STORAGE_KEY));
  const [likes, setLikes] = useState<Set<string>>(() => readStoredSet(LIKE_STORAGE_KEY));

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', 'me'],
    queryFn: async () => {
      const { data } = await api.get<EnrollmentRow[]>('/api/v1/enrollments/me');
      return data;
    },
    enabled: !!user,
    retry: 0,
    staleTime: 60_000,
  });

  const handleLogout = async () => {
    try {
      await authCtx?.signOut();
    } finally {
      useAuthStore.getState().clearAuth();
      useWebAssistantStore.getState().reset();
    }
  };

  const toggleTrack = (track: string) => {
    updateMemory((prev) => {
      const exists = prev.tracks.includes(track);
      const nextTracks = exists
        ? prev.tracks.length > 1
          ? prev.tracks.filter((t) => t !== track)
          : prev.tracks
        : [...prev.tracks, track];
      return { ...prev, tracks: nextTracks };
    });
  };

  const addNote = () => {
    const clean = newNote.trim();
    if (!clean) return;
    updateMemory((prev) => ({
      ...prev,
      notes: [clean, ...prev.notes.filter((n) => n !== clean)].slice(0, 6),
    }));
    setNewNote('');
  };

  const toggleStored = (id: string, current: Set<string>, setter: (n: Set<string>) => void, key: string) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setter(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // ignore
    }
  };

  const myCourses = (enrollmentsQuery.data ?? []).filter((e) => e.course);

  return (
    <div className="sp-pane-enter space-y-5">
      <CanvasSubHeader label="我的学习与偏好" onBack={onBack} />

      {/* 账号 & 外观 */}
      <div className="sp-focal-card flex flex-wrap items-center justify-between gap-3">
        {user ? (
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-brand-700 text-ink-fg text-sm font-bold flex items-center justify-center shrink-0">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-neutral-900 truncate">{user.name}</div>
              <div className="text-xs text-neutral-500 truncate">{user.email}</div>
            </div>
          </div>
        ) : (
          <div>
            <div className="text-sm font-bold text-neutral-900">访客模式 · 本地保存记忆</div>
            <div className="text-xs text-neutral-500">登录后可将选课与参赛记录云端同步</div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="切换明暗主题"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-100 text-xs font-medium text-neutral-700 hover:text-neutral-900"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? '浅色' : '深色'}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-neutral-100 text-xs font-medium text-neutral-600 hover:text-danger-700"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>退出</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className={buttonClassName({ variant: 'primary', size: 'sm' })}
            >
              登录 / 注册
            </button>
          )}
        </div>
      </div>

      {/* 我的在学课程 */}
      {user && (
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-neutral-700 px-1 mb-1">我的在学课程</h3>
          {myCourses.length === 0 ? (
            <p className="text-xs text-neutral-500 px-1">还没有报名课程，可以在目录里挑一门开始。</p>
          ) : (
            myCourses.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => onOpenCourse(e.course!.id)}
                className="sp-list-row"
              >
                <div className="min-w-0">
                  <div className="sp-row-title text-sm font-semibold text-neutral-900 truncate transition-colors">
                    {e.course!.title}
                  </div>
                  <div className="text-xs text-neutral-500 font-mono">
                    {e.course!.instructor} · {e.course!.duration}
                  </div>
                </div>
                <span className="text-xs text-brand-700 font-medium shrink-0">继续 ›</span>
              </button>
            ))
          )}
        </div>
      )}

      {/* 个人学习记忆编辑 */}
      <div className="sp-focal-card space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-neutral-900">个人学习偏好与记忆</h3>
          <button
            type="button"
            onClick={onToggleAlerts}
            aria-pressed={alertsEnabled}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors',
              alertsEnabled ? 'bg-brand-50 text-brand-900' : 'bg-neutral-100 text-neutral-600',
            )}
          >
            {alertsEnabled ? <BellRing className="w-3 h-3 text-brand-700" /> : <Bell className="w-3 h-3" />}
            <span>{alertsEnabled ? '每日简报提醒已开' : '开启每日提醒'}</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {BACKGROUND_PRESETS.map((preset) => {
            const active = memory.background === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => updateMemory((prev) => ({ ...prev, background: preset }))}
                className={cn(
                  'w-full text-left px-3 py-2 rounded-xl text-xs border transition-colors flex items-center justify-between',
                  active
                    ? 'bg-brand-50 border-brand-500 text-brand-900 font-semibold'
                    : 'bg-neutral-50 border-transparent text-neutral-700 hover:border-neutral-200',
                )}
              >
                <span>{preset}</span>
                {active && <Check className="w-3.5 h-3.5 text-brand-700" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TRACK_OPTIONS.map((track) => {
            const active = memory.tracks.includes(track);
            return (
              <button
                key={track}
                type="button"
                onClick={() => toggleTrack(track)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs border transition-colors',
                  active
                    ? 'bg-neutral-900 border-neutral-900 text-neutral-0 font-medium'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700',
                )}
              >
                {track}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PACE_OPTIONS.map((pace) => {
            const active = memory.pace === pace;
            return (
              <button
                key={pace}
                type="button"
                onClick={() => updateMemory((prev) => ({ ...prev, pace }))}
                className={cn(
                  'px-3 py-1 rounded-full text-xs border transition-colors',
                  active
                    ? 'bg-brand-700 border-brand-700 text-ink-fg font-medium'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-700',
                )}
              >
                {pace}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {memory.notes.map((note) => (
            <span
              key={note}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 text-xs text-neutral-700"
            >
              <span>{note}</span>
              <button
                type="button"
                aria-label={`删除备忘 ${note}`}
                onClick={() =>
                  updateMemory((prev) => ({
                    ...prev,
                    notes: prev.notes.filter((n) => n !== note),
                  }))
                }
                className="text-neutral-400 hover:text-danger-700"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addNote();
              }
            }}
            placeholder="补充个人备忘，如：准备参加下周黑客松…"
            className="flex-1 px-3 py-1.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs text-neutral-900 outline-none focus:border-brand-500"
          />
          <button
            type="button"
            onClick={addNote}
            className="px-3 py-1.5 rounded-xl bg-neutral-900 text-neutral-0 text-xs font-medium"
          >
            记住
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            onAskAbout(
              `结合我的最新学习记忆（${memory.background}，主攻 ${memory.tracks.join('、')}，${memory.pace}），帮我排这周要学的课与黑客松计划`,
            )
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline pt-1"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>按这些记忆让小星帮我规划本周 ›</span>
        </button>
      </div>

      {/* 𝕏 每日 AI 精选（无任何离站外链） */}
      <div className="space-y-1">
        <h3 className="text-xs font-semibold text-neutral-700 px-1 mb-2">𝕏 每日 AI 前沿简报 · @SecondPlanetAI</h3>
        {DAILY_PULSE_POSTS.map((post) => {
          const isBookmarked = bookmarks.has(post.id);
          const isLiked = likes.has(post.id);
          return (
            <div key={post.id} className="sp-list-row flex-col items-stretch gap-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-neutral-900">
                  {post.tag} · <span className="font-mono text-neutral-400">{post.timeAgo}</span>
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleStored(post.id, likes, setLikes, LIKE_STORAGE_KEY)}
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px] font-mono',
                      isLiked ? 'text-danger-700' : 'text-neutral-400 hover:text-neutral-700',
                    )}
                  >
                    <Heart className={cn('w-3 h-3', isLiked && 'fill-current')} />
                    <span>{post.baseLikes + (isLiked ? 1 : 0)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleStored(post.id, bookmarks, setBookmarks, BOOKMARK_STORAGE_KEY)}
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px]',
                      isBookmarked ? 'text-brand-700' : 'text-neutral-400 hover:text-neutral-700',
                    )}
                  >
                    {isBookmarked ? <Check className="w-3 h-3" /> : <Bookmark className="w-3 h-3" />}
                    <span>{isBookmarked ? '已收藏' : '收藏'}</span>
                  </button>
                </div>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">{post.summary}</p>
              <button
                type="button"
                onClick={() => onAskAbout(`解读今天这条 AI 前沿动态《${post.tag}》对我学 ${post.courseLinkLabel} 的启发`)}
                className="self-start text-xs font-medium text-brand-700 hover:underline"
              >
                让小星结合对应课程解读 ›
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}


