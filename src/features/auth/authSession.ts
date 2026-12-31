export type UserDefaultMode = 'company' | 'simple';

export interface AuthSession {
  readonly userId: string;
  readonly username: string;
  readonly fullName: string;
  readonly mobile?: string;
  readonly email?: string;
  readonly mobileVerified?: boolean;
  readonly emailVerified?: boolean;
  readonly defaultMode?: UserDefaultMode;
  readonly avatarDataUrl?: string;
  readonly signedInAt: string;
}

export const AUTH_USERS_KEY = 'hisaabpro.auth.users';
export const AUTH_SESSION_KEY = 'hisaabpro.auth.session';

export function getStoredAuthSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as AuthSession).userId === 'string' &&
      typeof (parsed as AuthSession).username === 'string'
    ) {
      return parsed as AuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredAuthSession(session: AuthSession): void {
  try {
    window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore restricted storage cleanly
  }
}

export function clearStoredAuthSession(): void {
  try {
    window.localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Ignore restricted storage cleanly
  }
}
