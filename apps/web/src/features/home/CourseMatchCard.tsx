import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface MatchCourseItem {
  id: string;
  title: string;
  description: string;
  duration: string;
  instructor: string;
  level: string;
  costType: 'free' | 'paid' | 'charity';
  price: number;
  tags: string;
}

export interface MatchHackathonItem {
  id: string;
  title: string;
  description: string;
  status: string;
  location?: string | null;
}

interface StageOption {
  id: 'starter' | 'dev' | 'pro';
  label: string;
  desc: string;
}

interface TrackOption {
  id: 'agent' | 'rag' | 'finetune' | 'multimodal';
  label: string;
  keywords: string[];
}

interface PaceOption {
  id: 'light' | 'steady' | 'sprint';
  label: string;
}

const STAGES: StageOption[] = [
  { id: 'starter', label: '刚入门 AI 应用', desc: '想先跑通第一个可上线项目' },
  { id: 'dev', label: '有后端/全栈经验', desc: '转向 Agent 与 RAG 工程落地' },
  { id: 'pro', label: '已在做大模型项目', desc: '补齐微调、评测与高并发架构' },
];

const TRACKS: TrackOption[] = [
  { id: 'agent', label: 'AI Agent 与 MCP 编排', keywords: ['agent', 'mcp', 'react', '工作流'] },
  { id: 'rag', label: '企业级 RAG 混合检索', keywords: ['rag', '检索', '向量', '知识库'] },
  { id: 'finetune', label: '开源微调与 vLLM 部署', keywords: ['微调', 'lora', 'vllm', '部署', '量化'] },
  { id: 'multimodal', label: '多模态与实时交互应用', keywords: ['多模态', '视觉', '语音', 'llm'] },
];

const PACES: PaceOption[] = [
  { id: 'light', label: '每周 3–5 小时 · 稳步上手' },
  { id: 'steady', label: '每周 6–10 小时 · 4 周拿作品' },
  { id: 'sprint', label: '每周 10+ 小时 · 直接冲黑客松' },
];

interface CourseMatchCardProps {
  courses: MatchCourseItem[];
  hackathons: MatchHackathonItem[];
  onAskPlan?: (prompt: string) => void;
  onComplete?: (summary: { stageLabel: string; trackLabel: string; paceLabel: string }) => void;
}

