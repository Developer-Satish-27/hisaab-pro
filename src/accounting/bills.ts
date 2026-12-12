import { addDaysIso, diffDaysIso, type IsoDate } from '../core/dates';
import { addPaise, assertPaise, type Paise } from '../core/money';
import { ValidationError } from '../core/errors';
import { fromSignedPaise, ledgerBalance, toSignedPaise, type SignedBalance } from './balances';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import { isGroupInSubtree } from './groups';
import {
  normalSideForNature,
  type BalanceSide,
  type BillRefRecord,
  type BillRefType,
  type GroupRecord,
  type LedgerRecord,
  type VoucherEntryRecord,
  type VoucherRecord,
} from './types';

export const DEFAULT_AGEING_BOUNDARIES: readonly number[] = [30, 60, 90];

export interface AgeingBucketDefinition {
  readonly index: number;
  readonly label: string;
  readonly minDays: number;
  readonly maxDays: number | null;
}

export interface OutstandingBillItem {
  readonly ledgerId: string;
  readonly ledgerName: string;
  readonly refName: string;
  readonly type: BillRefType;
  readonly billDateIso: IsoDate;
  readonly dueDateIso: IsoDate;
  readonly originalPaise: Paise;
  readonly originalSide: BalanceSide;
  readonly pendingPaise: Paise;
  readonly pendingSide: BalanceSide;
  /** Signed pending amount in paise: Dr positive (+), Cr negative (-). */
  readonly pendingSignedPaise: Paise;
  readonly ageDays: number;
  readonly overdueDays: number;
  readonly isOverdue: boolean;
  readonly bucketIndex: number;
}

export interface PartyOutstandingRow {
  readonly ledger: LedgerRecord;
  readonly ledgerBalance: SignedBalance;
  readonly netOutstanding: SignedBalance;
  readonly overduePaise: Paise;
  readonly overdueSide: BalanceSide;
  readonly bucketSignedPaise: readonly Paise[];
  readonly bills: readonly OutstandingBillItem[];
}

export interface ReceivablesPayablesReport {
  readonly kind: 'receivables' | 'payables';
  readonly asOfDateIso: IsoDate;
  readonly buckets: readonly AgeingBucketDefinition[];
  readonly parties: readonly PartyOutstandingRow[];
  readonly allBills: readonly OutstandingBillItem[];
  readonly overdueBills: readonly OutstandingBillItem[];
  readonly bucketTotalsSignedPaise: readonly Paise[];
  readonly grandTotal: SignedBalance;
  readonly totalLedgerBalance: SignedBalance;
  readonly matchesLedgerTotal: boolean;
}

/**
 * Validates and normalizes custom ageing day boundaries (e.g. [30, 60, 90]).
 */
export function normalizeAgeingBoundaries(input: readonly number[]): number[] {
  if (input.length === 0) {
    throw new ValidationError('Ageing boundaries cannot be empty');
  }
  const cleaned = input.map((n) => {
    if (!Number.isSafeInteger(n) || n <= 0) {
      throw new ValidationError('Each ageing boundary must be a positive integer day count');
    }
    return n;
  });
  const sorted = [...new Set(cleaned)].sort((a, b) => a - b);
  if (sorted.length !== cleaned.length) {
    throw new ValidationError('Ageing boundaries must be unique and strictly increasing');
  }
  return sorted;
}

export function buildAgeingBucketDefinitions(
  boundaries: readonly number[] = DEFAULT_AGEING_BOUNDARIES
): AgeingBucketDefinition[] {
  const safe = normalizeAgeingBoundaries(boundaries);
  const defs: AgeingBucketDefinition[] = [];
  let prevMax = -1;
  safe.forEach((maxDays, index) => {
    const minDays = index === 0 ? 0 : prevMax + 1;
    defs.push({
      index,
      label: `${String(minDays)}-${String(maxDays)}`,
      minDays,
      maxDays,
    });
    prevMax = maxDays;
  });
  defs.push({
    index: safe.length,
    label: `${String(prevMax)}+`,
    minDays: prevMax + 1,
    maxDays: null,
  });
  return defs;
}

export function classifyAgeBucketIndex(
  ageDays: number,
  boundaries: readonly number[] = DEFAULT_AGEING_BOUNDARIES
): number {
  const safeAge = Math.max(0, Math.floor(ageDays));
  for (let i = 0; i < boundaries.length; i++) {
    const limit = boundaries[i];
    if (limit !== undefined && safeAge <= limit) {
      return i;
    }
  }
  return boundaries.length;
}

