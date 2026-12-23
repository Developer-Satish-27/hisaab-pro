import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FullCompanyBackupSnapshot } from '../../security/backupCrypto';
import {
  exportFullCompanyBackup,
  restoreCompanyFromPreview,
} from '../../data/repositories/backupRepository';
import { getActiveCompany } from '../../data/repositories/companyRepository';
import { generateUuid } from '../../core/ids';

const STORAGE_KEYS = {
  url: 'hisaabpro.supabaseUrl',
  anonKey: 'hisaabpro.supabaseAnonKey',
  deviceId: 'hisaabpro.deviceId',
  lastSyncAt: 'hisaabpro.cloudLastSyncAt',
} as const;

export interface CloudDeviceInfo {
  readonly device_id: string;
  readonly device_label: string;
  readonly last_seen_at: string;
  readonly created_at: string;
}

export interface DeviceSeatCheckResult {
  readonly allowed: boolean;
  readonly error?: string;
  readonly seatsUsed: number;
  readonly maxSeats: number;
  readonly devices: readonly CloudDeviceInfo[];
}

export interface CloudAccountState {
  readonly configured: boolean;
  readonly signedIn: boolean;
  readonly email: string | null;
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly seatsUsed: number;
  readonly maxSeats: number;
  readonly devices: readonly CloudDeviceInfo[];
  readonly lastSyncAtIso: string | null;
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function getOrCreateLocalDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEYS.deviceId);
    if (existing) return existing;
    const created = `dev_${generateUuid()}`;
    window.localStorage.setItem(STORAGE_KEYS.deviceId, created);
    return created;
  } catch {
    return `dev_${generateUuid()}`;
  }
}

export function getLocalDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Desktop Browser';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android Phone';
  if (/iPhone|iPad/i.test(ua)) return 'iPhone / iPad';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(ua)) return 'Mac';
  return 'Web Browser';
}

export function getSupabaseConfig(): { readonly url: string; readonly anonKey: string } {
  const envUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim();
  const envKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();
  let localUrl = '';
  let localKey = '';
  try {
    localUrl = (window.localStorage.getItem(STORAGE_KEYS.url) ?? '').trim();
    localKey = (window.localStorage.getItem(STORAGE_KEYS.anonKey) ?? '').trim();
  } catch {
    // ignore storage errors
  }
  return {
    url: envUrl || localUrl,
    anonKey: envKey || localKey,
  };
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  window.localStorage.setItem(STORAGE_KEYS.url, url.trim());
  window.localStorage.setItem(STORAGE_KEYS.anonKey, anonKey.trim());
  cachedClient = null;
  cachedClientKey = '';
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey);
}

function getClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error('Supabase URL & Anon Key not configured yet (see docs/SUPABASE_SETUP.md)');
  }
  const cacheKey = `${url}::${anonKey}`;
  if (cachedClient && cachedClientKey === cacheKey) {
    return cachedClient;
  }
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedClientKey = cacheKey;
  return cachedClient;
}

