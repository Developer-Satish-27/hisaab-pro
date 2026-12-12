import Dexie from 'dexie';
import { closeAllDatabases, getRegistryDb } from '../data/db/dbManager';
import { REGISTRY_DB_NAME } from '../data/db/registryDb';
import { ValidationError } from '../core/errors';
import {
  base64ToBytes,
  base64UrlToBytes,
  bytesToBase64,
  bytesToBase64Url,
  derivePbkdf2Bits,
  MIN_PBKDF2_ITERATIONS,
  randomBytes,
  timingSafeEqualBytes,
} from './webCryptoHelpers';

export type AppLockMode = 'pin' | 'password';

export interface AppLockConfig {
  readonly enabled: boolean;
  readonly mode: AppLockMode;
  readonly hashB64: string;
  readonly saltB64: string;
  readonly iterations: number;
  readonly autoLockMinutes: number; // 0 = never
  readonly webAuthnCredentialIdB64?: string;
  readonly failedAttempts: number;
  readonly lockoutUntilMs?: number;
  readonly updatedAt: string;
}

const APP_LOCK_KEY = 'appLockConfig';
const MAX_FREE_ATTEMPTS = 3;
const BASE_LOCKOUT_MS = 15_000;
const MAX_LOCKOUT_MS = 300_000;

export function validateLockSecret(mode: AppLockMode, secret: string): void {
  if (mode === 'pin') {
    if (!/^\d{4,6}$/.test(secret)) {
      throw new ValidationError('PIN must be 4 to 6 digits', { field: 'pin' });
    }
    return;
  }
  if (secret.trim().length < 6) {
    throw new ValidationError('Password must be at least 6 characters', { field: 'password' });
  }
}

export function computeLockoutDurationMs(failedAttempts: number): number {
  if (failedAttempts <= MAX_FREE_ATTEMPTS) return 0;
  const exponent = failedAttempts - (MAX_FREE_ATTEMPTS + 1);
  return Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** exponent);
}

export function getRemainingLockoutMs(
  config: Pick<AppLockConfig, 'lockoutUntilMs'>,
  nowMs: number = Date.now()
): number {
  if (!config.lockoutUntilMs) return 0;
  return Math.max(0, config.lockoutUntilMs - nowMs);
}

export function shouldAutoLockOnInactivity(params: {
  readonly enabled: boolean;
  readonly autoLockMinutes: number;
  readonly lastActivityMs: number;
  readonly nowMs?: number;
}): boolean {
  if (!params.enabled || params.autoLockMinutes <= 0) return false;
  const now = params.nowMs ?? Date.now();
  const thresholdMs = params.autoLockMinutes * 60_000;
  return now - params.lastActivityMs >= thresholdMs;
}

export async function createAppLockConfig(params: {
  readonly mode: AppLockMode;
  readonly secret: string;
  readonly autoLockMinutes?: number;
  readonly iterations?: number;
}): Promise<AppLockConfig> {
  validateLockSecret(params.mode, params.secret);
  const iterations = params.iterations ?? MIN_PBKDF2_ITERATIONS;
  const salt = randomBytes(16);
  const hash = await derivePbkdf2Bits(params.secret, salt, iterations, 256);

  return {
    enabled: true,
    mode: params.mode,
    hashB64: bytesToBase64(hash),
    saltB64: bytesToBase64(salt),
    iterations,
    autoLockMinutes: params.autoLockMinutes ?? 5,
    failedAttempts: 0,
    updatedAt: new Date().toISOString(),
  };
}

