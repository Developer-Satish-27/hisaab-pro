import { computeAllLedgerBalances } from '../../accounting/balances';
import {
  computeDueDateIso,
  DEFAULT_AGEING_BOUNDARIES,
  normalizeAgeingBoundaries,
} from '../../accounting/bills';
import { evaluateStockPortfolio } from '../../accounting/stock';
import type {
  AuditLogRecord,
  BillRefRecord,
  CompanyRecord,
  FinancialYearRecord,
  GodownRecord,
  GstRateRuleRecord,
  GstRoundingPolicy,
  HsnSacRecord,
  LedgerRecord,
  StockGroupRecord,
  StockItemRecord,
  StockLineRecord,
  StockValuationMethod,
  TdsEntryRecord,
  TdsNatureRecord,
  UnitRecord,
  VoucherCounterRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../../accounting/types';
import {
  formatVoucherNumber,
  validateVoucher,
  type VoucherDraft,
  type VoucherIssue,
} from '../../accounting/vouchers';
import { assertIsoDate, compareIsoDates, isDateInRange, type IsoDate } from '../../core/dates';
import { DuplicateNameError, NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { addPaise, type Paise } from '../../core/money';
import { getCompanyDb } from '../db/dbManager';

const LOCK_DATE_KEY = 'lockDateIso';
const AGEING_BUCKETS_KEY = 'ageingBucketDays';

export interface VoucherWithDetails {
  readonly voucher: VoucherRecord;
  readonly entries: readonly VoucherEntryRecord[];
  readonly voucherType: VoucherTypeRecord;
  readonly billRefs?: readonly BillRefRecord[];
  readonly stockLines?: readonly StockLineRecord[];
  readonly gstLines?: readonly VoucherGstLineRecord[];
  readonly tdsEntry?: TdsEntryRecord;
}

export interface SaveVoucherResult {
  readonly voucher: VoucherRecord;
  readonly entries: readonly VoucherEntryRecord[];
  readonly billRefs: readonly BillRefRecord[];
  readonly stockLines: readonly StockLineRecord[];
  readonly gstLines: readonly VoucherGstLineRecord[];
  readonly tdsEntry?: TdsEntryRecord;
  readonly warnings: readonly VoucherIssue[];
}

function buildVoucherValidationError(issues: readonly VoucherIssue[]): ValidationError {
  const first = issues[0];
  return new ValidationError(
    first ? `Voucher validation failed: ${first.code}` : 'Invalid voucher',
    {
      issueCode: first?.code ?? 'INVALID_VOUCHER',
      ledgerName: first?.ledgerName ?? '',
    }
  );
}

export async function getLockDate(dbName: string): Promise<IsoDate | null> {
  const db = getCompanyDb(dbName);
  const row = await db.settings.get(LOCK_DATE_KEY);
  return typeof row?.value === 'string' && row.value.length > 0 ? row.value : null;
}

export async function setLockDate(dbName: string, lockDateIso: IsoDate | null): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const normalized =
    lockDateIso && lockDateIso.trim().length > 0
      ? assertIsoDate(lockDateIso.trim(), 'lockDateIso')
      : null;

  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    const prevRow = await db.settings.get(LOCK_DATE_KEY);
    if (normalized) {
      await db.settings.put({ key: LOCK_DATE_KEY, value: normalized });
    } else {
      await db.settings.delete(LOCK_DATE_KEY);
    }
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'settings',
      entityId: LOCK_DATE_KEY,
      action: 'update',
      summary: normalized ? `Set voucher lock date to ${normalized}` : 'Cleared voucher lock date',
      beforeJson: JSON.stringify(prevRow?.value ?? null),
      afterJson: JSON.stringify(normalized),
      timestamp: nowIso,
    });
  });
}

export async function listFinancialYears(dbName: string): Promise<FinancialYearRecord[]> {
  const db = getCompanyDb(dbName);
  return db.financialYears.orderBy('startIso').toArray();
}

export async function listVoucherTypes(dbName: string): Promise<VoucherTypeRecord[]> {
  const db = getCompanyDb(dbName);
  return db.voucherTypes.toArray();
}

export async function previewNextVoucherNumber(
  dbName: string,
  voucherTypeCode: VoucherTypeCode,
  dateIso: IsoDate
): Promise<string> {
  const db = getCompanyDb(dbName);
  const [vTypes, fys] = await Promise.all([db.voucherTypes.toArray(), db.financialYears.toArray()]);
  const vType = vTypes.find((t) => t.code === voucherTypeCode);
  if (!vType) return '';

  const fy =
    fys.find((f) => isDateInRange(dateIso, f.startIso, f.endIso)) ?? fys.find((f) => f.isActive);
  if (!fy) return '';

  const counter = await db.voucherCounters
    .where('[voucherTypeId+financialYearId]')
    .equals([vType.id, fy.id])
    .first();

  const seq = counter?.nextNumber ?? 1;
  return formatVoucherNumber(vType.numberingPrefix, fy.label, seq);
}

