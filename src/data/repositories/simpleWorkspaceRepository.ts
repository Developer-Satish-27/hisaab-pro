import { computeAllLedgerBalances } from '../../accounting/balances';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_GODOWN_ID, DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import { computeStockLineAmountPaise, QTY_SCALE } from '../../accounting/stock/units';
import { evaluateStockPortfolio } from '../../accounting/stock/valuation';
import type {
  CompanyRecord,
  FinancialYearRecord,
  GroupRecord,
  LedgerRecord,
  StockItemRecord,
  UnitRecord,
  VoucherRecord,
  VoucherTypeCode,
} from '../../accounting/types';
import type { VoucherDraft } from '../../accounting/vouchers';
import { compareIsoDates, getFinancialYearRange, todayIso, type IsoDate } from '../../core/dates';
import { ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { addPaise, type Paise } from '../../core/money';
import { toNameKey } from '../../core/validation';
import { getCompanyDb, getRegistryDb } from '../db/dbManager';
import { getOrCreateSimpleWorkspace } from './companyRepository';
import { listGroups } from './groupRepository';
import {
  createStockItem,
  createUnit,
  listStockItems,
  listStockLines,
  listUnits,
  updateStockItem,
} from './inventoryRepository';
import { createLedger, listLedgers } from './ledgerRepository';
import {
  createVoucher,
  listVouchersWithEntries,
  type SaveVoucherResult,
  type VoucherWithDetails,
} from './voucherRepository';

export const SIMPLE_SERVICE_MARKER = '__SIMPLE_SERVICE__';
const SIMPLE_DEMO_SETTING_KEY = 'simpleDemoState';
const SIMPLE_TOUR_SETTING_KEY = 'simpleTourDone';

export const SIMPLE_DEFAULT_NAMES = {
  bank: 'Bank Account',
  sales: 'Sales Account',
  purchase: 'Purchase Account',
  expense: 'General Expenses',
  unitName: 'Pieces',
  unitSymbol: 'Pcs',
} as const;

export interface SimpleDemoState {
  readonly active: boolean;
  readonly ledgerIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly voucherIds: readonly string[];
}

export interface SimpleDefaultAccounts {
  readonly cash: LedgerRecord;
  readonly bank: LedgerRecord;
  readonly sales: LedgerRecord;
  readonly purchase: LedgerRecord;
  readonly expense: LedgerRecord;
  readonly defaultUnit: UnitRecord;
  readonly defaultGodownId: string;
}

export interface SimplePartyBalanceItem {
  readonly ledger: LedgerRecord;
  readonly amountPaise: Paise;
}

export interface SimpleEntrySummary {
  readonly id: string;
  readonly dateIso: IsoDate;
  readonly voucherTypeCode: VoucherTypeCode;
  readonly entryNumber: string;
  readonly partyOrCategoryName: string;
  readonly settlementLabel: 'cash' | 'bank' | 'credit';
  readonly amountPaise: Paise;
  readonly narration: string;
}

export interface SimpleCatalogItem {
  readonly item: StockItemRecord;
  readonly isService: boolean;
  readonly unitSymbol: string;
  readonly defaultRatePaise: Paise;
  readonly currentQtyMilli: number;
  readonly isLowStock: boolean;
}

export interface SimpleWorkspaceSnapshot {
  readonly workspace: CompanyRecord;
  readonly defaults: SimpleDefaultAccounts;
  readonly todayIso: IsoDate;
  readonly todaySalesPaise: Paise;
  readonly todayPurchasePaise: Paise;
  readonly cashBalancePaise: Paise;
  readonly bankBalancePaise: Paise;
  readonly receivablePaise: Paise;
  readonly payablePaise: Paise;
  readonly receivables: readonly SimplePartyBalanceItem[];
  readonly payables: readonly SimplePartyBalanceItem[];
  readonly customers: readonly LedgerRecord[];
  readonly suppliers: readonly LedgerRecord[];
  readonly expenseLedgers: readonly LedgerRecord[];
  readonly bankLedgers: readonly LedgerRecord[];
  readonly bankBalanceByLedgerId: Readonly<Record<string, Paise>>;
  readonly items: readonly SimpleCatalogItem[];
  readonly lowStockItems: readonly SimpleCatalogItem[];
  readonly cashBookEntries: readonly SimpleEntrySummary[];
  readonly bankBookEntries: readonly SimpleEntrySummary[];
  readonly recentEntries: readonly SimpleEntrySummary[];
  readonly tourDone: boolean;
  readonly demoActive: boolean;
}

function getSimpleTypeNameMatch(
  ledgers: readonly LedgerRecord[],
  targetName: string
): LedgerRecord | undefined {
  const key = toNameKey(targetName);
  return ledgers.find((l) => !l.isDeleted && l.nameKey === key);
}

/**
 * Ensures the isolated Aasaan Mode workspace has default Cash, Bank, Sales, Purchase, Expense ledgers and a base Pcs unit.
 */
export async function ensureSimpleDefaults(dbName: string): Promise<SimpleDefaultAccounts> {
  let [ledgers, units] = await Promise.all([listLedgers(dbName), listUnits(dbName)]);

  const ensureOne = async (name: string, alias: string, groupId: string): Promise<LedgerRecord> => {
    const found = getSimpleTypeNameMatch(ledgers, name);
    if (found) return found;
    const created = await createLedger(dbName, {
      name,
      alias,
      groupId,
      openingBalancePaise: 0,
    });
    ledgers = [...ledgers, created];
    return created;
  };

  const cash =
    ledgers.find((l) => l.id === DEFAULT_LEDGER_IDS.CASH && !l.isDeleted) ??
    (await ensureOne('Cash', 'नकद', DEFAULT_GROUP_IDS.CASH_IN_HAND));
  const bank = await ensureOne(
    SIMPLE_DEFAULT_NAMES.bank,
    'बैंक खाता',
    DEFAULT_GROUP_IDS.BANK_ACCOUNTS
  );
  const sales = await ensureOne(
    SIMPLE_DEFAULT_NAMES.sales,
    'बिक्री खाता',
    DEFAULT_GROUP_IDS.SALES_ACCOUNTS
  );
  const purchase = await ensureOne(
    SIMPLE_DEFAULT_NAMES.purchase,
    'खरीद खाता',
    DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS
  );
  const expense = await ensureOne(
    SIMPLE_DEFAULT_NAMES.expense,
    'दुकान खर्च',
    DEFAULT_GROUP_IDS.INDIRECT_EXPENSES
  );

  let defaultUnit = units[0];
  if (!defaultUnit) {
    defaultUnit = await createUnit(dbName, {
      name: SIMPLE_DEFAULT_NAMES.unitName,
      symbol: SIMPLE_DEFAULT_NAMES.unitSymbol,
      decimalPlaces: 2,
    });
    units = [defaultUnit];
  }

  return {
    cash,
    bank,
    sales,
    purchase,
    expense,
    defaultUnit,
    defaultGodownId: DEFAULT_GODOWN_ID,
  };
}

/**
 * Ensures dateIso falls inside an active Financial Year & booksBeginIso for the isolated Simple workspace.
 * Never touches Company Mode workspaces.
 */
export async function ensureSimpleDateInWorkspace(
  workspace: CompanyRecord,
  dateIso: IsoDate
): Promise<CompanyRecord> {
  if (workspace.profileMode !== 'simple') {
    throw new ValidationError('ensureSimpleDateInWorkspace can only run on simple workspaces');
  }
  const db = getCompanyDb(workspace.dbName);
  const fys = await db.financialYears.toArray();
  const hasFy = fys.some((fy) => dateIso >= fy.startIso && dateIso <= fy.endIso);
  let nextWorkspace = workspace;

  if (!hasFy) {
    const range = getFinancialYearRange(dateIso, 4);
    const fyRecord: FinancialYearRecord = {
      id: generateUuid(),
      label: range.label,
      startIso: range.startIso,
      endIso: range.endIso,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    await db.financialYears.put(fyRecord);
  }

  if (compareIsoDates(dateIso, workspace.booksBeginIso) < 0) {
    nextWorkspace = {
      ...workspace,
      booksBeginIso: dateIso,
      updatedAt: new Date().toISOString(),
    };
    await db.companies.put(nextWorkspace);
    await getRegistryDb().companies.put(nextWorkspace);
  }

  return nextWorkspace;
}

export async function createSimpleParty(
  dbName: string,
  input: {
    readonly kind: 'customer' | 'supplier' | 'expense' | 'bank';
    readonly name: string;
    readonly phone?: string;
  }
): Promise<LedgerRecord> {
  const groupId =
    input.kind === 'customer'
      ? DEFAULT_GROUP_IDS.SUNDRY_DEBTORS
      : input.kind === 'supplier'
        ? DEFAULT_GROUP_IDS.SUNDRY_CREDITORS
        : input.kind === 'bank'
          ? DEFAULT_GROUP_IDS.BANK_ACCOUNTS
          : DEFAULT_GROUP_IDS.INDIRECT_EXPENSES;

  const isParty = input.kind === 'customer' || input.kind === 'supplier';
  return createLedger(dbName, {
    name: input.name.trim(),
    groupId,
    openingBalancePaise: 0,
    isBillWise: isParty,
    party: isParty && input.phone?.trim() ? { phone: input.phone.trim() } : undefined,
  });
}

export interface SimpleItemInput {
  readonly id?: string;
  readonly isService: boolean;
  readonly name: string;
  readonly ratePaise: Paise;
  readonly openingQtyMilli?: number;
  readonly lowStockAlertMilli?: number;
}

export async function saveSimpleItemOrService(
  dbName: string,
  input: SimpleItemInput
): Promise<StockItemRecord> {
  const defaults = await ensureSimpleDefaults(dbName);
  const openingQtyMilli = input.isService ? 0 : Math.max(0, input.openingQtyMilli ?? 0);
  const openingValuePaise = input.isService
    ? 0
    : computeStockLineAmountPaise(openingQtyMilli, input.ratePaise, 0);

  if (input.id) {
    return updateStockItem(dbName, input.id, {
      name: input.name.trim(),
      alias: input.isService ? SIMPLE_SERVICE_MARKER : '',
      openingQtyMilli,
      openingRatePaise: input.ratePaise,
      openingValuePaise,
      reorderLevelMilli: input.isService ? undefined : input.lowStockAlertMilli,
    });
  }

  return createStockItem(dbName, {
    name: input.name.trim(),
    alias: input.isService ? SIMPLE_SERVICE_MARKER : undefined,
    unitId: defaults.defaultUnit.id,
    openingQtyMilli,
    openingRatePaise: input.ratePaise,
    openingValuePaise,
    reorderLevelMilli: input.isService ? undefined : input.lowStockAlertMilli,
  });
}

export interface RecordSimpleTradeInput {
  readonly workspace: CompanyRecord;
  readonly kind: 'sale' | 'purchase';
  readonly dateIso: IsoDate;
  readonly paymentMode: 'cash' | 'bank' | 'credit';
  readonly partyLedgerId?: string;
  readonly amountPaise: Paise;
  readonly narration?: string;
  readonly referenceNo?: string;
  readonly itemId?: string;
  readonly qtyMilli?: number;
}

export async function recordSimpleTrade(input: RecordSimpleTradeInput): Promise<SaveVoucherResult> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError('Amount must be greater than zero', { field: 'amount' });
  }
  const ws = await ensureSimpleDateInWorkspace(input.workspace, input.dateIso);
  const defaults = await ensureSimpleDefaults(ws.dbName);

  let settlementLedgerId: string;
  if (input.paymentMode === 'cash') {
    settlementLedgerId = defaults.cash.id;
  } else if (input.paymentMode === 'bank') {
    settlementLedgerId = defaults.bank.id;
  } else {
    if (!input.partyLedgerId) {
      throw new ValidationError('Please select or add a customer/supplier for credit entry', {
        field: 'partyLedgerId',
      });
    }
    settlementLedgerId = input.partyLedgerId;
  }

  const stockLines: NonNullable<VoucherDraft['stockLines']>[number][] = [];
  if (input.itemId && input.qtyMilli && input.qtyMilli > 0) {
    const items = await listStockItems(ws.dbName);
    const chosen = items.find((i) => i.id === input.itemId && !i.isDeleted);
    if (chosen && chosen.alias !== SIMPLE_SERVICE_MARKER) {
      const unitRatePaise = Math.round((input.amountPaise * QTY_SCALE) / input.qtyMilli);
      stockLines.push({
        stockItemId: chosen.id,
        godownId: defaults.defaultGodownId,
        direction: input.kind === 'sale' ? 'out' : 'in',
        enteredQtyMilli: input.qtyMilli,
        enteredUnitId: chosen.unitId,
        baseQtyMilli: input.qtyMilli,
        ratePaise: unitRatePaise,
        discountBps: 0,
        amountPaise: input.amountPaise,
      });
    }
  }

  const voucherTypeCode: VoucherTypeCode = input.kind === 'sale' ? 'SALES' : 'PURCHASE';
  const entries: VoucherDraft['entries'] =
    input.kind === 'sale'
      ? [
          { ledgerId: settlementLedgerId, side: 'Dr', amountPaise: input.amountPaise },
          { ledgerId: defaults.sales.id, side: 'Cr', amountPaise: input.amountPaise },
        ]
      : [
          { ledgerId: defaults.purchase.id, side: 'Dr', amountPaise: input.amountPaise },
          { ledgerId: settlementLedgerId, side: 'Cr', amountPaise: input.amountPaise },
        ];

  const cleanRef = input.referenceNo?.trim();
  const billAllocations: VoucherDraft['billAllocations'] =
    input.paymentMode === 'credit' && input.partyLedgerId
      ? [
          {
            ledgerId: input.partyLedgerId,
            side: input.kind === 'sale' ? 'Dr' : 'Cr',
            type: 'New Ref',
            refName: cleanRef || `BILL-${input.dateIso}`,
            amountPaise: input.amountPaise,
          },
        ]
      : undefined;

  const draft: VoucherDraft = {
    voucherTypeCode,
    dateIso: input.dateIso,
    referenceNo: cleanRef || undefined,
    narration: input.narration?.trim() ?? '',
    entries,
    stockLines: stockLines.length > 0 ? stockLines : undefined,
    billAllocations,
  };

  return createVoucher(ws.dbName, draft);
}

