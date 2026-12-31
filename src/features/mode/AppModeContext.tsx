import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isSimpleModeEnabled } from '../../core/featureFlags';
import {
  clearStoredAppMode,
  getStoredAppMode,
  hasExplicitStoredLanguage,
  setStoredAppMode,
  type AppMode,
} from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';
import { useAuthOptional } from '../auth/useAuth';
import { useCompany } from '../company/useCompany';
import { AppModeContext, type AppModeContextValue } from './useAppMode';

export function AppModeProvider({ children }: { children: ReactNode }) {
  const { companies } = useCompany();
  const auth = useAuthOptional();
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

  const prevSignedInAtRef = useRef<string | undefined>(auth?.session?.signedInAt);
  useEffect(() => {
    const nextSession = auth?.session;
    if (!nextSession) {
      prevSignedInAtRef.current = undefined;
      return;
    }
    if (prevSignedInAtRef.current !== nextSession.signedInAt) {
      prevSignedInAtRef.current = nextSession.signedInAt;
      if (nextSession.defaultMode && simpleModeEnabled) {
        selectMode(nextSession.defaultMode);
      }
    }
  }, [auth?.session, selectMode, simpleModeEnabled]);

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