/**
 * Computes bill due date = billDateIso + creditPeriodDays.
 */
export function computeDueDateIso(billDateIso: IsoDate, creditPeriodDays = 0): IsoDate {
  const safeDays =
    Number.isSafeInteger(creditPeriodDays) && creditPeriodDays > 0 ? creditPeriodDays : 0;
  return addDaysIso(billDateIso, safeDays);
}

interface BillAccumulator {
  refName: string;
  type: BillRefType;
  billDateIso: IsoDate;
  dueDateIso: IsoDate;
  originalSignedPaise: Paise;
  pendingSignedPaise: Paise;
}

export interface ComputePartyBillsParams {
  readonly ledger: LedgerRecord;
  readonly normalSide: BalanceSide;
  readonly vouchersById: ReadonlyMap<string, VoucherRecord>;
  readonly entries: readonly VoucherEntryRecord[];
  readonly billRefs: readonly BillRefRecord[];
  readonly asOfDateIso: IsoDate;
  readonly booksBeginIso: IsoDate;
  readonly boundaries?: readonly number[];
  readonly groupsById?: ReadonlyMap<string, GroupRecord>;
}

/**
 * Builds open/pending bills for one party ledger as of `asOfDateIso`.
 * Guarantees sum of returned pending items matches the ledger closing balance.
 */