export async function getAgeingBuckets(dbName: string): Promise<number[]> {
  const db = getCompanyDb(dbName);
  const row = await db.settings.get(AGEING_BUCKETS_KEY);
  if (Array.isArray(row?.value)) {
    try {
      return normalizeAgeingBoundaries(row.value.map(Number));
    } catch {
      return [...DEFAULT_AGEING_BOUNDARIES];
    }
  }
  return [...DEFAULT_AGEING_BOUNDARIES];
}

export async function setAgeingBuckets(
  dbName: string,
  boundaries: readonly number[]
): Promise<number[]> {
  const normalized = normalizeAgeingBoundaries(boundaries);
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    const prevRow = await db.settings.get(AGEING_BUCKETS_KEY);
    await db.settings.put({ key: AGEING_BUCKETS_KEY, value: normalized });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'settings',
      entityId: AGEING_BUCKETS_KEY,
      action: 'update',
      summary: `Updated ageing buckets to [${normalized.join(', ')}] days`,
      beforeJson: JSON.stringify(prevRow?.value ?? DEFAULT_AGEING_BOUNDARIES),
      afterJson: JSON.stringify(normalized),
      timestamp: nowIso,
    });
  });

  return normalized;
}

export async function listBillRefs(dbName: string): Promise<BillRefRecord[]> {
  const db = getCompanyDb(dbName);
  return db.billRefs.toArray();
}

export interface RawReportDataset {
  readonly financialYears: FinancialYearRecord[];
  readonly voucherTypes: VoucherTypeRecord[];
  readonly vouchers: VoucherRecord[];
  readonly entries: VoucherEntryRecord[];
  readonly billRefs: BillRefRecord[];
  readonly units: UnitRecord[];
  readonly stockGroups: StockGroupRecord[];
  readonly godowns: GodownRecord[];
  readonly stockItems: StockItemRecord[];
  readonly stockLines: StockLineRecord[];
  readonly valuationMethod: StockValuationMethod;
  readonly hsnSac: HsnSacRecord[];
  readonly gstRates: GstRateRuleRecord[];
  readonly voucherGstLines: VoucherGstLineRecord[];
  readonly tdsNatures: TdsNatureRecord[];
  readonly tdsEntries: TdsEntryRecord[];
  readonly gstRoundingPolicy: GstRoundingPolicy;
  readonly gstDefaultRateBps: number;
  readonly defaultInvoiceBankLedgerId?: string;
}

export async function loadReportRawVouchers(dbName: string): Promise<RawReportDataset> {
  const db = getCompanyDb(dbName);
  const [
    financialYears,
    voucherTypes,
    vouchers,
    entries,
    billRefs,
    units,
    stockGroups,
    godowns,
    stockItems,
    stockLines,
    valRow,
    hsnSac,
    gstRates,
    voucherGstLines,
    tdsNatures,
    tdsEntries,
    roundingRow,
    defaultRateRow,
    bankRow,
  ] = await Promise.all([
    db.financialYears.orderBy('startIso').toArray(),
    db.voucherTypes.toArray(),
    db.vouchers.toArray(),
    db.voucherEntries.toArray(),
    db.billRefs.toArray(),
    db.units.toArray(),
    db.stockGroups.toArray(),
    db.godowns.toArray(),
    db.stockItems.toArray(),
    db.stockLines.toArray(),
    db.settings.get('stockValuationMethod'),
    db.hsnSac.filter((r) => !r.isDeleted).toArray(),
    db.gstRates.filter((r) => !r.isDeleted).toArray(),
    db.voucherGstLines.toArray(),
    db.tdsNatures.filter((r) => !r.isDeleted).toArray(),
    db.tdsEntries.toArray(),
    db.settings.get('gstRoundingPolicy'),
    db.settings.get('gstDefaultRateBps'),
    db.settings.get('defaultInvoiceBankLedgerId'),
  ]);
  const valuationMethod: StockValuationMethod =
    valRow?.value === 'fifo' ? 'fifo' : 'weighted_average';
  const gstRoundingPolicy: GstRoundingPolicy = roundingRow?.value === 'line' ? 'line' : 'invoice';
  const gstDefaultRateBps =
    typeof defaultRateRow?.value === 'number' && Number.isInteger(defaultRateRow.value)
      ? defaultRateRow.value
      : 1800;
  const defaultInvoiceBankLedgerId =
    typeof bankRow?.value === 'string' && bankRow.value.length > 0 ? bankRow.value : undefined;
  return {
    financialYears,
    voucherTypes,
    vouchers,
    entries,
    billRefs,
    units,
    stockGroups,
    godowns,
    stockItems,
    stockLines,
    valuationMethod,
    hsnSac,
    gstRates,
    voucherGstLines,
    tdsNatures,
    tdsEntries,
    gstRoundingPolicy,
    gstDefaultRateBps,
    defaultInvoiceBankLedgerId,
  };
}

