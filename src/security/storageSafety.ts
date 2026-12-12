export interface StorageStatusReport {
  readonly supported: boolean;
  readonly persisted: boolean | null;
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
}

export async function ensurePersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const storage = navigator.storage as StorageManager | undefined;
  if (!storage || typeof storage.persist !== 'function') {
    return false;
  }
  try {
    return await storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageStatus(): Promise<StorageStatusReport> {
  if (typeof navigator === 'undefined') {
    return { supported: false, persisted: null, usageBytes: null, quotaBytes: null };
  }
  const storage = navigator.storage as StorageManager | undefined;
  if (!storage) {
    return { supported: false, persisted: null, usageBytes: null, quotaBytes: null };
  }
  try {
    const [persisted, estimate] = await Promise.all([
      typeof storage.persisted === 'function' ? storage.persisted() : Promise.resolve(false),
      typeof storage.estimate === 'function' ? storage.estimate() : Promise.resolve(undefined),
    ]);
    return {
      supported: true,
      persisted,
      usageBytes: typeof estimate?.usage === 'number' ? estimate.usage : null,
      quotaBytes: typeof estimate?.quota === 'number' ? estimate.quota : null,
    };
  } catch {
    return { supported: true, persisted: null, usageBytes: null, quotaBytes: null };
  }
}

export function isIosSafariNotStandalone(params?: {
  readonly userAgent?: string;
  readonly displayModeStandalone?: boolean;
  readonly navigatorStandalone?: boolean;
}): boolean {
  const ua = params?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  if (!isIos) return false;
  const standaloneDisplay =
    params?.displayModeStandalone ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false);
  const navStandalone =
    params?.navigatorStandalone ??
    (typeof navigator !== 'undefined' &&
      Boolean((navigator as { standalone?: boolean }).standalone));
  return !standaloneDisplay && !navStandalone;
}

export function shouldShowBackupReminder(params: {
  readonly lastBackupAtIso?: string | null;
  readonly companyCreatedAtIso?: string | null;
  readonly hasCompanies: boolean;
  readonly nowMs?: number;
  readonly thresholdDays?: number;
}): boolean {
  if (!params.hasCompanies) return false;
  const now = params.nowMs ?? Date.now();
  const thresholdMs = (params.thresholdDays ?? 7) * 86_400_000;

  if (params.lastBackupAtIso) {
    const lastMs = Date.parse(params.lastBackupAtIso);
    if (!Number.isNaN(lastMs)) {
      return now - lastMs >= thresholdMs;
    }
  }
  if (params.companyCreatedAtIso) {
    const createdMs = Date.parse(params.companyCreatedAtIso);
    if (!Number.isNaN(createdMs)) {
      return now - createdMs >= thresholdMs;
    }
  }
  return false;
}

export function formatBytesCompact(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
