/**
 * apiError — extractErrorMessage 的取文案优先级
 *
 * 覆盖 P2-4: 订单详情之前直接用 err.message, 生产环境把
 * 「Request failed with status code 503」这种英文串弹给用户。
 * 现在这类通用英文串必须回落到调用方给的中文兜底文案。
 */
import { describe, expect, it } from 'vitest';
import { extractErrorMessage, getHttpStatus } from './apiError';

describe('extractErrorMessage', () => {
  it('优先取后端 response.data.message', () => {
    const err = { response: { data: { message: '订单已支付，无法取消' } } };
    expect(extractErrorMessage(err, '取消失败')).toBe('订单已支付，无法取消');
  });

  it('后端 message 是数组 → 用 ; 连接', () => {
    const err = { response: { data: { message: ['密码太短', '缺少大写字母'] } } };
    expect(extractErrorMessage(err, '注册失败')).toBe('密码太短; 缺少大写字母');
  });

  it('axios 英文通用串 → 回落中文兜底文案(而不是把英文弹给用户)', () => {
    const err = Object.assign(new Error('Request failed with status code 503'), {
      response: { status: 503, data: {} },
    });
    expect(extractErrorMessage(err, '支付失败，请稍后重试')).toBe('支付失败，请稍后重试');
  });

  it('Network Error → 回落中文兜底文案', () => {
    const err = new Error('Network Error');
    expect(extractErrorMessage(err, '网络异常')).toBe('网络异常');
  });

  it('普通 Error 的中文 message → 原样返回', () => {
    expect(extractErrorMessage(new Error('注册失败,请稍后再试'), '兜底')).toBe('注册失败,请稍后再试');
  });

  it('非 Error 对象 → 回落兜底文案', () => {
    expect(extractErrorMessage(undefined, '兜底')).toBe('兜底');
    expect(extractErrorMessage({}, '兜底')).toBe('兜底');
  });

  it('默认兜底是「操作失败」', () => {
    expect(extractErrorMessage(new Error('Request failed with status code 500'))).toBe('操作失败');
  });
});

describe('getHttpStatus', () => {
  it('取得到就返回数字状态码', () => {
    expect(getHttpStatus({ response: { status: 400 } })).toBe(400);
  });

  it('取不到就返回 undefined', () => {
    expect(getHttpStatus({})).toBeUndefined();
    expect(getHttpStatus(null)).toBeUndefined();
    expect(getHttpStatus({ response: { status: '400' } })).toBeUndefined();
  });
});
