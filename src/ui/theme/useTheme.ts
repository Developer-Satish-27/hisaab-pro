import { createContext, useContext } from 'react';
import type { AppFontSize, AppTheme } from '../../data/preferences';

export interface ThemeContextValue {
  theme: AppTheme;
  fontSize: AppFontSize;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  setFontSize: (size: AppFontSize) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
