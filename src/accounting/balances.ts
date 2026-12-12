import type { IsoDate } from '../core/dates';
import { addPaise, assertPaise, type Paise } from '../core/money';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import { isGroupInSubtree } from './groups';
import {
  normalSideForNature,
  type BalanceSide,
  type GroupRecord,
  type LedgerRecord,
  type VoucherEntryRecord,
  type VoucherRecord,
} from './types';

export interface SignedBalance {
  readonly amountPaise: Paise;
  readonly side: BalanceSide;
  /** Signed paise: Dr positive (+), Cr negative (-). */
  readonly signedPaise: Paise;
}

export interface LedgerBalanceBreakdown {
  readonly ledgerId: string;
  readonly opening: SignedBalance;
  readonly periodDrPaise: Paise;
  readonly periodCrPaise: Paise;
  readonly closing: SignedBalance;
}

export interface RunningBalanceRow {
  readonly voucher: VoucherRecord;
  readonly voucherTypeName: string;
  readonly voucherTypeCode: string;
  readonly particulars: string;
  readonly drPaise: Paise;
  readonly crPaise: Paise;
  readonly runningBalance: SignedBalance;
}

export interface LedgerVouchersStatement {
  readonly ledger: LedgerRecord;
  readonly opening: SignedBalance;
  readonly rows: readonly RunningBalanceRow[];
  readonly periodDrPaise: Paise;
  readonly periodCrPaise: Paise;
  readonly closing: SignedBalance;
}

export function toSignedPaise(amountPaise: Paise, side: BalanceSide): Paise {
  const valid = assertPaise(amountPaise, 'amountPaise');
  if (valid === 0) return 0;
  return side === 'Dr' ? valid : -valid;
}

export function fromSignedPaise(
  signedPaise: Paise,
  defaultZeroSide: BalanceSide = 'Dr'
): SignedBalance {
  const valid = assertPaise(signedPaise, 'signedPaise');
  if (valid === 0) {
    return { amountPaise: 0, side: defaultZeroSide, signedPaise: 0 };
  }
  return valid > 0
    ? { amountPaise: valid, side: 'Dr', signedPaise: valid }
    : { amountPaise: -valid, side: 'Cr', signedPaise: valid };
}

function isEffectiveVoucher(voucher: VoucherRecord | undefined): voucher is VoucherRecord {
  return Boolean(voucher && voucher.status === 'posted' && !voucher.isDeleted);
}

/**
 * Pure helper: computes a single ledger's balance from opening balance + posted voucher entries.
 */
export function ledgerBalance(
  ledger: LedgerRecord,
  entries: readonly VoucherEntryRecord[],
  vouchersById: ReadonlyMap<string, VoucherRecord>,
  groupsById?: ReadonlyMap<string, GroupRecord>,
  options?: { readonly fromDateIso?: IsoDate; readonly toDateIso?: IsoDate }
): LedgerBalanceBreakdown {
  const group = groupsById?.get(ledger.groupId);
  const zeroSide = group ? normalSideForNature(group.nature) : ledger.openingBalanceSide;

  let openingSigned = toSignedPaise(ledger.openingBalancePaise, ledger.openingBalanceSide);
  let periodDrPaise = 0;
  let periodCrPaise = 0;

  for (const entry of entries) {
    if (entry.ledgerId !== ledger.id) continue;
    const voucher = vouchersById.get(entry.voucherId);
    if (!isEffectiveVoucher(voucher)) continue;

    if (options?.toDateIso && voucher.dateIso > options.toDateIso) {
      continue;
    }

    if (options?.fromDateIso && voucher.dateIso < options.fromDateIso) {
      openingSigned = addPaise(openingSigned, toSignedPaise(entry.amountPaise, entry.side));
      continue;
    }

    if (entry.side === 'Dr') {
      periodDrPaise = addPaise(periodDrPaise, entry.amountPaise);
    } else {
      periodCrPaise = addPaise(periodCrPaise, entry.amountPaise);
    }
  }

  const netDelta = periodDrPaise - periodCrPaise;
  const closingSigned = addPaise(openingSigned, netDelta);

  return {
    ledgerId: ledger.id,
    opening: fromSignedPaise(openingSigned, zeroSide),
    periodDrPaise,
    periodCrPaise,
    closing: fromSignedPaise(closingSigned, zeroSide),
  };
}

