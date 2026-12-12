import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ShortcutRegistry } from './registry';
import { ShortcutContext, type ShortcutContextValue } from './useShortcuts';
import type { ResolvedShortcut, ShortcutActionId, ShortcutHandler } from './types';

export function ShortcutProvider({ children }: { children: ReactNode }) {
  const registryRef = useRef<ShortcutRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new ShortcutRegistry();
  }

  const [shortcuts, setShortcuts] = useState<readonly ResolvedShortcut[]>(() =>
    registryRef.current ? registryRef.current.getAll() : []
  );
  const [isHelpOpen, setHelpOpen] = useState(false);
  const [isGoToOpen, setGoToOpen] = useState(false);

  const handlersRef = useRef<Partial<Record<ShortcutActionId, ShortcutHandler>>>({});

  const toggleHelp = useCallback(() => {
    setHelpOpen((prev) => !prev);
  }, []);

  const registerHandlers = useCallback(
    (handlers: Partial<Record<ShortcutActionId, ShortcutHandler>>) => {
      handlersRef.current = { ...handlersRef.current, ...handlers };
      return () => {
        const next: Partial<Record<ShortcutActionId, ShortcutHandler>> = {};
        for (const [k, v] of Object.entries(handlersRef.current) as [
          ShortcutActionId,
          ShortcutHandler | undefined,
        ][]) {
          if (v && handlers[k] !== v) {
            next[k] = v;
          }
        }
        handlersRef.current = next;
      };
    },
    []
  );

  const updateBindings = useCallback((actionId: ShortcutActionId, combos: readonly string[]) => {
    const registry = registryRef.current;
    if (!registry) return;
    registry.setCustomBindings(actionId, combos);
    setShortcuts(registry.getAll());
  }, []);

  const resetAllBindings = useCallback(() => {
    const registry = registryRef.current;
    if (!registry) return;
    registry.resetBindings();
    setShortcuts(registry.getAll());
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const registry = registryRef.current;
      if (!registry) return;

      const match = registry.findMatch(event);
      if (!match) return;

      // Browser defaults (e.g. F5 reload, F6 address bar, F7 caret browsing, Ctrl+A) rokein
      event.preventDefault();
      event.stopPropagation();

      if (match.actionId === 'general.help') {
        setGoToOpen(false);
        setHelpOpen((prev) => !prev);
        return;
      }

      if (match.actionId === 'nav.goTo') {
        setHelpOpen(false);
        setGoToOpen((prev) => !prev);
        return;
      }

      if (match.actionId === 'nav.back') {
        if (isHelpOpen) {
          setHelpOpen(false);
          return;
        }
        if (isGoToOpen) {
          setGoToOpen(false);
          return;
        }
      }

      const handler = handlersRef.current[match.actionId];
      if (handler) {
        handler();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isHelpOpen, isGoToOpen]);

  const value = useMemo<ShortcutContextValue>(
    () => ({
      shortcuts,
      isHelpOpen,
      setHelpOpen,
      toggleHelp,
      isGoToOpen,
      setGoToOpen,
      registerHandlers,
      updateBindings,
      resetAllBindings,
    }),
    [
      shortcuts,
      isHelpOpen,
      toggleHelp,
      isGoToOpen,
      registerHandlers,
      updateBindings,
      resetAllBindings,
    ]
  );

  return <ShortcutContext.Provider value={value}>{children}</ShortcutContext.Provider>;
}