export async function getAppLockConfig(): Promise<AppLockConfig | null> {
  const db = getRegistryDb();
  const row = await db.settings.get(APP_LOCK_KEY);
  if (!row || typeof row.value !== 'object' || row.value === null) return null;
  const raw = row.value as Partial<AppLockConfig>;
  if (!raw.enabled || !raw.hashB64 || !raw.saltB64) return null;
  return {
    enabled: true,
    mode: raw.mode === 'password' ? 'password' : 'pin',
    hashB64: raw.hashB64,
    saltB64: raw.saltB64,
    iterations:
      typeof raw.iterations === 'number' && raw.iterations >= MIN_PBKDF2_ITERATIONS
        ? raw.iterations
        : MIN_PBKDF2_ITERATIONS,
    autoLockMinutes: typeof raw.autoLockMinutes === 'number' ? raw.autoLockMinutes : 5,
    webAuthnCredentialIdB64: raw.webAuthnCredentialIdB64,
    failedAttempts: typeof raw.failedAttempts === 'number' ? raw.failedAttempts : 0,
    lockoutUntilMs: typeof raw.lockoutUntilMs === 'number' ? raw.lockoutUntilMs : undefined,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

async function saveAppLockConfig(config: AppLockConfig | null): Promise<void> {
  const db = getRegistryDb();
  if (!config) {
    await db.settings.delete(APP_LOCK_KEY);
    return;
  }
  await db.settings.put({ key: APP_LOCK_KEY, value: config });
}

export async function enableOrUpdateAppLock(params: {
  readonly mode: AppLockMode;
  readonly secret: string;
  readonly autoLockMinutes: number;
  readonly keepWebAuthnCredentialIdB64?: string;
}): Promise<AppLockConfig> {
  const created = await createAppLockConfig({
    mode: params.mode,
    secret: params.secret,
    autoLockMinutes: params.autoLockMinutes,
  });
  const finalConfig: AppLockConfig = {
    ...created,
    webAuthnCredentialIdB64: params.keepWebAuthnCredentialIdB64,
  };
  await saveAppLockConfig(finalConfig);
  return finalConfig;
}

export async function updateAppLockTimeout(autoLockMinutes: number): Promise<AppLockConfig | null> {
  const current = await getAppLockConfig();
  if (!current) return null;
  const updated: AppLockConfig = {
    ...current,
    autoLockMinutes: Math.max(0, Math.round(autoLockMinutes)),
    updatedAt: new Date().toISOString(),
  };
  await saveAppLockConfig(updated);
  return updated;
}

export async function disableAppLock(): Promise<void> {
  await saveAppLockConfig(null);
}

export interface VerifyLockResult {
  readonly ok: boolean;
  readonly throttled: boolean;
  readonly remainingLockoutMs: number;
  readonly failedAttempts: number;
}

export async function verifyAndUnlockApp(
  secret: string,
  nowMs: number = Date.now()
): Promise<VerifyLockResult> {
  const current = await getAppLockConfig();
  if (!current || !current.enabled) {
    return { ok: true, throttled: false, remainingLockoutMs: 0, failedAttempts: 0 };
  }

  const remaining = getRemainingLockoutMs(current, nowMs);
  if (remaining > 0) {
    return {
      ok: false,
      throttled: true,
      remainingLockoutMs: remaining,
      failedAttempts: current.failedAttempts,
    };
  }

  const salt = base64ToBytes(current.saltB64);
  const expectedHash = base64ToBytes(current.hashB64);
  const derived = await derivePbkdf2Bits(secret, salt, current.iterations, 256);

  if (timingSafeEqualBytes(derived, expectedHash)) {
    const reset: AppLockConfig = {
      ...current,
      failedAttempts: 0,
      lockoutUntilMs: undefined,
      updatedAt: new Date().toISOString(),
    };
    await saveAppLockConfig(reset);
    return { ok: true, throttled: false, remainingLockoutMs: 0, failedAttempts: 0 };
  }

  const nextFails = current.failedAttempts + 1;
  const lockoutMs = computeLockoutDurationMs(nextFails);
  const updated: AppLockConfig = {
    ...current,
    failedAttempts: nextFails,
    lockoutUntilMs: lockoutMs > 0 ? nowMs + lockoutMs : undefined,
    updatedAt: new Date().toISOString(),
  };
  await saveAppLockConfig(updated);
  return {
    ok: false,
    throttled: lockoutMs > 0,
    remainingLockoutMs: lockoutMs,
    failedAttempts: nextFails,
  };
}

export async function isBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) return false;
  try {
    if (
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export async function enrollBiometricAppLock(): Promise<string> {
  const current = await getAppLockConfig();
  if (!current || !current.enabled) {
    throw new ValidationError('Enable PIN or Password lock before enrolling biometrics');
  }
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) {
    throw new ValidationError('WebAuthn biometrics is unavailable in this browser');
  }
  const challenge = randomBytes(32);
  const userId = randomBytes(16);
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'HisaabPro Offline Accounting' },
      user: {
        id: userId,
        name: 'local-owner@hisaabpro.local',
        displayName: 'HisaabPro Owner',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60_000,
    },
  });
  if (!cred || cred.type !== 'public-key') {
    throw new ValidationError('Biometric enrollment cancelled or failed');
  }
  const pubCred = cred as PublicKeyCredential;
  const credentialIdB64 = bytesToBase64Url(new Uint8Array(pubCred.rawId));
  await saveAppLockConfig({
    ...current,
    webAuthnCredentialIdB64: credentialIdB64,
    updatedAt: new Date().toISOString(),
  });
  return credentialIdB64;
}

export async function removeBiometricEnrollment(): Promise<void> {
  const current = await getAppLockConfig();
  if (!current) return;
  await saveAppLockConfig({
    ...current,
    webAuthnCredentialIdB64: undefined,
    updatedAt: new Date().toISOString(),
  });
}

export async function unlockWithBiometrics(): Promise<boolean> {
  const current = await getAppLockConfig();
  if (!current?.webAuthnCredentialIdB64) return false;
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) return false;

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      allowCredentials: [
        {
          id: base64UrlToBytes(current.webAuthnCredentialIdB64),
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
    },
  });
  if (!assertion) return false;
  await saveAppLockConfig({
    ...current,
    failedAttempts: 0,
    lockoutUntilMs: undefined,
    updatedAt: new Date().toISOString(),
  });
  return true;
}

/**
 * Forgot PIN recovery path: irreversible local IndexedDB wipe so user can restore from `.hpbackup` or Drive.
 */
export async function wipeAllLocalDataAndResetLock(): Promise<void> {
  const regDb = getRegistryDb();
  const companies = await regDb.companies.toArray();
  const knownDbNames = new Set(companies.map((c) => c.dbName));

  closeAllDatabases();

  for (const dbName of knownDbNames) {
    await Dexie.delete(dbName);
  }
  if (
    typeof window !== 'undefined' &&
    typeof (window.indexedDB as IDBFactory & { databases?: () => Promise<{ name?: string }[]> })
      .databases === 'function'
  ) {
    try {
      const all = await window.indexedDB.databases();
      for (const info of all) {
        if (info.name && (info.name.startsWith('company_') || info.name === REGISTRY_DB_NAME)) {
          await Dexie.delete(info.name);
        }
      }
    } catch {
      // Fallback: delete registry explicitly below
    }
  }
  await Dexie.delete(REGISTRY_DB_NAME);
}
