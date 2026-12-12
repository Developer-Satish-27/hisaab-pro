import { diffDaysIso, type IsoDate } from '../core/dates';
import { addPaise, type Paise } from '../core/money';
import { fromSignedPaise, ledgerBalance, toSignedPaise, type SignedBalance } from './balances';
import type {
  BalanceSide,
  GroupRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from './types';

export interface BrsEntryRow {
  readonly entryId: string;
  readonly voucherId: string;
  readonly voucherDateIso: IsoDate;
  readonly voucherNumber: string;
  readonly voucherTypeName: string;
  readonly referenceNo?: string;
  readonly particulars: string;
  readonly narration: string;
  readonly side: BalanceSide;
  readonly amountPaise: Paise;
  readonly bankDateIso?: IsoDate;
  readonly isReconciledAsOf: boolean;
}

export interface BankReconciliationReport {
  readonly ledger: LedgerRecord;
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly entries: readonly BrsEntryRow[];
  readonly unreconciledEntries: readonly BrsEntryRow[];
  readonly bookBalance: SignedBalance;
  readonly bankBalance: SignedBalance;
  readonly unreconciledDrPaise: Paise;
  readonly unreconciledCrPaise: Paise;
  /** Signed book - bank = unreconciledDrPaise - unreconciledCrPaise. */
  readonly differenceSignedPaise: Paise;
  readonly isDifferenceExplained: boolean;
}

export interface BankStatementLine {
  readonly id: string;
  readonly dateIso: IsoDate;
  readonly description: string;
  readonly referenceNo?: string;
  readonly amountPaise: Paise;
  /** Side in Company Books (Dr = deposit received by bank, Cr = withdrawal/payment). */
  readonly bookSide: BalanceSide;
}

export interface BankMatchSuggestion {
  readonly statementLineId: string;
  readonly entryId: string;
  readonly voucherNumber: string;
  readonly voucherDateIso: IsoDate;
  readonly bankDateIso: IsoDate;
  readonly amountPaise: Paise;
  readonly side: BalanceSide;
  readonly dayDiff: number;
  readonly score: number;
}

export function buildBankReconciliationReport(params: {
  readonly ledger: LedgerRecord;
  readonly groups: readonly GroupRecord[];
  readonly ledgersById: ReadonlyMap<string, LedgerRecord>;
  readonly voucherTypes: readonly VoucherTypeRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly entries: readonly VoucherEntryRecord[];
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
}): BankReconciliationReport {
  const { ledger, groups, ledgersById, voucherTypes, vouchers, entries, fromDateIso, toDateIso } =
    params;

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const vTypesById = new Map(voucherTypes.map((t) => [t.id, t]));
  const vouchersById = new Map(vouchers.map((v) => [v.id, v]));

  const entriesByVoucher = new Map<string, VoucherEntryRecord[]>();
  for (const e of entries) {
    const list = entriesByVoucher.get(e.voucherId) ?? [];
    list.push(e);
    entriesByVoucher.set(e.voucherId, list);
  }

  const bookBalBreakdown = ledgerBalance(ledger, entries, vouchersById, groupsById, {
    toDateIso,
  });

  // Opening balance is assumed to match bank opening on booksBeginIso
  let bankSigned = toSignedPaise(ledger.openingBalancePaise, ledger.openingBalanceSide);
  let unreconciledDrPaise = 0;
  let unreconciledCrPaise = 0;

  const periodRows: BrsEntryRow[] = [];
  const unreconciledAll: BrsEntryRow[] = [];

  for (const entry of entries) {
    if (entry.ledgerId !== ledger.id) continue;
    const voucher = vouchersById.get(entry.voucherId);
    if (!voucher || voucher.isDeleted || voucher.status !== 'posted') continue;
    if (voucher.dateIso > toDateIso) continue;

    const reconciledAsOf = Boolean(entry.bankDateIso && entry.bankDateIso <= toDateIso);
    if (reconciledAsOf) {
      bankSigned = addPaise(bankSigned, toSignedPaise(entry.amountPaise, entry.side));
    } else if (entry.side === 'Dr') {
      unreconciledDrPaise = addPaise(unreconciledDrPaise, entry.amountPaise);
    } else {
      unreconciledCrPaise = addPaise(unreconciledCrPaise, entry.amountPaise);
    }

    const vEntries = entriesByVoucher.get(voucher.id) ?? [];
    const oppNames = vEntries
      .filter((other) => other.ledgerId !== ledger.id)
      .map((other) => ledgersById.get(other.ledgerId)?.name ?? '')
      .filter(Boolean);

    const row: BrsEntryRow = {
      entryId: entry.id,
      voucherId: voucher.id,
      voucherDateIso: voucher.dateIso,
      voucherNumber: voucher.voucherNumber,
      voucherTypeName: vTypesById.get(voucher.voucherTypeId)?.name ?? '',
      referenceNo: voucher.referenceNo,
      particulars: oppNames.join(', ') || ledger.name,
      narration: voucher.narration,
      side: entry.side,
      amountPaise: entry.amountPaise,
      bankDateIso: entry.bankDateIso,
      isReconciledAsOf: reconciledAsOf,
    };

    if (!reconciledAsOf) {
      unreconciledAll.push(row);
    }
    if (voucher.dateIso >= fromDateIso && voucher.dateIso <= toDateIso) {
      periodRows.push(row);
    }
  }

  periodRows.sort((a, b) => a.voucherDateIso.localeCompare(b.voucherDateIso));
  unreconciledAll.sort((a, b) => a.voucherDateIso.localeCompare(b.voucherDateIso));

  const bankBalance = fromSignedPaise(bankSigned, 'Dr');
  const differenceSignedPaise = bookBalBreakdown.closing.signedPaise - bankSigned;
  const explainedDiff = unreconciledDrPaise - unreconciledCrPaise;

  return {
    ledger,
    fromDateIso,
    toDateIso,
    entries: periodRows,
    unreconciledEntries: unreconciledAll,
    bookBalance: bookBalBreakdown.closing,
    bankBalance,
    unreconciledDrPaise,
    unreconciledCrPaise,
    differenceSignedPaise,
    isDifferenceExplained: differenceSignedPaise === explainedDiff,
  };
}

/**
 * Pure auto-match engine (ready for Phase 5 Excel bank statement import).
 * Matches unreconciled book entries against statement lines by exact amount, side, and ±date window.
 */
export function suggestBankMatches(params: {
  readonly unreconciledEntries: readonly BrsEntryRow[];
  readonly statementLines: readonly BankStatementLine[];
  readonly dateWindowDays?: number;
}): BankMatchSuggestion[] {
  const { unreconciledEntries, statementLines, dateWindowDays = 5 } = params;
  const maxDays = Math.max(0, Math.floor(dateWindowDays));

  const candidates: BankMatchSuggestion[] = [];

  for (const line of statementLines) {
    for (const entry of unreconciledEntries) {
      if (entry.side !== line.bookSide) continue;
      if (entry.amountPaise !== line.amountPaise) continue;
      const dayDiff = Math.abs(diffDaysIso(entry.voucherDateIso, line.dateIso));
      if (dayDiff > maxDays) continue;

      let score = 100 - dayDiff * 10;
      const refA = entry.referenceNo?.trim().toLowerCase();
      const refB = line.referenceNo?.trim().toLowerCase();
      if (refA && refB && (refA === refB || line.description.toLowerCase().includes(refA))) {
        score += 50;
      }

      candidates.push({
        statementLineId: line.id,
        entryId: entry.entryId,
        voucherNumber: entry.voucherNumber,
        voucherDateIso: entry.voucherDateIso,
        bankDateIso: line.dateIso,
        amountPaise: entry.amountPaise,
        side: entry.side,
        dayDiff,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.dayDiff - b.dayDiff);

  const usedEntries = new Set<string>();
  const usedLines = new Set<string>();
  const selected: BankMatchSuggestion[] = [];

  for (const c of candidates) {
    if (usedEntries.has(c.entryId) || usedLines.has(c.statementLineId)) continue;
    usedEntries.add(c.entryId);
    usedLines.add(c.statementLineId);
    selected.push(c);
  }

  return selected;
}