export interface RecordSimpleMoneyInput {
  readonly workspace: CompanyRecord;
  readonly kind: 'receipt' | 'payment';
  readonly dateIso: IsoDate;
  readonly cashOrBank: 'cash' | 'bank';
  readonly bankLedgerId?: string;
  readonly counterpartyLedgerId: string;
  readonly amountPaise: Paise;
  readonly narration?: string;
  readonly referenceNo?: string;
}

export async function recordSimpleMoney(input: RecordSimpleMoneyInput): Promise<SaveVoucherResult> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError('Amount must be greater than zero', { field: 'amount' });
  }
  const ws = await ensureSimpleDateInWorkspace(input.workspace, input.dateIso);
  const defaults = await ensureSimpleDefaults(ws.dbName);

  const liquidLedgerId =
    input.cashOrBank === 'cash' ? defaults.cash.id : input.bankLedgerId || defaults.bank.id;

  const draft: VoucherDraft =
    input.kind === 'receipt'
      ? {
          voucherTypeCode: 'RECEIPT',
          dateIso: input.dateIso,
          referenceNo: input.referenceNo?.trim() || undefined,
          narration: input.narration?.trim() ?? '',
          entries: [
            { ledgerId: liquidLedgerId, side: 'Dr', amountPaise: input.amountPaise },
            { ledgerId: input.counterpartyLedgerId, side: 'Cr', amountPaise: input.amountPaise },
          ],
        }
      : {
          voucherTypeCode: 'PAYMENT',
          dateIso: input.dateIso,
          referenceNo: input.referenceNo?.trim() || undefined,
          narration: input.narration?.trim() ?? '',
          entries: [
            { ledgerId: input.counterpartyLedgerId, side: 'Dr', amountPaise: input.amountPaise },
            { ledgerId: liquidLedgerId, side: 'Cr', amountPaise: input.amountPaise },
          ],
        };

  return createVoucher(ws.dbName, draft);
}