export function computePartyBills(params: ComputePartyBillsParams): {
  ledgerBalance: SignedBalance;
  bills: OutstandingBillItem[];
} {
  const {
    ledger,
    normalSide,
    vouchersById,
    entries,
    billRefs,
    asOfDateIso,
    booksBeginIso,
    boundaries = DEFAULT_AGEING_BOUNDARIES,
    groupsById,
  } = params;

  const balanceBreakdown = ledgerBalance(ledger, entries, vouchersById, groupsById, {
    toDateIso: asOfDateIso,
  });
  const ledgerBookSigned = balanceBreakdown.closing.signedPaise;

  const relevantRefs: { ref: BillRefRecord; voucher: VoucherRecord }[] = [];
  for (const ref of billRefs) {
    if (ref.ledgerId !== ledger.id) continue;
    const voucher = vouchersById.get(ref.voucherId);
    if (!voucher || voucher.isDeleted || voucher.status !== 'posted') continue;
    if (voucher.dateIso > asOfDateIso) continue;
    relevantRefs.push({ ref, voucher });
  }
  relevantRefs.sort((a, b) => a.voucher.dateIso.localeCompare(b.voucher.dateIso));

  const namedBills = new Map<string, BillAccumulator>();
  const onAccountItems: BillAccumulator[] = [];
  const pendingAgstRefs: { ref: BillRefRecord; voucher: VoucherRecord }[] = [];
  const creditDays = ledger.party?.creditPeriodDays ?? 0;

  for (const { ref, voucher } of relevantRefs) {
    const signedAmt = toSignedPaise(assertPaise(ref.amountPaise, 'amountPaise'), ref.side);
    const key = ref.refName.trim();

    if (ref.type === 'New Ref' || ref.type === 'Advance') {
      const existing = namedBills.get(key);
      if (existing) {
        existing.originalSignedPaise = addPaise(existing.originalSignedPaise, signedAmt);
        existing.pendingSignedPaise = addPaise(existing.pendingSignedPaise, signedAmt);
        if (voucher.dateIso < existing.billDateIso) {
          existing.billDateIso = voucher.dateIso;
        }
        if (ref.dueDateIso && ref.dueDateIso > existing.dueDateIso) {
          existing.dueDateIso = ref.dueDateIso;
        }
      } else {
        namedBills.set(key, {
          refName: key,
          type: ref.type,
          billDateIso: voucher.dateIso,
          dueDateIso: ref.dueDateIso ?? computeDueDateIso(voucher.dateIso, creditDays),
          originalSignedPaise: signedAmt,
          pendingSignedPaise: signedAmt,
        });
      }
    } else if (ref.type === 'Agst Ref') {
      pendingAgstRefs.push({ ref, voucher });
    } else {
      onAccountItems.push({
        refName: ref.refName.trim() || 'On Account',
        type: 'On Account',
        billDateIso: voucher.dateIso,
        dueDateIso: computeDueDateIso(voucher.dateIso, creditDays),
        originalSignedPaise: signedAmt,
        pendingSignedPaise: signedAmt,
      });
    }
  }

  for (const { ref } of pendingAgstRefs) {
    const key = ref.refName.trim();
    const target = namedBills.get(key);
    const signedAmt = toSignedPaise(assertPaise(ref.amountPaise, 'amountPaise'), ref.side);
    if (target) {
      target.pendingSignedPaise = addPaise(target.pendingSignedPaise, signedAmt);
    }
    // Note: if an Agst Ref points to an opening balance invoice not created via New Ref,
    // ledgerBookSigned already includes both opening and the settlement entry, so `unallocatedDiff`
    // below automatically reflects the reduced opening balance.
  }

  const accumulators: BillAccumulator[] = [];
  let trackedSum = 0;

  for (const bill of namedBills.values()) {
    trackedSum = addPaise(trackedSum, bill.pendingSignedPaise);
    if (bill.pendingSignedPaise !== 0) {
      accumulators.push(bill);
    }
  }
  for (const item of onAccountItems) {
    trackedSum = addPaise(trackedSum, item.pendingSignedPaise);
    if (item.pendingSignedPaise !== 0) {
      accumulators.push(item);
    }
  }

  const unallocatedDiff = ledgerBookSigned - trackedSum;
  if (unallocatedDiff !== 0) {
    const fallbackDate = booksBeginIso <= asOfDateIso ? booksBeginIso : asOfDateIso;
    accumulators.push({
      refName: 'Opening / Unallocated',
      type: 'On Account',
      billDateIso: fallbackDate,
      dueDateIso: computeDueDateIso(fallbackDate, creditDays),
      originalSignedPaise: unallocatedDiff,
      pendingSignedPaise: unallocatedDiff,
    });
  }

  const bills: OutstandingBillItem[] = accumulators
    .map((acc) => {
      const origBal = fromSignedPaise(acc.originalSignedPaise, normalSide);
      const pendBal = fromSignedPaise(acc.pendingSignedPaise, normalSide);
      const ageDays = Math.max(0, diffDaysIso(acc.billDateIso, asOfDateIso));
      const rawOverdue = diffDaysIso(acc.dueDateIso, asOfDateIso);
      // Only positive exposure in the party's normal receivable/payable direction can be "overdue"
      const isNaturalBalance =
        (normalSide === 'Dr' && acc.pendingSignedPaise > 0) ||
        (normalSide === 'Cr' && acc.pendingSignedPaise < 0);
      const isOverdue = isNaturalBalance && rawOverdue > 0;
      const overdueDays = isOverdue ? rawOverdue : 0;
      const bucketIndex = classifyAgeBucketIndex(ageDays, boundaries);

      return {
        ledgerId: ledger.id,
        ledgerName: ledger.name,
        refName: acc.refName,
        type: acc.type,
        billDateIso: acc.billDateIso,
        dueDateIso: acc.dueDateIso,
        originalPaise: origBal.amountPaise,
        originalSide: origBal.side,
        pendingPaise: pendBal.amountPaise,
        pendingSide: pendBal.side,
        pendingSignedPaise: acc.pendingSignedPaise,
        ageDays,
        overdueDays,
        isOverdue,
        bucketIndex,
      };
    })
    .sort((a, b) => a.billDateIso.localeCompare(b.billDateIso));

  return {
    ledgerBalance: balanceBreakdown.closing,
    bills,
  };
}

/**
 * Lists open (non-zero pending) bills for dropdown pickers when allocating `Agst Ref`.
 */
export function listOpenBillsForLedger(params: {
  readonly ledger: LedgerRecord;
  readonly vouchers: readonly VoucherRecord[];
  readonly entries: readonly VoucherEntryRecord[];
  readonly billRefs: readonly BillRefRecord[];
  readonly asOfDateIso: IsoDate;
  readonly booksBeginIso: IsoDate;
  readonly groups?: readonly GroupRecord[];
}): OutstandingBillItem[] {
  const vouchersById = new Map(params.vouchers.map((v) => [v.id, v]));
  const groupsById = params.groups ? new Map(params.groups.map((g) => [g.id, g])) : undefined;
  const grp = groupsById?.get(params.ledger.groupId);
  const normalSide = grp ? normalSideForNature(grp.nature) : params.ledger.openingBalanceSide;
  const { bills } = computePartyBills({
    ledger: params.ledger,
    normalSide,
    vouchersById,
    entries: params.entries,
    billRefs: params.billRefs,
    asOfDateIso: params.asOfDateIso,
    booksBeginIso: params.booksBeginIso,
    groupsById,
  });
  return bills.filter((b) => b.type !== 'On Account' || b.refName === 'Opening / Unallocated');
}

