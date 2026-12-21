import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { isSimpleModeEnabled } from '../../core/featureFlags';
import {
  clearStoredAppMode,
  getStoredAppMode,
  hasExplicitStoredLanguage,
  setStoredAppMode,
  type AppMode,
} from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';
import { useCompany } from '../company/useCompany';
import { AppModeContext, type AppModeContextValue } from './useAppMode';

export function AppModeProvider({ children }: { children: ReactNode }) {
  const { companies } = useCompany();
  const simpleModeEnabled = isSimpleModeEnabled();

  const [appMode, setAppMode] = useState<AppMode | null>(() => {
    if (!simpleModeEnabled) return 'company';
    return getStoredAppMode();
  });

  const selectMode = useCallback((mode: AppMode) => {
    setStoredAppMode(mode);
    // Phase 3 rule: Aasaan Mode defaults to Hindi when user hasn't explicitly picked English
    if (mode === 'simple' && !hasExplicitStoredLanguage()) {
      void changeAppLanguage('hi');
    }
    setAppMode(mode);
  }, []);

  const openModeChooser = useCallback(() => {
    if (!simpleModeEnabled) return;
    clearStoredAppMode();
    setAppMode(null);
  }, [simpleModeEnabled]);

  const value = useMemo<AppModeContextValue>(
    () => ({
      appMode,
      hasExistingCompanies: companies.length > 0,
      simpleModeEnabled,
      selectMode,
      openModeChooser,
    }),
    [appMode, companies.length, openModeChooser, selectMode, simpleModeEnabled]
  );

  return <AppModeContext.Provider value={value}>{children}</AppModeContext.Provider>;
}