function summarizeVoucherForSimple(
  bundle: VoucherWithDetails,
  ledgersById: ReadonlyMap<string, LedgerRecord>,
  groupsById: ReadonlyMap<string, GroupRecord>
): SimpleEntrySummary {
  const { voucher, voucherType, entries } = bundle;
  const voucherTypeCode = voucherType.code;
  let settlementLabel: 'cash' | 'bank' | 'credit' = 'credit';
  let partyOrCategoryName = '';
  let totalAmount = 0;

  for (const e of entries) {
    if (e.side === 'Dr') {
      totalAmount = addPaise(totalAmount, e.amountPaise);
    }
    const ledger = ledgersById.get(e.ledgerId);
    if (!ledger) continue;
    const grp = groupsById.get(ledger.groupId);
    if (grp?.id === DEFAULT_GROUP_IDS.CASH_IN_HAND) {
      settlementLabel = 'cash';
    } else if (grp?.id === DEFAULT_GROUP_IDS.BANK_ACCOUNTS) {
      settlementLabel = 'bank';
    } else if (
      grp?.id !== DEFAULT_GROUP_IDS.SALES_ACCOUNTS &&
      grp?.id !== DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS
    ) {
      partyOrCategoryName = ledger.name;
    }
  }

  if (!partyOrCategoryName) {
    partyOrCategoryName =
      settlementLabel === 'cash' ? 'Cash' : settlementLabel === 'bank' ? 'Bank' : '-';
  }

  return {
    id: voucher.id,
    dateIso: voucher.dateIso,
    voucherTypeCode,
    entryNumber: voucher.voucherNumber,
    partyOrCategoryName,
    settlementLabel,
    amountPaise: totalAmount,
    narration: voucher.narration,
  };
}

