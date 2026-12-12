import { ValidationError } from '../core/errors';

export const GOOGLE_DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

export interface DriveBackupFileEntry {
  readonly id: string;
  readonly name: string;
  readonly modifiedTime: string;
  readonly size: number;
}

interface GisTokenResponse {
  readonly access_token?: string;
  readonly expires_in?: number;
  readonly error?: string;
  readonly error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (resp: GisTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GisTokenClient;
  revoke?: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

interface InMemoryDriveToken {
  accessToken: string;
  expiresAtMs: number;
}

// Token strictly stays in memory only — never persisted to localStorage or IndexedDB
let inMemoryDriveToken: InMemoryDriveToken | null = null;
let gisLoadPromise: Promise<void> | null = null;

export function getEnvGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

export function resolveGoogleClientId(overrideClientId?: string): string {
  return (overrideClientId?.trim() || getEnvGoogleClientId()).trim();
}

export function getInMemoryDriveToken(): string | null {
  if (!inMemoryDriveToken) return null;
  if (Date.now() >= inMemoryDriveToken.expiresAtMs - 15_000) {
    inMemoryDriveToken = null;
    return null;
  }
  return inMemoryDriveToken.accessToken;
}

export function setInMemoryDriveTokenForSession(accessToken: string, expiresInSec = 3600): void {
  inMemoryDriveToken = {
    accessToken,
    expiresAtMs: Date.now() + Math.max(60, expiresInSec) * 1000,
  };
}

export function clearInMemoryDriveToken(): void {
  inMemoryDriveToken = null;
}

export async function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new ValidationError('Browser environment required for Google Sign-In');
  }
  if (window.google?.accounts?.oauth2) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ValidationError(
      'You are offline. Google Drive backup will work once internet is back; local accounting remains unaffected.'
    );
  }

  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => {
        resolve();
      });
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new ValidationError('Failed to load Google Identity Services script'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new ValidationError('Failed to reach Google Identity Services (check network/adblocker)')
      );
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function connectGoogleDrive(clientIdOverride?: string): Promise<string> {
  const clientId = resolveGoogleClientId(clientIdOverride);
  if (!clientId) {
    throw new ValidationError(
      'Google OAuth Client ID is missing. Configure VITE_GOOGLE_CLIENT_ID or enter it in Backup settings.'
    );
  }

  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new ValidationError('Google Identity OAuth2 client failed to initialize');
  }

  return new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_APPDATA_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new ValidationError(
              resp.error_description || resp.error || 'Google authorization failed'
            )
          );
          return;
        }
        setInMemoryDriveTokenForSession(resp.access_token, resp.expires_in ?? 3600);
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new ValidationError(err.message || err.type || 'Google Sign-In popup closed'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export function disconnectGoogleDrive(): void {
  const token = inMemoryDriveToken?.accessToken;
  clearInMemoryDriveToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore network error during disconnect
    }
  }
}

export async function listDriveBackups(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveBackupFileEntry[]> {
  const url = `${DRIVE_FILES_API}?spaces=appDataFolder&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc&pageSize=100`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    if (res.status === 401) clearInMemoryDriveToken();
    throw new ValidationError(`Google Drive list failed (HTTP ${String(res.status)})`);
  }
  const data = (await res.json()) as {
    files?: { id?: string; name?: string; modifiedTime?: string; size?: string | number }[];
  };
  return (data.files ?? [])
    .filter((f): f is { id: string; name: string; modifiedTime?: string; size?: string | number } =>
      Boolean(f.id && f.name)
    )
    .map((f) => ({
      id: f.id,
      name: f.name,
      modifiedTime: f.modifiedTime ?? '',
      size: typeof f.size === 'string' ? Number(f.size) || 0 : (f.size ?? 0),
    }));
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const res = await fetchImpl(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok && res.status !== 404) {
    if (res.status === 401) clearInMemoryDriveToken();
    throw new ValidationError(`Google Drive delete failed (HTTP ${String(res.status)})`);
  }
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch
): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetchImpl(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    if (res.status === 401) clearInMemoryDriveToken();
    throw new ValidationError(`Google Drive download failed (HTTP ${String(res.status)})`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Uploads an encrypted `.hpbackup` file to Google Drive `appDataFolder`
 * and retains only the newest `retentionLimit` (default 10) `.hpbackup` files.
 */
export async function uploadEncryptedDriveBackup(params: {
  readonly accessToken: string;
  readonly filename: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly retentionLimit?: number;
  readonly fetchImpl?: typeof fetch;
}): Promise<{
  readonly uploaded: DriveBackupFileEntry;
  readonly prunedIds: readonly string[];
}> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const retentionLimit = Math.max(1, params.retentionLimit ?? 10);

  const metadata = {
    name: params.filename,
    mimeType: 'application/octet-stream',
    parents: ['appDataFolder'],
  };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([params.bytes], { type: 'application/octet-stream' }));

  const uploadRes = await fetchImpl(DRIVE_UPLOAD_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.accessToken}` },
    body: form,
  });

  if (!uploadRes.ok) {
    if (uploadRes.status === 401) clearInMemoryDriveToken();
    throw new ValidationError(`Google Drive upload failed (HTTP ${String(uploadRes.status)})`);
  }

  const created = (await uploadRes.json()) as {
    id: string;
    name?: string;
    modifiedTime?: string;
  };
  const uploaded: DriveBackupFileEntry = {
    id: created.id,
    name: created.name ?? params.filename,
    modifiedTime: created.modifiedTime ?? new Date().toISOString(),
    size: params.bytes.byteLength,
  };

  // Enforce retention policy: keep newest `retentionLimit` files
  const prunedIds: string[] = [];
  const all = await listDriveBackups(params.accessToken, fetchImpl);
  const hpFiles = all.filter((f) => f.name.endsWith('.hpbackup'));
  const toDelete = hpFiles.slice(retentionLimit);
  for (const old of toDelete) {
    await deleteDriveBackup(params.accessToken, old.id, fetchImpl);
    prunedIds.push(old.id);
  }

  return { uploaded, prunedIds };
}
