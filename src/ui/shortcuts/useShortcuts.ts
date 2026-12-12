import { createContext, useContext } from 'react';
import type { ResolvedShortcut, ShortcutActionId, ShortcutHandler } from './types';

export interface ShortcutContextValue {
  shortcuts: readonly ResolvedShortcut[];
  isHelpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
  toggleHelp: () => void;
  isGoToOpen: boolean;
  setGoToOpen: (open: boolean) => void;
  registerHandlers: (handlers: Partial<Record<ShortcutActionId, ShortcutHandler>>) => () => void;
  updateBindings: (actionId: ShortcutActionId, combos: readonly string[]) => void;
  resetAllBindings: () => void;
}

export const ShortcutContext = createContext<ShortcutContextValue | null>(null);

export function useShortcuts(): ShortcutContextValue {
  const ctx = useContext(ShortcutContext);
  if (!ctx) {
    throw new Error('useShortcuts must be used within a ShortcutProvider');
  }
  return ctx;
}
