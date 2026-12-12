import { compareIsoDates, isDateInRange, isValidIsoDate, type IsoDate } from '../core/dates';
import { addPaise, assertPaise, type Paise } from '../core/money';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import {
  isCashGroup,
  isCashOrBankGroup,
  isPartyGroup,
  toSignedPaise,
  type LedgerBalanceBreakdown,
} from './balances';
import { isGroupInSubtree } from './groups';
import type {
  BalanceSide,
  BillRefType,
  CompanyRecord,
  FinancialYearRecord,
  GodownRecord,
  GroupRecord,
  GstRegistrationType,
  LedgerRecord,
  PartyGstRegistrationType,
  StockDirection,
  StockItemRecord,
  VoucherTypeCode,
} from './types';

export interface VoucherGstLineDraft {
  readonly supplyDirection: 'output' | 'input';
  readonly supplyType: 'intra' | 'inter';
  readonly partyLedgerId?: string;
  readonly partyGstin?: string;
  readonly partyRegistrationType: PartyGstRegistrationType;
  readonly placeOfSupply: string;
  readonly isReverseCharge: boolean;
  readonly hsnCode?: string;
  readonly taxablePaise: Paise;
  readonly gstRateBps: number;
  readonly cessRateBps: number;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
  readonly roundOffPaise: Paise;
}

export interface VoucherTdsDraft {
  readonly tdsNatureId: string;
  readonly section: string;
  readonly partyLedgerId: string;
  readonly expenseOrSourceLedgerId?: string;
  readonly grossAmountPaise: Paise;
  readonly tdsRateBps: number;
  readonly tdsAmountPaise: Paise;
  readonly withoutPan: boolean;
}

export interface StockLineDraft {
  readonly stockItemId: string;
  readonly godownId: string;
  readonly direction: StockDirection;
  readonly enteredQtyMilli: number;
  readonly enteredUnitId: string;
  readonly baseQtyMilli: number;
  readonly ratePaise: Paise;
  readonly discountBps: number;
  readonly amountPaise: Paise;
}

export interface BillAllocationDraft {
  readonly ledgerId: string;
  readonly side: BalanceSide;
  readonly type: BillRefType;
  readonly refName: string;
  readonly amountPaise: Paise;
  readonly dueDateIso?: IsoDate;
}

export interface VoucherEntryDraft {
  readonly ledgerId: string;
  readonly amountPaise: Paise;
  readonly side: BalanceSide;
  readonly bankDateIso?: IsoDate;
}

export interface VoucherDraft {
  readonly voucherTypeCode: VoucherTypeCode;
  readonly dateIso: IsoDate;
  readonly voucherNumber?: string;
  readonly referenceNo?: string;
  readonly narration: string;
  readonly entries: readonly VoucherEntryDraft[];
  readonly billAllocations?: readonly BillAllocationDraft[];
  readonly stockLines?: readonly StockLineDraft[];
  readonly placeOfSupply?: string;
  readonly isReverseCharge?: boolean;
  readonly companyGstTypeSnapshot?: GstRegistrationType;
  readonly gstLines?: readonly VoucherGstLineDraft[];
  readonly tdsEntry?: VoucherTdsDraft;
}

export type VoucherIssueCode =
  | 'INVALID_DATE'
  | 'INVALID_BANK_DATE'
  | 'DATE_OUT_OF_FY'
  | 'DATE_BEFORE_BOOKS'
  | 'DATE_LOCKED'
  | 'UNSUPPORTED_VOUCHER_TYPE'
  | 'MIN_ENTRIES'
  | 'MISSING_DR_OR_CR'
  | 'INVALID_AMOUNT'
  | 'LEDGER_NOT_FOUND'
  | 'UNBALANCED_VOUCHER'
  | 'CONTRA_REQUIRES_CASH_BANK'
  | 'PAYMENT_CR_MUST_BE_CASH_BANK'
  | 'PAYMENT_DR_CANNOT_BE_CASH_BANK'
  | 'RECEIPT_DR_MUST_BE_CASH_BANK'
  | 'RECEIPT_CR_CANNOT_BE_CASH_BANK'
  | 'JOURNAL_NO_CASH_BANK'
  | 'SALES_DR_MUST_BE_PARTY_OR_CASH'
  | 'SALES_CR_MUST_BE_SALES'
  | 'PURCHASE_DR_MUST_BE_PURCHASE'
  | 'PURCHASE_CR_MUST_BE_PARTY'
  | 'CREDIT_NOTE_DR_MUST_BE_SALES'
  | 'CREDIT_NOTE_CR_MUST_BE_PARTY'
  | 'DEBIT_NOTE_DR_MUST_BE_PARTY'
  | 'DEBIT_NOTE_CR_MUST_BE_PURCHASE'
  | 'STOCK_JOURNAL_REQUIRES_LINES'
  | 'STOCK_ITEM_NOT_FOUND'
  | 'GODOWN_NOT_FOUND'
  | 'INVALID_STOCK_QTY'
  | 'BILL_REF_REQUIRED'
  | 'BILL_INVALID_AMOUNT'
  | 'BILL_ALLOCATION_MISMATCH'
  | 'WARN_NEGATIVE_CASH'
  | 'WARN_NEGATIVE_STOCK'
  | 'WARN_DEBTOR_CREDITOR_REVERSED';

