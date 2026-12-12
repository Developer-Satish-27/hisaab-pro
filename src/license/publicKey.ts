/**
 * Offline Ed25519 public key used by the app to verify signed Lifetime license keys.
 * NEVER place a private key anywhere in `src/` or `tools/` — generate your own keypair
 * locally with `npm run license:generate -- --generate-keypair` and update this public key.
 */
export const LICENSE_PUBLIC_KEY_HEX =
  (import.meta.env.VITE_LICENSE_PUBLIC_KEY_HEX as string | undefined)?.trim() ||
  '292e247a8b101533130a422d30d8a260786d9b1c6258436977eefa4d484305ff';
