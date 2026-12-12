import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  getStoredFontSize,
  getStoredTheme,
  setStoredFontSize,
  setStoredTheme,
  type AppFontSize,
  type AppTheme,
} from '../../data/preferences';
import { ThemeContext, type ThemeContextValue } from './useTheme';

const THEME_META_COLOR: Record<AppTheme, string> = {
  light: '#0f5132',
  dark: '#0b1512',
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() => getStoredTheme());
  const [fontSize, setFontSizeState] = useState<AppFontSize>(() => getStoredFontSize());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_META_COLOR[theme]);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-size', fontSize);
  }, [fontSize]);

  const setTheme = useCallback((next: AppTheme) => {
    setStoredTheme(next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: AppTheme = prev === 'light' ? 'dark' : 'light';
      setStoredTheme(next);
      return next;
    });
  }, []);

  const setFontSize = useCallback((next: AppFontSize) => {
    setStoredFontSize(next);
    setFontSizeState(next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      fontSize,
      setTheme,
      toggleTheme,
      setFontSize,
    }),
    [theme, fontSize, setTheme, toggleTheme, setFontSize]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
