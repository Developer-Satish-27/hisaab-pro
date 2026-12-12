import { useSyncExternalStore } from 'react';
import {
  getCachedEntitlement,
  subscribeEntitlementChange,
  type ActiveLicenseEntitlement,
} from './limits';

export function useEntitlement(): {
  readonly isPremium: boolean;
  readonly entitlement: ActiveLicenseEntitlement | null;
} {
  const entitlement = useSyncExternalStore(
    subscribeEntitlementChange,
    getCachedEntitlement,
    getCachedEntitlement
  );
  return {
    isPremium: entitlement !== null,
    entitlement,
  };
}
