export interface AuthSession {
  readonly userId: string;
  readonly username: string;
  readonly fullName: string;
  readonly signedInAt: string;
}

interface StoredLocalUser {
  readonly userId: string;
  readonly username: string;
  readonly usernameKey: string;
  readonly fullName: string;
  readonly saltHex: string;
  readonly passwordHash: string;
  readonly createdAt: string;
}

const AUTH_USERS_KEY = 'hisaabpro.auth.users';
const AUTH_SESSION_KEY = 'hisaabpro.auth.session';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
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

function generateUserId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Hashes password with salt via WebCrypto SHA-256 when available, or a deterministic
 * salted mixing fallback on non-HTTPS local previews where subtle crypto is omitted.
 */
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
    // Ignore storage quota / iframe restrictions cleanly
  }
}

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

export function hasRegisteredLocalAccounts(): boolean {
  return loadUsers().length > 0;
}

export async function registerLocalAccount(input: {
  readonly fullName: string;
  readonly username: string;
  readonly password: string;
}): Promise<AuthSession> {
  const fullName = input.fullName.trim();
  const username = input.username.trim();
  const password = input.password;

  if (!fullName) {
    throw new Error('AUTH_NAME_REQUIRED');
  }
  if (username.length < 3) {
    throw new Error('AUTH_USERNAME_TOO_SHORT');
  }
  if (password.length < 4) {
    throw new Error('AUTH_PASSWORD_TOO_SHORT');
  }

  const key = normalizeKey(username);
  const existing = loadUsers();
  if (existing.some((u) => u.usernameKey === key)) {
    throw new Error('AUTH_ACCOUNT_EXISTS');
  }

  const saltHex = generateSaltHex();
  const passwordHash = await hashSaltedPassword(saltHex, password);
  const nowIso = new Date().toISOString();

  const created: StoredLocalUser = {
    userId: generateUserId(),
    username,
    usernameKey: key,
    fullName,
    saltHex,
    passwordHash,
    createdAt: nowIso,
  };

  saveUsers([...existing, created]);

  const session: AuthSession = {
    userId: created.userId,
    username: created.username,
    fullName: created.fullName,
    signedInAt: nowIso,
  };
  setStoredAuthSession(session);
  return session;
}

export async function loginLocalAccount(input: {
  readonly username: string;
  readonly password: string;
}): Promise<AuthSession> {
  const username = input.username.trim();
  const password = input.password;
  if (!username) {
    throw new Error('AUTH_USERNAME_REQUIRED');
  }
  if (!password) {
    throw new Error('AUTH_PASSWORD_REQUIRED');
  }

  const key = normalizeKey(username);
  const users = loadUsers();
  const match = users.find((u) => u.usernameKey === key);
  if (!match) {
    throw new Error('AUTH_INVALID_CREDENTIALS');
  }

  const candidateHash = await hashSaltedPassword(match.saltHex, password);
  if (candidateHash !== match.passwordHash) {
    throw new Error('AUTH_INVALID_CREDENTIALS');
  }

  const session: AuthSession = {
    userId: match.userId,
    username: match.username,
    fullName: match.fullName,
    signedInAt: new Date().toISOString(),
  };
  setStoredAuthSession(session);
  return session;
}