function resolveBillRefsForVoucher(params: {
  readonly company: CompanyRecord;
  readonly draft: VoucherDraft;
  readonly voucherId: string;
  readonly voucherNumber: string;
  readonly ledgersById: ReadonlyMap<string, LedgerRecord>;
}): BillRefRecord[] {
  const { company, draft, voucherId, voucherNumber, ledgersById } = params;
  if (!company.features.enableBillWise) return [];

  const result: BillRefRecord[] = [];
  const explicitlyHandledKeys = new Set<string>();

  if (draft.billAllocations && draft.billAllocations.length > 0) {
    for (const alloc of draft.billAllocations) {
      const ledger = ledgersById.get(alloc.ledgerId);
      if (!ledger || !ledger.isBillWise) continue;
      const key = `${alloc.ledgerId}:${alloc.side}`;
      explicitlyHandledKeys.add(key);

      const creditDays = ledger.party?.creditPeriodDays ?? 0;
      const dueDateIso =
        alloc.type === 'New Ref'
          ? (alloc.dueDateIso ?? computeDueDateIso(draft.dateIso, creditDays))
          : alloc.dueDateIso;

      result.push({
        id: generateUuid(),
        ledgerId: alloc.ledgerId,
        voucherId,
        refName:
          alloc.type === 'On Account' ? alloc.refName.trim() || 'On Account' : alloc.refName.trim(),
        type: alloc.type,
        amountPaise: alloc.amountPaise,
        side: alloc.side,
        dueDateIso,
      });
    }
  }

  // Group remaining bill-wise entry sums so duplicate ledger rows combine cleanly
  const defaultSums = new Map<string, { ledger: LedgerRecord; side: 'Dr' | 'Cr'; total: Paise }>();
  for (const entry of draft.entries) {
    const ledger = ledgersById.get(entry.ledgerId);
    if (!ledger || !ledger.isBillWise) continue;
    const key = `${entry.ledgerId}:${entry.side}`;
    if (explicitlyHandledKeys.has(key)) continue;
    const prev = defaultSums.get(key);
    defaultSums.set(key, {
      ledger,
      side: entry.side,
      total: addPaise(prev?.total ?? 0, entry.amountPaise),
    });
  }

  const isInvoiceOrigin = draft.voucherTypeCode === 'SALES' || draft.voucherTypeCode === 'PURCHASE';

  for (const item of defaultSums.values()) {
    const creditDays = item.ledger.party?.creditPeriodDays ?? 0;
    result.push({
      id: generateUuid(),
      ledgerId: item.ledger.id,
      voucherId,
      refName: isInvoiceOrigin ? draft.referenceNo?.trim() || voucherNumber : 'On Account',
      type: isInvoiceOrigin ? 'New Ref' : 'On Account',
      amountPaise: item.total,
      side: item.side,
      dueDateIso: isInvoiceOrigin ? computeDueDateIso(draft.dateIso, creditDays) : undefined,
    });
  }

  return result;
}

