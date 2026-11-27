/**
 * Theme Store — 统一日光亮色模式
 *
 * 全站固定亮色，清除历史残留 .dark class，保持既有导出签名兼容。
 */
import { create } from 'zustand';

export type Theme = 'light' | 'dark';

interface ThemeState {
  theme: Theme;
  toggle: () => void;
  set: (t: Theme) => void;
}

const THEME_CLASSES = ['dark', 'light'] as const;

function applyTheme() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove(...THEME_CLASSES);
  root.setAttribute('data-theme', 'light');
  try {
    localStorage.setItem('theme', 'light');
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

export function initThemeFromStorage(): Theme {
  applyTheme();
  useThemeStore.setState({ theme: 'light' });
  return 'light';
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: 'light',
  toggle: () => {
    applyTheme();
    set({ theme: 'light' });
  },
  set: () => {
    applyTheme();
    set({ theme: 'light' });
  },
}));

export function useTheme(): Theme {
  return useThemeStore((s) => s.theme);
}
