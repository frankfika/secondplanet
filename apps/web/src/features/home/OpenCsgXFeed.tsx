import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { useTheme } from '../../stores/themeStore';
import { Skeleton } from '../../components/ui/Skeleton';

interface TwitterWidgetsApi {
  widgets?: {
    createTimeline: (
      source: { sourceType: 'profile'; screenName: string },
      element: HTMLElement,
      options?: Record<string, unknown>,
    ) => Promise<HTMLElement | undefined>;
  };
}

declare global {
  interface Window {
    twttr?: TwitterWidgetsApi;
  }
}

let widgetsLoader: Promise<TwitterWidgetsApi | null> | null = null;

function loadTwitterWidgets(): Promise<TwitterWidgetsApi | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.twttr?.widgets) return Promise.resolve(window.twttr);
  if (widgetsLoader) return widgetsLoader;

  widgetsLoader = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="platform.twitter.com/widgets.js"]');
    if (existing) {
      if (window.twttr?.widgets) {
        resolve(window.twttr);
        return;
      }
      existing.addEventListener('load', () => resolve(window.twttr ?? null), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://platform.twitter.com/widgets.js';
    script.async = true;
    script.charset = 'utf-8';
    script.onload = () => resolve(window.twttr ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return widgetsLoader;
}

/** 拦截容器内指向外部站点的链接，改为新标签页打开，避免当前工作区被整页跳走。 */
function interceptExternalClick(event: React.MouseEvent<HTMLElement>) {
  const anchor = (event.target as HTMLElement).closest?.('a[href]');
  if (!anchor) return;
  const url = anchor.getAttribute('href');
  if (!url) return;
  const isExternal = /^https?:\/\//i.test(url) && !url.startsWith(window.location.origin);
  if (!isExternal) return;
  event.preventDefault();
  event.stopPropagation();
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** 给 widgets.js 注入的 iframe 加 sandbox：阻断其内部链接把「动态」面板导航成 x.com 页面。 */
function hardenTimelineFrame(container: HTMLElement) {
  const frame = container.querySelector('iframe');
  if (frame && !frame.hasAttribute('sandbox')) {
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox');
  }
}

function hasVisibleEmbed(container: HTMLElement): boolean {
  const frame = container.querySelector('iframe');
  if (!frame) return false;
  const rect = frame.getBoundingClientRect();
  return rect.height > 80 && rect.width > 80;
}

/**
 * 在右侧画布「动态」标签页内原地嵌入 @OpenCsg 官方 X (Twitter) 时间线，
 * 零外跳、自动跟随明暗主题；若当前网络/X 接口限流 (429) 导致内嵌为空则给出清晰提示与重试入口。
 */
export function OpenCsgXFeed({ onAskAbout }: { onAskAbout?: (prompt: string) => void }) {
  const theme = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const container = mountRef.current;
    if (!container) return;

    setStatus('loading');
    container.innerHTML = '';

    const checkFrameReady = () => {
      if (cancelled || !mountRef.current) return false;
      if (hasVisibleEmbed(mountRef.current)) {
        setStatus('ready');
        return true;
      }
      return false;
    };

    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            hardenTimelineFrame(container);
            checkFrameReady();
          })
        : null;
    observer?.observe(container, { childList: true, subtree: true, attributes: true });

    const timeout = window.setTimeout(() => {
      if (cancelled) return;
      if (!checkFrameReady()) {
        setStatus('error');
      }
    }, 5500);

    void loadTwitterWidgets().then(async (twttr) => {
      if (cancelled || !twttr?.widgets || !mountRef.current) {
        if (!cancelled) setStatus('error');
        return;
      }
      try {
        const el = await twttr.widgets.createTimeline(
          { sourceType: 'profile', screenName: 'OpenCsg' },
          mountRef.current,
          {
            lang: 'zh-cn',
            theme: theme === 'dark' ? 'dark' : 'light',
            chrome: 'noheader nofooter noborders transparent',
            dnt: true,
            height: 620,
          },
        );
        if (cancelled) return;
        if (!el) {
          window.clearTimeout(timeout);
          setStatus('error');
          return;
        }
        // 某些情况下 widgets.js 在 429 时也会 resolve 一个 0px 高度占位容器，短延时二次核验真实高度
        window.setTimeout(() => {
          if (cancelled) return;
          if (checkFrameReady()) {
            window.clearTimeout(timeout);
          } else {
            window.clearTimeout(timeout);
            setStatus('error');
          }
        }, 800);
      } catch {
        window.clearTimeout(timeout);
        if (!cancelled) setStatus('error');
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      observer?.disconnect();
    };
  }, [reloadTick, theme]);

  const copyHandle = async () => {
    try {
      await navigator.clipboard.writeText('https://x.com/OpenCsg');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="sp-pane-enter space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 tracking-tight">@OpenCsg 官方动态</h2>
          <p className="text-xs text-neutral-500 mt-0.5">X 实时更新流 · 产品发布与社区动态</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-neutral-0/80 border border-neutral-200/80 text-xs text-neutral-700 hover:text-brand-700 hover:border-brand-500 transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            <span>刷新</span>
          </button>
          {onAskAbout && (
            <button
              type="button"
              onClick={() => onAskAbout('结合 OpenCSG 与 Agent 工具生态的近期趋势，给我一些学习重点建议')}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-neutral-0/80 border border-neutral-200/80 text-xs font-medium text-brand-700 hover:border-brand-500 transition-colors"
            >
              <Sparkles className="w-3 h-3" />
              <span>问问小星</span>
            </button>
          )}
        </div>
      </div>

      <div className="sp-glass-group relative min-h-[360px] p-3" onClickCapture={interceptExternalClick}>
        {status === 'loading' && (
          <div className="space-y-3 p-2">
            <Skeleton variant="rectangle" className="h-24 w-full rounded-xl" />
            <Skeleton variant="rectangle" className="h-28 w-full rounded-xl" />
            <Skeleton variant="rectangle" className="h-24 w-full rounded-xl" />
          </div>
        )}

        {status === 'error' && (
          <div className="py-12 px-4 text-center space-y-3">
            <div className="text-sm font-semibold text-neutral-900">
              当前网络或 X 接口限流，暂未获取到 @OpenCsg 在线时间线
            </div>
            <p className="text-xs text-neutral-500 max-w-md mx-auto leading-relaxed">
              时间线组件直连 platform.twitter.com / syndication.twitter.com；可点击重试，或复制官方账号地址到已登录 X 的浏览器标签查看。
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReloadTick((v) => v + 1)}
                className="px-4 py-1.5 rounded-full bg-brand-700 text-ink-fg text-xs font-semibold hover:bg-brand-900 transition-colors"
              >
                重试加载
              </button>
              <button
                type="button"
                onClick={() => void copyHandle()}
                className="px-4 py-1.5 rounded-full bg-neutral-0 border border-neutral-200 text-xs font-medium text-neutral-700 hover:border-brand-500 transition-colors"
              >
                {copied ? '已复制链接' : '复制账号 @OpenCsg'}
              </button>
            </div>
          </div>
        )}

        <div
          ref={mountRef}
          className={status === 'error' ? 'hidden' : 'w-full'}
          aria-label="OpenCsg X 官方时间线"
        />
      </div>
    </div>
  );
}