export async function listVouchersWithEntries(
  dbName: string,
  options?: { readonly includeDeleted?: boolean }
): Promise<VoucherWithDetails[]> {
  const db = getCompanyDb(dbName);
  const [vouchers, entries, vTypes] = await Promise.all([
    db.vouchers.toArray(),
    db.voucherEntries.toArray(),
    db.voucherTypes.toArray(),
  ]);

  const typeMap = new Map(vTypes.map((vt) => [vt.id, vt]));
  const entriesByVoucher = new Map<string, VoucherEntryRecord[]>();

  for (const e of entries) {
    const list = entriesByVoucher.get(e.voucherId) ?? [];
    list.push(e);
    entriesByVoucher.set(e.voucherId, list);
  }

  for (const list of entriesByVoucher.values()) {
    list.sort((a, b) => a.sequence - b.sequence);
  }

  const includeDeleted = options?.includeDeleted ?? false;
  return vouchers
    .filter((v) => includeDeleted || !v.isDeleted)
    .sort((a, b) => {
      if (a.dateIso !== b.dateIso) return b.dateIso.localeCompare(a.dateIso);
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map((voucher) => {
      const vt = typeMap.get(voucher.voucherTypeId);
      if (!vt) {
        throw new NotFoundError('VoucherType', voucher.voucherTypeId);
      }
      return {
        voucher,
        entries: entriesByVoucher.get(voucher.id) ?? [],
        voucherType: vt,
      };
    });
}

export async function getVoucherWithEntries(
  dbName: string,
  voucherId: string
): Promise<VoucherWithDetails | undefined> {
  const db = getCompanyDb(dbName);
  const voucher = await db.vouchers.get(voucherId);
  if (!voucher || voucher.isDeleted) return undefined;
  const [entries, vt, billRefs, stockLines, gstLines, tdsRows] = await Promise.all([
    db.voucherEntries.where('voucherId').equals(voucher.id).toArray(),
    db.voucherTypes.get(voucher.voucherTypeId),
    db.billRefs.where('voucherId').equals(voucher.id).toArray(),
    db.stockLines.where('voucherId').equals(voucher.id).toArray(),
    db.voucherGstLines.where('voucherId').equals(voucher.id).toArray(),
    db.tdsEntries.where('voucherId').equals(voucher.id).toArray(),
  ]);
  if (!vt) return undefined;
  return {
    voucher,
    entries: [...entries].sort((a, b) => a.sequence - b.sequence),
    voucherType: vt,
    billRefs,
    stockLines: [...stockLines].sort((a, b) => a.sequence - b.sequence),
    gstLines: [...gstLines].sort((a, b) => a.sequence - b.sequence),
    tdsEntry: tdsRows[0],
  };
}

export async function listAuditLogs(dbName: string, entityId?: string): Promise<AuditLogRecord[]> {
  const db = getCompanyDb(dbName);
  const all = entityId
    ? await db.auditLog.where('entityId').equals(entityId).toArray()
    : await db.auditLog.toArray();
  return [...all].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function createVoucher(
  dbName: string,
  draft: VoucherDraft
): Promise<SaveVoucherResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [
      db.companies,
      db.financialYears,
      db.groups,
      db.ledgers,
      db.voucherTypes,
      db.voucherCounters,
      db.vouchers,
      db.voucherEntries,
      db.billRefs,
      db.stockItems,
      db.godowns,
      db.stockLines,
      db.voucherGstLines,
      db.tdsEntries,
      db.settings,
      db.auditLog,
    ],
    async () => {
      const [
        companies,
        fys,
        groups,
        ledgers,
        vTypes,
        allVouchers,
        allEntries,
        stockItems,
        godowns,
        allStockLines,
        lockRow,
      ] = await Promise.all([
        db.companies.toArray(),
        db.financialYears.toArray(),
        db.groups.toArray(),
        db.ledgers.toArray(),
        db.voucherTypes.toArray(),
        db.vouchers.toArray(),
        db.voucherEntries.toArray(),
        db.stockItems.toArray(),
        db.godowns.toArray(),
        db.stockLines.toArray(),
        db.settings.get(LOCK_DATE_KEY),
      ]);

      const company = companies[0];
      if (!company) throw new NotFoundError('Company', dbName);

      const vType = vTypes.find((t) => t.code === draft.voucherTypeCode);
      if (!vType) throw new NotFoundError('VoucherType', draft.voucherTypeCode);

      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;
      const existingBalances = computeAllLedgerBalances(ledgers, allEntries, allVouchers, groups);
      const stockSummaries =
        draft.stockLines && draft.stockLines.length > 0
          ? evaluateStockPortfolio({
              items: stockItems,
              vouchers: allVouchers,
              voucherTypes: vTypes,
              stockLines: allStockLines,
              fromDateIso: company.booksBeginIso,
              toDateIso: draft.dateIso,
            })
          : [];
      const existingStockQtyByItem = new Map(
        stockSummaries.map((s) => [s.item.id, s.closingQtyMilli])
      );

      const validation = validateVoucher(draft, {
        company,
        financialYears: fys,
        groups,
        ledgers,
        existingBalances,
        lockDateIso,
        stockItems: draft.stockLines && draft.stockLines.length > 0 ? stockItems : undefined,
        godowns: draft.stockLines && draft.stockLines.length > 0 ? godowns : undefined,
        existingStockQtyByItem,
      });

      if (!validation.valid || !validation.financialYear) {
        throw buildVoucherValidationError(validation.errors);
      }

      const fy = validation.financialYear;
      const counter = await db.voucherCounters
        .where('[voucherTypeId+financialYearId]')
        .equals([vType.id, fy.id])
        .first();

      const seq = counter?.nextNumber ?? 1;
      const manualNo = draft.voucherNumber?.trim();
      const voucherNumber =
        manualNo && manualNo.length > 0
          ? manualNo
          : formatVoucherNumber(vType.numberingPrefix, fy.label, seq);

      // Same voucher type + same FY me duplicate voucher number rokein (non-deleted)
      const duplicate = allVouchers.some(
        (v) =>
          !v.isDeleted &&
          v.voucherTypeId === vType.id &&
          v.financialYearId === fy.id &&
          v.voucherNumber.toLowerCase() === voucherNumber.toLowerCase()
      );
      if (duplicate) {
        throw new DuplicateNameError('Voucher number', voucherNumber);
      }

      const voucherId = generateUuid();
      const voucher: VoucherRecord = {
        id: voucherId,
        voucherTypeId: vType.id,
        voucherNumber,
        referenceNo: draft.referenceNo?.trim() || undefined,
        dateIso: draft.dateIso,
        financialYearId: fy.id,
        narration: draft.narration.trim(),
        status: 'posted',
        placeOfSupply: draft.placeOfSupply?.trim() || undefined,
        isReverseCharge: draft.isReverseCharge,
        companyGstTypeSnapshot: draft.companyGstTypeSnapshot,
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const entries: VoucherEntryRecord[] = draft.entries.map((entry, idx) => ({
        id: generateUuid(),
        voucherId,
        ledgerId: entry.ledgerId,
        amountPaise: entry.amountPaise,
        side: entry.side,
        sequence: idx + 1,
        bankDateIso: entry.bankDateIso?.trim() || undefined,
      }));

      const ledgersById = new Map(ledgers.filter((l) => !l.isDeleted).map((l) => [l.id, l]));
      const billRefs = resolveBillRefsForVoucher({
        company,
        draft,
        voucherId,
        voucherNumber,
        ledgersById,
      });

      const nextCounter: VoucherCounterRecord = {
        id: counter?.id ?? generateUuid(),
        voucherTypeId: vType.id,
        financialYearId: fy.id,
        nextNumber: seq + 1,
      };

      const stockLines: StockLineRecord[] = (draft.stockLines ?? []).map((sl, idx) => ({
        id: generateUuid(),
        voucherId,
        stockItemId: sl.stockItemId,
        godownId: sl.godownId,
        direction: sl.direction,
        enteredQtyMilli: sl.enteredQtyMilli,
        enteredUnitId: sl.enteredUnitId,
        baseQtyMilli: sl.baseQtyMilli,
        ratePaise: sl.ratePaise,
        discountBps: sl.discountBps,
        amountPaise: sl.amountPaise,
        sequence: idx + 1,
      }));

      const gstLines: VoucherGstLineRecord[] = (draft.gstLines ?? []).map((gl, idx) => ({
        id: generateUuid(),
        voucherId,
        supplyDirection: gl.supplyDirection,
        supplyType: gl.supplyType,
        partyLedgerId: gl.partyLedgerId,
        partyGstin: gl.partyGstin,
        partyRegistrationType: gl.partyRegistrationType,
        placeOfSupply: gl.placeOfSupply,
        isReverseCharge: gl.isReverseCharge,
        hsnCode: gl.hsnCode,
        taxablePaise: gl.taxablePaise,
        gstRateBps: gl.gstRateBps,
        cessRateBps: gl.cessRateBps,
        cgstPaise: gl.cgstPaise,
        sgstPaise: gl.sgstPaise,
        igstPaise: gl.igstPaise,
        cessPaise: gl.cessPaise,
        roundOffPaise: gl.roundOffPaise,
        sequence: idx + 1,
      }));

      const tdsEntry: TdsEntryRecord | undefined = draft.tdsEntry
        ? {
            id: generateUuid(),
            voucherId,
            dateIso: draft.dateIso,
            tdsNatureId: draft.tdsEntry.tdsNatureId,
            section: draft.tdsEntry.section,
            partyLedgerId: draft.tdsEntry.partyLedgerId,
            expenseOrSourceLedgerId: draft.tdsEntry.expenseOrSourceLedgerId,
            grossAmountPaise: draft.tdsEntry.grossAmountPaise,
            tdsRateBps: draft.tdsEntry.tdsRateBps,
            tdsAmountPaise: draft.tdsEntry.tdsAmountPaise,
            withoutPan: draft.tdsEntry.withoutPan,
          }
        : undefined;

      await db.voucherCounters.put(nextCounter);
      await db.vouchers.put(voucher);
      await db.voucherEntries.bulkPut(entries);
      if (billRefs.length > 0) {
        await db.billRefs.bulkPut(billRefs);
      }
      if (stockLines.length > 0) {
        await db.stockLines.bulkPut(stockLines);
      }
      if (gstLines.length > 0) {
        await db.voucherGstLines.bulkPut(gstLines);
      }
      if (tdsEntry) {
        await db.tdsEntries.put(tdsEntry);
      }
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'voucher',
        entityId: voucher.id,
        action: 'create',
        summary: `Created ${vType.name} ${voucher.voucherNumber} on ${voucher.dateIso}`,
        afterJson: JSON.stringify({ voucher, entries, billRefs, stockLines, gstLines, tdsEntry }),
        timestamp: nowIso,
      });

      return {
        voucher,
        entries,
        billRefs,
        stockLines,
        gstLines,
        tdsEntry,
        warnings: validation.warnings,
      };
    }
  );
}