export interface BuildReceivablesPayablesParams {
  readonly kind: 'receivables' | 'payables';
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly entries: readonly VoucherEntryRecord[];
  readonly billRefs: readonly BillRefRecord[];
  readonly asOfDateIso: IsoDate;
  readonly booksBeginIso: IsoDate;
  readonly bucketBoundaries?: readonly number[];
}

/**
 * Builds Receivables (Sundry Debtors) or Payables (Sundry Creditors) with party-wise & bill-wise
 * ageing buckets and exact Debtors/Creditors ledger balance reconciliation check.
 */
export function buildReceivablesPayablesReport(
  params: BuildReceivablesPayablesParams
): ReceivablesPayablesReport {
  const {
    kind,
    groups,
    ledgers,
    vouchers,
    entries,
    billRefs,
    asOfDateIso,
    booksBeginIso,
    bucketBoundaries = DEFAULT_AGEING_BOUNDARIES,
  } = params;

  const safeBoundaries = normalizeAgeingBoundaries(bucketBoundaries);
  const buckets = buildAgeingBucketDefinitions(safeBoundaries);
  const targetGroupId =
    kind === 'receivables' ? DEFAULT_GROUP_IDS.SUNDRY_DEBTORS : DEFAULT_GROUP_IDS.SUNDRY_CREDITORS;
  const normalSide: BalanceSide = kind === 'receivables' ? 'Dr' : 'Cr';

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const vouchersById = new Map(vouchers.map((v) => [v.id, v]));

  const partyLedgers = ledgers
    .filter((l) => !l.isDeleted && isGroupInSubtree(l.groupId, [targetGroupId], groups))
    .sort((a, b) => a.name.localeCompare(b.name));

  const parties: PartyOutstandingRow[] = [];
  const allBills: OutstandingBillItem[] = [];
  const bucketTotalsSigned = new Array<number>(buckets.length).fill(0);
  let grandTotalSigned = 0;
  let totalLedgerSigned = 0;

  for (const ledger of partyLedgers) {
    const { ledgerBalance: bal, bills } = computePartyBills({
      ledger,
      normalSide,
      vouchersById,
      entries,
      billRefs,
      asOfDateIso,
      booksBeginIso,
      boundaries: safeBoundaries,
      groupsById,
    });

    totalLedgerSigned = addPaise(totalLedgerSigned, bal.signedPaise);

    if (bal.signedPaise === 0 && bills.length === 0) {
      continue;
    }

    const partyBuckets = new Array<number>(buckets.length).fill(0);
    let overdueSigned = 0;
    let netPartySigned = 0;

    for (const bill of bills) {
      partyBuckets[bill.bucketIndex] = addPaise(
        partyBuckets[bill.bucketIndex] ?? 0,
        bill.pendingSignedPaise
      );
      bucketTotalsSigned[bill.bucketIndex] = addPaise(
        bucketTotalsSigned[bill.bucketIndex] ?? 0,
        bill.pendingSignedPaise
      );
      netPartySigned = addPaise(netPartySigned, bill.pendingSignedPaise);
      if (bill.isOverdue) {
        overdueSigned = addPaise(overdueSigned, bill.pendingSignedPaise);
      }
      allBills.push(bill);
    }

    grandTotalSigned = addPaise(grandTotalSigned, netPartySigned);
    const overdueBal = fromSignedPaise(overdueSigned, normalSide);

    parties.push({
      ledger,
      ledgerBalance: bal,
      netOutstanding: fromSignedPaise(netPartySigned, normalSide),
      overduePaise: overdueBal.amountPaise,
      overdueSide: overdueBal.side,
      bucketSignedPaise: partyBuckets,
      bills,
    });
  }

  const overdueBills = allBills
    .filter((b) => b.isOverdue)
    .sort((a, b) => b.overdueDays - a.overdueDays);

  return {
    kind,
    asOfDateIso,
    buckets,
    parties,
    allBills,
    overdueBills,
    bucketTotalsSignedPaise: bucketTotalsSigned,
    grandTotal: fromSignedPaise(grandTotalSigned, normalSide),
    totalLedgerBalance: fromSignedPaise(totalLedgerSigned, normalSide),
    matchesLedgerTotal: grandTotalSigned === totalLedgerSigned,
  };
}
