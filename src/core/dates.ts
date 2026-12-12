import { ValidationError } from './errors';

export type IsoDate = string; // YYYY-MM-DD

export interface FinancialYearRange {
  readonly startIso: IsoDate;
  readonly endIso: IsoDate;
  readonly label: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_DATE_RE = /^(\d{2})-(\d{2})-(\d{4})$/;

function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function assertIsoDate(value: string, fieldName = 'date'): IsoDate {
  if (!isValidIsoDate(value)) {
    throw new ValidationError(`${fieldName} must be a valid YYYY-MM-DD date`, {
      field: fieldName,
    });
  }
  return value;
}

/**
 * Formats ISO YYYY-MM-DD date as Indian dd-mm-yyyy display format.
 */
export function formatDisplayDate(isoDate: IsoDate): string {
  assertIsoDate(isoDate, 'isoDate');
  const [year, month, day] = isoDate.split('-');
  return `${day ?? ''}-${month ?? ''}-${year ?? ''}`;
}

/**
 * Parses dd-mm-yyyy string into ISO YYYY-MM-DD, or returns null if invalid.
 */
export function parseDisplayDate(displayDate: string): IsoDate | null {
  const match = DISPLAY_DATE_RE.exec(displayDate.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  if (!day || !month || !year) return null;
  const candidate = `${year}-${month}-${day}`;
  return isValidIsoDate(candidate) ? candidate : null;
}

/**
 * Local calendar today as ISO YYYY-MM-DD (UTC timezone shift se bachne ke liye).
 */
export function todayIso(now: Date = new Date()): IsoDate {
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function compareIsoDates(a: IsoDate, b: IsoDate): number {
  assertIsoDate(a, 'a');
  assertIsoDate(b, 'b');
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isDateInRange(dateIso: IsoDate, startIso: IsoDate, endIso: IsoDate): boolean {
  return compareIsoDates(dateIso, startIso) >= 0 && compareIsoDates(dateIso, endIso) <= 0;
}

function isoToUtcEpochDays(isoDate: IsoDate): number {
  assertIsoDate(isoDate, 'isoDate');
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/**
 * Adds whole calendar days to an ISO YYYY-MM-DD date without timezone shifts.
 */
export function addDaysIso(isoDate: IsoDate, days: number): IsoDate {
  if (!Number.isSafeInteger(days)) {
    throw new ValidationError('days must be a safe integer', { field: 'days' });
  }
  const epochDays = isoToUtcEpochDays(isoDate);
  const dt = new Date((epochDays + days) * 86_400_000);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Signed day difference (toIso - fromIso) in whole calendar days.
 */
export function diffDaysIso(fromIso: IsoDate, toIso: IsoDate): number {
  return isoToUtcEpochDays(toIso) - isoToUtcEpochDays(fromIso);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Returns Indian Financial Year range (April–March by default) containing `dateIso`.
 * E.g. 2026-05-10 -> 2026-04-01 .. 2027-03-31 ("2026-27")
 *      2027-02-10 -> 2026-04-01 .. 2027-03-31 ("2026-27")
 */
export function getFinancialYearRange(dateIso: IsoDate, fyStartMonth = 4): FinancialYearRange {
  assertIsoDate(dateIso, 'dateIso');
  if (!Number.isInteger(fyStartMonth) || fyStartMonth < 1 || fyStartMonth > 12) {
    throw new ValidationError('fyStartMonth must be an integer between 1 and 12');
  }

  const [yStr, mStr] = dateIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);

  const startYear = month >= fyStartMonth ? year : year - 1;
  return buildFinancialYearRange(startYear, fyStartMonth);
}

export function buildFinancialYearRange(startYear: number, fyStartMonth = 4): FinancialYearRange {
  if (!Number.isInteger(startYear) || startYear < 1900 || startYear > 2200) {
    throw new ValidationError('Invalid financial year start year');
  }
  const startIso = `${String(startYear)}-${pad2(fyStartMonth)}-01`;
  const endMonth = fyStartMonth === 1 ? 12 : fyStartMonth - 1;
  const endYear = fyStartMonth === 1 ? startYear : startYear + 1;
  const endDay = daysInMonth(endYear, endMonth);
  const endIso = `${String(endYear)}-${pad2(endMonth)}-${pad2(endDay)}`;

  const label =
    startYear === endYear ? String(startYear) : `${String(startYear)}-${String(endYear).slice(-2)}`;

  return { startIso, endIso, label };
}

/**
 * Given an explicit FY start date (e.g. "2026-04-01"), computes 12-month FY end & label.
 */
export function buildFinancialYearFromStartDate(fyStartIso: IsoDate): FinancialYearRange {
  assertIsoDate(fyStartIso, 'fyStartIso');
  const [yStr, mStr] = fyStartIso.split('-');
  return buildFinancialYearRange(Number(yStr), Number(mStr));
}