export async function loadSimpleWorkspaceSnapshot(
  currentTodayIso: IsoDate = todayIso()
): Promise<SimpleWorkspaceSnapshot> {
  let workspace = await getOrCreateSimpleWorkspace();
  workspace = await ensureSimpleDateInWorkspace(workspace, currentTodayIso);
  const defaults = await ensureSimpleDefaults(workspace.dbName);
  const db = getCompanyDb(workspace.dbName);

  const [groups, ledgers, voucherBundles, stockItems, stockLines, units, vTypes, tourRow, demoRow] =
    await Promise.all([
      listGroups(workspace.dbName),
      listLedgers(workspace.dbName),
      listVouchersWithEntries(workspace.dbName),
      listStockItems(workspace.dbName),
      listStockLines(workspace.dbName),
      listUnits(workspace.dbName),
      db.voucherTypes.toArray(),
      db.settings.get(SIMPLE_TOUR_SETTING_KEY),
      db.settings.get(SIMPLE_DEMO_SETTING_KEY),
    ]);

  const activeVouchers: VoucherRecord[] = [];
  const allEntries = voucherBundles.flatMap((b) => {
    if (!b.voucher.isDeleted) {
      activeVouchers.push(b.voucher);
    }
    return b.entries;
  });

  const balances = computeAllLedgerBalances(ledgers, allEntries, activeVouchers, groups);
  const ledgersById = new Map(ledgers.map((l) => [l.id, l]));
  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const unitsById = new Map(units.map((u) => [u.id, u]));

  const postedBundles = voucherBundles
    .filter((b) => b.voucher.status === 'posted' && !b.voucher.isDeleted)
    .sort((a, b) => {
      if (a.voucher.dateIso !== b.voucher.dateIso) {
        return b.voucher.dateIso.localeCompare(a.voucher.dateIso);
      }
      return b.voucher.createdAt.localeCompare(a.voucher.createdAt);
    });

  let todaySalesPaise = 0;
  let todayPurchasePaise = 0;
  for (const b of postedBundles) {
    if (b.voucher.dateIso !== currentTodayIso) continue;
    const drTotal = b.entries
      .filter((e) => e.side === 'Dr')
      .reduce((sum, e) => addPaise(sum, e.amountPaise), 0);
    if (b.voucherType.code === 'SALES') {
      todaySalesPaise = addPaise(todaySalesPaise, drTotal);
    } else if (b.voucherType.code === 'PURCHASE') {
      todayPurchasePaise = addPaise(todayPurchasePaise, drTotal);
    }
  }

  const cashBal = balances.get(defaults.cash.id)?.closing.signedPaise ?? 0;
  const bankLedgers = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.BANK_ACCOUNTS);
  let bankBalancePaise = 0;
  const bankBalanceByLedgerId: Record<string, Paise> = {};
  for (const b of bankLedgers) {
    const bal = balances.get(b.id)?.closing.signedPaise ?? 0;
    bankBalanceByLedgerId[b.id] = bal;
    bankBalancePaise = addPaise(bankBalancePaise, bal);
  }
  const bankLedgerIdSet = new Set(bankLedgers.map((b) => b.id));

  const customers = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.SUNDRY_DEBTORS);
  const suppliers = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.SUNDRY_CREDITORS);
  const expenseLedgers = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.INDIRECT_EXPENSES);

  let receivablePaise = 0;
  const receivables: SimplePartyBalanceItem[] = [];
  for (const c of customers) {
    const signed = balances.get(c.id)?.closing.signedPaise ?? 0;
    if (signed > 0) {
      receivablePaise = addPaise(receivablePaise, signed);
      receivables.push({ ledger: c, amountPaise: signed });
    }
  }

  let payablePaise = 0;
  const payables: SimplePartyBalanceItem[] = [];
  for (const s of suppliers) {
    const signed = balances.get(s.id)?.closing.signedPaise ?? 0;
    if (signed < 0) {
      const owed = -signed;
      payablePaise = addPaise(payablePaise, owed);
      payables.push({ ledger: s, amountPaise: owed });
    }
  }

  const valuationSummaries = evaluateStockPortfolio({
    items: stockItems.filter((i) => i.alias !== SIMPLE_SERVICE_MARKER),
    vouchers: activeVouchers,
    voucherTypes: vTypes,
    stockLines,
    fromDateIso: workspace.booksBeginIso,
    toDateIso:
      currentTodayIso > workspace.booksBeginIso ? currentTodayIso : workspace.booksBeginIso,
  });
  const valuationByItemId = new Map(valuationSummaries.map((v) => [v.item.id, v]));

  const items: SimpleCatalogItem[] = stockItems.map((item) => {
    const isService = item.alias === SIMPLE_SERVICE_MARKER;
    const val = valuationByItemId.get(item.id);
    const currentQtyMilli = isService ? 0 : (val?.closingQtyMilli ?? item.openingQtyMilli);
    const isLowStock =
      !isService &&
      (currentQtyMilli < 0 ||
        (item.reorderLevelMilli !== undefined &&
          item.reorderLevelMilli > 0 &&
          currentQtyMilli <= item.reorderLevelMilli));
    const unit = unitsById.get(item.unitId);
    return {
      item,
      isService,
      unitSymbol: unit?.symbol ?? SIMPLE_DEFAULT_NAMES.unitSymbol,
      defaultRatePaise: item.openingRatePaise,
      currentQtyMilli,
      isLowStock,
    };
  });

  const cashBookEntries = postedBundles
    .filter((b) => b.entries.some((e) => e.ledgerId === defaults.cash.id))
    .map((b) => summarizeVoucherForSimple(b, ledgersById, groupsById));

  const bankBookEntries = postedBundles
    .filter((b) => b.entries.some((e) => bankLedgerIdSet.has(e.ledgerId)))
    .map((b) => summarizeVoucherForSimple(b, ledgersById, groupsById));

  const recentEntries = postedBundles
    .slice(0, 12)
    .map((b) => summarizeVoucherForSimple(b, ledgersById, groupsById));

  const demoRaw = demoRow?.value as SimpleDemoState | undefined;

  return {
    workspace,
    defaults,
    todayIso: currentTodayIso,
    todaySalesPaise,
    todayPurchasePaise,
    cashBalancePaise: cashBal,
    bankBalancePaise,
    receivablePaise,
    payablePaise,
    receivables: receivables.sort((a, b) => b.amountPaise - a.amountPaise),
    payables: payables.sort((a, b) => b.amountPaise - a.amountPaise),
    customers,
    suppliers,
    expenseLedgers,
    bankLedgers,
    bankBalanceByLedgerId,
    items,
    lowStockItems: items.filter((i) => i.isLowStock),
    cashBookEntries,
    bankBookEntries,
    recentEntries,
    tourDone: tourRow?.value === true,
    demoActive: Boolean(demoRaw?.active),
  };
}