export async function sendCloudEmailOtp(email: string): Promise<void> {
  const client = getClient();
  const { error } = await client.auth.signInWithOtp({
    email: email.trim(),
    options: {
      shouldCreateUser: true,
    },
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function registerCurrentDeviceSession(): Promise<DeviceSeatCheckResult> {
  const client = getClient();
  const deviceId = getOrCreateLocalDeviceId();
  const deviceLabel = getLocalDeviceLabel();

  const rpcResult = await client.rpc('register_device_session', {
    p_device_id: deviceId,
    p_device_label: deviceLabel,
  });

  if (rpcResult.error) {
    throw new Error(rpcResult.error.message);
  }

  const rawData: unknown = rpcResult.data;
  const parsed = (typeof rawData === 'object' && rawData !== null ? rawData : {}) as {
    allowed?: boolean;
    error?: string;
    seats_used?: number;
    max_seats?: number;
    devices?: CloudDeviceInfo[];
  };

  return {
    allowed: Boolean(parsed.allowed),
    error: parsed.error,
    seatsUsed: parsed.seats_used ?? 0,
    maxSeats: parsed.max_seats ?? 3,
    devices: Array.isArray(parsed.devices) ? parsed.devices : [],
  };
}

export async function verifyCloudEmailOtp(
  email: string,
  token: string
): Promise<DeviceSeatCheckResult> {
  const client = getClient();
  const { error } = await client.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: 'email',
  });
  if (error) {
    throw new Error(error.message);
  }

  return registerCurrentDeviceSession();
}

export async function revokeCloudDevice(deviceId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc('revoke_device_session', { p_device_id: deviceId });
  if (error) {
    throw new Error(error.message);
  }
}

export async function signOutCloudAccount(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getClient();
  await client.auth.signOut();
}

export async function getCloudAccountState(): Promise<CloudAccountState> {
  const deviceId = getOrCreateLocalDeviceId();
  const deviceLabel = getLocalDeviceLabel();
  const lastSyncAtIso =
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEYS.lastSyncAt) : null;

  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      signedIn: false,
      email: null,
      deviceId,
      deviceLabel,
      seatsUsed: 0,
      maxSeats: 3,
      devices: [],
      lastSyncAtIso,
    };
  }

  const client = getClient();
  const { data: userRes } = await client.auth.getUser();
  const user = userRes.user;
  if (!user) {
    return {
      configured: true,
      signedIn: false,
      email: null,
      deviceId,
      deviceLabel,
      seatsUsed: 0,
      maxSeats: 3,
      devices: [],
      lastSyncAtIso,
    };
  }

  const { data: devRows } = await client
    .from('user_device_sessions')
    .select('device_id, device_label, last_seen_at, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  const devices = (devRows ?? []) as CloudDeviceInfo[];
  return {
    configured: true,
    signedIn: true,
    email: user.email ?? null,
    deviceId,
    deviceLabel,
    seatsUsed: devices.length,
    maxSeats: 3,
    devices,
    lastSyncAtIso,
  };
}

export async function pushActiveCompanyToCloud(): Promise<string> {
  const client = getClient();
  const seat = await registerCurrentDeviceSession();
  if (!seat.allowed) {
    throw new Error('Device limit (3/3) reached. Remove another device before syncing.');
  }

  const { data: userRes } = await client.auth.getUser();
  const user = userRes.user;
  if (!user) throw new Error('Not signed in');

  const company = await getActiveCompany();
  if (!company) {
    throw new Error('No active company selected to sync');
  }

  const snapshot = await exportFullCompanyBackup(company.id);
  const nowIso = new Date().toISOString();

  const { error } = await client.from('account_sync_snapshots').upsert({
    user_id: user.id,
    company_id: company.id,
    company_name: company.name,
    snapshot_json: snapshot,
    updated_by_device: getOrCreateLocalDeviceId(),
    updated_at: nowIso,
  });

  if (error) {
    throw new Error(error.message);
  }

  window.localStorage.setItem(STORAGE_KEYS.lastSyncAt, nowIso);
  return nowIso;
}

export async function pullActiveCompanyFromCloud(): Promise<{
  readonly companyName: string;
  readonly updatedAt: string;
}> {
  const client = getClient();
  const seat = await registerCurrentDeviceSession();
  if (!seat.allowed) {
    throw new Error('Device limit (3/3) reached. Remove another device first.');
  }

  const { data: userRes } = await client.auth.getUser();
  const user = userRes.user;
  if (!user) throw new Error('Not signed in');

  const { data, error } = await client
    .from('account_sync_snapshots')
    .select('company_name, snapshot_json, updated_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data || !data.snapshot_json) {
    throw new Error('No cloud snapshot saved yet for this account.');
  }

  const snapshot = data.snapshot_json as FullCompanyBackupSnapshot;
  await restoreCompanyFromPreview(
    {
      formatVersion: 1,
      encrypted: false,
      sourceSchemaVersion: snapshot.schemaVersion,
      migratedToSchemaVersion: snapshot.schemaVersion,
      exportedAt: snapshot.exportedAt,
      companyName: snapshot.company.name,
      companyState: snapshot.company.state,
      companyId: snapshot.company.id,
      checksumVerified: true,
      counts: {
        financialYears: snapshot.financialYears.length,
        groups: snapshot.groups.length,
        ledgers: snapshot.ledgers.length,
        vouchers: snapshot.vouchers.length,
        stockItems: snapshot.stockItems.length,
        tdsEntries: snapshot.tdsEntries.length,
      },
      snapshot,
    },
    { skipPreSnapshot: false }
  );

  const syncedAt = String(data.updated_at);
  window.localStorage.setItem(STORAGE_KEYS.lastSyncAt, syncedAt);
  return {
    companyName: String(data.company_name),
    updatedAt: syncedAt,
  };
}
