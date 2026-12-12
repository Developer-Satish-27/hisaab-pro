import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  assertIsoDate,
  buildFinancialYearFromStartDate,
  compareIsoDates,
  diffDaysIso,
  formatDisplayDate,
  getFinancialYearRange,
  isDateInRange,
  isValidIsoDate,
  parseDisplayDate,
  todayIso,
} from './dates';
import {
  INDIAN_STATES,
  isValidGstin,
  isValidIfsc,
  isValidPan,
  normalizeName,
  toNameKey,
} from './validation';

describe('dates and financial year helpers', () => {
  it('validates ISO dates including leap years', () => {
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2025-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(isValidIsoDate('01-04-2026')).toBe(false);
    expect(() => assertIsoDate('2026-02-30')).toThrow();
  });

  it('formats dd-mm-yyyy and parses back to ISO', () => {
    expect(formatDisplayDate('2026-04-01')).toBe('01-04-2026');
    expect(parseDisplayDate('01-04-2026')).toBe('2026-04-01');
    expect(parseDisplayDate('31-02-2026')).toBeNull();
    expect(parseDisplayDate('bad')).toBeNull();
  });

  it('computes April–March Financial Year ranges accurately', () => {
    expect(getFinancialYearRange('2026-04-01')).toEqual({
      startIso: '2026-04-01',
      endIso: '2027-03-31',
      label: '2026-27',
    });
    expect(getFinancialYearRange('2027-03-31')).toEqual({
      startIso: '2026-04-01',
      endIso: '2027-03-31',
      label: '2026-27',
    });
    expect(getFinancialYearRange('2026-01-15', 1)).toEqual({
      startIso: '2026-01-01',
      endIso: '2026-12-31',
      label: '2026',
    });
    expect(buildFinancialYearFromStartDate('2025-04-01').label).toBe('2025-26');
    expect(() => getFinancialYearRange('2026-04-01', 13)).toThrow();
  });

  it('compares dates and checks ranges without timezone drift', () => {
    expect(compareIsoDates('2026-04-01', '2026-04-02')).toBe(-1);
    expect(compareIsoDates('2026-04-02', '2026-04-01')).toBe(1);
    expect(compareIsoDates('2026-04-01', '2026-04-01')).toBe(0);
    expect(isDateInRange('2026-05-10', '2026-04-01', '2027-03-31')).toBe(true);
    expect(isDateInRange('2026-03-31', '2026-04-01', '2027-03-31')).toBe(false);
    expect(isValidIsoDate(todayIso(new Date(2026, 11, 10)))).toBe(true);
  });

  it('adds days and computes day differences cleanly without timezone shift', () => {
    expect(addDaysIso('2026-04-01', 30)).toBe('2026-05-01');
    expect(addDaysIso('2024-02-28', 1)).toBe('2024-02-29');
    expect(diffDaysIso('2026-04-01', '2026-05-01')).toBe(30);
    expect(diffDaysIso('2026-05-01', '2026-04-01')).toBe(-30);
  });
});

describe('validation helpers', () => {
  it('normalizes names and validates GSTIN, PAN, IFSC', () => {
    expect(normalizeName('  Cash   in   Hand ')).toBe('Cash in Hand');
    expect(toNameKey('  Cash   in   Hand ')).toBe('cash in hand');

    expect(isValidGstin('27ABCDE1234F1Z0')).toBe(true);
    expect(isValidGstin('07ABCDE1234F1Z2')).toBe(true);
    expect(isValidGstin('27ABCDE1234F1Z5')).toBe(false); // Invalid Mod-36 checksum
    expect(isValidGstin('99ABCDE1234F1Z5')).toBe(false); // Invalid state code
    expect(isValidGstin('INVALID')).toBe(false);

    expect(isValidPan('ABCDE1234F')).toBe(true);
    expect(isValidPan('12345')).toBe(false);

    expect(isValidIfsc('HDFC0001234')).toBe(true);
    expect(isValidIfsc('HDFC1001234')).toBe(false); // 5th char must be 0
    expect(INDIAN_STATES.length).toBe(36);
  });
});