export interface SimpleBankImportItem {
  readonly dateIso: IsoDate;
  readonly kind: 'receipt' | 'payment';
  readonly amountPaise: Paise;
  readonly narration: string;
  readonly counterpartyLedgerId: string;
}

export async function importSimpleBankTransactions(
  workspace: CompanyRecord,
  bankLedgerId: string,
  items: readonly SimpleBankImportItem[]
): Promise<{ readonly importedCount: number }> {
  if (items.length === 0) return { importedCount: 0 };

  let currentWs = workspace;
  const earliestDate = items.reduce(
    (min, it) => (it.dateIso < min ? it.dateIso : min),
    items[0]?.dateIso ?? todayIso()
  );
  currentWs = await ensureSimpleDateInWorkspace(currentWs, earliestDate);

  let importedCount = 0;
  for (const item of items) {
    await recordSimpleMoney({
      workspace: currentWs,
      kind: item.kind,
      dateIso: item.dateIso,
      cashOrBank: 'bank',
      bankLedgerId,
      counterpartyLedgerId: item.counterpartyLedgerId,
      amountPaise: item.amountPaise,
      narration: item.narration,
    });
    importedCount += 1;
  }
  return { importedCount };
}

export async function markSimpleTourDone(dbName: string, done = true): Promise<void> {
  const db = getCompanyDb(dbName);
  await db.settings.put({ key: SIMPLE_TOUR_SETTING_KEY, value: done });
}

