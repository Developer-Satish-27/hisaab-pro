import { ValidationError } from '../../core/errors';
import { assertPaise, roundHalfUpRatio, subPaise, type Paise } from '../../core/money';
import type { UnitRecord } from '../types';

export const QTY_SCALE = 1000;

/**
 * Parses a decimal or numeric quantity into safe integer milli-units (x1000) using half-up rounding.
 */
export function toQtyMilli(input: string | number, options?: { allowNegative?: boolean }): number {
  const raw = typeof input === 'number' ? (Number.isFinite(input) ? String(input) : '') : input;
  const cleaned = raw.replace(/[\s,]/g, '').trim();
  if (!cleaned) {
    throw new ValidationError('Quantity cannot be empty', { field: 'qty' });
  }
  const match = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))$/.exec(cleaned);
  if (!match) {
    throw new ValidationError(`Invalid quantity: "${raw}"`, { field: 'qty' });
  }
  const sign = match[1] === '-' ? -1 : 1;
  if (sign < 0 && !options?.allowNegative) {
    throw new ValidationError('Quantity cannot be negative', { field: 'qty' });
  }

  const whole = Number(match[2] ?? '0');
  if (!Number.isSafeInteger(whole)) {
    throw new ValidationError('Quantity exceeds safe integer limit', { field: 'qty' });
  }
  const frac = match[3] ?? match[4] ?? '';
  const d1 = Number(frac[0] ?? '0');
  const d2 = Number(frac[1] ?? '0');
  const d3 = Number(frac[2] ?? '0');
  const d4 = Number(frac[3] ?? '0');

  let milli = whole * QTY_SCALE + d1 * 100 + d2 * 10 + d3;
  if (d4 >= 5) {
    milli += 1;
  }
  const signed = milli === 0 ? 0 : sign * milli;
  if (!Number.isSafeInteger(signed)) {
    throw new ValidationError('Quantity exceeds safe integer limit', { field: 'qty' });
  }
  return signed;
}

export function fromQtyMilli(qtyMilli: number, decimals = 3): string {
  if (!Number.isSafeInteger(qtyMilli)) {
    throw new ValidationError('qtyMilli must be a safe integer');
  }
  const sign = qtyMilli < 0 ? '-' : '';
  const abs = Math.abs(qtyMilli);
  const whole = Math.floor(abs / QTY_SCALE);
  const rem = abs % QTY_SCALE;
  if (rem === 0) return `${sign}${String(whole)}`;
  const fracStr = String(rem)
    .padStart(3, '0')
    .slice(0, Math.max(0, Math.min(3, decimals)));
  const trimmed = fracStr.replace(/0+$/, '');
  return trimmed.length > 0 ? `${sign}${String(whole)}.${trimmed}` : `${sign}${String(whole)}`;
}

/**
 * Resolves total conversion factor from `unitId` down to its root simple unit, guarding against cycles.
 * E.g. Box = 12 Pcs -> factor = 12; Carton = 10 Box -> factor = 120.
 */
export function resolveUnitChain(
  unitId: string,
  unitsById: ReadonlyMap<string, UnitRecord>
): { readonly baseUnitId: string; readonly factorToBase: number } {
  const visited = new Set<string>();
  let currentId = unitId;
  let factor = 1;

  while (visited.size <= unitsById.size + 1) {
    if (visited.has(currentId)) {
      throw new ValidationError('Circular compound unit reference detected', { field: 'unitId' });
    }
    visited.add(currentId);

    const unit = unitsById.get(currentId);
    if (!unit || unit.isDeleted) {
      throw new ValidationError('Unit not found', { field: 'unitId' });
    }
    if (!unit.isCompound || !unit.baseUnitId) {
      return { baseUnitId: unit.id, factorToBase: factor };
    }
    const mult = unit.conversionFactor ?? 0;
    if (!Number.isFinite(mult) || mult <= 0) {
      throw new ValidationError('Compound unit conversion factor must be > 0', {
        field: 'conversionFactor',
      });
    }
    factor *= mult;
    currentId = unit.baseUnitId;
  }

  throw new ValidationError('Circular compound unit reference detected', { field: 'unitId' });
}

export function areUnitsCompatible(
  unitAId: string,
  unitBId: string,
  unitsById: ReadonlyMap<string, UnitRecord>
): boolean {
  try {
    return (
      resolveUnitChain(unitAId, unitsById).baseUnitId ===
      resolveUnitChain(unitBId, unitsById).baseUnitId
    );
  } catch {
    return false;
  }
}

export function convertToBaseQtyMilli(
  enteredQtyMilli: number,
  enteredUnitId: string,
  unitsById: ReadonlyMap<string, UnitRecord>
): number {
  const { factorToBase } = resolveUnitChain(enteredUnitId, unitsById);
  if (Number.isInteger(factorToBase)) {
    const prod = enteredQtyMilli * factorToBase;
    if (!Number.isSafeInteger(prod)) {
      throw new ValidationError('Converted quantity exceeds safe integer limit');
    }
    return prod;
  }
  const scaledFactor = Math.round(factorToBase * QTY_SCALE);
  return roundHalfUpRatio(enteredQtyMilli, scaledFactor, QTY_SCALE);
}

/**
 * Exact half-up line amount calculation after percentage discount (discountBps: 100% = 10000).
 */
export function computeStockLineAmountPaise(
  enteredQtyMilli: number,
  ratePaisePerEnteredUnit: Paise,
  discountBps = 0
): Paise {
  assertPaise(ratePaisePerEnteredUnit, 'ratePaise');
  if (enteredQtyMilli < 0 || ratePaisePerEnteredUnit < 0) {
    throw new ValidationError('Quantity and rate must be non-negative');
  }
  if (!Number.isSafeInteger(discountBps) || discountBps < 0 || discountBps > 10_000) {
    throw new ValidationError('Discount must be between 0% and 100%');
  }
  const grossPaise = roundHalfUpRatio(enteredQtyMilli, ratePaisePerEnteredUnit, QTY_SCALE);
  if (discountBps === 0) return grossPaise;
  const discountPaise = roundHalfUpRatio(grossPaise, discountBps, 10_000);
  return subPaise(grossPaise, discountPaise);
}