export interface VoucherIssue {
  readonly code: VoucherIssueCode;
  readonly ledgerId?: string;
  readonly ledgerName?: string;
  readonly entryIndex?: number;
}

export interface VoucherTypeConfig {
  readonly code: VoucherTypeCode;
  readonly enabledInPhase: boolean;
  readonly requiresAccountingEntries?: boolean;
  readonly defaultDrSideLabelKey: string;
  readonly defaultCrSideLabelKey: string;
  readonly validateTypeRules: (
    entries: readonly VoucherEntryDraft[],
    ledgersById: ReadonlyMap<string, LedgerRecord>,
    groups: readonly GroupRecord[]
  ) => VoucherIssue[];
}

function isTradeAccount(
  kind: 'sales' | 'purchase',
  groupId: string,
  groups: readonly GroupRecord[]
): boolean {
  const targets =
    kind === 'sales'
      ? [
          DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
          DEFAULT_GROUP_IDS.DIRECT_INCOMES,
          DEFAULT_GROUP_IDS.INDIRECT_INCOMES,
        ]
      : [
          DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
          DEFAULT_GROUP_IDS.DIRECT_EXPENSES,
          DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        ];
  return isGroupInSubtree(groupId, targets, groups);
}

interface InvoiceRuleSpec {
  readonly partySide: BalanceSide;
  readonly accountKind: 'sales' | 'purchase';
  readonly invalidPartyCode: VoucherIssueCode;
  readonly invalidAccountCode: VoucherIssueCode;
}

function isTaxOrRoundOffLedger(ledger: LedgerRecord, groups: readonly GroupRecord[]): boolean {
  if (ledger.taxLedgerRole) return true;
  if (ledger.nameKey === 'round-off' || ledger.nameKey === 'round off') return true;
  return isGroupInSubtree(ledger.groupId, [DEFAULT_GROUP_IDS.DUTIES_TAXES], groups);
}

/**
 * Shared validator for accounting invoice & return note vouchers:
 * Sales, Purchase, Credit Note (sales return), and Debit Note (purchase return).
 */
function validateInvoiceVoucherRules(
  entries: readonly VoucherEntryDraft[],
  ledgersById: ReadonlyMap<string, LedgerRecord>,
  groups: readonly GroupRecord[],
  spec: InvoiceRuleSpec
): VoucherIssue[] {
  const issues: VoucherIssue[] = [];
  let hasValidParty = false;
  let hasValidAccount = false;

  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (!entry) continue;
    const ledger = ledgersById.get(entry.ledgerId);
    if (!ledger) continue;

    if (isTaxOrRoundOffLedger(ledger, groups)) {
      continue;
    }

    const cashOrBank = isCashOrBankGroup(ledger.groupId, groups);
    const party = isPartyGroup(ledger.groupId, groups);
    const matchesPrimary = isTradeAccount(spec.accountKind, ledger.groupId, groups);
    const oppositeTrade = isTradeAccount(
      spec.accountKind === 'sales' ? 'purchase' : 'sales',
      ledger.groupId,
      groups
    );

    if (entry.side === spec.partySide) {
      if (matchesPrimary || oppositeTrade) {
        issues.push({
          code: spec.invalidPartyCode,
          ledgerId: ledger.id,
          ledgerName: ledger.name,
          entryIndex: index,
        });
      } else if (party || cashOrBank) {
        hasValidParty = true;
      }
    } else if (cashOrBank || party || oppositeTrade) {
      issues.push({
        code: spec.invalidAccountCode,
        ledgerId: ledger.id,
        ledgerName: ledger.name,
        entryIndex: index,
      });
    } else if (matchesPrimary) {
      hasValidAccount = true;
    }
  }

  if (!hasValidParty && !issues.some((i) => i.code === spec.invalidPartyCode)) {
    issues.push({ code: spec.invalidPartyCode });
  }
  if (!hasValidAccount && !issues.some((i) => i.code === spec.invalidAccountCode)) {
    issues.push({ code: spec.invalidAccountCode });
  }

  return issues;
}

