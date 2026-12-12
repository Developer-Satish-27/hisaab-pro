import { ValidationError } from './errors';

export type Paise = number;

export interface FormatInrOptions {
  readonly showSymbol?: boolean;
  readonly side?: 'Dr' | 'Cr';
}

/**
 * Verifies that a monetary value is a safe finite integer in paise.
 * Accounting me float kabhi allow nahi hota.
 */
export function assertPaise(value: number, fieldName = 'amountPaise'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new ValidationError(`${fieldName} must be a safe integer in paise`, {
      field: fieldName,
    });
  }
  return value;
}

export function addPaise(a: Paise, b: Paise): Paise {
  return assertPaise(assertPaise(a, 'a') + assertPaise(b, 'b'), 'sum');
}

export function subPaise(a: Paise, b: Paise): Paise {
  return assertPaise(assertPaise(a, 'a') - assertPaise(b, 'b'), 'difference');
}

export function sumPaise(values: readonly Paise[]): Paise {
  let total = 0;
  for (const val of values) {
    total = addPaise(total, val);
  }
  return total;
}

/**
 * Exact half-up integer rounding for (amountPaise * numerator / denominator).
 * BigInt use karte hain taaki multiplication me precision loss ya overflow na ho.
 */
export function roundHalfUpRatio(
  amountPaise: Paise,
  numerator: number,
  denominator: number
): Paise {
  assertPaise(amountPaise, 'amountPaise');
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new ValidationError('numerator/denominator must be integers with denominator > 0');
  }

  const sign = amountPaise < 0 ? -1n : 1n;
  const absAmt = BigInt(Math.abs(amountPaise));
  const num = BigInt(numerator);
  const den = BigInt(denominator);

  if (num < 0n) {
    return -roundHalfUpRatio(amountPaise, -numerator, denominator);
  }

  const product = absAmt * num;
  const quotient = product / den;
  const remainder = product % den;
  // Half-up: remainder * 2 >= denominator par magnitude +1 badhao
  const rounded = remainder * 2n >= den ? quotient + 1n : quotient;
  return assertPaise(Number(sign * rounded), 'roundedPaise');
}

/**
 * Parses rupee input (string or number, with optional commas or ₹ symbol) into integer paise.
 * String parsing + half-up rounding use hota hai taaki JS float errors (e.g. 19.99*100) na hon.
 */