export async function updateVoucher(
  dbName: string,
  voucherId: string,
  draft: VoucherDraft
): Promise<SaveVoucherResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [
      db.companies,
      db.financialYears,
      db.groups,
      db.ledgers,
      db.voucherTypes,
      db.vouchers,
      db.voucherEntries,
      db.billRefs,
      db.stockItems,
      db.godowns,
      db.stockLines,
      db.voucherGstLines,
      db.tdsEntries,
      db.settings,
      db.auditLog,
    ],
    async () => {
      const [
        companies,
        fys,
        groups,
        ledgers,
        vTypes,
        allVouchers,
        allEntries,
        stockItems,
        godowns,
        allStockLines,
        lockRow,
      ] = await Promise.all([
        db.companies.toArray(),
        db.financialYears.toArray(),
        db.groups.toArray(),
        db.ledgers.toArray(),
        db.voucherTypes.toArray(),
        db.vouchers.toArray(),
        db.voucherEntries.toArray(),
        db.stockItems.toArray(),
        db.godowns.toArray(),
        db.stockLines.toArray(),
        db.settings.get(LOCK_DATE_KEY),
      ]);

      const company = companies[0];
      if (!company) throw new NotFoundError('Company', dbName);

      const existing = allVouchers.find((v) => v.id === voucherId && !v.isDeleted);
      if (!existing) throw new NotFoundError('Voucher', voucherId);
      if (existing.status === 'cancelled') {
        throw new ValidationError('Cancelled voucher cannot be edited', {
          issueCode: 'CANCELLED_READONLY',
        });
      }

      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;
      if (lockDateIso && compareIsoDates(existing.dateIso, lockDateIso) <= 0) {
        throw buildVoucherValidationError([{ code: 'DATE_LOCKED' }]);
      }

      const vType = vTypes.find((t) => t.code === draft.voucherTypeCode);
      if (!vType) throw new NotFoundError('VoucherType', draft.voucherTypeCode);

      const oldEntries = allEntries.filter((e) => e.voucherId === voucherId);
      const otherVouchers = allVouchers.filter((v) => v.id !== voucherId);
      const otherEntries = allEntries.filter((e) => e.voucherId !== voucherId);
      const existingBalances = computeAllLedgerBalances(
        ledgers,
        otherEntries,
        otherVouchers,
        groups
      );
      const otherStockLines = allStockLines.filter((sl) => sl.voucherId !== voucherId);
      const stockSummaries =
        draft.stockLines && draft.stockLines.length > 0
          ? evaluateStockPortfolio({
              items: stockItems,
              vouchers: otherVouchers,
              voucherTypes: vTypes,
              stockLines: otherStockLines,
              fromDateIso: company.booksBeginIso,
              toDateIso: draft.dateIso,
            })
          : [];
      const existingStockQtyByItem = new Map(
        stockSummaries.map((s) => [s.item.id, s.closingQtyMilli])
      );

      const validation = validateVoucher(draft, {
        company,
        financialYears: fys,
        groups,
        ledgers,
        existingBalances,
        lockDateIso,
        stockItems: draft.stockLines && draft.stockLines.length > 0 ? stockItems : undefined,
        godowns: draft.stockLines && draft.stockLines.length > 0 ? godowns : undefined,
        existingStockQtyByItem,
      });

      if (!validation.valid || !validation.financialYear) {
        throw buildVoucherValidationError(validation.errors);
      }

      const fy = validation.financialYear;
      const nextNumber = draft.voucherNumber?.trim() || existing.voucherNumber;
      const duplicate = allVouchers.some(
        (v) =>
          v.id !== voucherId &&
          !v.isDeleted &&
          v.voucherTypeId === vType.id &&
          v.financialYearId === fy.id &&
          v.voucherNumber.toLowerCase() === nextNumber.toLowerCase()
      );
      if (duplicate) {
        throw new DuplicateNameError('Voucher number', nextNumber);
      }

      const updatedVoucher: VoucherRecord = {
        ...existing,
        voucherTypeId: vType.id,
        voucherNumber: nextNumber,
        referenceNo: draft.referenceNo?.trim() || undefined,
        dateIso: draft.dateIso,
        financialYearId: fy.id,
        narration: draft.narration.trim(),
        placeOfSupply:
          draft.placeOfSupply !== undefined
            ? draft.placeOfSupply.trim() || undefined
            : existing.placeOfSupply,
        isReverseCharge:
          draft.isReverseCharge !== undefined ? draft.isReverseCharge : existing.isReverseCharge,
        companyGstTypeSnapshot:
          draft.companyGstTypeSnapshot !== undefined
            ? draft.companyGstTypeSnapshot
            : existing.companyGstTypeSnapshot,
        updatedAt: nowIso,
      };

      const nextEntries: VoucherEntryRecord[] = draft.entries.map((entry, idx) => ({
        id: generateUuid(),
        voucherId,
        ledgerId: entry.ledgerId,
        amountPaise: entry.amountPaise,
        side: entry.side,
        sequence: idx + 1,
        bankDateIso: entry.bankDateIso?.trim() || undefined,
      }));

      const ledgersById = new Map(ledgers.filter((l) => !l.isDeleted).map((l) => [l.id, l]));
      const nextBillRefs = resolveBillRefsForVoucher({
        company,
        draft,
        voucherId,
        voucherNumber: updatedVoucher.voucherNumber,
        ledgersById,
      });

      const nextStockLines: StockLineRecord[] = (draft.stockLines ?? []).map((sl, idx) => ({
        id: generateUuid(),
        voucherId,
        stockItemId: sl.stockItemId,
        godownId: sl.godownId,
        direction: sl.direction,
        enteredQtyMilli: sl.enteredQtyMilli,
        enteredUnitId: sl.enteredUnitId,
        baseQtyMilli: sl.baseQtyMilli,
        ratePaise: sl.ratePaise,
        discountBps: sl.discountBps,
        amountPaise: sl.amountPaise,
        sequence: idx + 1,
      }));

      const nextGstLines: VoucherGstLineRecord[] = (draft.gstLines ?? []).map((gl, idx) => ({
        id: generateUuid(),
        voucherId,
        supplyDirection: gl.supplyDirection,
        supplyType: gl.supplyType,
        partyLedgerId: gl.partyLedgerId,
        partyGstin: gl.partyGstin,
        partyRegistrationType: gl.partyRegistrationType,
        placeOfSupply: gl.placeOfSupply,
        isReverseCharge: gl.isReverseCharge,
        hsnCode: gl.hsnCode,
        taxablePaise: gl.taxablePaise,
        gstRateBps: gl.gstRateBps,
        cessRateBps: gl.cessRateBps,
        cgstPaise: gl.cgstPaise,
        sgstPaise: gl.sgstPaise,
        igstPaise: gl.igstPaise,
        cessPaise: gl.cessPaise,
        roundOffPaise: gl.roundOffPaise,
        sequence: idx + 1,
      }));

      const nextTdsEntry: TdsEntryRecord | undefined = draft.tdsEntry
        ? {
            id: generateUuid(),
            voucherId,
            dateIso: draft.dateIso,
            tdsNatureId: draft.tdsEntry.tdsNatureId,
            section: draft.tdsEntry.section,
            partyLedgerId: draft.tdsEntry.partyLedgerId,
            expenseOrSourceLedgerId: draft.tdsEntry.expenseOrSourceLedgerId,
            grossAmountPaise: draft.tdsEntry.grossAmountPaise,
            tdsRateBps: draft.tdsEntry.tdsRateBps,
            tdsAmountPaise: draft.tdsEntry.tdsAmountPaise,
            withoutPan: draft.tdsEntry.withoutPan,
          }
        : undefined;

      await db.voucherEntries.where('voucherId').equals(voucherId).delete();
      await db.voucherEntries.bulkPut(nextEntries);
      await db.billRefs.where('voucherId').equals(voucherId).delete();
      if (nextBillRefs.length > 0) {
        await db.billRefs.bulkPut(nextBillRefs);
      }
      await db.stockLines.where('voucherId').equals(voucherId).delete();
      if (nextStockLines.length > 0) {
        await db.stockLines.bulkPut(nextStockLines);
      }
      await db.voucherGstLines.where('voucherId').equals(voucherId).delete();
      if (nextGstLines.length > 0) {
        await db.voucherGstLines.bulkPut(nextGstLines);
      }
      await db.tdsEntries.where('voucherId').equals(voucherId).delete();
      if (nextTdsEntry) {
        await db.tdsEntries.put(nextTdsEntry);
      }
      await db.vouchers.put(updatedVoucher);
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'voucher',
        entityId: voucherId,
        action: 'update',
        summary: `Updated ${vType.name} ${updatedVoucher.voucherNumber}`,
        beforeJson: JSON.stringify({ voucher: existing, entries: oldEntries }),
        afterJson: JSON.stringify({
          voucher: updatedVoucher,
          entries: nextEntries,
          billRefs: nextBillRefs,
          stockLines: nextStockLines,
          gstLines: nextGstLines,
          tdsEntry: nextTdsEntry,
        }),
        timestamp: nowIso,
      });

      return {
        voucher: updatedVoucher,
        entries: nextEntries,
        billRefs: nextBillRefs,
        stockLines: nextStockLines,
        gstLines: nextGstLines,
        tdsEntry: nextTdsEntry,
        warnings: validation.warnings,
      };
    }
  );
}

