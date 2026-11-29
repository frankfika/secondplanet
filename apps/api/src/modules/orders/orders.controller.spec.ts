import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

describe('OrdersController production payment guard', () => {
  const service = {
    mockPay: jest.fn(),
    refundOrder: jest.fn(),
  } as unknown as OrdersService;

  beforeEach(() => jest.clearAllMocks());

  it('rejects mock payment and refund in production', async () => {
    const config = { get: jest.fn(() => 'production') } as unknown as ConfigService;
    const controller = new OrdersController(service, config);
    const request = { user: { userId: 'u1' } };

    await expect(controller.pay(request, 'o1', {})).rejects.toThrow(ServiceUnavailableException);
    await expect(controller.refund(request, 'o1', {})).rejects.toThrow(ServiceUnavailableException);
    expect(service.mockPay).not.toHaveBeenCalled();
    expect(service.refundOrder).not.toHaveBeenCalled();
  });

  it('keeps explicitly enabled development payment flows available for isolated testing', async () => {
    const config = {
      get: jest.fn((key: string) =>
        key === 'NODE_ENV' ? 'development' : key === 'ENABLE_MOCK_PAYMENTS' ? 'true' : undefined,
      ),
    } as unknown as ConfigService;
    const controller = new OrdersController(service, config);
    const request = { user: { userId: 'u1' } };
    (service.mockPay as jest.Mock).mockResolvedValue({ id: 'o1', status: 'paid' });

    await expect(controller.pay(request, 'o1', { paymentMethod: 'alipay' })).resolves.toEqual({
      id: 'o1',
      status: 'paid',
    });
    expect(service.mockPay).toHaveBeenCalledWith('u1', 'o1', 'alipay');
  });

  it('rejects mock payment by default in development', async () => {
    const config = {
      get: jest.fn((key: string) => key === 'NODE_ENV' ? 'development' : undefined),
    } as unknown as ConfigService;
    const controller = new OrdersController(service, config);

    await expect(
      controller.pay({ user: { userId: 'u1' } }, 'o1', {}),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(service.mockPay).not.toHaveBeenCalled();
  });
});

// ==========================================================================
// P2-01: 创建订单是高频可刷写入口, 挂 short+medium 具名限流
// ==========================================================================
describe('OrdersController rate limit (P2-01)', () => {
  it('POST /orders 挂了 short+medium 具名限流', () => {
    const handler = OrdersController.prototype.create;
    expect(Reflect.getMetadata('THROTTLER:LIMITshort', handler)).toBe(2);
    expect(Reflect.getMetadata('THROTTLER:TTLshort', handler)).toBe(1000);
    expect(Reflect.getMetadata('THROTTLER:LIMITmedium', handler)).toBe(20);
    expect(Reflect.getMetadata('THROTTLER:TTLmedium', handler)).toBe(60000);
  });
});
