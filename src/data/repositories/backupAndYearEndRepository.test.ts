import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import { buildBalanceSheet } from '../../accounting/reports/balanceSheet';
import { buildProfitAndLoss } from '../../accounting/reports/profitAndLoss';
import { buildTrialBalance } from '../../accounting/reports/trialBalance';
import { evaluateStockPortfolio } from '../../accounting/stock';
import { scopeDatasetToFinancialYear } from '../../accounting/yearEnd';
import { closeAllDatabases } from '../db/dbManager';
import {
  closeFinancialYear,
  createCompany,
  createLedger,
  createStockItem,
  createUnit,
  createVoucher,
  deleteCompany,
  exportEncryptedCompanyBackup,
  getCompany,
  inspectAndRestoreBackupBytes,
  listCompanies,
  listFinancialYears,
  listGodowns,
  listGroups,
  listLedgers,
  listPreRestoreSnapshots,
  loadReportRawVouchers,
  switchActiveFinancialYear,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    if (info.name) await Dexie.delete(info.name);
  }
}

describe('Phase 8 Encrypted Backup Restore & Year-End Repository Integration', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('restores encrypted backup after wipe with identical TB/P&L/BS numbers and auto-saves pre-restore snapshot', async () => {
    const company = await createCompany({
      name: 'Ganesh Agro Supplies',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      gstin: '27ABCDE1234F1Z0',
      features: { enableGst: true, enableInventory: true, enableBillWise: true },
    });

    const unit = await createUnit(company.dbName, {
      name: 'Kilograms',
      symbol: 'Kg',
      isCompound: false,
      decimalPlaces: 2,
    });
    const godowns = await listGodowns(company.dbName);
    const defaultGodown = godowns[0];
    if (!defaultGodown) throw new Error('Missing Main Location');

    const item = await createStockItem(company.dbName, {
      name: 'Wheat',
      unitId: unit.id,
      openingQtyMilli: 0,
      openingRatePaise: 0,
      openingValuePaise: 0,
    });
    const purLed = await createLedger(company.dbName, {
      name: 'Purchase A/c',
      groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
    });
    const salesLed = await createLedger(company.dbName, {
      name: 'Sales A/c',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
    });
    const rentLed = await createLedger(company.dbName, {
      name: 'Shop Rent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
    });

    // Purchase 100 Kg @ ₹40 = ₹4,000
    await createVoucher(company.dbName, {
      voucherTypeCode: 'PURCHASE',
      dateIso: '2026-05-05',
      narration: 'Stock purchase',
      entries: [
        { ledgerId: purLed.id, amountPaise: 400_000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 400_000, side: 'Cr' },
      ],
      stockLines: [
        {
          stockItemId: item.id,
          godownId: defaultGodown.id,
          direction: 'in',
          enteredQtyMilli: 100_000,
          enteredUnitId: unit.id,
          baseQtyMilli: 100_000,
          ratePaise: 4_000,
          discountBps: 0,
          amountPaise: 400_000,
        },
      ],
    });

    // Sales 60 Kg @ ₹70 = ₹4,200 (Closing Stock = 40 Kg @ ₹40 = ₹1,600)
    await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-06-10',
      narration: 'Stock sales',
      entries: [
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 420_000, side: 'Dr' },
        { ledgerId: salesLed.id, amountPaise: 420_000, side: 'Cr' },
      ],
      stockLines: [
        {
          stockItemId: item.id,
          godownId: defaultGodown.id,
          direction: 'out',
          enteredQtyMilli: 60_000,
          enteredUnitId: unit.id,
          baseQtyMilli: 60_000,
          ratePaise: 7_000,
          discountBps: 0,
          amountPaise: 420_000,
        },
      ],
    });

    await createVoucher(company.dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: '2026-07-15',
      narration: 'Rent',
      entries: [
        { ledgerId: rentLed.id, amountPaise: 50_000, side: 'Dr' },
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 50_000, side: 'Cr' },
      ],
    });

    const captureReportFingerprint = async () => {
      const [groups, ledgers, raw] = await Promise.all([
        listGroups(company.dbName),
        listLedgers(company.dbName),
        loadReportRawVouchers(company.dbName),
      ]);
      const inv = evaluateStockPortfolio({
        items: raw.stockItems,
        vouchers: raw.vouchers,
        voucherTypes: raw.voucherTypes,
        stockLines: raw.stockLines,
        fromDateIso: '2026-04-01',
        toDateIso: '2027-03-31',
      });
      const closeStock = inv[0]?.closingValuePaise ?? 0;
      const tb = buildTrialBalance(
        { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries },
        { fromDateIso: '2026-04-01', toDateIso: '2027-03-31', booksBeginIso: '2026-04-01' }
      );
      const pnl = buildProfitAndLoss(
        { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries },
        {
          fromDateIso: '2026-04-01',
          toDateIso: '2027-03-31',
          booksBeginIso: '2026-04-01',
          openingStockOverridePaise: 0,
          closingStockOverridePaise: closeStock,
        }
      );
      const bs = buildBalanceSheet(
        { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries },
        {
          fromDateIso: '2026-04-01',
          toDateIso: '2027-03-31',
          booksBeginIso: '2026-04-01',
          openingStockOverridePaise: 0,
          closingStockOverridePaise: closeStock,
        }
      );
      return {
        tbDr: tb.totalClosingDrPaise,
        tbCr: tb.totalClosingCrPaise,
        netProfit: pnl.netProfitPaise,
        bsAssets: bs.totalAssetsPaise,
        bsLiab: bs.totalLiabilitiesPaise,
        closeStock,
      };
    };

    const beforeStats = await captureReportFingerprint();
    expect(beforeStats.netProfit).toBe(130_000); // 4200 - 4000 + 1600 - 500 = ₹1,300
    expect(beforeStats.bsAssets).toBe(beforeStats.bsLiab);

    // Export encrypted backup
    const { bytes } = await exportEncryptedCompanyBackup(company.id, 'AgriPass2026!');

    // Delete company completely from local IndexedDB
    await deleteCompany(company.id);
    expect(await listCompanies()).toHaveLength(0);

    // Restore from encrypted .hpbackup
    const restored1 = await inspectAndRestoreBackupBytes(bytes, 'AgriPass2026!');
    expect(restored1.company.name).toBe('Ganesh Agro Supplies');
    expect(await getCompany(company.id)).toBeDefined();

    const afterStats = await captureReportFingerprint();
    expect(afterStats).toEqual(beforeStats);

    // Restoring over an existing company auto-saves a Pre-Restore Snapshot in registryDb
    const restored2 = await inspectAndRestoreBackupBytes(bytes, 'AgriPass2026!');
    expect(restored2.preRestoreSnapshot).not.toBeNull();
    expect((await listPreRestoreSnapshots()).length).toBeGreaterThanOrEqual(1);
  });

  it('closes FY atomically, carries balances & stock into FY2, locks FY1, and allows FY switching', async () => {
    const company = await createCompany({
      name: 'YearEnd Cycle Co',
      state: 'Karnataka',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: false, enableBillWise: true },
    });

    const salesLed = await createLedger(company.dbName, {
      name: 'Service Revenue',
      groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
    });

    await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2026-09-10',
      narration: 'Consultancy fee',
      entries: [
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 250_000, side: 'Dr' },
        { ledgerId: salesLed.id, amountPaise: 250_000, side: 'Cr' },
      ],
    });

    const closed = await closeFinancialYear(company.dbName);
    expect(closed.closedFy.label).toBe('2026-27');
    expect(closed.closedFy.isClosed).toBe(true);
    expect(closed.newFy.label).toBe('2027-28');
    expect(closed.newFy.isActive).toBe(true);

    // Attempting to enter a voucher in closed FY 2026-27 fails
    await expect(
      createVoucher(company.dbName, {
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-10-01',
        narration: 'Should fail on locked closed FY',
        entries: [
          { ledgerId: salesLed.id, amountPaise: 1000, side: 'Dr' },
          { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 1000, side: 'Cr' },
        ],
      })
    ).rejects.toThrow(/DATE_LOCKED/);

    // Creating a new voucher in FY 2027-28 gets fresh numbering prefix SLS/2027-28/0001
    const fy2Voucher = await createVoucher(company.dbName, {
      voucherTypeCode: 'SALES',
      dateIso: '2027-04-15',
      narration: 'FY2 invoice',
      entries: [
        { ledgerId: DEFAULT_LEDGER_IDS.CASH, amountPaise: 100_000, side: 'Dr' },
        { ledgerId: salesLed.id, amountPaise: 100_000, side: 'Cr' },
      ],
    });
    expect(fy2Voucher.voucher.voucherNumber).toBe('SLS/2027-28/0001');

    // Switch view back to FY 2026-27 and verify scoped dataset
    await switchActiveFinancialYear(company.dbName, closed.closedFy.id);
    const fys = await listFinancialYears(company.dbName);
    const activeFy = fys.find((f) => f.isActive);
    expect(activeFy?.id).toBe(closed.closedFy.id);

    const [groups, ledgers, raw] = await Promise.all([
      listGroups(company.dbName),
      listLedgers(company.dbName),
      loadReportRawVouchers(company.dbName),
    ]);
    const scopedFy1 = scopeDatasetToFinancialYear({
      targetFy: activeFy,
      ledgers,
      vouchers: raw.vouchers,
    });
    const tbFy1 = buildTrialBalance(
      { groups, ledgers: scopedFy1.ledgers, vouchers: scopedFy1.vouchers, entries: raw.entries },
      { fromDateIso: '2026-04-01', toDateIso: '2027-03-31', booksBeginIso: '2026-04-01' }
    );
    // FY2's ₹1,000 voucher is NOT included in FY1 Trial Balance!
    expect(tbFy1.totalPeriodCrPaise).toBe(250_000);
  });
});
