export const LICENSE_KEY_PREFIX = 'HP1-';
export const LICENSE_MAGIC_0 = 0x48; // 'H'
export const LICENSE_MAGIC_1 = 0x50; // 'P'
export const LICENSE_FRAME_VERSION = 0x01;
export const LICENSE_SIGNATURE_BYTES = 64;
export const LICENSE_CHECKSUM_BYTES = 4;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface LicensePayload {
  readonly v: 1;
  readonly licenseId: string;
  readonly plan: 'lifetime';
  readonly issuedTo: string;
  readonly issuedAt: string;
  readonly deviceId?: string;
}

export function canonicalizeLicensePayload(payload: LicensePayload): Uint8Array<ArrayBuffer> {
  const ordered: LicensePayload = {
    v: 1,
    licenseId: payload.licenseId.trim(),
    plan: 'lifetime',
    issuedTo: payload.issuedTo.trim(),
    issuedAt: payload.issuedAt.trim(),
    ...(payload.deviceId?.trim() ? { deviceId: payload.deviceId.trim() } : {}),
  };
  const encoded = new TextEncoder().encode(JSON.stringify(ordered));
  const buf = new ArrayBuffer(encoded.byteLength);
  const out = new Uint8Array(buf);
  out.set(encoded);
  return out;
}

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | (bytes[i] ?? 0);
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31] ?? '';
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? '';
  }
  return out;
}

export function decodeBase32(input: string): Uint8Array<ArrayBuffer> | null {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 0) return null;

  const outBytes: number[] = [];
  let bits = 0;
  let value = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i] ?? '';
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      outBytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  // Leftover bits must be < 5 and all zero padding
  if (bits >= 5 || (value & ((1 << bits) - 1)) !== 0) {
    return null;
  }

  const buf = new ArrayBuffer(outBytes.length);
  const out = new Uint8Array(buf);
  out.set(outBytes);
  return out;
}

export function formatLicenseKeyGroups(rawBase32: string, groupSize = 5): string {
  const groups: string[] = [];
  for (let i = 0; i < rawBase32.length; i += groupSize) {
    groups.push(rawBase32.slice(i, i + groupSize));
  }
  return `${LICENSE_KEY_PREFIX}${groups.join('-')}`;
}

export function normalizeLicenseKeyBody(rawKey: string): string | null {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) return null;
  const withoutPrefix = trimmed.startsWith(LICENSE_KEY_PREFIX)
    ? trimmed.slice(LICENSE_KEY_PREFIX.length)
    : trimmed.startsWith('HP1')
      ? trimmed.slice(3)
      : trimmed;
  const body = withoutPrefix.replace(/[\s-]+/g, '');
  return body.length > 0 ? body : null;
}

export async function computeChecksum4(
  data: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const subtle = globalThis.crypto.subtle;
  const digest = await subtle.digest('SHA-256', data);
  const buf = new ArrayBuffer(LICENSE_CHECKSUM_BYTES);
  const out = new Uint8Array(buf);
  out.set(new Uint8Array(digest).subarray(0, LICENSE_CHECKSUM_BYTES));
  return out;
}

export function buildSignedHeaderAndPayload(payloadBytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const len = payloadBytes.byteLength;
  if (len <= 2 || len > 4096) {
    throw new Error('License payload length out of range');
  }
  const buf = new ArrayBuffer(5 + len);
  const out = new Uint8Array(buf);
  out[0] = LICENSE_MAGIC_0;
  out[1] = LICENSE_MAGIC_1;
  out[2] = LICENSE_FRAME_VERSION;
  out[3] = (len >>> 8) & 0xff;
  out[4] = len & 0xff;
  out.set(payloadBytes, 5);
  return out;
}

export async function encodeSignedLicenseFrame(
  signedHeaderAndPayload: Uint8Array,
  signature: Uint8Array
): Promise<string> {
  if (signature.byteLength !== LICENSE_SIGNATURE_BYTES) {
    throw new Error('Ed25519 signature must be 64 bytes');
  }
  const frameLen = signedHeaderAndPayload.byteLength + LICENSE_SIGNATURE_BYTES;
  const frameBuf = new ArrayBuffer(frameLen);
  const frame = new Uint8Array(frameBuf);
  frame.set(signedHeaderAndPayload, 0);
  frame.set(signature, signedHeaderAndPayload.byteLength);

  const checksum = await computeChecksum4(frame);
  const fullBuf = new ArrayBuffer(frameLen + LICENSE_CHECKSUM_BYTES);
  const full = new Uint8Array(fullBuf);
  full.set(frame, 0);
  full.set(checksum, frameLen);

  return formatLicenseKeyGroups(encodeBase32(full));
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Invalid hex string');
  }
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHexString(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
