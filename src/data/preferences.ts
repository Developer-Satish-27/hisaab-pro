export type AppLanguage = 'en' | 'hi';
export type AppTheme = 'light' | 'dark';
export type AppFontSize = 'small' | 'medium' | 'large';

const STORAGE_KEYS = {
  language: 'hisaabpro.language',
  theme: 'hisaabpro.theme',
  fontSize: 'hisaabpro.fontSize',
  shortcutOverrides: 'hisaabpro.shortcutOverrides',
} as const;

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (e.g. restricted iframe); ignore silently
  }
}

export function getStoredLanguage(): AppLanguage {
  const raw = safeGetItem(STORAGE_KEYS.language);
  return raw === 'hi' ? 'hi' : 'en';
}

export function setStoredLanguage(lang: AppLanguage): void {
  safeSetItem(STORAGE_KEYS.language, lang);
}

export function getStoredTheme(): AppTheme {
  const raw = safeGetItem(STORAGE_KEYS.theme);
  if (raw === 'light' || raw === 'dark') {
    return raw;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function setStoredTheme(theme: AppTheme): void {
  safeSetItem(STORAGE_KEYS.theme, theme);
}

export function getStoredFontSize(): AppFontSize {
  const raw = safeGetItem(STORAGE_KEYS.fontSize);
  if (raw === 'small' || raw === 'medium' || raw === 'large') {
    return raw;
  }
  return 'medium';
}

export function setStoredFontSize(size: AppFontSize): void {
  safeSetItem(STORAGE_KEYS.fontSize, size);
}

export type ShortcutOverridesMap = Record<string, string[]>;

export function getStoredShortcutOverrides(): ShortcutOverridesMap {
  const raw = safeGetItem(STORAGE_KEYS.shortcutOverrides);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: ShortcutOverridesMap = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (Array.isArray(v) && v.every((item): item is string => typeof item === 'string')) {
          clean[k] = v;
        }
      }
      return clean;
    }
  } catch {
    // Invalid JSON in storage; ignore
  }
  return {};
}

export function setStoredShortcutOverrides(overrides: ShortcutOverridesMap): void {
  safeSetItem(STORAGE_KEYS.shortcutOverrides, JSON.stringify(overrides));
}
