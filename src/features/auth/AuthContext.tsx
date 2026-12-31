import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { clearStoredAuthSession, getStoredAuthSession, type AuthSession } from './authSession';
import {
  AuthContext,
  type AuthContextValue,
  type CompleteSignUpInput,
  type UpdateProfileInput,
} from './useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredAuthSession());

  const signIn = useCallback(async (input: { username: string; password: string }) => {
    const { loginLocalAccount } = await import('./localAuth');
    const next = await loginLocalAccount(input);
    setSession(next);
    return next;
  }, []);

  const completeSignUp = useCallback(async (input: CompleteSignUpInput) => {
    const { completeSignUpAccount } = await import('./localAuth');
    const next = await completeSignUpAccount(input);
    setSession(next);
    return next;
  }, []);

  const updateProfile = useCallback(
    async (input: UpdateProfileInput) => {
      if (!session) {
        throw new Error('AUTH_INVALID_CREDENTIALS');
      }
      const { updateLocalUserProfile } = await import('./localAuth');
      const next = updateLocalUserProfile({
        userId: session.userId,
        fullName: input.fullName,
        username: input.username,
        defaultMode: input.defaultMode,
        avatarDataUrl: input.avatarDataUrl,
      });
      setSession(next);
      return next;
    },
    [session]
  );

  const signOut = useCallback(() => {
    clearStoredAuthSession();
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      signIn,
      completeSignUp,
      updateProfile,
      signOut,
    }),
    [session, signIn, completeSignUp, updateProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
