import { useEffect, useMemo, useState, type JSX } from 'react';
import { BookOpen, Trophy } from 'lucide-react';
import { cn } from '../../lib/cn';
import { parseStringList } from '../../lib/courseTags';

/**
 * 封面组件：
 *   - 优先使用真实的自定义/上传封面图（过滤掉包含 "SECONDPLANET" 的种子 SVG 占位图）；
 *   - 其余使用 /images/editorial/*.png 统一画风的工作室 3D 雕塑静物插画。
 */

export interface HackathonCoverBannerProps {
  title: string;
  bannerUrl?: string | null;
  statusLabel?: string;
  countdownLabel?: string;
  variant?: 'spotlight' | 'pass' | 'thumb' | 'poster';
  dateMonth?: string;
  dateRange?: string;
  location?: string;
  seed?: number;
  className?: string;
}

export interface CourseCoverArtProps {
  title: string;
  thumbnail?: string | null;
  tags?: string;
  topicLabel?: string;
  priceLabel?: string;
  variant?: 'card' | 'detail';
  className?: string;
}

export const HACKATHON_POSTER_PRESETS = [
  { label: 'RAG 检索构建', url: '/images/hackathons/poster-rag.png' },
  { label: 'AI Agent 创意', url: '/images/hackathons/poster-agent.png' },
  { label: 'LLM 应用开发', url: '/images/hackathons/poster-llm.png' },
  { label: '多模态创新', url: '/images/hackathons/poster-multimodal.png' },
  { label: '开源模型微调', url: '/images/hackathons/poster-finetune.png' },
  { label: 'AI 教育工具', url: '/images/hackathons/poster-edu.png' },
] as const;

export const HACKATHON_PORTRAIT_POSTER_PRESETS = [
  { label: 'RAG 检索构建', url: '/images/hackathons/poster-rag-portrait.png' },
  { label: 'AI Agent 创意', url: '/images/hackathons/poster-agent-portrait.png' },
  { label: 'LLM 应用开发', url: '/images/hackathons/poster-llm-portrait.png' },
  { label: '多模态创新', url: '/images/hackathons/poster-multimodal-portrait.png' },
  { label: '开源模型微调', url: '/images/hackathons/poster-finetune-portrait.png' },
  { label: 'AI 教育工具', url: '/images/hackathons/poster-edu-portrait.png' },
] as const;

const HACKATHON_ARTWORKS = [
  '/images/hackathons/poster-rag.png',
  '/images/hackathons/poster-agent.png',
  '/images/hackathons/poster-llm.png',
  '/images/hackathons/poster-multimodal.png',
  '/images/hackathons/poster-finetune.png',
  '/images/hackathons/poster-edu.png',
] as const;

const HACKATHON_PORTRAIT_ARTWORKS = [
  '/images/hackathons/poster-rag-portrait.png',
  '/images/hackathons/poster-agent-portrait.png',
  '/images/hackathons/poster-llm-portrait.png',
  '/images/hackathons/poster-multimodal-portrait.png',
  '/images/hackathons/poster-finetune-portrait.png',
  '/images/hackathons/poster-edu-portrait.png',
] as const;

/** 种子数据里的封面是自动生成的 SVG（深色底 + "SECONDPLANET" 等宽字），视为占位图 */
function isGeneratedPlaceholder(url: string): boolean {
  if (!url.startsWith('data:image/svg+xml')) return false;
  try {
    return decodeURIComponent(url).includes('SECONDPLANET');
  } catch {
    return url.includes('SECONDPLANET');
  }
}

export function isRealCoverImage(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\/|^\/|^data:image\//.test(trimmed) && !isGeneratedPlaceholder(trimmed);
}

