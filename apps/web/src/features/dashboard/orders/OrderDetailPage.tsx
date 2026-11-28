/**
 * OrderDetailPage — P1-8 单订单详情
 *
 * - 单订单信息(订单号 / 类型 / 标题 / 金额 / 状态 / 支付方式 / 交易号 / 创建时间 / 支付时间)
 * - 关联商品(课程 / 学位)卡片 + 跳转
 * - 操作: 支付 / 取消 / 退款 / 返回
 *
 * 响应式: mobile 单列, desktop 2 列 (订单信息 + 商品)
 */
import { useParams, Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  ShoppingBag,
  ArrowLeft,
  CreditCard,
  X,
  Undo2,
} from 'lucide-react';
import { ordersApi } from '../../../lib/ordersApi';
import { useToast } from '../../../components/auth/Toast';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { LazyImage } from '../../../components/ui/LazyImage';
import { QueryErrorState } from '../../../components/QueryErrorState';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { extractErrorMessage } from '../../../lib/apiError';
import type { OrderType } from '@secondplanet/shared-types';
import { cn } from '../../../lib/cn';
import { useEnum } from '../../../lib/cms';
import { getOrderStatusMeta } from '../../../lib/orderStatusMeta.tsx';
import { PAYMENT_OPERATIONS_AVAILABLE } from '../../../lib/runtimeFeatures';

const TYPE_LABEL: Record<OrderType, string> = {
  course: '课程',
  degree: '学位',
};

