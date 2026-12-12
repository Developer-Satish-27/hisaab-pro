import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { LimitExceededError, ReservedEntityError } from '../../core/errors';
import { FREE_LEDGER_LIMIT } from '../../license/limits';
import { COMPANY_SCHEMA_VERSION } from '../db/companyDb';
import { closeAllDatabases, getCompanyDb, getRegistryDb } from '../db/dbManager';
import {
  createCompany,
  createGroup,
  createLedger,
  createLedgersBulk,
  deleteCompany,
  deleteGroup,
  exportCompanyBackupSnapshot,
  getActiveCompany,
  listCompanies,
  listGroups,
  listLedgers,
  setActiveCompanyId,
  softDeleteLedger,
  updateGroup,
  updateLedger,
} from './index';

async function resetAllIndexedDbs() {
  closeAllDatabases();
  const dbs = await window.indexedDB.databases();
  for (const info of dbs) {
    const dbName = info.name;
    if (dbName) {
      await new Promise<void>((resolve, reject) => {
        const req = window.indexedDB.deleteDatabase(dbName);
        req.onsuccess = () => {
          resolve();
        };
        req.onerror = () => {
          reject(req.error ?? new Error('Failed to delete IDB'));
        };
      });
    }
  }
}

describe('Dexie Multi-DB, Repositories & 100-Ledger Free Limit', () => {
  beforeEach(async () => {
    await resetAllIndexedDbs();
  });

  afterEach(async () => {
    await resetAllIndexedDbs();
  });

  it('creates a company with 28 default groups, Cash, Profit & Loss A/c, FY, and voucherTypes', async () => {
    const company = await createCompany({
      name: 'Sharma Traders',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      gstin: '27ABCDE1234F1Z0',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    const groups = await listGroups(company.dbName);
    const ledgers = await listLedgers(company.dbName);
    const companyDb = getCompanyDb(company.dbName);

    expect(groups).toHaveLength(28);
    expect(ledgers.map((l) => l.name)).toEqual(['Cash', 'Profit & Loss A/c']);
    expect(await companyDb.financialYears.count()).toBe(1);
    expect(await companyDb.voucherTypes.count()).toBe(9);
    expect(await companyDb.auditLog.count()).toBeGreaterThanOrEqual(1);
    expect((await companyDb.settings.get('schemaVersion'))?.value).toBe(COMPANY_SCHEMA_VERSION);
    expect((await getActiveCompany())?.id).toBe(company.id);
  });

  it('keeps two companies completely isolated in separate company_<uuid> databases', async () => {
    const c1 = await createCompany({
      name: 'Alpha Co',
      state: 'Delhi',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });
    const c2 = await createCompany({
      name: 'Beta Co',
      state: 'Gujarat',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: false, enableInventory: true, enableBillWise: false },
    });

    await createGroup(c1.dbName, {
      name: 'VIP Debtors',
      parentId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    });
    await createLedger(c1.dbName, {
      name: 'Alpha Client',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    });

    const c1Ledgers = await listLedgers(c1.dbName);
    const c2Ledgers = await listLedgers(c2.dbName);
    const c2Groups = await listGroups(c2.dbName);

    expect(c1Ledgers.some((l) => l.name === 'Alpha Client')).toBe(true);
    expect(c2Ledgers.some((l) => l.name === 'Alpha Client')).toBe(false);
    expect(c2Groups).toHaveLength(28);

    await setActiveCompanyId(c1.id);
    expect((await getActiveCompany())?.id).toBe(c1.id);

    const backup = await exportCompanyBackupSnapshot(c1.id);
    expect(backup.company.name).toBe('Alpha Co');
    expect(backup.ledgers).toHaveLength(3);
    expect(backup.godowns.length).toBeGreaterThanOrEqual(1);
    expect(backup.gstRates.length).toBeGreaterThanOrEqual(4);
    expect(backup.settings.length).toBeGreaterThanOrEqual(1);

    await deleteCompany(c1.id);
    expect(await listCompanies()).toHaveLength(1);
    expect((await getActiveCompany())?.id).toBe(c2.id);
  });

  it('supports custom group CRUD and blocks deleting/renaming reserved groups', async () => {
    const company = await createCompany({
      name: 'Group Test Co',
      state: 'Karnataka',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    const custom = await createGroup(company.dbName, {
      name: 'South Debtors',
      parentId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    });
    expect(custom.nature).toBe('Asset');

    const moved = await updateGroup(company.dbName, custom.id, {
      name: 'Export Creditors',
      parentId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
    });
    expect(moved.nature).toBe('Liability');

    await expect(
      updateGroup(company.dbName, DEFAULT_GROUP_IDS.CASH_IN_HAND, { name: 'My Cash' })
    ).rejects.toThrow(ReservedEntityError);
    await expect(deleteGroup(company.dbName, DEFAULT_GROUP_IDS.CASH_IN_HAND)).rejects.toThrow(
      ReservedEntityError
    );

    await deleteGroup(company.dbName, moved.id);
    expect(await listGroups(company.dbName)).toHaveLength(28);
  });

  it('enforces 100 user-ledger limit without counting Cash/P&L and never locks edit/export', async () => {
    const company = await createCompany({
      name: 'Limit Test Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    const batch = Array.from({ length: FREE_LEDGER_LIMIT }, (_, idx) => ({
      name: `Customer ${String(idx + 1)}`,
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      openingBalancePaise: (idx + 1) * 100,
    }));

    await createLedgersBulk(company.dbName, batch);

    const allLedgers = await listLedgers(company.dbName);
    // 100 user ledgers + 2 system ledgers (Cash + Profit & Loss A/c) = 102
    expect(allLedgers).toHaveLength(FREE_LEDGER_LIMIT + 2);

    // 101st user ledger must be blocked
    await expect(
      createLedger(company.dbName, {
        name: 'Customer 101',
        groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      })
    ).rejects.toThrow(LimitExceededError);

    // Existing ledgers can still be edited and exported!
    const firstUserLedger = allLedgers.find((l) => !l.isSystem);
    if (!firstUserLedger) {
      throw new Error('Expected at least one user ledger');
    }
    const edited = await updateLedger(company.dbName, firstUserLedger.id, {
      alias: 'VIP-1',
      openingBalancePaise: 99900,
    });
    expect(edited.alias).toBe('VIP-1');
    expect(edited.openingBalancePaise).toBe(99900);

    const backup = await exportCompanyBackupSnapshot(company.id);
    expect(backup.ledgers).toHaveLength(FREE_LEDGER_LIMIT + 2);

    // Soft-deleting one user ledger frees a slot so a new one can be created
    await softDeleteLedger(company.dbName, firstUserLedger.id);
    const created100thAgain = await createLedger(company.dbName, {
      name: 'Customer Replacement',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    });
    expect(created100thAgain.name).toBe('Customer Replacement');

    // Registry DB should remain intact
    expect(await getRegistryDb().companies.count()).toBe(1);
  });
});