function hashTitle(input: string, seed = 0): number {
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function resolveHackathonArtworkIndex(title: string, seed = 0): number {
  const haystack = title.toLowerCase();
  if (/(rag|检索|知识)/.test(haystack)) return 0;
  if (/(agent|创意|马拉松|mcp)/.test(haystack)) return 1;
  if (/(多模态|multimodal|视觉|音频)/.test(haystack)) return 3;
  if (/(微调|finetune|开源模型)/.test(haystack)) return 4;
  if (/(教育|edu|学习)/.test(haystack)) return 5;
  if (/(llm|大模型|语言|应用)/.test(haystack)) return 2;
  return hashTitle(haystack, seed) % HACKATHON_ARTWORKS.length;
}

export function resolveHackathonArtwork(title: string, seed = 0): string {
  return HACKATHON_ARTWORKS[resolveHackathonArtworkIndex(title, seed)];
}

export function resolveHackathonPortraitArtwork(title: string, seed = 0): string {
  return HACKATHON_PORTRAIT_ARTWORKS[resolveHackathonArtworkIndex(title, seed)];
}

export function resolveCourseArtwork(title: string, tags?: string): string {
  const normalizedTags = parseStringList(tags).join(' ');
  const haystack = `${title} ${normalizedTags}`.toLowerCase();
  if (/(多模态|视觉|语音|multimodal|audio|video)/.test(haystack)) {
    return '/images/editorial/course-multimodal.png';
  }
  if (/(微调|lora|qlora|vllm|推理|量化|finetune)/.test(haystack)) {
    return '/images/editorial/course-finetune.png';
  }
  if (/(安全|防御|黑客|security|privacy)/.test(haystack)) {
    return '/images/editorial/course-security.png';
  }
  if (/(agent|mcp|编排|工作流|react|langgraph)/.test(haystack)) {
    return '/images/editorial/course-agent.png';
  }
  if (/(云|基础设施|部署|serving|cloud|infra)/.test(haystack)) {
    return '/images/editorial/course-cloud.png';
  }
  return '/images/editorial/course-rag.png';
}

export function HackathonCoverBanner({
  title,
  bannerUrl,
  statusLabel,
  countdownLabel,
  variant = 'spotlight',
  dateMonth,
  dateRange,
  location,
  seed = 0,
  className,
}: HackathonCoverBannerProps): JSX.Element {
  const [imgFailed, setImgFailed] = useState(false);
  const customUrl = isRealCoverImage(bannerUrl) ? bannerUrl.trim() : null;
  const artworkUrl = useMemo(() => resolveHackathonArtwork(title, seed), [title, seed]);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setFallbackMode(false);
  }, [bannerUrl, title, seed]);

  const src = !fallbackMode && customUrl ? customUrl : artworkUrl;

  const sizeClass =
    variant === 'thumb'
      ? 'h-14 w-20 rounded-lg'
      : variant === 'poster'
        ? 'min-h-[240px] lg:min-h-full w-full'
        : 'h-36 sm:h-40 w-full';

  const dateLocationText = [
    dateMonth && dateRange ? `${dateMonth} ${dateRange}` : dateRange || dateMonth,
    location,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={cn('relative overflow-hidden bg-neutral-100 select-none', sizeClass, className)}>
      {!imgFailed ? (
        <img
          src={src}
          alt={title}
          onError={() => {
            if (!fallbackMode && customUrl) setFallbackMode(true);
            else setImgFailed(true);
          }}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-neutral-400">
          <Trophy className={variant === 'thumb' ? 'w-4 h-4' : 'w-8 h-8'} strokeWidth={1.5} />
        </div>
      )}

      {variant === 'poster' && dateLocationText && (
        <div className="absolute left-4 bottom-4 z-10 pointer-events-none">
          <div className="inline-flex items-center rounded-2xl bg-neutral-0/90 backdrop-blur-md text-neutral-900 border border-neutral-200/70 px-4 py-2.5 text-sm font-semibold shadow-sm tabular-nums">
            {dateLocationText}
          </div>
        </div>
      )}

      {variant !== 'thumb' && variant !== 'poster' && (statusLabel || countdownLabel) && (
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 pointer-events-none">
          {statusLabel ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-800 border border-neutral-200/70 text-[11px] font-medium shadow-sm">
              {statusLabel}
            </span>
          ) : (
            <span />
          )}
          {countdownLabel && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-900 border border-neutral-200/70 text-[11px] font-medium shadow-sm tabular-nums">
              {countdownLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function CourseCoverArt({
  title,
  thumbnail,
  tags,
  topicLabel,
  priceLabel,
  variant = 'card',
  className,
}: CourseCoverArtProps): JSX.Element {
  const customUrl = isRealCoverImage(thumbnail) ? thumbnail.trim() : null;
  const artworkUrl = useMemo(() => resolveCourseArtwork(title, tags), [title, tags]);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setFallbackMode(false);
    setImgFailed(false);
  }, [thumbnail, title, tags]);

  const cleanTopicLabel = useMemo(() => {
    if (!topicLabel) return undefined;
    const first = parseStringList(topicLabel)[0] ?? topicLabel;
    return first.replace(/^[\s[\]"']+|[\s[\]"']+$/g, '').trim() || undefined;
  }, [topicLabel]);

  const src = !fallbackMode && customUrl ? customUrl : artworkUrl;
  const sizeClass = variant === 'detail' ? 'h-44 sm:h-52 w-full rounded-2xl' : 'h-36 w-full rounded-2xl';

  return (
    <div className={cn('relative overflow-hidden bg-neutral-100 select-none', sizeClass, className)}>
      {!imgFailed ? (
        <img
          src={src}
          alt={title}
          onError={() => {
            if (!fallbackMode && customUrl) setFallbackMode(true);
            else setImgFailed(true);
          }}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-neutral-400">
          <BookOpen className="w-7 h-7" strokeWidth={1.5} />
        </div>
      )}

      {(cleanTopicLabel || priceLabel) && (
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 pointer-events-none">
          {cleanTopicLabel ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-800 border border-neutral-200/70 text-[11px] font-medium shadow-sm truncate max-w-[65%]">
              {cleanTopicLabel}
            </span>
          ) : (
            <span />
          )}
          {priceLabel && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-900 border border-neutral-200/70 text-[11px] font-semibold shadow-sm">
              {priceLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
