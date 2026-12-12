import { ValidationError } from '../core/errors';
import { getRegistryDb } from '../data/db/dbManager';
import {
  getCachedEntitlement,
  setCachedEntitlement,
  type ActiveLicenseEntitlement,
} from './limits';
import { verifyLicenseKey } from './verify';

const ACTIVE_LICENSE_STORAGE_KEY = 'activeLicenseKey';

interface StoredLicenseRecord {
  readonly rawKey: string;
  readonly activatedAt: string;
}

/**
 * Loads persisted license from `hisaabpro_registry.settings` and cryptographically verifies it
 * against the Ed25519 public key before marking `isPremium() === true`.
 */
export async function hydrateLicenseState(
  publicKeyHexOverride?: string
): Promise<ActiveLicenseEntitlement | null> {
  try {
    const db = getRegistryDb();
    const row = await db.settings.get(ACTIVE_LICENSE_STORAGE_KEY);
    if (!row || typeof row.value !== 'object' || row.value === null) {
      setCachedEntitlement(null);
      return null;
    }
    const stored = row.value as Partial<StoredLicenseRecord>;
    if (typeof stored.rawKey !== 'string' || stored.rawKey.trim().length === 0) {
      setCachedEntitlement(null);
      return null;
    }

    const verified = await verifyLicenseKey(stored.rawKey, publicKeyHexOverride);
    if (!verified.valid) {
      setCachedEntitlement(null);
      return null;
    }

    const entitlement: ActiveLicenseEntitlement = {
      payload: verified.payload,
      rawKey: verified.normalizedKey,
      activatedAt:
        typeof stored.activatedAt === 'string' && stored.activatedAt.length > 0
          ? stored.activatedAt
          : new Date().toISOString(),
    };
    setCachedEntitlement(entitlement);
    return entitlement;
  } catch {
    setCachedEntitlement(null);
    return null;
  }
}

/**
 * Offline verification + persistence of a user-entered signed Lifetime license key.
 */
export async function activateLicenseKey(
  rawKey: string,
  publicKeyHexOverride?: string
): Promise<ActiveLicenseEntitlement> {
  const verified = await verifyLicenseKey(rawKey, publicKeyHexOverride);
  if (!verified.valid) {
    throw new ValidationError(verified.message, { issueCode: verified.errorCode });
  }

  const activatedAt = new Date().toISOString();
  const stored: StoredLicenseRecord = {
    rawKey: verified.normalizedKey,
    activatedAt,
  };
  const db = getRegistryDb();
  await db.settings.put({ key: ACTIVE_LICENSE_STORAGE_KEY, value: stored });

  const entitlement: ActiveLicenseEntitlement = {
    payload: verified.payload,
    rawKey: verified.normalizedKey,
    activatedAt,
  };
  setCachedEntitlement(entitlement);
  return entitlement;
}

export async function deactivateLicenseKey(): Promise<void> {
  const db = getRegistryDb();
  await db.settings.delete(ACTIVE_LICENSE_STORAGE_KEY);
  setCachedEntitlement(null);
}

/**
 * Async resolver used inside Dexie repository operations (`createLedger`, `commitLedgerImport`)
 * so persisted licenses work reliably even before UI hydration or in isolated repository tests.
 */
export async function resolveIsPremium(publicKeyHexOverride?: string): Promise<boolean> {
  if (getCachedEntitlement() !== null) {
    return true;
  }
  const hydrated = await hydrateLicenseState(publicKeyHexOverride);
  return hydrated !== null;
}