/**
 * Computes balances for all active ledgers in a single O(L + V + E) pass.
 */
export function computeAllLedgerBalances(
  ledgers: readonly LedgerRecord[],
  entries: readonly VoucherEntryRecord[],
  vouchers: readonly VoucherRecord[],
  groups: readonly GroupRecord[],
  options?: { readonly fromDateIso?: IsoDate; readonly toDateIso?: IsoDate }
): Map<string, LedgerBalanceBreakdown> {
  const vouchersById = new Map<string, VoucherRecord>();
  for (const v of vouchers) {
    vouchersById.set(v.id, v);
  }

  const groupsById = new Map<string, GroupRecord>();
  for (const g of groups) {
    groupsById.set(g.id, g);
  }

  const openingMap = new Map<string, Paise>();
  const drMap = new Map<string, Paise>();
  const crMap = new Map<string, Paise>();

  for (const l of ledgers) {
    if (l.isDeleted) continue;
    openingMap.set(l.id, toSignedPaise(l.openingBalancePaise, l.openingBalanceSide));
    drMap.set(l.id, 0);
    crMap.set(l.id, 0);
  }

  for (const entry of entries) {
    if (!openingMap.has(entry.ledgerId)) continue;
    const voucher = vouchersById.get(entry.voucherId);
    if (!isEffectiveVoucher(voucher)) continue;

    if (options?.toDateIso && voucher.dateIso > options.toDateIso) {
      continue;
    }

    if (options?.fromDateIso && voucher.dateIso < options.fromDateIso) {
      const prev = openingMap.get(entry.ledgerId) ?? 0;
      openingMap.set(entry.ledgerId, addPaise(prev, toSignedPaise(entry.amountPaise, entry.side)));
      continue;
    }

    if (entry.side === 'Dr') {
      drMap.set(entry.ledgerId, addPaise(drMap.get(entry.ledgerId) ?? 0, entry.amountPaise));
    } else {
      crMap.set(entry.ledgerId, addPaise(crMap.get(entry.ledgerId) ?? 0, entry.amountPaise));
    }
  }

  const result = new Map<string, LedgerBalanceBreakdown>();
  for (const l of ledgers) {
    if (l.isDeleted) continue;
    const group = groupsById.get(l.groupId);
    const zeroSide = group ? normalSideForNature(group.nature) : l.openingBalanceSide;
    const openingSigned = openingMap.get(l.id) ?? 0;
    const periodDrPaise = drMap.get(l.id) ?? 0;
    const periodCrPaise = crMap.get(l.id) ?? 0;
    const closingSigned = addPaise(openingSigned, periodDrPaise - periodCrPaise);

    result.set(l.id, {
      ledgerId: l.id,
      opening: fromSignedPaise(openingSigned, zeroSide),
      periodDrPaise,
      periodCrPaise,
      closing: fromSignedPaise(closingSigned, zeroSide),
    });
  }

  return result;
}

export interface VoucherWithEntriesBundle {
  readonly voucher: VoucherRecord;
  readonly entries: readonly VoucherEntryRecord[];
  readonly voucherTypeName: string;
  readonly voucherTypeCode: string;
}

/**
 * Pure Ledger Vouchers statement with opening balance, chronological entries,
 * running balance after each voucher, period totals, and closing balance.
 */
