import { createContext, useContext } from 'react';
import type { AuthSession, UserDefaultMode } from './authSession';

export interface CompleteSignUpInput {
  readonly fullName: string;
  readonly mobile: string;
  readonly email: string;
  readonly password: string;
  readonly username: string;
  readonly defaultMode: UserDefaultMode;
}

export interface UpdateProfileInput {
  readonly fullName: string;
  readonly username: string;
  readonly defaultMode?: UserDefaultMode;
  readonly avatarDataUrl?: string | null;
}

export interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly signIn: (input: { username: string; password: string }) => Promise<AuthSession>;
  readonly completeSignUp: (input: CompleteSignUpInput) => Promise<AuthSession>;
  readonly updateProfile: (input: UpdateProfileInput) => Promise<AuthSession>;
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
