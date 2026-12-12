#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as ed from '@noble/ed25519';
import {
  buildSignedHeaderAndPayload,
  bytesToHexString,
  canonicalizeLicensePayload,
  encodeSignedLicenseFrame,
  hexToBytes,
  type LicensePayload,
} from '../src/license/codec.ts';

function parseArgs(argv: readonly string[]): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? '';
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx > 2) {
      args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function readPrivateKeyHex(args: Record<string, string | boolean>): string {
  const keyFile = typeof args['key-file'] === 'string' ? args['key-file'] : '';
  if (keyFile) {
    return readFileSync(keyFile, 'utf8').trim();
  }
  const envKey = process.env.HISAABPRO_LICENSE_PRIVATE_KEY?.trim() ?? '';
  if (envKey) return envKey;

  console.error(
    'Error: Missing Ed25519 private key.\n' +
      'Provide HISAABPRO_LICENSE_PRIVATE_KEY env var or pass --key-file <path>.\n' +
      'To create a new keypair locally, run:\n' +
      '  npm run license:generate -- --generate-keypair'
  );
  process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args['generate-keypair']) {
    const { secretKey, publicKey } = await ed.keygenAsync();
    console.log('=== Ed25519 Keypair Generated (KEEP PRIVATE KEY SECRET) ===');
    console.log(
      `PUBLIC_KEY_HEX (paste into src/license/publicKey.ts): ${bytesToHexString(publicKey)}`
    );
    console.log(
      `PRIVATE_KEY_HEX (store outside git, pass via HISAABPRO_LICENSE_PRIVATE_KEY): ${bytesToHexString(secretKey)}`
    );
    return;
  }

  const name = typeof args.name === 'string' ? args.name.trim() : '';
  if (!name) {
    console.error(
      'Usage: npm run license:generate -- --name "Customer Name" [--license-id LIC-123] [--date 2026-12-12] [--device-id DEV-1] [--key-file ./my.privkey]'
    );
    process.exit(1);
  }

  const privateKeyHex = readPrivateKeyHex(args);
  const secretKey = hexToBytes(privateKeyHex);
  const publicKey = await ed.getPublicKeyAsync(secretKey);

  const licenseId =
    typeof args['license-id'] === 'string' && args['license-id'].trim()
      ? args['license-id'].trim()
      : `HP-${randomUUID().slice(0, 8).toUpperCase()}`;
  const issuedAt =
    typeof args.date === 'string' && args.date.trim()
      ? args.date.trim()
      : new Date().toISOString().slice(0, 10);
  const deviceId =
    typeof args['device-id'] === 'string' && args['device-id'].trim()
      ? args['device-id'].trim()
      : undefined;

  const payload: LicensePayload = {
    v: 1,
    licenseId,
    plan: 'lifetime',
    issuedTo: name,
    issuedAt,
    ...(deviceId ? { deviceId } : {}),
  };

  const payloadBytes = canonicalizeLicensePayload(payload);
  const messageBytes = buildSignedHeaderAndPayload(payloadBytes);
  const signature = await ed.signAsync(messageBytes, secretKey);
  const licenseKey = await encodeSignedLicenseFrame(messageBytes, signature);

  console.log('=== HisaabPro Lifetime License Issued ===');
  console.log(`Issued To  : ${payload.issuedTo}`);
  console.log(`License ID : ${payload.licenseId}`);
  console.log(`Issued At  : ${payload.issuedAt}`);
  console.log(`Public Key : ${bytesToHexString(publicKey)}`);
  console.log(`License Key:\n${licenseKey}`);
}

void main();
