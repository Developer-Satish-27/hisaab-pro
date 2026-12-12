import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addPaise,
  amountToIndianWords,
  assertPaise,
  formatIndianGrouping,
  formatINR,
  fromPaise,
  roundHalfUpRatio,
  subPaise,
  sumPaise,
  toPaise,
} from './money';

describe('money utilities (integer paise)', () => {
  it('parses strings and numbers into exact integer paise with half-up rounding', () => {
    expect(toPaise('0')).toBe(0);
    expect(toPaise('19.99')).toBe(1999);
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise('₹ 1,23,456.78')).toBe(12345678);
    expect(toPaise('.5')).toBe(50);
    expect(toPaise('10.004')).toBe(1000);
    expect(toPaise('10.005')).toBe(1001);
    expect(toPaise('10.015')).toBe(1002);
    expect(toPaise('-10.005')).toBe(-1001);
    expect(toPaise('-0.001')).toBe(0);
  });

  it('rejects empty, non-numeric, and float-paise inputs', () => {
    expect(() => toPaise('')).toThrow();
    expect(() => toPaise('abc')).toThrow();
    expect(() => toPaise(Number.NaN)).toThrow();
    expect(() => assertPaise(12.5)).toThrow();
  });

  it('adds, subtracts, sums, and rounds ratios half-up', () => {
    expect(addPaise(100, 250)).toBe(350);
    expect(subPaise(500, 125)).toBe(375);
    expect(sumPaise([100, 200, 305])).toBe(605);

    // 100 paise * 5 / 200 = 2.5 -> 3 (half-up)
    expect(roundHalfUpRatio(100, 5, 200)).toBe(3);
    // 100 paise * 4 / 200 = 2 -> 2
    expect(roundHalfUpRatio(100, 4, 200)).toBe(2);
    // Negative half-up
    expect(roundHalfUpRatio(-100, 5, 200)).toBe(-3);
    expect(roundHalfUpRatio(100, -5, 200)).toBe(-3);
    expect(() => roundHalfUpRatio(100, 1, 0)).toThrow();
  });

  it('formats Indian grouping and INR currency cleanly', () => {
    expect(formatIndianGrouping('0')).toBe('0');
    expect(formatIndianGrouping('999')).toBe('999');
    expect(formatIndianGrouping('1234')).toBe('1,234');
    expect(formatIndianGrouping('123456')).toBe('1,23,456');
    expect(formatIndianGrouping('12345678')).toBe('1,23,45,678');

    expect(formatINR(12345600)).toBe('₹ 1,23,456.00');
    expect(formatINR(12345678, { showSymbol: false })).toBe('1,23,456.78');
    expect(formatINR(50000, { side: 'Dr' })).toBe('₹ 500.00 Dr');
    expect(formatINR(-25050)).toBe('-₹ 250.50');
    expect(fromPaise(-25050)).toBe('-250.50');
  });

  it('preserves exactness under property-based roundtrip tests', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }), (paise) => {
        expect(toPaise(fromPaise(paise))).toBe(paise);
        expect(subPaise(addPaise(paise, 12345), 12345)).toBe(paise);
      })
    );
  });

  it('converts amounts to Indian lakh/crore words in English and Hindi', () => {
    expect(amountToIndianWords(0, 'en')).toBe('Rupees Zero Only');
    expect(amountToIndianWords(0, 'hi')).toBe('शून्य रुपये मात्र');
    expect(amountToIndianWords(12345675, 'en')).toBe(
      'Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Seventy Five Paise Only'
    );
    expect(amountToIndianWords(100000000, 'en')).toBe('Rupees Ten Lakh Only');
    expect(amountToIndianWords(1000000000, 'hi')).toContain('करोड़');
    expect(amountToIndianWords(-50000, 'en')).toBe('Minus Rupees Five Hundred Only');
  });
});
