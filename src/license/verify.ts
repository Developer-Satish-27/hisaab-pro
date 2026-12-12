import * as ed from '@noble/ed25519';
import {
  computeChecksum4,
  decodeBase32,
  hexToBytes,
  LICENSE_CHECKSUM_BYTES,
  LICENSE_FRAME_VERSION,
  LICENSE_MAGIC_0,
  LICENSE_MAGIC_1,
  LICENSE_SIGNATURE_BYTES,
  normalizeLicenseKeyBody,
  type LicensePayload,
} from './codec';
import { LICENSE_PUBLIC_KEY_HEX } from './publicKey';

export type LicenseErrorCode =
  | 'EMPTY_KEY'
  | 'INVALID_FORMAT'
  | 'UNSUPPORTED_VERSION'
  | 'CHECKSUM_MISMATCH'
  | 'INVALID_SIGNATURE'
  | 'INVALID_PAYLOAD';

export type LicenseVerificationResult =
  | {
      readonly valid: true;
      readonly payload: LicensePayload;
      readonly normalizedKey: string;
    }
  | {
      readonly valid: false;
      readonly errorCode: LicenseErrorCode;
      readonly message: string;
    };

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function validatePayloadShape(raw: unknown): LicensePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return null;
  if (obj.plan !== 'lifetime') return null;
  if (typeof obj.licenseId !== 'string' || obj.licenseId.trim().length === 0) return null;
  if (typeof obj.issuedTo !== 'string' || obj.issuedTo.trim().length === 0) return null;
  if (typeof obj.issuedAt !== 'string' || obj.issuedAt.trim().length === 0) return null;
  if (obj.deviceId !== undefined && typeof obj.deviceId !== 'string') return null;

  return {
    v: 1,
    licenseId: obj.licenseId.trim(),
    plan: 'lifetime',
    issuedTo: obj.issuedTo.trim(),
    issuedAt: obj.issuedAt.trim(),
    ...(typeof obj.deviceId === 'string' && obj.deviceId.trim()
      ? { deviceId: obj.deviceId.trim() }
      : {}),
  };
}

/**
 * Offline Ed25519 verification of a grouped Base32 HisaabPro license key (`HP1-...`).
 * Checks format -> magic/version -> 4B SHA-256 checksum -> 64B Ed25519 signature -> JSON payload.
 */
export async function verifyLicenseKey(
  rawKey: string,
  publicKeyHexOverride?: string
): Promise<LicenseVerificationResult> {
  const body = normalizeLicenseKeyBody(rawKey);
  if (!body) {
    return { valid: false, errorCode: 'EMPTY_KEY', message: 'License key is empty' };
  }

  const decoded = decodeBase32(body);
  const minLength = 5 + 10 + LICENSE_SIGNATURE_BYTES + LICENSE_CHECKSUM_BYTES;
  if (!decoded || decoded.length < minLength) {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Invalid Base32 encoding or license length',
    };
  }

  if (decoded[0] !== LICENSE_MAGIC_0 || decoded[1] !== LICENSE_MAGIC_1) {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Unrecognized license header',
    };
  }
  if (decoded[2] !== LICENSE_FRAME_VERSION) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_VERSION',
      message: `Unsupported license version: ${String(decoded[2])}`,
    };
  }

  const payloadLen = ((decoded[3] ?? 0) << 8) | (decoded[4] ?? 0);
  const expectedTotal = 5 + payloadLen + LICENSE_SIGNATURE_BYTES + LICENSE_CHECKSUM_BYTES;
  if (payloadLen <= 2 || expectedTotal !== decoded.length) {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Corrupted license frame length',
    };
  }

  const signedFrameLen = 5 + payloadLen + LICENSE_SIGNATURE_BYTES;
  const signedBuf = new ArrayBuffer(signedFrameLen);
  const signedFrame = new Uint8Array(signedBuf);
  signedFrame.set(decoded.subarray(0, signedFrameLen));

  const actualChecksum = decoded.subarray(signedFrameLen);
  const expectedChecksum = await computeChecksum4(signedFrame);
  if (!timingSafeEqual(actualChecksum, expectedChecksum)) {
    return {
      valid: false,
      errorCode: 'CHECKSUM_MISMATCH',
      message: 'License checksum failed — please check for typos',
    };
  }

  const messageBytes = decoded.subarray(0, 5 + payloadLen);
  const signatureBytes = decoded.subarray(5 + payloadLen, 5 + payloadLen + LICENSE_SIGNATURE_BYTES);

  let publicKeyBytes: Uint8Array<ArrayBuffer>;
  try {
    publicKeyBytes = hexToBytes(publicKeyHexOverride ?? LICENSE_PUBLIC_KEY_HEX);
  } catch {
    return {
      valid: false,
      errorCode: 'INVALID_SIGNATURE',
      message: 'Invalid verification public key',
    };
  }

  let sigValid = false;
  try {
    sigValid = await ed.verifyAsync(signatureBytes, messageBytes, publicKeyBytes);
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return {
      valid: false,
      errorCode: 'INVALID_SIGNATURE',
      message: 'License cryptographic signature is invalid or tampered',
    };
  }

  try {
    const payloadText = new TextDecoder('utf-8', { fatal: true }).decode(
      decoded.subarray(5, 5 + payloadLen)
    );
    const parsed = JSON.parse(payloadText) as unknown;
    const payload = validatePayloadShape(parsed);
    if (!payload) {
      return {
        valid: false,
        errorCode: 'INVALID_PAYLOAD',
        message: 'License payload fields are invalid',
      };
    }
    return {
      valid: true,
      payload,
      normalizedKey: rawKey.trim().toUpperCase(),
    };
  } catch {
    return {
      valid: false,
      errorCode: 'INVALID_PAYLOAD',
      message: 'Corrupted license payload JSON',
    };
  }
}
