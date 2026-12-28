import { createContext, useContext } from 'react';
import type { AuthSession } from './localAuth';

export interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly signIn: (input: { username: string; password: string }) => Promise<AuthSession>;
  readonly signUp: (input: {
    fullName: string;
    username: string;
    password: string;
  }) => Promise<AuthSession>;
  readonly signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export function useAuthOptional(): AuthContextValue | null {
  return useContext(AuthContext);
}
