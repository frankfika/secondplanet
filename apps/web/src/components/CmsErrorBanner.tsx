import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

interface CmsFailure {
  queryHash: string;
  source: string;
  detail: string;
}

function describeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const serverMessage = error.response?.data?.message;
    const message = Array.isArray(serverMessage) ? serverMessage.join('; ') : serverMessage;
    return [status ? `HTTP ${status}` : null, message || error.message]
      .filter(Boolean)
      .join(' · ');
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * CMS failures must be visible instead of being hidden by stale hardcoded
 * content. React Query still retries and keeps last-known server data in
 * memory; this banner exposes the real failure and provides manual recovery.
 */
export function CmsErrorBanner() {
  const queryClient = useQueryClient();
  const [failures, setFailures] = useState<CmsFailure[]>([]);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    let scheduled = false;

    const update = () => {
      if (!active) return;
      const next = queryClient
        .getQueryCache()
        .findAll({
          predicate: (query) =>
            query.queryKey[0] === 'cms' && query.state.status === 'error',
        })
        .map((query) => ({
          queryHash: query.queryHash,
          source: query.queryKey.slice(1).join(' / '),
          detail: describeError(query.state.error),
        }));
      setFailures(next);
      if (next.length === 0) setDismissed(false);
    };

    // QueryCache can emit while another component is rendering and registering
    // its query. Defer the React state update so the banner never updates in a
    // sibling's render phase.
    const scheduleUpdate = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        update();
      });
    };

    scheduleUpdate();
    const unsubscribe = queryClient.getQueryCache().subscribe(scheduleUpdate);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [queryClient]);

  if (failures.length === 0 || dismissed) return null;
  const first = failures[0]!;

  return (
    <div
      role="alert"
      title={`${first.source}: ${first.detail}`}
      className="fixed bottom-20 left-4 right-4 md:bottom-6 md:right-auto md:max-w-sm z-50 rounded-full border border-neutral-200/90 bg-neutral-0/95 backdrop-blur-xl px-4 py-2 text-neutral-700 shadow-md"
    >
      <div className="flex items-center justify-between gap-3 text-xs">
        <p className="truncate">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-warning-500 mr-2 align-middle" />
          <span className="font-medium text-neutral-800">云端配置暂未连接</span>
          <span className="text-neutral-500"> · 已启用默认视图</span>
        </p>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            className="rounded-full px-2.5 py-0.5 font-medium text-brand-700 hover:bg-brand-50 transition-colors"
            onClick={() => {
              void queryClient.refetchQueries({
                predicate: (query) =>
                  query.queryKey[0] === 'cms' && query.state.status === 'error',
              });
            }}
          >
            重试
          </button>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setDismissed(true)}
            className="rounded-full p-1 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