export function runningBalance(
  ledger: LedgerRecord,
  bundles: readonly VoucherWithEntriesBundle[],
  ledgersById: ReadonlyMap<string, LedgerRecord>,
  groups: readonly GroupRecord[],
  options?: { readonly fromDateIso?: IsoDate; readonly toDateIso?: IsoDate }
): LedgerVouchersStatement {
  const group = groups.find((g) => g.id === ledger.groupId);
  const zeroSide = group ? normalSideForNature(group.nature) : ledger.openingBalanceSide;

  let openingSigned = toSignedPaise(ledger.openingBalancePaise, ledger.openingBalanceSide);

  const sorted = [...bundles]
    .filter((b) => isEffectiveVoucher(b.voucher))
    .sort((a, b) => {
      if (a.voucher.dateIso !== b.voucher.dateIso) {
        return a.voucher.dateIso.localeCompare(b.voucher.dateIso);
      }
      if (a.voucher.createdAt !== b.voucher.createdAt) {
        return a.voucher.createdAt.localeCompare(b.voucher.createdAt);
      }
      return a.voucher.voucherNumber.localeCompare(b.voucher.voucherNumber);
    });

  const periodBundles: VoucherWithEntriesBundle[] = [];

  for (const bundle of sorted) {
    if (options?.toDateIso && bundle.voucher.dateIso > options.toDateIso) continue;

    if (options?.fromDateIso && bundle.voucher.dateIso < options.fromDateIso) {
      for (const entry of bundle.entries) {
        if (entry.ledgerId === ledger.id) {
          openingSigned = addPaise(openingSigned, toSignedPaise(entry.amountPaise, entry.side));
        }
      }
      continue;
    }

    periodBundles.push(bundle);
  }

  let runningSigned = openingSigned;
  let periodDrPaise = 0;
  let periodCrPaise = 0;
  const rows: RunningBalanceRow[] = [];

  for (const bundle of periodBundles) {
    let vDr = 0;
    let vCr = 0;
    for (const entry of bundle.entries) {
      if (entry.ledgerId !== ledger.id) continue;
      if (entry.side === 'Dr') vDr = addPaise(vDr, entry.amountPaise);
      else vCr = addPaise(vCr, entry.amountPaise);
    }

    if (vDr === 0 && vCr === 0) continue;

    periodDrPaise = addPaise(periodDrPaise, vDr);
    periodCrPaise = addPaise(periodCrPaise, vCr);
    runningSigned = addPaise(runningSigned, vDr - vCr);

    // Contra-party names for Particulars column
    const oppositeNames: string[] = [];
    const targetSide: BalanceSide = vDr >= vCr ? 'Cr' : 'Dr';
    for (const entry of bundle.entries) {
      if (entry.ledgerId !== ledger.id && entry.side === targetSide) {
        const name = ledgersById.get(entry.ledgerId)?.name ?? entry.ledgerId;
        if (!oppositeNames.includes(name)) oppositeNames.push(name);
      }
    }
    const particulars =
      oppositeNames.length > 0 ? oppositeNames.join(', ') : bundle.voucherTypeName;

    rows.push({
      voucher: bundle.voucher,
      voucherTypeName: bundle.voucherTypeName,
      voucherTypeCode: bundle.voucherTypeCode,
      particulars,
      drPaise: vDr,
      crPaise: vCr,
      runningBalance: fromSignedPaise(runningSigned, zeroSide),
    });
  }

  return {
    ledger,
    opening: fromSignedPaise(openingSigned, zeroSide),
    rows,
    periodDrPaise,
    periodCrPaise,
    closing: fromSignedPaise(runningSigned, zeroSide),
  };
}

export function isCashGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(groupId, [DEFAULT_GROUP_IDS.CASH_IN_HAND], groups);
}

export function isBankGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(
    groupId,
    [DEFAULT_GROUP_IDS.BANK_ACCOUNTS, DEFAULT_GROUP_IDS.BANK_OD_AC],
    groups
  );
}

export function isCashOrBankGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isCashGroup(groupId, groups) || isBankGroup(groupId, groups);
}

export function isPartyGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(
    groupId,
    [DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, DEFAULT_GROUP_IDS.SUNDRY_CREDITORS],
    groups
  );
}