export function CourseMatchCard({ courses, hackathons, onAskPlan, onComplete }: CourseMatchCardProps) {
  const [stage, setStage] = useState<StageOption['id'] | null>(null);
  const [track, setTrack] = useState<TrackOption['id'] | null>(null);
  const [pace, setPace] = useState<PaceOption['id'] | null>(null);

  const activeStep = !stage ? 1 : !track ? 2 : !pace ? 3 : 4;

  const ranked = useMemo(() => {
    if (!stage || !track || !pace) return [];
    const trackDef = TRACKS.find((t) => t.id === track);
    const kws = trackDef?.keywords ?? [];
    const scored = courses.map((course) => {
      const hay = `${course.title} ${course.description} ${course.tags}`.toLowerCase();
      let score = 68;
      for (const kw of kws) {
        if (hay.includes(kw)) score += 12;
      }
      if (stage === 'starter' && course.level === 'Beginner') score += 8;
      if (stage === 'dev' && (course.level === 'Intermediate' || course.level === 'Beginner')) score += 6;
      if (stage === 'pro' && (course.level === 'Advanced' || course.level === 'Expert')) score += 8;
      if (course.costType === 'free') score += 4;
      return {
        course,
        score: Math.min(98, score),
      };
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, 3);
  }, [courses, pace, stage, track]);

  const suggestedHackathon = hackathons[0];
  const stageObj = STAGES.find((s) => s.id === stage);
  const trackObj = TRACKS.find((t) => t.id === track);
  const paceObj = PACES.find((p) => p.id === pace);

  const reset = () => {
    setStage(null);
    setTrack(null);
    setPace(null);
  };

  return (
    <div className="sp-match-card">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200/70">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-sm font-semibold text-neutral-900">
            3 步匹配你的学习路线
          </span>
        </div>
        {(stage || track || pace) && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重选</span>
          </button>
        )}
      </div>

      {/* 已完成的步骤摘要 */}
      {(stageObj || trackObj || paceObj) && (
        <div className="mt-3 space-y-1.5 text-xs">
          {stageObj && (
            <div className="flex items-center justify-between gap-2 text-neutral-500">
              <span>01 当前阶段</span>
              <span className="font-medium text-neutral-900">{stageObj.label}</span>
            </div>
          )}
          {trackObj && (
            <div className="flex items-center justify-between gap-2 text-neutral-500">
              <span>02 主攻方向</span>
              <span className="font-medium text-neutral-900">{trackObj.label}</span>
            </div>
          )}
          {paceObj && (
            <div className="flex items-center justify-between gap-2 text-neutral-500">
              <span>03 每周节奏</span>
              <span className="font-medium text-neutral-900">{paceObj.label}</span>
            </div>
          )}
        </div>
      )}

      {/* 当前提问 */}
      {activeStep === 1 && (
        <div className="mt-4">
          <div className="text-xs font-mono text-brand-700 mb-1">01 / 03</div>
          <p className="text-sm font-medium text-neutral-900 mb-3">你目前的开发与 AI 基础处于哪个阶段？</p>
          <div className="grid sm:grid-cols-3 gap-2">
            {STAGES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStage(opt.id)}
                className="text-left p-3 rounded-xl border border-neutral-200 hover:border-brand-500 hover:bg-brand-50/60 transition-colors"
              >
                <div className="text-xs font-semibold text-neutral-900">{opt.label}</div>
                <div className="text-[11px] text-neutral-500 mt-1">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeStep === 2 && (
        <div className="mt-4">
          <div className="text-xs font-mono text-brand-700 mb-1">02 / 03</div>
          <p className="text-sm font-medium text-neutral-900 mb-3">接下来 4 周，你最想攻克哪项工程能力？</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {TRACKS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrack(opt.id)}
                className="text-left px-3.5 py-2.5 rounded-xl border border-neutral-200 hover:border-brand-500 hover:bg-brand-50/60 text-xs font-medium text-neutral-900 transition-colors"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeStep === 3 && (
        <div className="mt-4">
          <div className="text-xs font-mono text-brand-700 mb-1">03 / 03</div>
          <p className="text-sm font-medium text-neutral-900 mb-3">每周大概可以稳定投入多少时间？</p>
          <div className="flex flex-wrap gap-2">
            {PACES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPace(opt.id);
                  if (stageObj && trackObj) {
                    onComplete?.({
                      stageLabel: stageObj.label,
                      trackLabel: trackObj.label,
                      paceLabel: opt.label,
                    });
                  }
                }}
                className="px-3.5 py-2 rounded-full border border-neutral-200 hover:border-brand-500 hover:bg-brand-50/60 text-xs font-medium text-neutral-900 transition-colors"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 匹配结果 */}
      {activeStep === 4 && (
        <div className="mt-4 pt-4 border-t border-neutral-200/70 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-700">
              为你匹配的课程优先级
            </span>
            <span className="text-[11px] font-mono text-neutral-400">
              实时基于站内课程库计算
            </span>
          </div>

          <div className="space-y-3">
            {ranked.map(({ course, score }, idx) => (
              <Link
                key={course.id}
                to={`/courses/${course.id}`}
                style={{ '--order': idx } as React.CSSProperties}
                className="block group rounded-xl p-2.5 -mx-2.5 hover:bg-brand-50/60 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                  <span className="font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors truncate">
                    {course.title}
                  </span>
                  <span className="font-mono font-semibold text-brand-700 shrink-0">
                    {score}% 契合
                  </span>
                </div>
                <div className="sp-match-bar-track">
                  <span
                    className="sp-match-bar-fill"
                    style={{
                      width: `${score}%`,
                      '--order': idx,
                    } as React.CSSProperties}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-neutral-500">
                  <span>{course.instructor} · {course.duration}</span>
                  <span className={cn('inline-flex items-center gap-0.5 text-brand-700 font-medium')}>
                    前往学习 <ArrowUpRight className="w-3 h-3" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {suggestedHackathon && (
            <Link
              to={`/hackathons/${suggestedHackathon.id}`}
              className="flex items-center justify-between gap-3 rounded-xl bg-brand-50/80 border border-brand-100 px-3.5 py-2.5 group hover:border-brand-300 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-900">
                  <Trophy className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                  <span className="truncate">顺便参加近期实战：{suggestedHackathon.title}</span>
                </div>
                <div className="text-[11px] text-neutral-600 truncate mt-0.5">
                  {suggestedHackathon.location || '线上'} · 支持站内直接报名与组队
                </div>
              </div>
              <span className="text-xs font-medium text-brand-700 shrink-0 inline-flex items-center gap-0.5">
                报名 <ArrowUpRight className="w-3 h-3" />
              </span>
            </Link>
          )}

          {onAskPlan && trackObj && stageObj && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onAskPlan(`我是${stageObj.label}，想主攻${trackObj.label}，${paceObj?.label ?? ''}，帮我安排先学哪门课、再参加哪个黑客松？`)
                }
                className="px-3.5 py-1.5 rounded-full bg-brand-700 text-ink-fg text-xs font-medium hover:bg-brand-900 transition-colors"
              >
                让 AI 顾问帮我排 4 周学习计划 →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
