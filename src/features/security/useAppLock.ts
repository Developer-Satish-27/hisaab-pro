import { createContext, useContext } from 'react';
import type { AppLockConfig } from '../../security/appLock';

export interface AppLockContextValue {
  readonly config: AppLockConfig | null;
  readonly isLocked: boolean;
  readonly loading: boolean;
  readonly lockNow: () => void;
  readonly markUnlocked: () => void;
  readonly reloadConfig: () => Promise<void>;
}

export const AppLockContext = createContext<AppLockContextValue | null>(null);

export function useAppLockOptional(): AppLockContextValue | null {
  return useContext(AppLockContext);
}

export function useAppLock(): AppLockContextValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLock must be used inside AppLockProvider');
  }
  return ctx;
}
