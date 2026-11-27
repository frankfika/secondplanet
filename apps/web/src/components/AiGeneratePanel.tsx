import { useState } from 'react';
import { Sparkles, Loader2, X, Wand2 } from 'lucide-react';

interface AiGeneratePanelProps {
  type: 'course' | 'degree';
  onApply: (draft: any) => void;
  onGenerate: (topic: string, hint?: string) => Promise<any>;
  placeholder?: string;
}

/**
 * AI 智能填充面板
 * 管理员输入主题 → 后端生成草稿 → 一键应用到表单 → 仍可手动修改
 */
export function AiGeneratePanel({
  type,
  onApply,
  onGenerate,
  placeholder,
}: AiGeneratePanelProps) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [hint, setHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      setError('请输入主题或题目');
      return;
    }
    setLoading(true);
    setError(null);
    setApplied(false);
    try {
      const result = await onGenerate(topic.trim(), hint.trim() || undefined);
      setDraft(result);
    } catch (err: any) {
      setError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!draft) return;
    onApply(draft);
    setApplied(true);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-5 inline-flex items-center justify-center gap-2 rounded-full border border-brand-300 bg-brand-50 px-4 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100 transition-colors"
      >
        <Sparkles className="w-3.5 h-3.5" />
        AI 智能填充
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-300/70 bg-brand-50/40 p-4 sm:p-5 mb-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0 flex-1 text-brand-900">
          <Wand2 className="w-4 h-4 shrink-0 text-brand-700" />
          <span className="text-xs sm:text-sm font-semibold truncate">
            AI 智能填充 · {type === 'course' ? '课程' : '学习路径'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setDraft(null);
            setError(null);
            setApplied(false);
          }}
          aria-label="关闭 AI 智能填充"
          className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full text-neutral-500 hover:bg-neutral-0 hover:text-neutral-900 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs sm:text-sm text-neutral-600 mb-4 leading-relaxed">
        输入一个题目或主题，AI 会自动生成标题、描述、学习要点、标签、缩略图等元数据。生成后仍可在下方表单自由修改。
      </p>

      <div className="space-y-3">
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={placeholder ?? '例：RAG 系统实战：从零搭建企业知识库'}
          className="w-full rounded-xl border border-neutral-200 bg-neutral-0 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors"
        />
        <textarea
          value={hint}
          onChange={(e) => setHint(e.target.value)}
          rows={2}
          placeholder="附加要求（可选）：如目标受众、难度、风格、必含模块..."
          className="w-full rounded-xl border border-neutral-200 bg-neutral-0 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors resize-none"
        />

        {error && (
          <div className="rounded-xl border border-danger-500/30 bg-danger-100 px-3.5 py-2.5 text-danger-700 text-xs sm:text-sm">
            {error}
          </div>
        )}

        {applied && (
          <div className="rounded-xl border border-brand-300 bg-brand-50 px-3.5 py-2.5 text-brand-900 text-xs sm:text-sm">
            ✓ 已应用到下方表单。继续修改表单或点击“保存”。
          </div>
        )}

        {draft && (
          <div className="rounded-xl border border-neutral-200 bg-neutral-0 p-4 space-y-2">
            <div className="text-xs font-semibold text-brand-700 mb-2">
              AI 生成草稿预览
            </div>
            <DraftRow label="标题" value={draft.title} />
            <DraftRow label="讲师" value={draft.instructor} />
            <DraftRow label="难度" value={draft.level} />
            <DraftRow label="时长" value={draft.duration} />
            <DraftRow label="类型" value={draft.costType} />
            {draft.price !== undefined && <DraftRow label="价格" value={`¥${draft.price}`} />}
            <DraftRow label="标签" value={draft.tags} />
            {draft.courseType && <DraftRow label="课程类型" value={draft.courseType === 'external' ? '外部链接' : '自建课程'} />}
            {draft.externalUrl && <DraftRow label="外部链接" value={draft.externalUrl} />}
            <DraftRow label="描述" value={draft.description} multiline />
            {draft.learningPoints && (
              <DraftRow label="学习要点" value={draft.learningPoints} multiline />
            )}
            {draft.thumbnail && (
              <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3">
                <span className="text-xs font-medium text-neutral-500 sm:w-16 shrink-0">
                  封面
                </span>
                <img
                  src={draft.thumbnail}
                  alt="draft"
                  className="w-full sm:w-32 h-32 sm:h-20 object-cover rounded-lg border border-neutral-200"
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          {!draft ? (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 px-5 py-2 text-xs font-semibold text-ink-fg hover:bg-brand-900 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 生成中
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> 生成草稿
                </>
              )}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleApply}
                disabled={applied}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 px-5 py-2 text-xs font-semibold text-ink-fg hover:bg-brand-900 transition-colors disabled:opacity-50"
              >
                {applied ? '✓ 已应用' : '应用到表单'}
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-200 bg-neutral-0 px-5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition-colors disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                重新生成
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DraftRow({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3">
      <span className="text-xs font-medium text-neutral-500 sm:w-16 shrink-0 sm:mt-0.5">
        {label}
      </span>
      <span className={`text-sm text-neutral-900 flex-1 break-words ${multiline ? 'whitespace-pre-wrap leading-relaxed' : ''}`}>
        {value}
      </span>
    </div>
  );
}

function extractFriendlyError(err: any): string {
  const msg = String(err?.message ?? '');
  if (err?.code === 'ERR_NETWORK' || /Network Error/i.test(msg)) {
    return '网络连接失败，请检查后重试';
  }
  if (err?.code === 'ECONNABORTED' || /timeout/i.test(msg) || err?.name === 'AbortError') {
    return 'AI 生成超时（已限制 30 秒），请稍后再试';
  }
  const backend = err?.response?.data?.message;
  if (typeof backend === 'string' && backend.length > 0 && backend.length < 200 && !/(api[_ ]?key|stack|at \w+\(|node_modules)/i.test(backend)) {
    return backend;
  }
  const status = err?.response?.status;
  if (status === 401) return '登录已失效，请重新登录后再试';
  if (status === 403) return '没有权限使用 AI 智能填充';
  if (status === 429) return 'AI 调用太频繁，请稍后再试';
  if (status && status >= 500) return 'AI 服务暂时不可用，请稍后再试';
  return '生成失败，请稍后再试';
}