export async function cancelVoucher(dbName: string, voucherId: string): Promise<VoucherRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.vouchers, db.voucherEntries, db.settings, db.auditLog],
    async () => {
      const [existing, entries, lockRow] = await Promise.all([
        db.vouchers.get(voucherId),
        db.voucherEntries.where('voucherId').equals(voucherId).toArray(),
        db.settings.get(LOCK_DATE_KEY),
      ]);
      if (!existing || existing.isDeleted) {
        throw new NotFoundError('Voucher', voucherId);
      }
      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;
      if (lockDateIso && compareIsoDates(existing.dateIso, lockDateIso) <= 0) {
        throw buildVoucherValidationError([{ code: 'DATE_LOCKED' }]);
      }
      if (existing.status === 'cancelled') {
        return existing;
      }

      const cancelled: VoucherRecord = {
        ...existing,
        status: 'cancelled',
        updatedAt: nowIso,
      };

      await db.vouchers.put(cancelled);
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'voucher',
        entityId: voucherId,
        action: 'cancel',
        summary: `Cancelled voucher ${existing.voucherNumber} (sequence preserved, zero balance effect)`,
        beforeJson: JSON.stringify({ voucher: existing, entries }),
        afterJson: JSON.stringify({ voucher: cancelled, entries }),
        timestamp: nowIso,
      });

      return cancelled;
    }
  );
}

