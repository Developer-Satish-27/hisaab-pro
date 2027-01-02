import { computeAllLedgerBalances } from '../../accounting/balances';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_GODOWN_ID } from '../../accounting/defaultLedgers';
import { computeStockLineAmountPaise, QTY_SCALE } from '../../accounting/stock/units';
import { evaluateStockPortfolio } from '../../accounting/stock/valuation';
import type {
  CompanyRecord,
  CtrlBillKind,
  CtrlBillLineRecord,
  CtrlBillRecord,
  CtrlBillStatus,
  CtrlInvoiceTemplate,
  CtrlTeamApprovalMode,
  CtrlTeamMemberRecord,
  CtrlTeamRole,
  LedgerRecord,
  StockItemRecord,
  UnitRecord,
} from '../../accounting/types';
import type { VoucherDraft } from '../../accounting/vouchers';
import { todayIso, type IsoDate } from '../../core/dates';
import { NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { addPaise, roundHalfUpRatio, type Paise } from '../../core/money';
import { toNameKey } from '../../core/validation';
import { getCompanyDb, getRegistryDb } from '../db/dbManager';
import { listGroups } from './groupRepository';
import {
  createGodown,
  createStockItem,
  createUnit,
  listGodowns,
  listStockItems,
  listStockLines,
  listUnits,
  softDeleteStockItem,
  updateStockItem,
} from './inventoryRepository';
import { createLedger, listLedgers, softDeleteLedger, updateLedger } from './ledgerRepository';
import {
  createStandardTaxLedgers,
  getCompanyTaxSettings,
  saveCompanyTaxSettings,
} from './taxRepository';
import {
  createVoucher,
  listVouchersWithEntries,
  softDeleteVoucher,
  updateVoucher,
} from './voucherRepository';

const CUSTOM_ITEM_FIELDS_KEY = 'ctrlCustomItemFields';

export interface CtrlPartySummary {
  readonly ledger: LedgerRecord;
  readonly partyType: 'Customer' | 'Supplier';
  readonly companyName: string;
  readonly representativeName: string;
  readonly phone: string;
  readonly email: string;
  readonly country: string;
  readonly address: string;
  readonly gstin: string;
  readonly salesRepName: string;
  readonly isLost: boolean;
  readonly invoiceCount: number;
  readonly closingSignedPaise: Paise;
  readonly createdAt: string;
}

export interface CtrlItemSummary {
  readonly item: StockItemRecord;
  readonly unitSymbol: string;
  readonly currentQtyMilli: number;
  readonly currentValuePaise: Paise;
  readonly taxKind: 'GST' | 'VAT';
  readonly supplyType: 'Goods' | 'Services';
  readonly godownName: string;
}

export interface CtrlBooksDashboardMetrics {
  readonly overallRevenuePaise: Paise;
  readonly overallBillsCount: number;
  readonly currentMonthLabel: string;
  readonly currentMonthRevenuePaise: Paise;
  readonly currentMonthBillsCount: number;
  readonly prevMonthLabel: string;
  readonly prevMonthRevenuePaise: Paise;
  readonly prevMonthBillsCount: number;
  readonly growthPercent: number;
  readonly teamCount: number;
  readonly totalPartiesCount: number;
  readonly partiesWithoutBillsCount: number;
  readonly totalBillsCount: number;
  readonly proformaCount: number;
  readonly approvedBillsCount: number;
  readonly pendingApprovalCount: number;
  readonly correctionBillsCount: number;
  readonly toCollectPaise: Paise;
  readonly toPayPaise: Paise;
}

export interface CtrlBooksSnapshot {
  readonly company: CompanyRecord;
  readonly metrics: CtrlBooksDashboardMetrics;
  readonly teamMembers: readonly CtrlTeamMemberRecord[];
  readonly banks: readonly LedgerRecord[];
  readonly defaultBankId?: string;
  readonly parties: readonly CtrlPartySummary[];
  readonly partiesWithoutBills: readonly CtrlPartySummary[];
  readonly lostParties: readonly CtrlPartySummary[];
  readonly items: readonly CtrlItemSummary[];
  readonly customItemFields: readonly string[];
  readonly units: readonly UnitRecord[];
  readonly godownNames: readonly string[];
  readonly bills: readonly CtrlBillRecord[];
  readonly purchaseBills: readonly CtrlBillRecord[];
  readonly proformas: readonly CtrlBillRecord[];
  readonly upcomingRenewals: readonly CtrlBillRecord[];
  readonly salesReps: readonly string[];
}

function monthLabel(month1To12: number): string {
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return names[(month1To12 - 1 + 12) % 12] ?? 'Month';
}

export async function loadCtrlBooksSnapshot(company: CompanyRecord): Promise<CtrlBooksSnapshot> {
  const db = getCompanyDb(company.dbName);
  const nowIso = todayIso();

  const [
    groups,
    ledgers,
    voucherBundles,
    stockItems,
    stockLines,
    units,
    godowns,
    vTypes,
    rawBills,
    rawTeam,
    taxSettings,
    customFieldsRow,
  ] = await Promise.all([
    listGroups(company.dbName),
    listLedgers(company.dbName),
    listVouchersWithEntries(company.dbName),
    listStockItems(company.dbName),
    listStockLines(company.dbName),
    listUnits(company.dbName),
    listGodowns(company.dbName),
    db.voucherTypes.toArray(),
    db.ctrlBills.filter((b) => !b.isDeleted).toArray(),
    db.ctrlTeamMembers.filter((m) => !m.isDeleted).toArray(),
    getCompanyTaxSettings(company.dbName),
    db.settings.get(CUSTOM_ITEM_FIELDS_KEY),
  ]);

  const activeVouchers = voucherBundles.filter((b) => !b.voucher.isDeleted).map((b) => b.voucher);
  const allEntries = voucherBundles.flatMap((b) => b.entries);
  const balances = computeAllLedgerBalances(ledgers, allEntries, activeVouchers, groups);

  const sortedBillsAll = [...rawBills].sort((a, b) => {
    if (a.billingDateIso !== b.billingDateIso) {
      return b.billingDateIso.localeCompare(a.billingDateIso);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const bills = sortedBillsAll.filter((b) => b.kind === 'tax_invoice');
  const purchaseBills = sortedBillsAll.filter((b) => b.kind === 'purchase');
  const proformas = sortedBillsAll.filter((b) => b.kind === 'proforma');

  const invoiceCountByParty = new Map<string, number>();
  for (const b of bills) {
    invoiceCountByParty.set(
      b.customerLedgerId,
      (invoiceCountByParty.get(b.customerLedgerId) ?? 0) + 1
    );
  }

  const partyLedgers = ledgers.filter(
    (l) =>
      l.groupId === DEFAULT_GROUP_IDS.SUNDRY_DEBTORS ||
      l.groupId === DEFAULT_GROUP_IDS.SUNDRY_CREDITORS
  );

  let toCollectPaise = 0;
  let toPayPaise = 0;
  const salesRepsSet = new Set<string>();

  const parties: CtrlPartySummary[] = partyLedgers.map((l) => {
    const isCustomer = l.groupId === DEFAULT_GROUP_IDS.SUNDRY_DEBTORS;
    const closingSignedPaise = balances.get(l.id)?.closing.signedPaise ?? 0;
    if (closingSignedPaise > 0) {
      toCollectPaise = addPaise(toCollectPaise, closingSignedPaise);
    } else if (closingSignedPaise < 0) {
      toPayPaise = addPaise(toPayPaise, -closingSignedPaise);
    }
    const salesRepName = l.party?.salesRepName?.trim() || company.name;
    salesRepsSet.add(salesRepName);

    return {
      ledger: l,
      partyType: isCustomer ? 'Customer' : 'Supplier',
      companyName: l.party?.companyName?.trim() || l.name,
      representativeName: l.party?.representativeName?.trim() || l.name,
      phone: l.party?.phone?.trim() || '-',
      email: l.party?.email?.trim() || '',
      country: l.party?.country?.trim() || 'India',
      address: l.party?.address?.trim() || '',
      gstin: l.party?.gstin?.trim() || '',
      salesRepName,
      isLost: Boolean(l.party?.isLost),
      invoiceCount: invoiceCountByParty.get(l.id) ?? 0,
      closingSignedPaise,
      createdAt: l.createdAt,
    };
  });

  for (const m of rawTeam) {
    if (m.name.trim()) salesRepsSet.add(m.name.trim());
  }
  for (const b of bills) {
    if (b.salesRepName?.trim()) salesRepsSet.add(b.salesRepName.trim());
  }

  const banks = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.BANK_ACCOUNTS);
  const defaultBank =
    banks.find((b) => b.bank?.isDefaultBank) ??
    banks.find((b) => b.id === taxSettings.defaultBankLedgerId) ??
    banks[0];

  const stockEval = evaluateStockPortfolio({
    items: stockItems,
    vouchers: activeVouchers,
    voucherTypes: vTypes,
    stockLines,
    fromDateIso: company.booksBeginIso,
    toDateIso: nowIso > company.booksBeginIso ? nowIso : company.booksBeginIso,
  });
  const evalMap = new Map(stockEval.map((e) => [e.item.id, e]));
  const unitsById = new Map(units.map((u) => [u.id, u]));
  const godownsById = new Map(godowns.map((g) => [g.id, g]));

  const items: CtrlItemSummary[] = stockItems.map((item) => {
    const val = evalMap.get(item.id);
    const unit = unitsById.get(item.unitId);
    const godown = item.openingGodownId ? godownsById.get(item.openingGodownId) : godowns[0];
    return {
      item,
      unitSymbol: unit?.symbol ?? 'NOS',
      currentQtyMilli: val?.closingQtyMilli ?? item.openingQtyMilli,
      currentValuePaise: val?.closingValuePaise ?? item.openingValuePaise,
      taxKind: item.taxKind ?? 'GST',
      supplyType: item.supplyType ?? 'Goods',
      godownName: item.godownName ?? godown?.name ?? 'Main',
    };
  });

  // Revenue calculations (current month vs previous month)
  const [yStr, mStr] = nowIso.split('-');
  const curYear = Number(yStr || '2026');
  const curMonth = Number(mStr || '12');
  const curPrefix = `${String(curYear).padStart(4, '0')}-${String(curMonth).padStart(2, '0')}`;
  const prevYear = curMonth === 1 ? curYear - 1 : curYear;
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
  const prevPrefix = `${String(prevYear).padStart(4, '0')}-${String(prevMonth).padStart(2, '0')}`;

  let overallRevenuePaise = 0;
  let currentMonthRevenuePaise = 0;
  let currentMonthBillsCount = 0;
  let prevMonthRevenuePaise = 0;
  let prevMonthBillsCount = 0;
  let approvedBillsCount = 0;
  let pendingApprovalCount = 0;
  let correctionBillsCount = 0;

  for (const b of bills) {
    overallRevenuePaise = addPaise(overallRevenuePaise, b.totalPaise);
    if (b.billingDateIso.startsWith(curPrefix)) {
      currentMonthRevenuePaise = addPaise(currentMonthRevenuePaise, b.totalPaise);
      currentMonthBillsCount += 1;
    } else if (b.billingDateIso.startsWith(prevPrefix)) {
      prevMonthRevenuePaise = addPaise(prevMonthRevenuePaise, b.totalPaise);
      prevMonthBillsCount += 1;
    }
    if (b.status === 'approved') approvedBillsCount += 1;
    else if (b.status === 'pending_approval') pendingApprovalCount += 1;
    else correctionBillsCount += 1;
  }

  const growthPercent =
    prevMonthRevenuePaise > 0
      ? Number(
          (
            ((currentMonthRevenuePaise - prevMonthRevenuePaise) / prevMonthRevenuePaise) *
            100
          ).toFixed(2)
        )
      : currentMonthRevenuePaise > 0
        ? 100
        : 0;

  const partiesWithoutBills = parties.filter((p) => !p.isLost && p.invoiceCount === 0);
  const lostParties = parties.filter((p) => p.isLost);
  const upcomingRenewals = bills.filter((b) => Boolean(b.renewalDateIso));

  const customFieldsRaw = Array.isArray(customFieldsRow?.value)
    ? (customFieldsRow.value as unknown[]).filter((x): x is string => typeof x === 'string')
    : ['Batch No.'];

  const godownNames = godowns.length > 0 ? godowns.map((g) => g.name) : ['Main'];

  return {
    company,
    metrics: {
      overallRevenuePaise,
      overallBillsCount: bills.length,
      currentMonthLabel: monthLabel(curMonth),
      currentMonthRevenuePaise,
      currentMonthBillsCount,
      prevMonthLabel: monthLabel(prevMonth),
      prevMonthRevenuePaise,
      prevMonthBillsCount,
      growthPercent,
      teamCount: rawTeam.length,
      totalPartiesCount: parties.length,
      partiesWithoutBillsCount: partiesWithoutBills.length,
      totalBillsCount: bills.length,
      proformaCount: proformas.length,
      approvedBillsCount,
      pendingApprovalCount,
      correctionBillsCount,
      toCollectPaise,
      toPayPaise,
    },
    teamMembers: [...rawTeam].sort((a, b) => a.name.localeCompare(b.name)),
    banks,
    defaultBankId: defaultBank?.id,
    parties,
    partiesWithoutBills,
    lostParties,
    items,
    customItemFields: customFieldsRaw.length > 0 ? customFieldsRaw : ['Batch No.'],
    units,
    godownNames,
    bills,
    purchaseBills,
    proformas,
    upcomingRenewals,
    salesReps: [...salesRepsSet].sort((a, b) => a.localeCompare(b)),
  };
}

export async function updateCtrlCompanyProfile(
  companyId: string,
  patch: {
    readonly name?: string;
    readonly mobile?: string;
    readonly email?: string;
    readonly website?: string;
    readonly gstin?: string;
    readonly pan?: string;
    readonly cin?: string;
    readonly msmeNumber?: string;
    readonly state?: string;
    readonly address?: string;
    readonly logoDataUrl?: string;
    readonly signatureDataUrl?: string;
  }
): Promise<CompanyRecord> {
  const regDb = getRegistryDb();
  const existing = await regDb.companies.get(companyId);
  if (!existing) throw new NotFoundError('Company', companyId);

  const nextName = patch.name?.trim() || existing.name;
  const updated: CompanyRecord = {
    ...existing,
    name: nextName,
    nameKey: toNameKey(nextName),
    mobile: patch.mobile !== undefined ? patch.mobile.trim() || undefined : existing.mobile,
    email: patch.email !== undefined ? patch.email.trim() || undefined : existing.email,
    website: patch.website !== undefined ? patch.website.trim() || undefined : existing.website,
    gstin:
      patch.gstin !== undefined ? patch.gstin.trim().toUpperCase() || undefined : existing.gstin,
    pan: patch.pan !== undefined ? patch.pan.trim().toUpperCase() || undefined : existing.pan,
    cin: patch.cin !== undefined ? patch.cin.trim().toUpperCase() || undefined : existing.cin,
    msmeNumber:
      patch.msmeNumber !== undefined
        ? patch.msmeNumber.trim().toUpperCase() || undefined
        : existing.msmeNumber,
    state: patch.state !== undefined ? patch.state.trim() || existing.state : existing.state,
    address: patch.address !== undefined ? patch.address.trim() : existing.address,
    logoDataUrl:
      patch.logoDataUrl !== undefined ? patch.logoDataUrl || undefined : existing.logoDataUrl,
    signatureDataUrl:
      patch.signatureDataUrl !== undefined
        ? patch.signatureDataUrl || undefined
        : existing.signatureDataUrl,
    updatedAt: new Date().toISOString(),
  };

  await regDb.companies.put(updated);
  const cDb = getCompanyDb(updated.dbName);
  await cDb.companies.put(updated);
  return updated;
}

export async function upsertCtrlBankAccount(
  dbName: string,
  input: {
    readonly ledgerId?: string;
    readonly bankName: string;
    readonly accountHolderName: string;
    readonly accountNumber: string;
    readonly ifsc: string;
    readonly swiftCode?: string;
    readonly branchName?: string;
    readonly isDefaultBank?: boolean;
  }
): Promise<LedgerRecord> {
  const ledgers = await listLedgers(dbName);
  const existingBanks = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.BANK_ACCOUNTS);

  const label = `${input.bankName.trim()} (${input.accountNumber.slice(-4) || 'Bank'})`;
  const bankDetails = {
    bankName: input.bankName.trim(),
    accountHolderName: input.accountHolderName.trim(),
    accountNumber: input.accountNumber.trim(),
    ifsc: input.ifsc.trim().toUpperCase(),
    swiftCode: input.swiftCode?.trim().toUpperCase() || undefined,
    branchName: input.branchName?.trim() || undefined,
    isDefaultBank: Boolean(input.isDefaultBank),
  };

  if (input.isDefaultBank) {
    for (const b of existingBanks) {
      if (b.id !== input.ledgerId && b.bank?.isDefaultBank) {
        await updateLedger(dbName, b.id, {
          bank: { ...b.bank, isDefaultBank: false },
        });
      }
    }
  }

  let saved: LedgerRecord;
  if (input.ledgerId) {
    saved = await updateLedger(dbName, input.ledgerId, {
      name: label,
      bank: bankDetails,
    });
  } else {
    saved = await createLedger(dbName, {
      name: label,
      groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
      openingBalancePaise: 0,
      bank: bankDetails,
    });
  }

  if (input.isDefaultBank) {
    await saveCompanyTaxSettings(dbName, { defaultBankLedgerId: saved.id });
  }
  return saved;
}

export async function setDefaultCtrlBank(dbName: string, ledgerId: string): Promise<void> {
  const ledgers = await listLedgers(dbName);
  const banks = ledgers.filter((l) => l.groupId === DEFAULT_GROUP_IDS.BANK_ACCOUNTS);
  for (const b of banks) {
    const nextFlag = b.id === ledgerId;
    if (Boolean(b.bank?.isDefaultBank) !== nextFlag) {
      await updateLedger(dbName, b.id, {
        bank: { ...b.bank, isDefaultBank: nextFlag },
      });
    }
  }
  await saveCompanyTaxSettings(dbName, { defaultBankLedgerId: ledgerId });
}

export async function upsertCtrlParty(
  dbName: string,
  input: {
    readonly ledgerId?: string;
    readonly partyType: 'Customer' | 'Supplier';
    readonly name: string;
    readonly companyName?: string;
    readonly phone: string;
    readonly email: string;
    readonly country?: string;
    readonly address?: string;
    readonly gstin?: string;
    readonly salesRepName?: string;
    readonly openingBalancePaise: Paise;
    readonly balanceMode: 'collect' | 'pay';
  }
): Promise<LedgerRecord> {
  const groupId =
    input.partyType === 'Customer'
      ? DEFAULT_GROUP_IDS.SUNDRY_DEBTORS
      : DEFAULT_GROUP_IDS.SUNDRY_CREDITORS;

  const displayName = input.companyName?.trim() || input.name.trim();
  const side = input.balanceMode === 'collect' ? 'Dr' : 'Cr';

  const gstRegType: 'Regular' | 'Unregistered' = input.gstin?.trim() ? 'Regular' : 'Unregistered';

  const partyPayload = {
    companyName: input.companyName?.trim() || displayName,
    representativeName: input.name.trim(),
    phone: input.phone.trim(),
    email: input.email.trim(),
    country: input.country?.trim() || 'India',
    address: input.address?.trim() || undefined,
    gstin: input.gstin?.trim().toUpperCase() || undefined,
    gstRegistrationType: gstRegType,
    salesRepName: input.salesRepName?.trim() || undefined,
  };

  if (input.ledgerId) {
    return updateLedger(dbName, input.ledgerId, {
      name: displayName,
      groupId,
      openingBalancePaise: input.openingBalancePaise,
      openingBalanceSide: side,
      isBillWise: true,
      party: partyPayload,
    });
  }

  return createLedger(dbName, {
    name: displayName,
    groupId,
    openingBalancePaise: input.openingBalancePaise,
    openingBalanceSide: side,
    isBillWise: true,
    party: partyPayload,
  });
}

export async function setCtrlPartyLost(
  dbName: string,
  ledger: LedgerRecord,
  isLost: boolean
): Promise<void> {
  await updateLedger(dbName, ledger.id, {
    party: {
      ...ledger.party,
      isLost,
    },
  });
}

export async function deleteCtrlLedgerSafe(dbName: string, ledgerId: string): Promise<void> {
  await softDeleteLedger(dbName, ledgerId);
}

export async function ensureUnitBySymbol(dbName: string, symbol: string): Promise<UnitRecord> {
  const clean = symbol.trim() || 'NOS';
  const units = await listUnits(dbName);
  const found = units.find((u) => u.symbol.toLowerCase() === clean.toLowerCase());
  if (found) return found;
  return createUnit(dbName, {
    name: clean,
    symbol: clean,
    decimalPlaces: 2,
  });
}

export async function upsertCtrlItem(
  dbName: string,
  input: {
    readonly itemId?: string;
    readonly name: string;
    readonly hsnCode?: string;
    readonly qtyMilli: number;
    readonly ratePaise: Paise;
    readonly unitSymbol: string;
    readonly godownName?: string;
    readonly taxKind: 'GST' | 'VAT';
    readonly gstRateBps: number;
    readonly supplyType: 'Goods' | 'Services';
    readonly customFields?: Readonly<Record<string, string>>;
  }
): Promise<StockItemRecord> {
  const unit = await ensureUnitBySymbol(dbName, input.unitSymbol);
  const godowns = await listGodowns(dbName);
  let targetGodown = godowns.find(
    (g) => g.name.toLowerCase() === (input.godownName?.trim() || 'Main').toLowerCase()
  );
  if (!targetGodown && input.godownName?.trim()) {
    targetGodown = await createGodown(dbName, { name: input.godownName.trim() });
  }

  const db = getCompanyDb(dbName);
  const openingValuePaise = computeStockLineAmountPaise(input.qtyMilli, input.ratePaise, 0);

  let saved: StockItemRecord;
  if (input.itemId) {
    saved = await updateStockItem(dbName, input.itemId, {
      name: input.name.trim(),
      hsnCode: input.hsnCode?.trim() || undefined,
      unitId: unit.id,
      gstRateBps: input.gstRateBps,
      openingQtyMilli: input.qtyMilli,
      openingRatePaise: input.ratePaise,
      openingValuePaise,
      openingGodownId: targetGodown?.id ?? DEFAULT_GODOWN_ID,
    });
  } else {
    saved = await createStockItem(dbName, {
      name: input.name.trim(),
      hsnCode: input.hsnCode?.trim() || undefined,
      unitId: unit.id,
      gstRateBps: input.gstRateBps,
      openingQtyMilli: input.qtyMilli,
      openingRatePaise: input.ratePaise,
      openingValuePaise,
      openingGodownId: targetGodown?.id ?? DEFAULT_GODOWN_ID,
    });
  }

  const enriched: StockItemRecord = {
    ...saved,
    taxKind: input.taxKind,
    supplyType: input.supplyType,
    godownName: input.godownName?.trim() || targetGodown?.name || 'Main',
    customFields: input.customFields,
  };
  await db.stockItems.put(enriched);
  return enriched;
}

export async function deleteCtrlItem(dbName: string, itemId: string): Promise<void> {
  await softDeleteStockItem(dbName, itemId);
}

export async function saveCtrlCustomItemFields(
  dbName: string,
  fields: readonly string[]
): Promise<void> {
  const db = getCompanyDb(dbName);
  const clean = [...new Set(fields.map((f) => f.trim()).filter(Boolean))];
  await db.settings.put({
    key: CUSTOM_ITEM_FIELDS_KEY,
    value: clean.length > 0 ? clean : ['Batch No.'],
  });
}

export interface SaveCtrlBillInput {
  readonly billId?: string;
  readonly kind: CtrlBillKind;
  readonly customerLedgerId: string;
  readonly bankLedgerId?: string;
  readonly taxType: 'intra' | 'inter';
  readonly billingDateIso: IsoDate;
  readonly renewalDateIso?: IsoDate;
  readonly invoiceTemplate: CtrlInvoiceTemplate;
  readonly status?: CtrlBillStatus;
  readonly salesRepName?: string;
  readonly addToBill: boolean;
  readonly consigneeName?: string;
  readonly consigneeAddress?: string;
  readonly dispatchDetails?: string;
  readonly orderNo?: string;
  readonly supplierInvoiceNo?: string;
  readonly billAttachmentDataUrl?: string;
  readonly scannedQrRaw?: string;
  readonly remark?: string;
  readonly lines: readonly {
    readonly stockItemId?: string;
    readonly itemName: string;
    readonly qtyMilli: number;
    readonly ratePaise: Paise;
    readonly unitSymbol: string;
    readonly hsnCode?: string;
    readonly godownName?: string;
    readonly gstRateBps: number;
    readonly batchNo?: string;
    readonly customFields?: Readonly<Record<string, string>>;
  }[];
}

async function ensureSalesAndTaxLedgers(dbName: string, needsTax: boolean) {
  let ledgers = await listLedgers(dbName);
  let sales = ledgers.find((l) => l.groupId === DEFAULT_GROUP_IDS.SALES_ACCOUNTS);
  if (!sales) {
    sales = await createLedger(dbName, {
      name: 'Sales Account',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
    });
    ledgers = [...ledgers, sales];
  }

  if (needsTax) {
    await createStandardTaxLedgers(dbName, { includeTds: false });
    ledgers = await listLedgers(dbName);
  }

  const cgst = ledgers.find((l) => l.taxLedgerRole === 'cgst_output');
  const sgst = ledgers.find((l) => l.taxLedgerRole === 'sgst_output');
  const igst = ledgers.find((l) => l.taxLedgerRole === 'igst_output');
  return { sales, cgst, sgst, igst };
}

async function ensurePurchaseAndTaxLedgers(dbName: string, needsTax: boolean) {
  let ledgers = await listLedgers(dbName);
  let purchase = ledgers.find((l) => l.groupId === DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS);
  if (!purchase) {
    purchase = await createLedger(dbName, {
      name: 'Purchase Account',
      groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      openingBalancePaise: 0,
    });
    ledgers = [...ledgers, purchase];
  }

  if (needsTax) {
    await createStandardTaxLedgers(dbName, { includeTds: false });
    ledgers = await listLedgers(dbName);
  }

  const cgst = ledgers.find((l) => l.taxLedgerRole === 'cgst_input');
  const sgst = ledgers.find((l) => l.taxLedgerRole === 'sgst_input');
  const igst = ledgers.find((l) => l.taxLedgerRole === 'igst_input');
  return { purchase, cgst, sgst, igst };
}

export async function saveCtrlBill(
  company: CompanyRecord,
  input: SaveCtrlBillInput
): Promise<CtrlBillRecord> {
  if (input.lines.length === 0) {
    throw new ValidationError('Add at least one item row to create a bill.');
  }

  const db = getCompanyDb(company.dbName);
  const nowIso = new Date().toISOString();
  const [ledgers, existingBills, units] = await Promise.all([
    listLedgers(company.dbName),
    db.ctrlBills.toArray(),
    listUnits(company.dbName),
  ]);

  const customer = ledgers.find((l) => l.id === input.customerLedgerId);
  if (!customer) throw new NotFoundError('Customer', input.customerLedgerId);

  const computedLines: CtrlBillLineRecord[] = input.lines.map((line) => {
    const taxablePaise = roundHalfUpRatio(line.ratePaise, line.qtyMilli, QTY_SCALE);
    const taxPaise = roundHalfUpRatio(taxablePaise, line.gstRateBps, 10_000);
    return {
      id: generateUuid(),
      stockItemId: line.stockItemId,
      itemName: line.itemName.trim() || 'Item',
      qtyMilli: line.qtyMilli,
      ratePaise: line.ratePaise,
      unitSymbol: line.unitSymbol || 'NOS',
      hsnCode: line.hsnCode?.trim() || undefined,
      godownName: line.godownName?.trim() || undefined,
      gstRateBps: line.gstRateBps,
      batchNo: line.batchNo?.trim() || undefined,
      customFields: line.customFields,
      taxablePaise,
      taxPaise,
      totalPaise: addPaise(taxablePaise, taxPaise),
    };
  });

  const taxablePaise = computedLines.reduce((s, l) => addPaise(s, l.taxablePaise), 0);
  const taxPaise = computedLines.reduce((s, l) => addPaise(s, l.taxPaise), 0);
  const totalPaise = addPaise(taxablePaise, taxPaise);
  if (totalPaise <= 0) {
    throw new ValidationError('Bill total must be greater than zero.');
  }

  const existing = input.billId ? existingBills.find((b) => b.id === input.billId) : undefined;
  const year = input.billingDateIso.slice(0, 4) || '2026';
  const sameKindCount =
    existingBills.filter((b) => b.kind === input.kind && !b.isDeleted).length + 1;
  const prefix =
    input.kind === 'proforma' ? 'PI-INV' : input.kind === 'purchase' ? 'PUR-INV' : 'TAX-INV';
  const billNumber =
    existing?.billNumber ?? `${prefix}-${year}-${String(sameKindCount).padStart(3, '0')}`;

  let voucherId = existing?.voucherId;
  if ((input.kind === 'tax_invoice' || input.kind === 'purchase') && input.addToBill) {
    const isPurchase = input.kind === 'purchase';
    const defaultUnitId = units[0]?.id ?? (await ensureUnitBySymbol(company.dbName, 'NOS')).id;

    let draft: VoucherDraft;
    if (isPurchase) {
      const { purchase, cgst, sgst, igst } = await ensurePurchaseAndTaxLedgers(
        company.dbName,
        taxPaise > 0
      );

      const entries: { ledgerId: string; side: 'Dr' | 'Cr'; amountPaise: Paise }[] = [];
      if (taxablePaise > 0) {
        entries.push({ ledgerId: purchase.id, side: 'Dr', amountPaise: taxablePaise });
      }
      if (taxPaise > 0) {
        if (input.taxType === 'intra' && cgst && sgst) {
          const cgstAmt = Math.floor(taxPaise / 2);
          const sgstAmt = taxPaise - cgstAmt;
          if (cgstAmt > 0) entries.push({ ledgerId: cgst.id, side: 'Dr', amountPaise: cgstAmt });
          if (sgstAmt > 0) entries.push({ ledgerId: sgst.id, side: 'Dr', amountPaise: sgstAmt });
        } else if (igst) {
          entries.push({ ledgerId: igst.id, side: 'Dr', amountPaise: taxPaise });
        } else {
          entries[0] = { ledgerId: purchase.id, side: 'Dr', amountPaise: totalPaise };
        }
      }
      entries.push({ ledgerId: customer.id, side: 'Cr', amountPaise: totalPaise });

      const stockLines = computedLines
        .filter((l) => Boolean(l.stockItemId))
        .map((l) => ({
          stockItemId: l.stockItemId as string,
          godownId: DEFAULT_GODOWN_ID,
          direction: 'in' as const,
          enteredQtyMilli: l.qtyMilli,
          enteredUnitId: defaultUnitId,
          baseQtyMilli: l.qtyMilli,
          ratePaise: l.ratePaise,
          discountBps: 0,
          amountPaise: l.taxablePaise,
        }));

      draft = {
        voucherTypeCode: 'PURCHASE',
        dateIso: input.billingDateIso,
        voucherNumber: billNumber,
        referenceNo: input.supplierInvoiceNo?.trim() || input.orderNo?.trim() || undefined,
        narration:
          input.remark?.trim() ||
          `Purchase Bill ${input.supplierInvoiceNo?.trim() || billNumber} - ${customer.name}`,
        entries,
        stockLines: stockLines.length > 0 ? stockLines : undefined,
        billAllocations: customer.isBillWise
          ? [
              {
                ledgerId: customer.id,
                side: 'Cr',
                type: 'New Ref',
                refName: input.supplierInvoiceNo?.trim() || billNumber,
                amountPaise: totalPaise,
              },
            ]
          : undefined,
      };
    } else {
      const { sales, cgst, sgst, igst } = await ensureSalesAndTaxLedgers(
        company.dbName,
        taxPaise > 0
      );

      const entries: { ledgerId: string; side: 'Dr' | 'Cr'; amountPaise: Paise }[] = [
        { ledgerId: customer.id, side: 'Dr', amountPaise: totalPaise },
      ];
      if (taxablePaise > 0) {
        entries.push({ ledgerId: sales.id, side: 'Cr', amountPaise: taxablePaise });
      }
      if (taxPaise > 0) {
        if (input.taxType === 'intra' && cgst && sgst) {
          const cgstAmt = Math.floor(taxPaise / 2);
          const sgstAmt = taxPaise - cgstAmt;
          if (cgstAmt > 0) entries.push({ ledgerId: cgst.id, side: 'Cr', amountPaise: cgstAmt });
          if (sgstAmt > 0) entries.push({ ledgerId: sgst.id, side: 'Cr', amountPaise: sgstAmt });
        } else if (igst) {
          entries.push({ ledgerId: igst.id, side: 'Cr', amountPaise: taxPaise });
        } else {
          // Fallback: credit Sales if tax ledger unavailable
          entries[1] = { ledgerId: sales.id, side: 'Cr', amountPaise: totalPaise };
        }
      }

      const stockLines = computedLines
        .filter((l) => Boolean(l.stockItemId))
        .map((l) => ({
          stockItemId: l.stockItemId as string,
          godownId: DEFAULT_GODOWN_ID,
          direction: 'out' as const,
          enteredQtyMilli: l.qtyMilli,
          enteredUnitId: defaultUnitId,
          baseQtyMilli: l.qtyMilli,
          ratePaise: l.ratePaise,
          discountBps: 0,
          amountPaise: l.taxablePaise,
        }));

      draft = {
        voucherTypeCode: 'SALES',
        dateIso: input.billingDateIso,
        voucherNumber: billNumber,
        referenceNo: input.orderNo?.trim() || undefined,
        narration: input.remark?.trim() || `Tax Invoice ${billNumber} - ${customer.name}`,
        entries,
        stockLines: stockLines.length > 0 ? stockLines : undefined,
        billAllocations: customer.isBillWise
          ? [
              {
                ledgerId: customer.id,
                side: 'Dr',
                type: 'New Ref',
                refName: billNumber,
                amountPaise: totalPaise,
              },
            ]
          : undefined,
      };
    }

    if (voucherId) {
      await updateVoucher(company.dbName, voucherId, draft);
    } else {
      const savedVoucher = await createVoucher(company.dbName, draft);
      voucherId = savedVoucher.voucher.id;
    }
  }

  const record: CtrlBillRecord = {
    id: existing?.id ?? generateUuid(),
    kind: input.kind,
    billNumber,
    voucherId,
    companyId: company.id,
    customerLedgerId: customer.id,
    customerName: customer.party?.companyName?.trim() || customer.name,
    bankLedgerId: input.bankLedgerId,
    taxType: input.taxType,
    billingDateIso: input.billingDateIso,
    renewalDateIso: input.renewalDateIso?.trim() || undefined,
    invoiceTemplate: input.invoiceTemplate,
    status: input.status ?? existing?.status ?? 'approved',
    salesRepName: input.salesRepName?.trim() || customer.party?.salesRepName || company.name,
    addToBill: input.addToBill,
    consigneeName: input.consigneeName?.trim() || undefined,
    consigneeAddress: input.consigneeAddress?.trim() || undefined,
    dispatchDetails: input.dispatchDetails?.trim() || undefined,
    orderNo: input.orderNo?.trim() || undefined,
    supplierInvoiceNo: input.supplierInvoiceNo?.trim() || undefined,
    billAttachmentDataUrl: input.billAttachmentDataUrl || undefined,
    scannedQrRaw: input.scannedQrRaw?.trim() || undefined,
    remark: input.remark?.trim() || undefined,
    taxablePaise,
    taxPaise,
    roundOffPaise: 0,
    totalPaise,
    lines: computedLines,
    createdByName: existing?.createdByName ?? 'Super Admin',
    isDeleted: false,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  await db.ctrlBills.put(record);
  return record;
}

export async function updateCtrlBillStatus(
  dbName: string,
  billId: string,
  status: CtrlBillStatus
): Promise<void> {
  const db = getCompanyDb(dbName);
  const existing = await db.ctrlBills.get(billId);
  if (!existing || existing.isDeleted) return;
  await db.ctrlBills.put({
    ...existing,
    status,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteCtrlBill(dbName: string, billId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const existing = await db.ctrlBills.get(billId);
  if (!existing || existing.isDeleted) return;

  if (existing.voucherId) {
    try {
      await softDeleteVoucher(dbName, existing.voucherId);
    } catch {
      // ignore if voucher already removed
    }
  }
  await db.ctrlBills.put({
    ...existing,
    isDeleted: true,
    updatedAt: new Date().toISOString(),
  });
}

export async function convertProformaToTaxInvoice(
  company: CompanyRecord,
  proformaId: string
): Promise<CtrlBillRecord> {
  const db = getCompanyDb(company.dbName);
  const proforma = await db.ctrlBills.get(proformaId);
  if (!proforma || proforma.isDeleted) {
    throw new NotFoundError('Proforma Invoice', proformaId);
  }

  return saveCtrlBill(company, {
    kind: 'tax_invoice',
    customerLedgerId: proforma.customerLedgerId,
    bankLedgerId: proforma.bankLedgerId,
    taxType: proforma.taxType,
    billingDateIso: todayIso(),
    renewalDateIso: proforma.renewalDateIso,
    invoiceTemplate: proforma.invoiceTemplate,
    status: 'approved',
    salesRepName: proforma.salesRepName,
    addToBill: true,
    consigneeName: proforma.consigneeName,
    consigneeAddress: proforma.consigneeAddress,
    dispatchDetails: proforma.dispatchDetails,
    orderNo: proforma.orderNo,
    remark: proforma.remark,
    lines: proforma.lines,
  });
}

export async function upsertCtrlTeamMember(
  dbName: string,
  input: {
    readonly id?: string;
    readonly name: string;
    readonly email: string;
    readonly role: CtrlTeamRole;
    readonly approvalMode: CtrlTeamApprovalMode;
  }
): Promise<CtrlTeamMemberRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const cleanName = input.name.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanName || !cleanEmail) {
    throw new ValidationError('Member name and email are required.');
  }

  const existing = input.id ? await db.ctrlTeamMembers.get(input.id) : undefined;
  const record: CtrlTeamMemberRecord = {
    id: existing?.id ?? generateUuid(),
    name: cleanName,
    email: cleanEmail,
    role: input.role,
    approvalMode: input.approvalMode,
    isDeleted: false,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  await db.ctrlTeamMembers.put(record);
  return record;
}

export async function deleteCtrlTeamMember(dbName: string, memberId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const existing = await db.ctrlTeamMembers.get(memberId);
  if (!existing || existing.isDeleted) return;
  await db.ctrlTeamMembers.put({
    ...existing,
    isDeleted: true,
    updatedAt: new Date().toISOString(),
  });
}