/**
 * Config-driven voucher rules registry.
 * Phase 4 enables Sales, Purchase, Credit Note, and Debit Note using shared invoice rules.
 */
export const VOUCHER_TYPE_CONFIGS: Readonly<Record<VoucherTypeCode, VoucherTypeConfig>> = {
  CONTRA: {
    code: 'CONTRA',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) => {
      const issues: VoucherIssue[] = [];
      entries.forEach((entry, index) => {
        const ledger = ledgersById.get(entry.ledgerId);
        if (ledger && !isCashOrBankGroup(ledger.groupId, groups)) {
          issues.push({
            code: 'CONTRA_REQUIRES_CASH_BANK',
            ledgerId: ledger.id,
            ledgerName: ledger.name,
            entryIndex: index,
          });
        }
      });
      return issues;
    },
  },
  PAYMENT: {
    code: 'PAYMENT',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) => {
      const issues: VoucherIssue[] = [];
      let hasCashOrBankCr = false;
      entries.forEach((entry) => {
        const ledger = ledgersById.get(entry.ledgerId);
        if (entry.side === 'Cr' && ledger && isCashOrBankGroup(ledger.groupId, groups)) {
          hasCashOrBankCr = true;
        }
      });
      entries.forEach((entry, index) => {
        const ledger = ledgersById.get(entry.ledgerId);
        if (!ledger) return;
        const cashOrBank = isCashOrBankGroup(ledger.groupId, groups);
        const isTaxPayable = isGroupInSubtree(
          ledger.groupId,
          [DEFAULT_GROUP_IDS.DUTIES_TAXES],
          groups
        );
        if (entry.side === 'Cr' && !cashOrBank) {
          if (!(isTaxPayable && hasCashOrBankCr)) {
            issues.push({
              code: 'PAYMENT_CR_MUST_BE_CASH_BANK',
              ledgerId: ledger.id,
              ledgerName: ledger.name,
              entryIndex: index,
            });
          }
        } else if (entry.side === 'Dr' && cashOrBank) {
          issues.push({
            code: 'PAYMENT_DR_CANNOT_BE_CASH_BANK',
            ledgerId: ledger.id,
            ledgerName: ledger.name,
            entryIndex: index,
          });
        }
      });
      return issues;
    },
  },
  RECEIPT: {
    code: 'RECEIPT',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) => {
      const issues: VoucherIssue[] = [];
      entries.forEach((entry, index) => {
        const ledger = ledgersById.get(entry.ledgerId);
        if (!ledger) return;
        const cashOrBank = isCashOrBankGroup(ledger.groupId, groups);
        if (entry.side === 'Dr' && !cashOrBank) {
          issues.push({
            code: 'RECEIPT_DR_MUST_BE_CASH_BANK',
            ledgerId: ledger.id,
            ledgerName: ledger.name,
            entryIndex: index,
          });
        } else if (entry.side === 'Cr' && cashOrBank) {
          issues.push({
            code: 'RECEIPT_CR_CANNOT_BE_CASH_BANK',
            ledgerId: ledger.id,
            ledgerName: ledger.name,
            entryIndex: index,
          });
        }
      });
      return issues;
    },
  },
  JOURNAL: {
    code: 'JOURNAL',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) => {
      const issues: VoucherIssue[] = [];
      entries.forEach((entry, index) => {
        const ledger = ledgersById.get(entry.ledgerId);
        if (ledger && isCashOrBankGroup(ledger.groupId, groups)) {
          issues.push({
            code: 'JOURNAL_NO_CASH_BANK',
            ledgerId: ledger.id,
            ledgerName: ledger.name,
            entryIndex: index,
          });
        }
      });
      return issues;
    },
  },
  SALES: {
    code: 'SALES',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) =>
      validateInvoiceVoucherRules(entries, ledgersById, groups, {
        partySide: 'Dr',
        accountKind: 'sales',
        invalidPartyCode: 'SALES_DR_MUST_BE_PARTY_OR_CASH',
        invalidAccountCode: 'SALES_CR_MUST_BE_SALES',
      }),
  },
  PURCHASE: {
    code: 'PURCHASE',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) =>
      validateInvoiceVoucherRules(entries, ledgersById, groups, {
        partySide: 'Cr',
        accountKind: 'purchase',
        invalidPartyCode: 'PURCHASE_CR_MUST_BE_PARTY',
        invalidAccountCode: 'PURCHASE_DR_MUST_BE_PURCHASE',
      }),
  },
  CREDIT_NOTE: {
    code: 'CREDIT_NOTE',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) =>
      validateInvoiceVoucherRules(entries, ledgersById, groups, {
        partySide: 'Cr',
        accountKind: 'sales',
        invalidPartyCode: 'CREDIT_NOTE_CR_MUST_BE_PARTY',
        invalidAccountCode: 'CREDIT_NOTE_DR_MUST_BE_SALES',
      }),
  },
  DEBIT_NOTE: {
    code: 'DEBIT_NOTE',
    enabledInPhase: true,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: (entries, ledgersById, groups) =>
      validateInvoiceVoucherRules(entries, ledgersById, groups, {
        partySide: 'Dr',
        accountKind: 'purchase',
        invalidPartyCode: 'DEBIT_NOTE_DR_MUST_BE_PARTY',
        invalidAccountCode: 'DEBIT_NOTE_CR_MUST_BE_PURCHASE',
      }),
  },
  STOCK_JOURNAL: {
    code: 'STOCK_JOURNAL',
    enabledInPhase: true,
    requiresAccountingEntries: false,
    defaultDrSideLabelKey: 'vouchers.sides.dr',
    defaultCrSideLabelKey: 'vouchers.sides.cr',
    validateTypeRules: () => [],
  },
};