export async function seedSimpleDemoData(currentTodayIso: IsoDate = todayIso()): Promise<void> {
  const snapshot = await loadSimpleWorkspaceSnapshot(currentTodayIso);
  if (snapshot.demoActive) return;

  const dbName = snapshot.workspace.dbName;
  const createdLedgerIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdVoucherIds: string[] = [];

  const existingByKey = new Map(
    [...snapshot.customers, ...snapshot.suppliers].map((l) => [l.nameKey, l])
  );

  const ensureDemoParty = async (kind: 'customer' | 'supplier', name: string, phone: string) => {
    const found = existingByKey.get(toNameKey(name));
    if (found) return found;
    const created = await createSimpleParty(dbName, { kind, name, phone });
    createdLedgerIds.push(created.id);
    return created;
  };

  const ramesh = await ensureDemoParty('customer', 'Ramesh Kirana', '9876501122');
  const sunita = await ensureDemoParty('customer', 'Sunita Tailors', '9811122334');
  const guptaWholesale = await ensureDemoParty('supplier', 'Gupta Wholesale', '9822233445');

  const existingItemsByKey = new Map(snapshot.items.map((i) => [i.item.nameKey, i.item]));
  const ensureDemoItem = async (input: SimpleItemInput): Promise<StockItemRecord> => {
    const found = existingItemsByKey.get(toNameKey(input.name));
    if (found) return found;
    const created = await saveSimpleItemOrService(dbName, input);
    createdItemIds.push(created.id);
    return created;
  };

  const riceBag = await ensureDemoItem({
    isService: false,
    name: 'Basmati Rice (1kg)',
    ratePaise: 11000,
    openingQtyMilli: 25 * QTY_SCALE,
    lowStockAlertMilli: 5 * QTY_SCALE,
  });
  const oilBottle = await ensureDemoItem({
    isService: false,
    name: 'Cooking Oil (1L)',
    ratePaise: 14500,
    openingQtyMilli: 4 * QTY_SCALE,
    lowStockAlertMilli: 5 * QTY_SCALE,
  });
  const repairSvc = await ensureDemoItem({
    isService: true,
    name: 'Home Delivery / Fitting',
    ratePaise: 15000,
  });

  // Seed realistic purchases, sales, receipts & payments for today
  const v1 = await recordSimpleTrade({
    workspace: snapshot.workspace,
    kind: 'purchase',
    dateIso: currentTodayIso,
    paymentMode: 'credit',
    partyLedgerId: guptaWholesale.id,
    amountPaise: 145000,
    itemId: riceBag.id,
    qtyMilli: 10 * QTY_SCALE,
    narration: 'Demo purchase stock',
  });
  createdVoucherIds.push(v1.voucher.id);

  const v2 = await recordSimpleTrade({
    workspace: snapshot.workspace,
    kind: 'sale',
    dateIso: currentTodayIso,
    paymentMode: 'cash',
    amountPaise: 88000,
    itemId: riceBag.id,
    qtyMilli: 8 * QTY_SCALE,
    narration: 'Demo cash sale',
  });
  createdVoucherIds.push(v2.voucher.id);

  const v3 = await recordSimpleTrade({
    workspace: snapshot.workspace,
    kind: 'sale',
    dateIso: currentTodayIso,
    paymentMode: 'credit',
    partyLedgerId: ramesh.id,
    amountPaise: 58000,
    itemId: oilBottle.id,
    qtyMilli: 2 * QTY_SCALE,
    narration: 'Demo udhaar sale',
  });
  createdVoucherIds.push(v3.voucher.id);

  const v4 = await recordSimpleMoney({
    workspace: snapshot.workspace,
    kind: 'receipt',
    dateIso: currentTodayIso,
    cashOrBank: 'bank',
    counterpartyLedgerId: ramesh.id,
    amountPaise: 18000,
    narration: `${repairSvc.name} / partial payment via UPI`,
  });
  createdVoucherIds.push(v4.voucher.id);

  const vSunita = await recordSimpleTrade({
    workspace: snapshot.workspace,
    kind: 'sale',
    dateIso: currentTodayIso,
    paymentMode: 'credit',
    partyLedgerId: sunita.id,
    amountPaise: 15000,
    itemId: repairSvc.id,
    qtyMilli: QTY_SCALE,
    narration: repairSvc.name,
  });
  createdVoucherIds.push(vSunita.voucher.id);

  const v5 = await recordSimpleMoney({
    workspace: snapshot.workspace,
    kind: 'payment',
    dateIso: currentTodayIso,
    cashOrBank: 'cash',
    counterpartyLedgerId: snapshot.defaults.expense.id,
    amountPaise: 25000,
    narration: 'Shop electricity / tea',
  });
  createdVoucherIds.push(v5.voucher.id);

  const db = getCompanyDb(dbName);
  const demoState: SimpleDemoState = {
    active: true,
    ledgerIds: createdLedgerIds,
    itemIds: createdItemIds,
    voucherIds: createdVoucherIds,
  };
  await db.settings.put({ key: SIMPLE_DEMO_SETTING_KEY, value: demoState });
}