export function OrderDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const { getLabel, getColor } = useEnum('order_status');

  const { data: order, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['orders', id],
    queryFn: () => ordersApi.get(id),
    enabled: !!id,
    retry: 0,
  });

  const payMutation = useMutation({
    mutationFn: (orderId: string) => ordersApi.pay(orderId),
    onSuccess: () => {
      showToast('支付成功', 'success');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['course'] });
      queryClient.invalidateQueries({ queryKey: ['degree'] });
    },
    onError: (err: unknown) => showToast(extractErrorMessage(err, '支付失败，请稍后重试'), 'error'),
  });

  const cancelMutation = useMutation({
    mutationFn: (orderId: string) => ordersApi.cancel(orderId),
    onSuccess: () => {
      showToast('订单已取消', 'success');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err: unknown) => showToast(extractErrorMessage(err, '取消失败，请稍后重试'), 'error'),
  });

  const refundMutation = useMutation({
    mutationFn: (orderId: string) => ordersApi.refund(orderId),
    onSuccess: (data) => {
      // 退款是同步生效的: 权限立即收回, 相关缓存一并失效
      const refundAmount = (data as { refundAmount?: number } | undefined)?.refundAmount;
      const msg =
        typeof refundAmount === 'number'
          ? `退款已完成（退款金额 ¥${refundAmount.toFixed(2)}）, 学习权限已收回`
          : '退款已完成, 学习权限已收回';
      showToast(msg, 'success');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['course'] });
      queryClient.invalidateQueries({ queryKey: ['degree'] });
    },
    onError: (err: unknown) => showToast(extractErrorMessage(err, '退款失败，请稍后重试'), 'error'),
  });

  // 资金相关不可逆操作: 二次确认(ConfirmDialog 自带防双击)
  const [confirmAction, setConfirmAction] = useState<'cancel' | 'refund' | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-neutral-50 p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <Skeleton variant="text" className="h-8 w-1/3" />
          <Skeleton variant="rectangle" className="h-40 w-full" />
          <Skeleton variant="rectangle" className="h-32 w-full" />
        </div>
      </div>
    );
  }

  // P0 (audit 2026-07-24): 区分"网络挂"和"找不到"
  if (isError) {
    return (
      <div className="min-h-screen bg-neutral-50 p-6">
        <div className="max-w-4xl mx-auto">
          <QueryErrorState
            error={error}
            onRetry={() => refetch()}
            title="无法加载订单详情"
            description="请检查网络后重试"
          />
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-neutral-50 p-6">
        <div className="max-w-4xl mx-auto text-center py-20">
          <p className="text-neutral-600 mb-4">订单不存在</p>
          <Link
            to="/dashboard/orders"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 transition-colors text-sm font-medium shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            返回订单列表
          </Link>
        </div>
      </div>
    );
  }

  const item = order.course ?? order.degree;
  const orderNo = order.id.slice(0, 8).toUpperCase();
  const createdDate = new Date(order.createdAt).toLocaleString('zh-CN');
  const paidDate = order.paidAt ? new Date(order.paidAt).toLocaleString('zh-CN') : null;
  // fallback 来自 lib/orderStatusMeta(集中管理,确保两处页面文案/配色一致)
  const statusMeta = getOrderStatusMeta(order.status);
  const statusLabel = getLabel(order.status) || statusMeta.label;
  const statusClass = getColor(order.status) || statusMeta.chipClass;
  const supportPath = (kind: 'payment' | 'refund') => {
    const params = new URLSearchParams({
      topic: kind === 'payment' ? '订单付款协助' : '订单退款申请',
      description: `订单 ID：${order.id}\n当前状态：${order.status}`,
    });
    return `/enterprise?${params.toString()}#inquiry`;
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* 顶部 */}
        <PageHeader
          backHref="/dashboard/orders"
          icon={<ShoppingBag className="w-5 h-5 text-brand-700" />}
          title="订单详情"
          meta={`#${orderNo}`}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* 左: 订单信息 */}
          <div className="lg:col-span-2 space-y-4">
            <Card padding="lg" variant="default">
              <div className="flex items-center gap-3 mb-4">
                <div
                  className={cn(
                    'flex items-center justify-center w-10 h-10 rounded-full',
                    statusClass,
                  )}
                >
                  {statusMeta.icon}
                </div>
                <div>
                  <h2 className="text-lg font-semibold">{statusLabel}</h2>
                  <p className="text-xs text-neutral-600">
                    {TYPE_LABEL[order.type]}订单
                  </p>
                </div>
              </div>

              <dl className="space-y-3 text-sm">
                <Field label="订单号" value={`#${orderNo}`} mono />
                <Field label="商品类型" value={TYPE_LABEL[order.type]} />
                <Field
                  label="商品标题"
                  value={item?.title ?? '(已删除)'}
                />
                <Field
                  label="金额"
                  value={`¥${Number(order.amount).toFixed(2)} ${order.currency}`}
                  highlight
                />
                <Field label="支付方式" value={order.paymentMethod ?? '—'} />
                <Field
                  label="交易号"
                  value={order.transactionId ?? '—'}
                  mono
                />
                <Field label="创建时间" value={createdDate} />
                {paidDate && <Field label="支付时间" value={paidDate} />}
              </dl>

              {/* 操作按钮 */}
              <div className="mt-6 pt-6 border-t border-neutral-200/80 flex flex-wrap gap-2">
                {order.status === 'pending' && (
                  <>
                    {PAYMENT_OPERATIONS_AVAILABLE ? (
                      <button
                        onClick={() => payMutation.mutate(order.id)}
                        disabled={payMutation.isPending}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 text-sm font-medium transition-colors shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CreditCard className="w-4 h-4" />
                        立即支付
                      </button>
                    ) : (
                      <Link
                        to={supportPath('payment')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 text-sm font-medium transition-colors shadow-sm"
                      >
                        <CreditCard className="w-4 h-4" />
                        付款协助
                      </Link>
                    )}
                    <button
                      onClick={() => setConfirmAction('cancel')}
                      disabled={cancelMutation.isPending}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-100 text-neutral-900 rounded-full hover:bg-neutral-200 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                      取消订单
                    </button>
                  </>
                )}
                {order.status === 'paid' && (
                  PAYMENT_OPERATIONS_AVAILABLE ? (
                    <button
                      onClick={() => setConfirmAction('refund')}
                      disabled={refundMutation.isPending}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-info-100 text-info-700 rounded-full hover:bg-info-500/20 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Undo2 className="w-4 h-4" />
                      申请退款
                    </button>
                  ) : (
                    <Link
                      to={supportPath('refund')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-info-100 text-info-700 rounded-full hover:bg-info-500/20 text-sm font-medium transition-colors"
                    >
                      <Undo2 className="w-4 h-4" />
                      退款协助
                    </Link>
                  )
                )}
                {order.status === 'refunded' && (
                  <p className="text-sm text-neutral-600">
                    ✓ 退款已完成
                  </p>
                )}
                {order.status === 'expired' && (
                  <p className="text-sm text-neutral-600">
                    订单已取消
                  </p>
                )}
                {order.status === 'failed' && (
                  PAYMENT_OPERATIONS_AVAILABLE ? (
                    <p className="text-sm text-danger-700">
                      支付失败，请重新下单或联系平台协助处理
                    </p>
                  ) : (
                    <Link
                      to={supportPath('payment')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-danger-100 text-danger-700 rounded-full hover:bg-danger-500/20 text-sm font-medium transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      付款协助
                    </Link>
                  )
                )}
              </div>
            </Card>
          </div>

          {/* 右: 关联商品 */}
          {item && (
            <div>
              <Card padding="md" variant="default">
                <h3 className="text-sm font-semibold mb-3">关联商品</h3>
                {item.thumbnail && (
                  <LazyImage
                    src={item.thumbnail}
                    alt={item.title}
                    className="w-full aspect-video rounded-xl object-cover bg-neutral-200 mb-3"
                  />
                )}
                <h4 className="text-sm font-medium mb-1">{item.title}</h4>
                {item.costType && (
                  <p className="text-xs text-neutral-600">
                    定价: ¥{Number(item.price ?? 0).toFixed(2)}
                  </p>
                )}
                {order.type === 'course' && (
                  <Link
                    to={`/courses/${item.id}`}
                    className="mt-3 inline-flex w-full justify-center items-center gap-1 px-4 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 text-xs font-medium transition-colors shadow-sm"
                  >
                    查看课程
                  </Link>
                )}
                {order.type === 'degree' && (
                  <Link
                    to={`/degrees/${item.id}`}
                    className="mt-3 inline-flex w-full justify-center items-center gap-1 px-4 py-2.5 bg-brand-700 text-ink-fg rounded-full hover:bg-brand-900 text-xs font-medium transition-colors shadow-sm"
                  >
                    查看学位
                  </Link>
                )}
              </Card>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmAction === 'cancel'}
        onClose={() => setConfirmAction(null)}
        onConfirm={async () => {
          await cancelMutation.mutateAsync(order.id);
        }}
        title="取消这笔订单？"
        description="取消后订单将不可恢复，需要重新下单。"
        variant="warning"
        confirmText="确认取消"
      />
      <ConfirmDialog
        open={confirmAction === 'refund'}
        onClose={() => setConfirmAction(null)}
        onConfirm={async () => {
          await refundMutation.mutateAsync(order.id);
        }}
        title="确认申请退款？"
        description="退款立即生效，课程学习权限将同时收回。"
        variant="danger"
        confirmText="确认退款"
      />
    </div>
  );
}

function Field({
  label,
  value,
  mono = false,
  highlight = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <dt className="w-24 shrink-0 text-neutral-600">{label}</dt>
      <dd
        className={cn(
          'flex-1 break-all',
          mono && 'font-mono text-xs',
          highlight && 'text-xl font-bold text-neutral-900',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
