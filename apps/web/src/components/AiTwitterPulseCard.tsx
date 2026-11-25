import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bookmark, Check, ExternalLink, Heart } from 'lucide-react';
import { cn } from '../lib/cn';

export type PulseCategory = 'all' | 'agent' | 'models' | 'opensource';

export interface PulsePost {
  id: string;
  author: string;
  handle: string;
  timeAgo: string;
  category: Exclude<PulseCategory, 'all'>;
  tag: string;
  summary: string;
  takeaway: string;
  courseLinkLabel: string;
  coursePath: string;
  baseLikes: number;
}

export const DAILY_PULSE_POSTS: PulsePost[] = [
  {
    id: 'x-mcp-tools',
    author: 'SecondPlanet AI Lab',
    handle: '@SecondPlanetAI',
    timeAgo: '今天 09:00',
    category: 'agent',
    tag: 'Agent 生态',
    summary:
      'MCP (Model Context Protocol) 正成为工具调用的统一接口：同一套工具定义可无缝接入 IDE、CLI 与企业服务，告别重复写胶水代码。',
    takeaway: '实践建议：先从最小 Tool Schema 与状态校验入手，比盲目堆多 Agent 更稳定。',
    courseLinkLabel: 'AI Agent 工程实战',
    coursePath: '/courses?q=Agent',
    baseLikes: 128,
  },
  {
    id: 'x-hybrid-rag',
    author: 'SecondPlanet Research',
    handle: '@SecondPlanetAI',
    timeAgo: '昨天 09:00',
    category: 'models',
    tag: '模型应用',
    summary:
      '企业知识库实测：纯向量召回在专有名词与错误码问答上易丢分；接入 BM25 混合检索 + Rerank 后，Top-5 命中率显著回升。',
    takeaway: '工程要点：先建 50 条黄金评测集再调切片粒度，每次改动做量化回归。',
    courseLinkLabel: '企业级 RAG 知识库',
    coursePath: '/courses?q=RAG',
    baseLikes: 96,
  },
  {
    id: 'x-vllm-quant',
    author: 'Infra Weekly',
    handle: '@SecondPlanetAI',
    timeAgo: '2 天前',
    category: 'opensource',
    tag: '开源工具',
    summary:
      '开源大模型推理实测：PagedAttention + FP8 量化结合前缀缓存，可将长上下文 Agent 对话的首字延迟降低 40% 以上。',
    takeaway: '选型参考：单卡微调首选 LoRA / QLoRA，上线压测重点关注 TTFT 与吞吐。',
    courseLinkLabel: '微调与 vLLM 部署',
    coursePath: '/courses?q=vLLM',
    baseLikes: 154,
  },
];

const CATEGORY_TABS: Array<{ key: PulseCategory; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'agent', label: 'Agent' },
  { key: 'models', label: '模型' },
  { key: 'opensource', label: '开源' },
];

export const BOOKMARK_STORAGE_KEY = 'sp_x_pulse_bookmarks';
export const LIKE_STORAGE_KEY = 'sp_x_pulse_likes';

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

export function AiTwitterPulseCard({ embedded = false }: { embedded?: boolean }) {
  const xHandleRaw = (import.meta.env.VITE_X_HANDLE as string | undefined)?.trim() || '@SecondPlanetAI';
  const normalizedHandle = xHandleRaw.startsWith('@') ? xHandleRaw : `@${xHandleRaw}`;
  const xProfileUrl = `https://x.com/${normalizedHandle.slice(1)}`;

  const [category, setCategory] = useState<PulseCategory>('all');
  const [bookmarks, setBookmarks] = useState<Set<string>>(() => readStoredSet(BOOKMARK_STORAGE_KEY));
  const [likes, setLikes] = useState<Set<string>>(() => readStoredSet(LIKE_STORAGE_KEY));

  const toggleItem = (
    id: string,
    current: Set<string>,
    setter: (next: Set<string>) => void,
    storageKey: string,
  ) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setter(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      // ignore
    }
  };

  const visiblePosts =
    category === 'all'
      ? DAILY_PULSE_POSTS
      : DAILY_PULSE_POSTS.filter((p) => p.category === category);

  return (
    <div
      className={cn(
        'flex flex-col h-full',
        !embedded && 'rounded-3xl border border-neutral-200/80 bg-neutral-0 shadow-sm p-6',
      )}
    >
      {/* 极简头部 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200/70">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-full bg-neutral-900 text-neutral-0 flex items-center justify-center text-xs font-bold">
            𝕏
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-neutral-900">AI 前沿每日精选</span>
              <span className="text-[11px] text-brand-700 font-medium">每日更新</span>
            </div>
            <div className="text-[11px] font-mono text-neutral-400">{normalizedHandle}</div>
          </div>
        </div>

        <a
          href={xProfileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-brand-700 transition-colors"
        >
          <span>在 X 上关注</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* 极简分类胶囊 */}
      <div className="pt-3.5 pb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="X 动态分类筛选">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.key)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs transition-colors',
                  active
                    ? 'bg-brand-50 text-brand-900 font-semibold'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-50',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {bookmarks.size > 0 && (
          <span className="text-[11px] font-mono text-neutral-400">
            已收藏 {bookmarks.size}
          </span>
        )}
      </div>

      {/* 分割线分隔的极简条目，零双层套盒 */}
      <div className="divide-y divide-neutral-200/70 flex-1">
        {visiblePosts.map((post) => {
          const isBookmarked = bookmarks.has(post.id);
          const isLiked = likes.has(post.id);
          const likeCount = post.baseLikes + (isLiked ? 1 : 0);
          return (
            <article key={post.id} className="py-3.5 first:pt-2 last:pb-1">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-neutral-900">{post.tag}</span>
                  <span className="text-neutral-300">·</span>
                  <span className="text-neutral-400 font-mono text-[11px]">{post.timeAgo}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleItem(post.id, likes, setLikes, LIKE_STORAGE_KEY)}
                    aria-pressed={isLiked}
                    aria-label="点赞"
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px] font-mono transition-colors',
                      isLiked ? 'text-danger-700 font-semibold' : 'text-neutral-400 hover:text-neutral-700',
                    )}
                  >
                    <Heart className={cn('w-3 h-3', isLiked && 'fill-current')} />
                    <span>{likeCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleItem(post.id, bookmarks, setBookmarks, BOOKMARK_STORAGE_KEY)}
                    aria-pressed={isBookmarked}
                    aria-label={isBookmarked ? '取消收藏' : '收藏'}
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px] transition-colors',
                      isBookmarked ? 'text-brand-700 font-semibold' : 'text-neutral-400 hover:text-neutral-700',
                    )}
                  >
                    {isBookmarked ? <Check className="w-3 h-3" /> : <Bookmark className="w-3 h-3" />}
                    <span>{isBookmarked ? '已收藏' : '收藏'}</span>
                  </button>
                </div>
              </div>

              <p className="text-xs sm:text-[13px] text-neutral-800 leading-relaxed">
                {post.summary}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-neutral-500 line-clamp-1 flex-1 min-w-[200px]">
                  {post.takeaway}
                </span>
                <Link
                  to={post.coursePath}
                  className="inline-flex items-center gap-0.5 text-brand-700 hover:text-brand-900 font-medium shrink-0"
                >
                  <span>关联课程 · {post.courseLinkLabel}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