export interface ValidateVoucherContext {
  readonly company: CompanyRecord;
  readonly financialYears: readonly FinancialYearRecord[];
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly existingBalances?: ReadonlyMap<string, LedgerBalanceBreakdown>;
  readonly lockDateIso?: IsoDate | null;
  readonly stockItems?: readonly StockItemRecord[];
  readonly godowns?: readonly GodownRecord[];
  readonly existingStockQtyByItem?: ReadonlyMap<string, number>;
}

export interface VoucherValidationResult {
  readonly valid: boolean;
  readonly errors: readonly VoucherIssue[];
  readonly warnings: readonly VoucherIssue[];
  readonly totalDrPaise: Paise;
  readonly totalCrPaise: Paise;
  readonly financialYear: FinancialYearRecord | null;
}

/**
 * Pure voucher validator (used by UI, engine, and repository layer).
 * Enforces ΣDr = ΣCr, amount > 0, FY/books-begin/lock-date, and voucher-type ledger rules.
 * Also emits non-blocking warnings for negative Cash or Debtor/Creditor balance reversal.
 */
export function validateVoucher(
  draft: VoucherDraft,
  ctx: ValidateVoucherContext
): VoucherValidationResult {
  const errors: VoucherIssue[] = [];
  const warnings: VoucherIssue[] = [];

  const config = VOUCHER_TYPE_CONFIGS[draft.voucherTypeCode];
  if (!config.enabledInPhase) {
    errors.push({ code: 'UNSUPPORTED_VOUCHER_TYPE' });
  }

  let matchedFy: FinancialYearRecord | null = null;
  if (!isValidIsoDate(draft.dateIso)) {
    errors.push({ code: 'INVALID_DATE' });
  } else {
    if (compareIsoDates(draft.dateIso, ctx.company.booksBeginIso) < 0) {
      errors.push({ code: 'DATE_BEFORE_BOOKS' });
    }
    if (ctx.lockDateIso && isValidIsoDate(ctx.lockDateIso)) {
      if (compareIsoDates(draft.dateIso, ctx.lockDateIso) <= 0) {
        errors.push({ code: 'DATE_LOCKED' });
      }
    }
    matchedFy =
      ctx.financialYears.find((fy) => isDateInRange(draft.dateIso, fy.startIso, fy.endIso)) ?? null;
    if (!matchedFy) {
      errors.push({ code: 'DATE_OUT_OF_FY' });
    } else if (matchedFy.isClosed) {
      errors.push({ code: 'DATE_LOCKED' });
    }
  }

  const activeLedgers = ctx.ledgers.filter((l) => !l.isDeleted);
  const ledgersById = new Map<string, LedgerRecord>(activeLedgers.map((l) => [l.id, l]));

  const requiresAccounting = config.requiresAccountingEntries !== false;
  if ((requiresAccounting || draft.entries.length > 0) && draft.entries.length < 2) {
    errors.push({ code: 'MIN_ENTRIES' });
  }

  if (
    draft.voucherTypeCode === 'STOCK_JOURNAL' &&
    (!draft.stockLines || draft.stockLines.length === 0)
  ) {
    errors.push({ code: 'STOCK_JOURNAL_REQUIRES_LINES' });
  }

  if (draft.stockLines && draft.stockLines.length > 0) {
    const itemsMap = ctx.stockItems
      ? new Map(ctx.stockItems.filter((i) => !i.isDeleted).map((i) => [i.id, i]))
      : null;
    const godownsMap = ctx.godowns
      ? new Map(ctx.godowns.filter((g) => !g.isDeleted).map((g) => [g.id, g]))
      : null;
    const deltaStockByItem = new Map<string, number>();

    draft.stockLines.forEach((line, idx) => {
      const item = itemsMap?.get(line.stockItemId);
      if (itemsMap && !item) {
        errors.push({ code: 'STOCK_ITEM_NOT_FOUND', ledgerId: line.stockItemId, entryIndex: idx });
      }
      if (godownsMap && !godownsMap.has(line.godownId)) {
        errors.push({ code: 'GODOWN_NOT_FOUND', ledgerId: line.godownId, entryIndex: idx });
      }
      if (
        !Number.isSafeInteger(line.enteredQtyMilli) ||
        line.enteredQtyMilli <= 0 ||
        line.baseQtyMilli <= 0
      ) {
        errors.push({
          code: 'INVALID_STOCK_QTY',
          ledgerId: line.stockItemId,
          ledgerName: item?.name,
          entryIndex: idx,
        });
      }
      if (!Number.isSafeInteger(line.amountPaise) || line.amountPaise < 0) {
        errors.push({
          code: 'INVALID_AMOUNT',
          ledgerId: line.stockItemId,
          ledgerName: item?.name,
          entryIndex: idx,
        });
      }
      const prev = deltaStockByItem.get(line.stockItemId) ?? 0;
      deltaStockByItem.set(
        line.stockItemId,
        prev + (line.direction === 'in' ? line.baseQtyMilli : -line.baseQtyMilli)
      );
    });

    if (ctx.existingStockQtyByItem) {
      for (const [itemId, delta] of deltaStockByItem.entries()) {
        if (delta >= 0) continue;
        const avail = ctx.existingStockQtyByItem.get(itemId) ?? 0;
        if (avail + delta < 0) {
          const item = itemsMap?.get(itemId);
          warnings.push({
            code: 'WARN_NEGATIVE_STOCK',
            ledgerId: itemId,
            ledgerName: item?.name ?? itemId,
          });
        }
      }
    }
  }

  let totalDrPaise = 0;
  let totalCrPaise = 0;
  let hasDr = false;
  let hasCr = false;

  for (let index = 0; index < draft.entries.length; index++) {
    const entry = draft.entries[index];
    if (!entry) continue;
    if (!ledgersById.has(entry.ledgerId)) {
      errors.push({ code: 'LEDGER_NOT_FOUND', ledgerId: entry.ledgerId, entryIndex: index });
    }

    let validAmt = false;
    try {
      const paise = assertPaise(entry.amountPaise, 'amountPaise');
      if (paise > 0) {
        validAmt = true;
      } else {
        errors.push({ code: 'INVALID_AMOUNT', entryIndex: index });
      }
    } catch {
      errors.push({ code: 'INVALID_AMOUNT', entryIndex: index });
    }

    if (entry.bankDateIso !== undefined && entry.bankDateIso !== '') {
      if (!isValidIsoDate(entry.bankDateIso)) {
        errors.push({ code: 'INVALID_BANK_DATE', entryIndex: index });
      }
    }

    if (entry.side === 'Dr') {
      hasDr = true;
      if (validAmt) totalDrPaise = addPaise(totalDrPaise, entry.amountPaise);
    } else {
      hasCr = true;
      if (validAmt) totalCrPaise = addPaise(totalCrPaise, entry.amountPaise);
    }
  }

  if (draft.billAllocations && draft.billAllocations.length > 0) {
    const entrySums = new Map<string, Paise>();
    for (const entry of draft.entries) {
      if (!Number.isSafeInteger(entry.amountPaise) || entry.amountPaise <= 0) continue;
      const key = `${entry.ledgerId}:${entry.side}`;
      entrySums.set(key, addPaise(entrySums.get(key) ?? 0, entry.amountPaise));
    }

    const allocSums = new Map<string, Paise>();
    for (const alloc of draft.billAllocations) {
      const ledger = ledgersById.get(alloc.ledgerId);
      if (!ledger) {
        errors.push({ code: 'LEDGER_NOT_FOUND', ledgerId: alloc.ledgerId });
        continue;
      }
      if (alloc.type !== 'On Account' && alloc.refName.trim().length === 0) {
        errors.push({
          code: 'BILL_REF_REQUIRED',
          ledgerId: alloc.ledgerId,
          ledgerName: ledger.name,
        });
      }
      if (!Number.isSafeInteger(alloc.amountPaise) || alloc.amountPaise <= 0) {
        errors.push({
          code: 'BILL_INVALID_AMOUNT',
          ledgerId: alloc.ledgerId,
          ledgerName: ledger.name,
        });
        continue;
      }
      const key = `${alloc.ledgerId}:${alloc.side}`;
      allocSums.set(key, addPaise(allocSums.get(key) ?? 0, alloc.amountPaise));
    }

    for (const [key, allocTotal] of allocSums.entries()) {
      const entryTotal = entrySums.get(key) ?? 0;
      if (allocTotal !== entryTotal) {
        const [ledgerId] = key.split(':');
        const ledger = ledgerId ? ledgersById.get(ledgerId) : undefined;
        errors.push({
          code: 'BILL_ALLOCATION_MISMATCH',
          ledgerId,
          ledgerName: ledger?.name,
        });
      }
    }
  }

  if (draft.entries.length >= 2 && (!hasDr || !hasCr)) {
    errors.push({ code: 'MISSING_DR_OR_CR' });
  }

  if (totalDrPaise !== totalCrPaise) {
    errors.push({ code: 'UNBALANCED_VOUCHER' });
  }

  // Type-specific ledger rules
  if (config.enabledInPhase) {
    errors.push(...config.validateTypeRules(draft.entries, ledgersById, ctx.groups));
  }

  // Non-blocking warnings (sirf tab jab existingBalances provide ho)
  if (ctx.existingBalances) {
    const deltaByLedger = new Map<string, Paise>();
    for (const entry of draft.entries) {
      if (!ledgersById.has(entry.ledgerId)) continue;
      if (!Number.isSafeInteger(entry.amountPaise) || entry.amountPaise <= 0) continue;
      const prevDelta = deltaByLedger.get(entry.ledgerId) ?? 0;
      deltaByLedger.set(
        entry.ledgerId,
        addPaise(prevDelta, toSignedPaise(entry.amountPaise, entry.side))
      );
    }

    for (const [ledgerId, deltaSigned] of deltaByLedger.entries()) {
      const ledger = ledgersById.get(ledgerId);
      if (!ledger) continue;
      const current = ctx.existingBalances.get(ledgerId);
      const baseSigned = current
        ? current.closing.signedPaise
        : toSignedPaise(ledger.openingBalancePaise, ledger.openingBalanceSide);
      const projectedSigned = addPaise(baseSigned, deltaSigned);

      if (isCashGroup(ledger.groupId, ctx.groups) && projectedSigned < 0) {
        warnings.push({
          code: 'WARN_NEGATIVE_CASH',
          ledgerId: ledger.id,
          ledgerName: ledger.name,
        });
      } else if (
        isGroupInSubtree(ledger.groupId, [DEFAULT_GROUP_IDS.SUNDRY_DEBTORS], ctx.groups) &&
        projectedSigned < 0
      ) {
        warnings.push({
          code: 'WARN_DEBTOR_CREDITOR_REVERSED',
          ledgerId: ledger.id,
          ledgerName: ledger.name,
        });
      } else if (
        isGroupInSubtree(ledger.groupId, [DEFAULT_GROUP_IDS.SUNDRY_CREDITORS], ctx.groups) &&
        projectedSigned > 0
      ) {
        warnings.push({
          code: 'WARN_DEBTOR_CREDITOR_REVERSED',
          ledgerId: ledger.id,
          ledgerName: ledger.name,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    totalDrPaise,
    totalCrPaise,
    financialYear: matchedFy,
  };
}

export function formatVoucherNumber(
  prefix: string,
  fyLabel: string,
  sequenceNumber: number
): string {
  const padded = String(sequenceNumber).padStart(4, '0');
  return `${prefix}${fyLabel}/${padded}`;
}
