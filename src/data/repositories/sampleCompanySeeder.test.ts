import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { buildBalanceSheet } from '../../accounting/reports/balanceSheet';
import { buildTrialBalance } from '../../accounting/reports/trialBalance';
import { closeAllDatabases, getRegistryDb } from '../db/dbManager';
import { listGroups } from './groupRepository';
import { listLedgers } from './ledgerRepository';
import { seedSampleDemoCompany } from './sampleCompanySeeder';
import { loadReportRawVouchers } from './voucherRepository';

afterEach(async () => {
  const reg = getRegistryDb();
  const regName = reg.name;
  const companies = await reg.companies.toArray();
  closeAllDatabases();
  await Dexie.delete(regName);
  for (const c of companies) {
    await Dexie.delete(c.dbName);
  }
});

describe('Sample Demo Company Seeder', () => {
  it('creates an isolated balanced Demo Company with GST invoices, inventory, and balanced statements', async () => {
    const company = await seedSampleDemoCompany();
    expect(company.name).toContain('Demo');

    const [groups, ledgers, raw] = await Promise.all([
      listGroups(company.dbName),
      listLedgers(company.dbName),
      loadReportRawVouchers(company.dbName),
    ]);

    expect(groups.length).toBeGreaterThanOrEqual(28);
    expect(ledgers.length).toBeGreaterThanOrEqual(10);
    expect(raw.vouchers.length).toBe(4);
    expect(raw.stockItems.length).toBe(2);
    expect(raw.voucherGstLines.length).toBe(2);

    const fy = raw.financialYears[0];
    expect(fy).toBeDefined();
    if (!fy) return;

    const tb = buildTrialBalance(
      { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries },
      { fromDateIso: fy.startIso, toDateIso: fy.endIso, booksBeginIso: company.booksBeginIso }
    );
    expect(tb.openingDifference.differencePaise).toBe(0);
    expect(tb.isClosingBalanced).toBe(true);

    const bs = buildBalanceSheet(
      { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries },
      { fromDateIso: fy.startIso, toDateIso: fy.endIso, booksBeginIso: company.booksBeginIso }
    );
    expect(bs.openingDifference.differencePaise).toBe(0);
    expect(bs.isBalanced).toBe(true);
  });
});
