import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useThemeStore, initThemeFromStorage } from './themeStore';

// 在每个 test 替换 localStorage,然后恢复
let storageMock: Record<string, string> = {};

beforeEach(() => {
  storageMock = {};
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: vi.fn((key: string) => storageMock[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storageMock[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete storageMock[key];
      }),
    },
    writable: true,
    configurable: true,
  });
  useThemeStore.setState({ theme: 'light' });
  document.documentElement.classList.add('dark');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('themeStore — 统一日光亮色模式', () => {
  it('initThemeFromStorage 无视存储值,固定返回 light 并清掉 .dark 残留', () => {
    storageMock.theme = 'dark';
    const theme = initThemeFromStorage();
    expect(theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(storageMock.theme).toBe('light');
  });

  it('toggle 保持 light,不引入 dark class', () => {
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('set("dark") 也被归一到 light', () => {
    useThemeStore.getState().set('dark');
    expect(useThemeStore.getState().theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(storageMock.theme).toBe('light');
  });
});