export async function clearSimpleDemoData(dbName: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const demoRow = await db.settings.get(SIMPLE_DEMO_SETTING_KEY);
  const demoState = demoRow?.value as SimpleDemoState | undefined;
  const nowIso = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.vouchers, db.stockItems, db.ledgers, db.stockLines, db.voucherEntries, db.settings],
    async () => {
      if (demoState) {
        const voucherIds = new Set(demoState.voucherIds);
        for (const vid of voucherIds) {
          const v = await db.vouchers.get(vid);
          if (v && !v.isDeleted) {
            await db.vouchers.put({ ...v, isDeleted: true, updatedAt: nowIso });
          }
        }

        const remainingActiveVouchers = await db.vouchers.filter((v) => !v.isDeleted).toArray();
        const activeVoucherIds = new Set(remainingActiveVouchers.map((v) => v.id));

        const activeStockLines = await db.stockLines
          .filter((s) => activeVoucherIds.has(s.voucherId))
          .toArray();
        const usedItemIds = new Set(activeStockLines.map((s) => s.stockItemId));

        for (const itemId of demoState.itemIds) {
          if (usedItemIds.has(itemId)) continue;
          const item = await db.stockItems.get(itemId);
          if (item && !item.isDeleted) {
            await db.stockItems.put({ ...item, isDeleted: true, updatedAt: nowIso });
          }
        }

        const activeEntries = await db.voucherEntries
          .filter((e) => activeVoucherIds.has(e.voucherId))
          .toArray();
        const usedLedgerIds = new Set(activeEntries.map((e) => e.ledgerId));

        for (const ledgerId of demoState.ledgerIds) {
          if (usedLedgerIds.has(ledgerId)) continue;
          const ledger = await db.ledgers.get(ledgerId);
          if (ledger && !ledger.isDeleted && !ledger.isSystem) {
            await db.ledgers.put({ ...ledger, isDeleted: true, updatedAt: nowIso });
          }
        }
      }

      await db.settings.put({
        key: SIMPLE_DEMO_SETTING_KEY,
        value: {
          active: false,
          ledgerIds: [],
          itemIds: [],
          voucherIds: [],
        } satisfies SimpleDemoState,
      });
    }
  );
}
