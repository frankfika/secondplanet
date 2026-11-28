/**
 * NetworkErrorPage — 网络错误 (offline / timeout / DNS 失败)
 *
 * 触发场景 (来自 audit-web-ux-long.md:54 缺口):
 *   - navigator.onLine === false (offline)
 *   - Failed to fetch / Network Error / ERR_NETWORK
 *   - 请求超时 (ECONNABORTED)
 *   - VPN / 代理 / DNS 污染
 *
 * 设计:
 *   - 共用 ErrorShell,跟 404 / 403 / 500 风格统一
 *   - 监听 online/offline 事件,网络恢复时自动提示用户「已恢复,点重试」
 *   - 「重试」按钮
 *   - 「网络诊断」footer: 给非技术用户的检查清单
 *
 * 用法:
 *   if (isError && isNetworkError(error)) {
 *     return <NetworkErrorPage onRetry={refetch} />;
 *   }
 *
 *   或作为兜底:
 *   <ErrorBoundary type="network" onReset={refetch}>
 *     <SomePage />
 *   </ErrorBoundary>
 */
import { useEffect, useState } from 'react';
import { ErrorShell, ActionButton, ERROR_PRIMARY_ACTION_CLASS } from './ErrorShell';
import { I18nText } from '../../components/I18nText';
import { RefreshCw, Home, WifiOff, Wifi, CheckCircle2 } from 'lucide-react';

interface NetworkErrorPageProps {
  onRetry?: () => void;
}

export function NetworkErrorPage({ onRetry }: NetworkErrorPageProps) {
  // 初始固定为「网络错」状态,不要从 navigator.onLine 读初值:
  //   - jsdom / 真实浏览器都经常 navigator.onLine 撒谎(VPN/代理/proxy 场景)
  //   - 既然用户进到这页,说明网络已经出问题了
  //   - 只有显式收到 online 事件才转「已恢复」,更稳
  // 设计: 事件驱动的状态机,组件本身不主动检测
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <ErrorShell
      className="min-h-screen"
      eyebrow={isOnline ? '/ ONLINE' : '/ OFFLINE'}
      code={isOnline ? 'NET' : 'OFF'}
      title={
        <span className="flex items-center gap-3">
          {isOnline ? (
            <CheckCircle2
              className="w-7 h-7 md:w-8 md:h-8 text-success-700"
              aria-hidden="true"
            />
          ) : (
            <WifiOff className="w-7 h-7 md:w-8 md:h-8 text-neutral-700" aria-hidden="true" />
          )}
          <I18nText
            k={isOnline ? 'error.network.title.recovered' : 'error.network.title'}
            default={isOnline ? 'Connection Recovered' : 'Network Error'}
          />
        </span>
      }
      description={
        isOnline ? (
          <I18nText
            k="error.network.desc.recovered"
            default="网络已恢复。点击「重试」重新加载页面。"
          />
        ) : (
          <I18nText
            k="error.network.desc"
            default="无法连接到服务器。请检查你的网络连接,然后重试。"
          />
        )
      }
      actions={
        <>
          {/* 主 CTA: 重试 */}
          <button
            type="button"
            onClick={onRetry}
            className={`inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-semibold text-sm transition-colors min-h-[44px] shadow-sm ${ERROR_PRIMARY_ACTION_CLASS}`}
          >
            <span className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <I18nText k="error.network.cta.retry" default="Try Again" />
            </span>
          </button>
          <ActionButton to="/" variant="secondary" showIcon={false} ariaLabel="返回首页">
            <Home className="w-4 h-4" aria-hidden="true" />
            <I18nText k="error.network.cta.home" default="Back To Home" />
          </ActionButton>
        </>
      }
      footer={
        <div className="text-sm text-neutral-600">
          {/* 网络诊断清单 — 兜底场景的提示 */}
          <div className="flex items-center gap-2 mb-3 font-semibold text-xs text-neutral-900">
            <Wifi className="w-4 h-4 text-brand-700" aria-hidden="true" />
            <I18nText k="error.network.diag" default="网络排查建议" />
          </div>
          <ol className="space-y-2 list-decimal list-inside mb-5 leading-relaxed">
            <li>
              <I18nText
                k="error.network.diag.1"
                default="检查 WiFi / 移动数据是否已开启"
              />
            </li>
            <li>
              <I18nText
                k="error.network.diag.2"
                default="关闭 VPN / 代理 / 防火墙,再试一次"
              />
            </li>
            <li>
              <I18nText
                k="error.network.diag.3"
                default="如果企业内网限制,切换到手机 4G/5G 热点"
              />
            </li>
            <li>
              <I18nText
                k="error.network.diag.4"
                default="仍无法解决?等待 1-2 分钟再重试,可能是临时波动"
              />
            </li>
          </ol>
          {/* 当前状态指示 */}
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
              isOnline
                ? 'border-success-500/30 bg-success-100 text-success-700'
                : 'border-danger-500/30 bg-danger-100 text-danger-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-success-500 animate-pulse' : 'bg-danger-500'
              }`}
              aria-hidden="true"
            />
            {isOnline ? (
              <I18nText k="error.network.status.online" default="Browser: Online" />
            ) : (
              <I18nText k="error.network.status.offline" default="Browser: Offline" />
            )}
          </div>
        </div>
      }
    />
  );
}
