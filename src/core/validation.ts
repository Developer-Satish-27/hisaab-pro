const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function toNameKey(raw: string): string {
  return normalizeName(raw).toLowerCase();
}

/**
 * Computes the 15th check digit character of an Indian GSTIN using GSTN Mod-36 checksum.
 */
export function computeGstinCheckChar(prefix14: string): string | null {
  const clean = prefix14.trim().toUpperCase();
  if (clean.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = clean[i] ?? '';
    const codePoint = GSTIN_CHARSET.indexOf(ch);
    if (codePoint < 0) return null;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const hash = Math.floor(product / 36) + (product % 36);
    sum += hash;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARSET[checkCodePoint] ?? null;
}

export interface GstinValidationResult {
  readonly valid: boolean;
  readonly validFormat: boolean;
  readonly validState: boolean;
  readonly validChecksum: boolean;
  readonly stateName?: string;
}

export function validateGstin(raw: string): GstinValidationResult {
  const cleaned = raw.trim().toUpperCase();
  if (!GSTIN_RE.test(cleaned)) {
    return { valid: false, validFormat: false, validState: false, validChecksum: false };
  }
  const stateCode = cleaned.slice(0, 2);
  const state = INDIAN_STATES.find((s) => s.code === stateCode);
  if (!state) {
    return { valid: false, validFormat: true, validState: false, validChecksum: false };
  }
  const expected = computeGstinCheckChar(cleaned.slice(0, 14));
  const actual = cleaned[14];
  const validChecksum = Boolean(expected && actual === expected);
  return {
    valid: validChecksum,
    validFormat: true,
    validState: true,
    validChecksum,
    stateName: state.name,
  };
}

export function isValidGstin(raw: string): boolean {
  return validateGstin(raw).valid;
}

export function extractStateFromGstin(raw: string): string | undefined {
  const res = validateGstin(raw);
  return res.stateName;
}

export function isValidPan(raw: string): boolean {
  return PAN_RE.test(raw.trim().toUpperCase());
}

export function isValidIfsc(raw: string): boolean {
  return IFSC_RE.test(raw.trim().toUpperCase());
}

export interface IndianState {
  readonly code: string;
  readonly name: string;
}

export const INDIAN_STATES: readonly IndianState[] = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];
