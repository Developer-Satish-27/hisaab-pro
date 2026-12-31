import { setStoredAppMode } from '../../data/preferences';
import {
  AUTH_USERS_KEY,
  clearStoredAuthSession,
  getStoredAuthSession,
  setStoredAuthSession,
  type AuthSession,
  type UserDefaultMode,
} from './authSession';

export {
  clearStoredAuthSession,
  getStoredAuthSession,
  setStoredAuthSession,
  type AuthSession,
  type UserDefaultMode,
};

interface StoredLocalUser {
  readonly userId: string;
  readonly username: string;
  readonly usernameKey: string;
  readonly fullName: string;
  readonly mobile?: string;
  readonly email?: string;
  readonly emailKey?: string;
  readonly mobileVerified?: boolean;
  readonly emailVerified?: boolean;
  readonly defaultMode?: UserDefaultMode;
  readonly avatarDataUrl?: string;
  readonly saltHex: string;
  readonly passwordHash: string;
  readonly createdAt: string;
}

export interface SignUpOtpChallenge {
  readonly mobile: string;
  readonly email: string;
  readonly mobileOtp: string;
  readonly emailOtp: string;
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSaltHex(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return bytesToHex(buf);
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
}

function generateOtp6(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const n = (buf[0] ?? 0) % 900000;
    return String(100000 + n);
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

function generateUserId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function hashSaltedPassword(saltHex: string, password: string): Promise<string> {
  const material = `${saltHex}:${password}`;
  const isSecure =
    typeof window !== 'undefined' ? window.isSecureContext : typeof crypto !== 'undefined';
  if (isSecure && typeof crypto.subtle.digest === 'function') {
    const encoded = new TextEncoder().encode(material);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let round = 0; round < 64; round += 1) {
    for (let i = 0; i < material.length; i += 1) {
      const ch = material.charCodeAt(i) ^ (round * 13);
      h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ ((ch << 5) + i), 0x85ebca6b) >>> 0;
    }
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function loadUsers(): StoredLocalUser[] {
  try {
    const raw = window.localStorage.getItem(AUTH_USERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredLocalUser =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as StoredLocalUser).usernameKey === 'string' &&
        typeof (item as StoredLocalUser).passwordHash === 'string'
    );
  } catch {
    return [];
  }
}

function saveUsers(users: readonly StoredLocalUser[]): void {
  try {
    window.localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota restrictions cleanly
  }
}

export function hasRegisteredLocalAccounts(): boolean {
  return loadUsers().length > 0;
}

export function isValidUsernameFormat(candidate: string): boolean {
  return /^[a-zA-Z0-9_.]{3,24}$/.test(candidate.trim());
}

export function isUsernameAvailable(candidate: string, excludeUserId?: string): boolean {
  const clean = candidate.trim();
  if (!isValidUsernameFormat(clean)) return false;
  const key = normalizeKey(clean);
  return !loadUsers().some((u) => u.userId !== excludeUserId && u.usernameKey === key);
}

export function generateUniqueUsername(fullName: string, excludeUserId?: string): string {
  const asciiSlug = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 14);
  const base = asciiSlug.length >= 3 ? asciiSlug : 'hisaab_user';

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffixNum =
      typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
        ? ((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % 900) + 100
        : Math.floor(100 + Math.random() * 900);
    const candidate = `${base}_${String(suffixNum)}`;
    if (isUsernameAvailable(candidate, excludeUserId)) {
      return candidate;
    }
  }
  return `${base}_${String(Date.now()).slice(-4)}`;
}

export function startSignUpVerification(input: {
  readonly fullName: string;
  readonly mobile: string;
  readonly email: string;
  readonly password: string;
}): SignUpOtpChallenge {
  const fullName = input.fullName.trim();
  const cleanMobile = normalizeIndianMobile(input.mobile);
  const cleanEmail = input.email.trim();
  const emailKey = normalizeKey(cleanEmail);

  if (!fullName) {
    throw new Error('AUTH_NAME_REQUIRED');
  }
  if (!/^\d{10}$/.test(cleanMobile)) {
    throw new Error('AUTH_MOBILE_INVALID');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('AUTH_EMAIL_INVALID');
  }
  if (input.password.length < 4) {
    throw new Error('AUTH_PASSWORD_TOO_SHORT');
  }

  const users = loadUsers();
  if (users.some((u) => u.mobile && normalizeIndianMobile(u.mobile) === cleanMobile)) {
    throw new Error('AUTH_MOBILE_EXISTS');
  }
  if (users.some((u) => u.emailKey === emailKey)) {
    throw new Error('AUTH_EMAIL_EXISTS');
  }

  return {
    mobile: cleanMobile,
    email: cleanEmail,
    mobileOtp: generateOtp6(),
    emailOtp: generateOtp6(),
  };
}

function toAuthSession(user: StoredLocalUser, signedInAt: string): AuthSession {
  return {
    userId: user.userId,
    username: user.username,
    fullName: user.fullName,
    mobile: user.mobile,
    email: user.email,
    mobileVerified: user.mobileVerified,
    emailVerified: user.emailVerified,
    defaultMode: user.defaultMode,
    avatarDataUrl: user.avatarDataUrl,
    signedInAt,
  };
}

export async function completeSignUpAccount(input: {
  readonly fullName: string;
  readonly mobile: string;
  readonly email: string;
  readonly password: string;
  readonly username: string;
  readonly defaultMode: UserDefaultMode;
}): Promise<AuthSession> {
  const fullName = input.fullName.trim();
  const cleanMobile = normalizeIndianMobile(input.mobile);
  const cleanEmail = input.email.trim();
  const emailKey = normalizeKey(cleanEmail);
  const cleanUsername = input.username.trim();
  const usernameKey = normalizeKey(cleanUsername);

  if (!fullName) throw new Error('AUTH_NAME_REQUIRED');
  if (!/^\d{10}$/.test(cleanMobile)) throw new Error('AUTH_MOBILE_INVALID');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('AUTH_EMAIL_INVALID');
  if (input.password.length < 4) throw new Error('AUTH_PASSWORD_TOO_SHORT');
  if (!isValidUsernameFormat(cleanUsername)) throw new Error('AUTH_USERNAME_FORMAT');

  const existing = loadUsers();
  if (existing.some((u) => u.usernameKey === usernameKey)) {
    throw new Error('AUTH_USERNAME_TAKEN');
  }
  if (existing.some((u) => u.mobile && normalizeIndianMobile(u.mobile) === cleanMobile)) {
    throw new Error('AUTH_MOBILE_EXISTS');
  }
  if (existing.some((u) => u.emailKey === emailKey)) {
    throw new Error('AUTH_EMAIL_EXISTS');
  }

  const saltHex = generateSaltHex();
  const passwordHash = await hashSaltedPassword(saltHex, input.password);
  const nowIso = new Date().toISOString();

  const created: StoredLocalUser = {
    userId: generateUserId(),
    username: cleanUsername,
    usernameKey,
    fullName,
    mobile: cleanMobile,
    email: cleanEmail,
    emailKey,
    mobileVerified: true,
    emailVerified: true,
    defaultMode: input.defaultMode,
    saltHex,
    passwordHash,
    createdAt: nowIso,
  };

  saveUsers([...existing, created]);
  const session = toAuthSession(created, nowIso);
  setStoredAuthSession(session);
  setStoredAppMode(created.defaultMode ?? 'company');
  return session;
}

export async function loginLocalAccount(input: {
  readonly username: string;
  readonly password: string;
}): Promise<AuthSession> {
  const rawId = input.username.trim();
  const password = input.password;
  if (!rawId) throw new Error('AUTH_USERNAME_REQUIRED');
  if (!password) throw new Error('AUTH_PASSWORD_REQUIRED');

  const key = normalizeKey(rawId);
  const phoneKey = normalizeIndianMobile(rawId);
  const users = loadUsers();
  const match = users.find(
    (u) =>
      u.usernameKey === key ||
      u.emailKey === key ||
      (phoneKey.length === 10 && u.mobile && normalizeIndianMobile(u.mobile) === phoneKey)
  );
  if (!match) {
    throw new Error('AUTH_INVALID_CREDENTIALS');
  }

  const candidateHash = await hashSaltedPassword(match.saltHex, password);
  if (candidateHash !== match.passwordHash) {
    throw new Error('AUTH_INVALID_CREDENTIALS');
  }

  const session = toAuthSession(match, new Date().toISOString());
  setStoredAuthSession(session);
  if (match.defaultMode) {
    setStoredAppMode(match.defaultMode);
  }
  return session;
}

export function updateLocalUserProfile(input: {
  readonly userId: string;
  readonly fullName: string;
  readonly username: string;
  readonly defaultMode?: UserDefaultMode;
  readonly avatarDataUrl?: string | null;
}): AuthSession {
  const cleanName = input.fullName.trim();
  const cleanUsername = input.username.trim();
  const usernameKey = normalizeKey(cleanUsername);

  if (!cleanName) throw new Error('AUTH_NAME_REQUIRED');
  if (!isValidUsernameFormat(cleanUsername)) throw new Error('AUTH_USERNAME_FORMAT');

  const users = loadUsers();
  const idx = users.findIndex((u) => u.userId === input.userId);
  const currentSession = getStoredAuthSession();
  if (users.some((u) => u.userId !== input.userId && u.usernameKey === usernameKey)) {
    throw new Error('AUTH_USERNAME_TAKEN');
  }

  if (idx === -1) {
    if (!currentSession || currentSession.userId !== input.userId) {
      throw new Error('AUTH_INVALID_CREDENTIALS');
    }
    const nextAvatar =
      input.avatarDataUrl === null
        ? undefined
        : (input.avatarDataUrl ?? currentSession.avatarDataUrl);
    const updatedSession: AuthSession = {
      ...currentSession,
      fullName: cleanName,
      username: cleanUsername,
      defaultMode: input.defaultMode ?? currentSession.defaultMode,
      avatarDataUrl: nextAvatar,
    };
    setStoredAuthSession(updatedSession);
    return updatedSession;
  }

  const existing = users[idx];
  if (!existing) throw new Error('AUTH_INVALID_CREDENTIALS');
  const nextAvatar =
    input.avatarDataUrl === null ? undefined : (input.avatarDataUrl ?? existing.avatarDataUrl);
  const updatedUser: StoredLocalUser = {
    ...existing,
    fullName: cleanName,
    username: cleanUsername,
    usernameKey,
    defaultMode: input.defaultMode ?? existing.defaultMode,
    avatarDataUrl: nextAvatar,
  };
  const nextUsers = [...users];
  nextUsers[idx] = updatedUser;
  saveUsers(nextUsers);

  const session = toAuthSession(
    updatedUser,
    currentSession?.signedInAt ?? new Date().toISOString()
  );
  setStoredAuthSession(session);
  return session;
}
