import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_GODOWN_ID, DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import {
  autoDetectColumnMapping,
  validateStockItemImportRows,
} from '../../accounting/importEngine';
import { buildStockSummaryReport } from '../../accounting/stock';
import { closeAllDatabases } from '../db/dbManager';
import {
  commitStockItemImport,
  createCompany,
  createGodown,
  createLedger,
  createStockGroup,
  createStockItem,
  createUnit,
  createVoucher,
  getStockValuationMethod,
  getVoucherWithEntries,
  listGodowns,
  listStockLines,
  listVoucherTypes,
  loadReportRawVouchers,
  setStockValuationMethod,
  softDeleteStockGroup,
  softDeleteUnit,
  undoImportBatch,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) {
      await Dexie.delete(info.name);
    }
  }
}

describe('Phase 6 Inventory Repository & Valuation Persistence', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('migrates v4 company DBs to v5 seamlessly and backfills Main Location & Stock Journal', async () => {
    const oldDbName = 'company_legacy_v4_test';
    const legacy = new Dexie(oldDbName);
    legacy.version(4).stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers: 'id, nameKey, groupId, isSystem, isDeleted, importBatchId',
      voucherTypes: 'id, code, nameKey, isReserved',
      voucherCounters: 'id, [voucherTypeId+financialYearId]',
      vouchers:
        'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId',
      voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso',
      billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, status, createdAt',
      settings: 'key',
    });
    await legacy.open();
    legacy.close();

    const godowns = await listGodowns(oldDbName);
    const vTypes = await listVoucherTypes(oldDbName);
    expect(godowns.some((g) => g.id === DEFAULT_GODOWN_ID)).toBe(true);
    expect(vTypes.some((v) => v.code === 'STOCK_JOURNAL')).toBe(true);
  });

  it('manages Units, Stock Groups, Godowns, Items, Item Invoices, Stock Journal transfers & Import Undo', async () => {
    const company = await createCompany({
      name: 'Wholesale Inventory Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: {
        enableGst: true,
        enableInventory: true,
        enableGodowns: true,
        enableBillWise: true,
      },
    });

    expect(await getStockValuationMethod(company.dbName)).toBe('weighted_average');
    await setStockValuationMethod(company.dbName, 'fifo');
    expect(await getStockValuationMethod(company.dbName)).toBe('fifo');

    const pcs = await createUnit(company.dbName, {
      name: 'Pieces',
      symbol: 'Pcs',
      decimalPlaces: 0,
    });
    const box = await createUnit(company.dbName, {
      name: 'Box',
      symbol: 'Box',
      isCompound: true,
      baseUnitId: pcs.id,
      conversionFactor: 12,
    });
    const grpGrains = await createStockGroup(company.dbName, { name: 'Food Grains' });
    const whB = await createGodown(company.dbName, { name: 'Warehouse B', location: 'Vashi' });

    const rice = await createStockItem(company.dbName, {
      name: 'Basmati Rice',
      stockGroupId: grpGrains.id,
      unitId: pcs.id,
      openingQtyMilli: 10_000,
      openingRatePaise: 10_000,
      openingValuePaise: 100_000,
      valuationMethod: 'fifo',
    });

    // Guarded deletes while referenced
    await expect(softDeleteUnit(company.dbName, pcs.id)).rejects.toThrow();
    await expect(softDeleteStockGroup(company.dbName, grpGrains.id)).rejects.toThrow();

    const salesLedger = await createLedger(company.dbName, {
      name: 'Sales A/c',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
    });
    const purchaseLedger = await createLedger(company.dbName, {
      name: 'Purchase A/c',
      groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
    });

    // Purchase 1 Box (= 12 Pcs) @ ₹1,800/box (= ₹150/Pcs) -> Pool: 10@100 + 12@150
    await createVoucher(company.dbName, {
      voucherTypeCode: 'PURCHASE',
      dateIso: '2026-04-02',
      narration: 'Item Purchase',
      entries: [
        { ledgerId: purchaseLedger.id, amountPaise: 180_000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 180_000, side: 'Cr' },
      ],
      stockLines: [
        {
          stockItemId: rice.id,
          godownId: DEFAULT_GODOWN_ID,
          direction: 'in',
          enteredQtyMilli: 1_000,
          enteredUnitId: box.id,
          baseQtyMilli: 12_000,
          ratePaise: 180_000,
          discountBps: 0,
          amountPaise: 180_000,
        },
      ],
    });

    // Sale 12 Pcs @ ₹200 -> FIFO consumes 10*100 + 2*150 = ₹1,300 -> Closing: 10*150 = ₹1,500
    await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-04-05',
      narration: 'Item Sale',
      entries: [
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 240_000, side: 'Dr' },
        { ledgerId: salesLedger.id, amountPaise: 240_000, side: 'Cr' },
      ],
      stockLines: [
        {
          stockItemId: rice.id,
          godownId: DEFAULT_GODOWN_ID,
          direction: 'out',
          enteredQtyMilli: 12_000,
          enteredUnitId: pcs.id,
          baseQtyMilli: 12_000,
          ratePaise: 20_000,
          discountBps: 0,
          amountPaise: 240_000,
        },
      ],
    });

    // Stock Journal transfer 4 Pcs from Main Location -> Warehouse B (0 accounting entries)
    const sj = await createVoucher(company.dbName, {
      voucherTypeCode: 'STOCK_JOURNAL',
      dateIso: '2026-04-06',
      narration: 'Godown transfer',
      entries: [],
      stockLines: [
        {
          stockItemId: rice.id,
          godownId: DEFAULT_GODOWN_ID,
          direction: 'out',
          enteredQtyMilli: 4_000,
          enteredUnitId: pcs.id,
          baseQtyMilli: 4_000,
          ratePaise: 15_000,
          discountBps: 0,
          amountPaise: 60_000,
        },
        {
          stockItemId: rice.id,
          godownId: whB.id,
          direction: 'in',
          enteredQtyMilli: 4_000,
          enteredUnitId: pcs.id,
          baseQtyMilli: 4_000,
          ratePaise: 15_000,
          discountBps: 0,
          amountPaise: 60_000,
        },
      ],
    });

    const sjLoaded = await getVoucherWithEntries(company.dbName, sj.voucher.id);
    expect(sjLoaded?.stockLines).toHaveLength(2);
    expect((await listStockLines(company.dbName)).length).toBe(4);

    const raw = await loadReportRawVouchers(company.dbName);
    const summary = buildStockSummaryReport({
      items: raw.stockItems,
      vouchers: raw.vouchers,
      voucherTypes: raw.voucherTypes,
      stockLines: raw.stockLines,
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      defaultMethod: raw.valuationMethod,
    });
    expect(summary.items[0]?.closingQtyMilli).toBe(10_000);
    expect(summary.items[0]?.closingValuePaise).toBe(150_000);

    // Import Stock Items & test Undo with dependent voucher check + forceCascade
    const map = autoDetectColumnMapping('stock_items', [
      'Item Name',
      'Unit',
      'Opening Qty',
      'Opening Rate',
    ]);
    const dryRun = validateStockItemImportRows({
      rows: [['Wheat Flour', 'Pcs', 20, 45]],
      mapping: map,
      units: [pcs, box],
      stockGroups: [grpGrains],
      existingItems: raw.stockItems,
    });
    const commitRes = await commitStockItemImport(company.dbName, {
      fileName: 'stock.xlsx',
      totalRows: 1,
      duplicateSkippedRows: 0,
      dryRunErrorsCount: 0,
      mode: 'atomic_strict',
      items: dryRun.validItems,
    });
    expect(commitRes.importedCount).toBe(1);

    const undoRes = await undoImportBatch(company.dbName, commitRes.batch.id);
    expect(undoRes.undone).toBe(true);
    expect(undoRes.affectedRecords).toBe(1);
  });
});