export async function softDeleteVoucher(dbName: string, voucherId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.vouchers, db.voucherEntries, db.settings, db.auditLog],
    async () => {
      const [existing, entries, lockRow] = await Promise.all([
        db.vouchers.get(voucherId),
        db.voucherEntries.where('voucherId').equals(voucherId).toArray(),
        db.settings.get(LOCK_DATE_KEY),
      ]);
      if (!existing || existing.isDeleted) {
        throw new NotFoundError('Voucher', voucherId);
      }
      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;
      if (lockDateIso && compareIsoDates(existing.dateIso, lockDateIso) <= 0) {
        throw buildVoucherValidationError([{ code: 'DATE_LOCKED' }]);
      }

      const deleted: VoucherRecord = {
        ...existing,
        isDeleted: true,
        updatedAt: nowIso,
      };

      await db.vouchers.put(deleted);
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'voucher',
        entityId: voucherId,
        action: 'soft_delete',
        summary: `Soft-deleted voucher ${existing.voucherNumber}`,
        beforeJson: JSON.stringify({ voucher: existing, entries }),
        afterJson: JSON.stringify({ voucher: deleted, entries }),
        timestamp: nowIso,
      });
    }
  );
}

export interface BankReconciliationDateUpdate {
  readonly entryId: string;
  readonly bankDateIso: IsoDate | null;
}

