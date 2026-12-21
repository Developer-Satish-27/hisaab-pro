import { createContext, useContext } from 'react';
import type { AppMode } from '../../data/preferences';

export interface AppModeContextValue {
  readonly appMode: AppMode | null;
  readonly hasExistingCompanies: boolean;
  readonly simpleModeEnabled: boolean;
  readonly selectMode: (mode: AppMode) => void;
  readonly openModeChooser: () => void;
}

export const AppModeContext = createContext<AppModeContextValue | null>(null);

export function useAppModeOptional(): AppModeContextValue | null {
  return useContext(AppModeContext);
}

export function useAppMode(): AppModeContextValue {
  const ctx = useContext(AppModeContext);
  if (!ctx) {
    throw new Error('useAppMode must be used within AppModeProvider');
  }
  return ctx;
}
