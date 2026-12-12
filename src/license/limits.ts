import type { LedgerRecord } from '../accounting/types';
import { LimitExceededError } from '../core/errors';
import type { LicensePayload } from './codec';

export const FREE_LEDGER_LIMIT = 100;

export interface ActiveLicenseEntitlement {
  readonly payload: LicensePayload;
  readonly rawKey: string;
  readonly activatedAt: string;
}

export interface LedgerQuotaStatus {
  readonly allowed: boolean;
  readonly isPremium: boolean;
  readonly limit: number;
  readonly used: number;
  readonly remaining: number;
}

let cachedEntitlement: ActiveLicenseEntitlement | null = null;
const listeners = new Set<() => void>();

/**
 * Sets the verified in-memory license entitlement (updated by `licenseService` on boot/activation/deactivation).
 */
export function setCachedEntitlement(next: ActiveLicenseEntitlement | null): void {
  cachedEntitlement = next;
  for (const listener of listeners) {
    listener();
  }
}

export function getCachedEntitlement(): ActiveLicenseEntitlement | null {
  return cachedEntitlement;
}

export function subscribeEntitlementChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Synchronous entitlement check backed by verified Ed25519 signature hydrated at boot / activation.
 */
export function isPremium(): boolean {
  return cachedEntitlement !== null;
}

/**
 * Pure check whether `toAddCount` new user-created ledgers can be created under the active entitlement.
 */
export function canCreateLedger(
  ledgers: readonly LedgerRecord[],
  toAddCount = 1,
  premium: boolean = isPremium()
): boolean {
  return getLedgerQuotaStatus(ledgers, toAddCount, premium).allowed;
}

/**
 * Sirf user-created active ledgers count hote hain (Cash, Profit & Loss A/c jaise system ledgers nahi).
 */
export function countUserLedgers(ledgers: readonly LedgerRecord[]): number {
  let count = 0;
  for (const ledger of ledgers) {
    if (!ledger.isSystem && !ledger.isDeleted) {
      count += 1;
    }
  }
  return count;
}

export function getLedgerQuotaStatus(
  ledgers: readonly LedgerRecord[],
  toAddCount = 1,
  premium: boolean = isPremium()
): LedgerQuotaStatus {
  const used = countUserLedgers(ledgers);
  if (premium) {
    return {
      allowed: true,
      isPremium: true,
      limit: Number.POSITIVE_INFINITY,
      used,
      remaining: Number.POSITIVE_INFINITY,
    };
  }

  const remaining = Math.max(0, FREE_LEDGER_LIMIT - used);
  return {
    allowed: used + toAddCount <= FREE_LEDGER_LIMIT,
    isPremium: false,
    limit: FREE_LEDGER_LIMIT,
    used,
    remaining,
  };
}

/**
 * Limit paar hone par sirf naya ledger banana rukta hai; purane ledgers edit/read/export hamesha chalu rehte hain.
 */
export function assertCanCreateLedgers(
  ledgers: readonly LedgerRecord[],
  toAddCount = 1,
  premium: boolean = isPremium()
): void {
  const status = getLedgerQuotaStatus(ledgers, toAddCount, premium);
  if (!status.allowed) {
    throw new LimitExceededError(FREE_LEDGER_LIMIT, status.used);
  }
}