export function toPaise(input: string | number): Paise {
  const raw = typeof input === 'number' ? (Number.isFinite(input) ? String(input) : '') : input;
  const cleaned = raw.replace(/[\s,₹]/g, '').trim();
  if (cleaned === '') {
    throw new ValidationError('Amount cannot be empty');
  }

  const match = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))$/.exec(cleaned);
  if (!match) {
    throw new ValidationError(`Invalid monetary amount: "${raw}"`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const intPart = match[2] ?? '0';
  const fracPart = match[3] ?? match[4] ?? '';

  const rupees = Number(intPart);
  if (!Number.isSafeInteger(rupees)) {
    throw new ValidationError('Monetary amount exceeds safe integer range');
  }

  // Paise ke 2 decimal digits + 3rd digit half-up rounding ke liye
  const d1 = Number(fracPart[0] ?? '0');
  const d2 = Number(fracPart[1] ?? '0');
  const d3 = Number(fracPart[2] ?? '0');

  let paiseMag = rupees * 100 + d1 * 10 + d2;
  if (d3 >= 5) {
    paiseMag += 1;
  }

  const result = paiseMag === 0 ? 0 : sign * paiseMag;
  return assertPaise(result, 'amountPaise');
}

/**
 * Converts integer paise to plain decimal rupee string (e.g. 12345 -> "123.45").
 */
export function fromPaise(paise: Paise): string {
  assertPaise(paise, 'paise');
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${String(whole)}.${frac}`;
}

/**
 * Applies Indian digit grouping (last 3 digits, then pairs of 2): "1234567" -> "12,34,567".
 */
export function formatIndianGrouping(integerDigits: string): string {
  const digits = integerDigits.replace(/^0+(?=\d)/, '');
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const pairs: string[] = [];
  for (let i = rest.length; i > 0; i -= 2) {
    const start = Math.max(0, i - 2);
    pairs.unshift(rest.slice(start, i));
  }
  return `${pairs.join(',')},${lastThree}`;
}

/**
 * Formats integer paise using Indian grouping and optional ₹ symbol & Dr/Cr side.
 */
export function formatINR(paise: Paise, options: FormatInrOptions = {}): string {
  assertPaise(paise, 'paise');
  const { showSymbol = true, side } = options;

  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, '0');

  const grouped = formatIndianGrouping(whole);
  const prefix = `${isNegative ? '-' : ''}${showSymbol ? '₹ ' : ''}`;
  const suffix = side ? ` ${side}` : '';
  return `${prefix}${grouped}.${frac}${suffix}`;
}

const EN_ONES = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const EN_TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitToEn(n: number): string {
  if (n < 20) return EN_ONES[n] ?? '';
  const t = EN_TENS[Math.floor(n / 10)] ?? '';
  const u = n % 10;
  return u === 0 ? t : `${t} ${EN_ONES[u] ?? ''}`;
}

function threeDigitToEn(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const hPart = h > 0 ? `${EN_ONES[h] ?? ''} Hundred` : '';
  const rPart = rem > 0 ? twoDigitToEn(rem) : '';
  return [hPart, rPart].filter(Boolean).join(' ');
}

function integerToIndianEnWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crores = Math.floor(n / 10_000_000);
  if (crores > 0) {
    parts.push(`${integerToIndianEnWords(crores)} Crore`);
  }
  const remAfterCrore = n % 10_000_000;
  const lakhs = Math.floor(remAfterCrore / 100_000);
  if (lakhs > 0) parts.push(`${twoDigitToEn(lakhs)} Lakh`);
  const remAfterLakh = remAfterCrore % 100_000;
  const thousands = Math.floor(remAfterLakh / 1000);
  if (thousands > 0) parts.push(`${twoDigitToEn(thousands)} Thousand`);
  const lastThree = remAfterLakh % 1000;
  if (lastThree > 0) parts.push(threeDigitToEn(lastThree));
  return parts.join(' ');
}

const HI_DIGITS: readonly string[] = [
  'शून्य',
  'एक',
  'दो',
  'तीन',
  'चार',
  'पाँच',
  'छह',
  'सात',
  'आठ',
  'नौ',
];

function hiNumToken(n: number): string {
  if (n < 10) return HI_DIGITS[n] ?? String(n);
  return String(n);
}

function twoDigitOrThreeToHi(n: number): string {
  if (n === 0) return '';
  if (n < 100) return hiNumToken(n);
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const hPart = `${hiNumToken(h)} सौ`;
  return rem > 0 ? `${hPart} ${hiNumToken(rem)}` : hPart;
}

function integerToIndianHiWords(n: number): string {
  if (n === 0) return HI_DIGITS[0] ?? 'शून्य';
  const parts: string[] = [];
  const crores = Math.floor(n / 10_000_000);
  if (crores > 0) {
    parts.push(`${integerToIndianHiWords(crores)} करोड़`);
  }
  const remAfterCrore = n % 10_000_000;
  const lakhs = Math.floor(remAfterCrore / 100_000);
  if (lakhs > 0) parts.push(`${hiNumToken(lakhs)} लाख`);
  const remAfterLakh = remAfterCrore % 100_000;
  const thousands = Math.floor(remAfterLakh / 1000);
  if (thousands > 0) parts.push(`${hiNumToken(thousands)} हज़ार`);
  const lastThree = remAfterLakh % 1000;
  if (lastThree > 0) parts.push(twoDigitOrThreeToHi(lastThree));
  return parts.join(' ');
}

/**
 * Formats integer paise in Indian Lakh/Crore words (EN or HI) for invoices.
 */
export function amountToIndianWords(paise: Paise, lang: 'en' | 'hi' = 'en'): string {
  assertPaise(paise, 'paise');
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;

  if (lang === 'hi') {
    if (abs === 0) return 'शून्य रुपये मात्र';
    const rPart = rupees > 0 ? `${integerToIndianHiWords(rupees)} रुपये` : '';
    const pPart = remPaise > 0 ? `${hiNumToken(remPaise)} पैसे` : '';
    const joined = [rPart, pPart].filter(Boolean).join(' और ');
    return `${paise < 0 ? 'ऋण ' : ''}${joined} मात्र`;
  }

  if (abs === 0) return 'Rupees Zero Only';
  const rPart = rupees > 0 ? `Rupees ${integerToIndianEnWords(rupees)}` : '';
  const pPart = remPaise > 0 ? `${twoDigitToEn(remPaise)} Paise` : '';
  const joined = [rPart, pPart].filter(Boolean).join(' and ');
  return `${paise < 0 ? 'Minus ' : ''}${joined} Only`;
}
