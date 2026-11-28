import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../../components/auth/Toast';
import { OrderDetailPage } from './OrderDetailPage';

const mockGet = vi.fn();
const mockPay = vi.fn();
const mockCancel = vi.fn();
const mockRefund = vi.fn();
const runtimeFlags = { paymentOperationsAvailable: false };

vi.mock('../../../lib/runtimeFeatures', () => ({
  get PAYMENT_OPERATIONS_AVAILABLE() {
    return runtimeFlags.paymentOperationsAvailable;
  },
}));

vi.mock('../../../lib/ordersApi', () => ({
  ordersApi: {
    get: (...args: unknown[]) => mockGet(...args),
    pay: (...args: unknown[]) => mockPay(...args),
    cancel: (...args: unknown[]) => mockCancel(...args),
    refund: (...args: unknown[]) => mockRefund(...args),
  },
}));

vi.mock('../../../lib/cms', () => ({
  useEnum: () => ({ getLabel: () => '', getColor: () => '' }),
}));

function renderOrderDetail(paymentOperationsAvailable: boolean) {
  runtimeFlags.paymentOperationsAvailable = paymentOperationsAvailable;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboard/orders/order-1234']}>
        <ToastProvider>
          <Routes>
            <Route path="/dashboard/orders/:id" element={<OrderDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, invalidateSpy };
}

const baseOrder = {
  id: 'order-1234',
  userId: 'u1',
  type: 'course' as const,
  courseId: 'c1',
  amount: 199,
  currency: 'CNY',
  status: 'pending' as const,
  createdAt: '2026-10-01T00:00:00Z',
  course: { id: 'c1', title: 'Agent 实战' },
};

beforeEach(() => {
  mockGet.mockReset();
  mockPay.mockReset();
  mockCancel.mockReset();
  mockRefund.mockReset();
});

describe('OrderDetailPage', () => {
  it('PAYMENT_OPERATIONS_AVAILABLE = false 时 pending/paid/failed 展示企业协助外链，无死按钮与重试按钮', async () => {
    mockGet.mockResolvedValueOnce(baseOrder);
    const first = renderOrderDetail(false);

    const payAssist = await screen.findByRole('link', { name: '付款协助' });
    expect(payAssist).toHaveAttribute(
      'href',
      '/enterprise?topic=%E8%AE%A2%E5%8D%95%E4%BB%98%E6%AC%BE%E5%8D%8F%E5%8A%A9&description=%E8%AE%A2%E5%8D%95+ID%EF%BC%9Aorder-1234%0A%E5%BD%93%E5%89%8D%E7%8A%B6%E6%80%81%EF%BC%9Apending#inquiry',
    );
    expect(screen.queryByRole('button', { name: '支付未开放' })).toBeNull();
    first.unmount();

    mockGet.mockResolvedValueOnce({ ...baseOrder, status: 'paid' });
    const second = renderOrderDetail(false);
    const refundAssist = await screen.findByRole('link', { name: '退款协助' });
    expect(refundAssist).toHaveAttribute(
      'href',
      '/enterprise?topic=%E8%AE%A2%E5%8D%95%E9%80%80%E6%AC%BE%E7%94%B3%E8%AF%B7&description=%E8%AE%A2%E5%8D%95+ID%EF%BC%9Aorder-1234%0A%E5%BD%93%E5%89%8D%E7%8A%B6%E6%80%81%EF%BC%9Apaid#inquiry',
    );
    expect(screen.queryByRole('button', { name: '在线退款未开放' })).toBeNull();
    second.unmount();

    mockGet.mockResolvedValueOnce({ ...baseOrder, status: 'failed' });
    renderOrderDetail(false);
    expect(await screen.findByRole('link', { name: '付款协助' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /重试支付|支付未开放/ })).toBeNull();
  });

  it('支付成功时一并失效 enrollments / course / degree 缓存', async () => {
    mockGet.mockResolvedValue(baseOrder);
    mockPay.mockResolvedValue({ ...baseOrder, status: 'paid' });
    const { invalidateSpy } = renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: '立即支付' }));

    await waitFor(() => expect(mockPay).toHaveBeenCalledWith('order-1234'));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['orders'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['enrollments'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['course'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['degree'] });
  });

  it('退款成功且返回 refundAmount 时在 toast 中展示退款金额', async () => {
    mockGet.mockResolvedValue({ ...baseOrder, status: 'paid' });
    mockRefund.mockResolvedValue({ ...baseOrder, status: 'refunded', refundAmount: 190 });
    renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: '申请退款' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认退款' }));

    expect(await screen.findByText('退款已完成（退款金额 ¥190.00）, 学习权限已收回')).toBeInTheDocument();
  });
});

/**
 * P2-4: 订单的错误提示之前直接用 err.message ——
 * 生产环境会弹「Request failed with status code 503」这种英文串。
 * 现在统一走 extractErrorMessage(err, 中文兜底)。
 */
describe('OrderDetailPage 错误文案 (P2-4)', () => {
  it('支付失败 → 展示后端返回的中文 message', async () => {
    mockGet.mockResolvedValue(baseOrder);
    mockPay.mockRejectedValue({ response: { status: 400, data: { message: '订单状态不允许支付' } } });
    renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: '立即支付' }));

    expect(await screen.findByText('订单状态不允许支付')).toBeInTheDocument();
    expect(screen.queryByText(/Request failed with status code/)).toBeNull();
  });

  it('取消失败 → 展示后端返回的中文 message', async () => {
    mockGet.mockResolvedValue(baseOrder);
    mockCancel.mockRejectedValue({ response: { status: 409, data: { message: '订单已开始支付，无法取消' } } });
    renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: /取消订单/ }));
    fireEvent.click(await screen.findByRole('button', { name: '确认取消' }));

    expect(await screen.findByText('订单已开始支付，无法取消')).toBeInTheDocument();
  });

  it('退款失败 → 展示后端返回的中文 message', async () => {
    mockGet.mockResolvedValue({ ...baseOrder, status: 'paid' });
    mockRefund.mockRejectedValue({ response: { status: 500, data: { message: '退款通道异常' } } });
    renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: '申请退款' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认退款' }));

    expect(await screen.findByText('退款通道异常')).toBeInTheDocument();
  });

  it('后端只给了状态码没给 message(503) → 走中文兜底, 不弹英文 axios 串', async () => {
    mockGet.mockResolvedValue(baseOrder);
    mockPay.mockRejectedValue({
      response: { status: 503, data: {} },
      message: 'Request failed with status code 503',
    });
    renderOrderDetail(true);

    fireEvent.click(await screen.findByRole('button', { name: '立即支付' }));

    expect(await screen.findByText('支付失败，请稍后重试')).toBeInTheDocument();
    expect(screen.queryByText(/Request failed with status code/)).toBeNull();
  });
});
