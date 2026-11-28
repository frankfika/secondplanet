/**
 * ErrorShell — 4 个错误页的共用底层 (404 / 403 / 500 / network)
 *
 * 设计:
 *   - 跟现有 NotFoundPage 同款黑底硬核风 (#171717 边框 + 卡片式 hero)
 *   - 顶部一个超大错误码 (大写 / tracking-tighter / font-bold)
 *   - eyebrow 小标 (e.g. "/ 404" / "/ 403") + 主标题 + 副描述
 *   - actions 槽 (主 CTA + 次 CTA 按钮组)
 *   - footer 槽 (e.g. 推荐课程 / 联系客服)
 *   - 全局 bg #F5F4F0 跟 HomePage / NotFoundPage 一致
 *
 * 用法 (e.g. ForbiddenPage):
 *   <ErrorShell
 *     eyebrow="/ 403"
 *     code="403"
 *     title={<>Forbidden</>}
 *     description={<>你没有访问该资源的权限</>}
 *     actions={<>
 *       <ButtonLink to="/">Back to Home</ButtonLink>
 *       <ButtonLink to="/auth/login">Switch Account</ButtonLink>
 *     </>}
 *   />
 *
 * 国际化:
 *   - 标题 / 描述文案走 I18nText，以 i18n_messages 表为权威来源
 *   - 不引 useTranslation 库,跟项目其他页保持一致
 */
import type { ReactNode } from 'react';

export interface ErrorShellProps {
  /** 错误码标识 (顶部 eyebrow, e.g. "/ 404" "/ 403" "/ 500" "/ OFFLINE") */
  eyebrow: string;
  /** 超大数字,居中显示,装饰性 */
  code: string;
  /** 主标题,可塞 I18nText */
  title: ReactNode;
  /** 副描述 */
  description: ReactNode;
  /** 主次按钮组 */
  actions?: ReactNode;
  /** 推荐区 / 联系客服等附加内容 */
  footer?: ReactNode;
  /** 自定义 className 用于定位 (e.g. min-h-screen vs min-h-[80vh]) */
  className?: string;
}

export function ErrorShell({
  eyebrow,
  code,
  title,
  description,
  actions,
  footer,
  className = 'min-h-[80vh]',
}: ErrorShellProps) {
  return (
    <div className={`flex items-center justify-center bg-neutral-50 text-neutral-900 px-4 sm:px-6 py-12 ${className}`}>
      <div className="max-w-2xl w-full">
        <div className="rounded-3xl border border-neutral-200/80 bg-neutral-0 shadow-sm overflow-hidden">
          {/* Hero — 大错误码 */}
          <div className="px-7 pt-9 sm:px-10 sm:pt-11">
            <div className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 mb-4">
              {eyebrow}
            </div>
            <div
              className="text-[4.5rem] md:text-[7rem] font-bold tracking-tight leading-none text-neutral-900 tabular-nums"
              aria-hidden="true"
            >
              {code}
            </div>
          </div>
          {/* Body — 标题 + 描述 + actions */}
          <div className="p-7 sm:p-10">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight leading-tight text-neutral-900 mb-3">
              {title}
            </h1>
            <div className="text-sm md:text-base text-neutral-600 leading-relaxed mb-8 max-w-lg">
              {description}
            </div>
            {actions && (
              <div className="flex flex-col sm:flex-row gap-3">{actions}</div>
            )}
            {footer && <div className="mt-9 pt-7 border-t border-neutral-200/80">{footer}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * ERROR_PRIMARY_ACTION_CLASS — 错误页主 CTA 的品牌色样式(4 个错误页共用)
 *
 * 只抽配色这一段;尺寸/圆角/投影仍按各页版式写在各自 class 里 —— 视觉保持不变。
 */
export const ERROR_PRIMARY_ACTION_CLASS = 'bg-brand-700 text-ink-fg hover:bg-brand-900';

/**
 * ActionButton — ErrorShell 用的统一 CTA 按钮 (主/次样式)
 *
 * 比 NotFoundPage 原始手写 `<a>` 多:
 *   - variant: 'primary' (黑底白字) | 'secondary' (白底黑边)
 *   - type="button" 防 form 提交冒泡
 *   - aria-label 支持
 */
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

type ActionButtonProps = {
  to: string;
  children: ReactNode;
  variant?: 'primary' | 'secondary';
  onClick?: () => void;
  /** 跟 children 一起显示的右侧小图标,默认 ArrowUpRight */
  showIcon?: boolean;
  ariaLabel?: string;
};

export function ActionButton({
  to,
  children,
  variant = 'primary',
  onClick,
  showIcon = true,
  ariaLabel,
}: ActionButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 px-6 py-3 font-semibold text-sm rounded-full ' +
    'transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2';
  const styles =
    variant === 'primary'
      ? `${ERROR_PRIMARY_ACTION_CLASS} shadow-sm`
      : 'border border-neutral-300 bg-neutral-0 text-neutral-900 hover:bg-neutral-100';

  return (
    <Link
      to={to}
      onClick={onClick}
      type="button"
      aria-label={ariaLabel}
      className={`${base} ${styles}`}
    >
      <span className="flex items-center gap-2">{children}</span>
      {showIcon && <ArrowUpRight className="w-4 h-4" aria-hidden="true" />}
    </Link>
  );
}
