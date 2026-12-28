import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  clearStoredAuthSession,
  getStoredAuthSession,
  loginLocalAccount,
  registerLocalAccount,
  type AuthSession,
} from './localAuth';
import { AuthContext, type AuthContextValue } from './useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredAuthSession());

  const signIn = useCallback(async (input: { username: string; password: string }) => {
    const next = await loginLocalAccount(input);
    setSession(next);
    return next;
  }, []);

  const signUp = useCallback(
    async (input: { fullName: string; username: string; password: string }) => {
      const next = await registerLocalAccount(input);
      setSession(next);
      return next;
    },
    []
  );

  const signOut = useCallback(() => {
    clearStoredAuthSession();
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      signIn,
      signUp,
      signOut,
    }),
    [session, signIn, signOut, signUp]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