/**
 * Updates bankDateIso on multiple bank voucher entries inside a single Dexie transaction
 * with lock-date enforcement and append-only audit logging.
 */
export async function updateBankReconciliationDates(
  dbName: string,
  updates: readonly BankReconciliationDateUpdate[]
): Promise<number> {
  if (updates.length === 0) return 0;
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.vouchers, db.voucherEntries, db.settings, db.auditLog],
    async () => {
      const lockRow = await db.settings.get(LOCK_DATE_KEY);
      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;

      let updatedCount = 0;
      for (const item of updates) {
        const entry = await db.voucherEntries.get(item.entryId);
        if (!entry) continue;
        const voucher = await db.vouchers.get(entry.voucherId);
        if (!voucher || voucher.isDeleted || voucher.status !== 'posted') continue;
        if (lockDateIso && compareIsoDates(voucher.dateIso, lockDateIso) <= 0) {
          throw buildVoucherValidationError([{ code: 'DATE_LOCKED' }]);
        }

        const nextDate =
          item.bankDateIso && item.bankDateIso.trim().length > 0
            ? assertIsoDate(item.bankDateIso.trim(), 'bankDateIso')
            : undefined;

        if (entry.bankDateIso === nextDate) continue;

        const nextEntry: VoucherEntryRecord = {
          ...entry,
          bankDateIso: nextDate,
        };
        await db.voucherEntries.put(nextEntry);
        await db.auditLog.put({
          id: generateUuid(),
          entityType: 'voucher',
          entityId: voucher.id,
          action: 'update',
          summary: nextDate
            ? `Reconciled bank entry on ${voucher.voucherNumber} (${nextDate})`
            : `Cleared bank date on ${voucher.voucherNumber}`,
          beforeJson: JSON.stringify({ entryId: entry.id, bankDateIso: entry.bankDateIso ?? null }),
          afterJson: JSON.stringify({ entryId: entry.id, bankDateIso: nextDate ?? null }),
          timestamp: nowIso,
        });
        updatedCount += 1;
      }

      return updatedCount;
    }
  );
}
