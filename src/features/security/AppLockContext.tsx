import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  getAppLockConfig,
  shouldAutoLockOnInactivity,
  type AppLockConfig,
} from '../../security/appLock';
import { AppLockContext, type AppLockContextValue } from './useAppLock';

export function AppLockProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppLockConfig | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const lastActivityRef = useRef<number>(Date.now());

  const reloadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const loaded = await getAppLockConfig();
      setConfig(loaded);
      setIsLocked((prev) => (loaded?.enabled ? prev : false));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getAppLockConfig()
      .then((loaded) => {
        if (!active) return;
        setConfig(loaded);
        if (loaded?.enabled) {
          setIsLocked(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lockNow = useCallback(() => {
    if (config?.enabled) {
      setIsLocked(true);
    }
  }, [config?.enabled]);

  const markUnlocked = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIsLocked(false);
    void getAppLockConfig().then(setConfig);
  }, []);

  useEffect(() => {
    if (!config?.enabled) return;

    const recordActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const checkTimeout = () => {
      if (
        shouldAutoLockOnInactivity({
          enabled: config.enabled,
          autoLockMinutes: config.autoLockMinutes,
          lastActivityMs: lastActivityRef.current,
          nowMs: Date.now(),
        })
      ) {
        setIsLocked(true);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkTimeout();
      }
    };

    window.addEventListener('pointerdown', recordActivity, { passive: true });
    window.addEventListener('keydown', recordActivity, { passive: true });
    window.addEventListener('touchstart', recordActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    const intervalId = window.setInterval(checkTimeout, 10_000);

    return () => {
      window.removeEventListener('pointerdown', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      window.removeEventListener('touchstart', recordActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [config]);

  const value = useMemo<AppLockContextValue>(
    () => ({
      config,
      isLocked,
      loading,
      lockNow,
      markUnlocked,
      reloadConfig,
    }),
    [config, isLocked, loading, lockNow, markUnlocked, reloadConfig]
  );

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}
