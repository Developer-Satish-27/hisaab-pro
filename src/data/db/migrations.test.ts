import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { COMPANY_SCHEMA_VERSION, CompanyDatabase } from './companyDb';
import { REGISTRY_SCHEMA_VERSION, RegistryDatabase } from './registryDb';

const createdDbs: string[] = [];

afterEach(async () => {
  while (createdDbs.length > 0) {
    const dbName = createdDbs.pop();
    if (dbName) {
      await Dexie.delete(dbName);
    }
  }
});

describe('Dexie Schema Migrations (v1 -> current)', () => {
  it('upgrades a CompanyDatabase from v1 to current schema preserving legacy rows and backfilling defaults', async () => {
    const dbName = `mig_comp_${String(Date.now())}_${Math.random().toString(36).slice(2, 7)}`;
    createdDbs.push(dbName);

    // 1. Seed a genuine v1 database before opening with current CompanyDatabase (v8)
    const legacyDb = new Dexie(dbName);
    legacyDb.version(1).stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers: 'id, nameKey, groupId, isSystem, isDeleted',
      voucherTypes: 'id, code, nameKey, isReserved',
      vouchers: 'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status',
      voucherEntries: 'id, voucherId, ledgerId, side',
      billRefs: 'id, ledgerId, voucherId, refName, type',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, createdAt',
      settings: 'key',
    });

    const now = '2025-04-10T10:00:00.000Z';
    await legacyDb.open();
    await legacyDb.table('companies').put({
      id: 'comp_old',
      name: 'Legacy Stores',
      nameKey: 'legacy stores',
      state: 'Maharashtra',
      fyStartIso: '2025-04-01',
      booksBeginIso: '2025-04-01',
      currencySymbol: '₹',
      features: { enableGst: false, enableInventory: false, enableBillWise: true },
      dbName,
      createdAt: now,
      updatedAt: now,
    });
    await legacyDb.table('financialYears').put({
      id: 'fy_old',
      label: '2025-26',
      startIso: '2025-04-01',
      endIso: '2026-03-31',
      isActive: true,
    });
    await legacyDb.table('vouchers').put({
      id: 'v_old_1',
      voucherTypeId: 'vtype_payment',
      voucherNumber: 'PMT/2025-26/0001',
      dateIso: '2025-05-05',
      financialYearId: 'fy_old',
      narration: 'Legacy v1 voucher',
      status: 'posted',
      createdAt: now,
      updatedAt: now,
    });
    await legacyDb.table('voucherEntries').put({
      id: 've_old_1',
      voucherId: 'v_old_1',
      ledgerId: 'led_bank_1',
      side: 'Cr',
      amountPaise: 50000,
    });
    legacyDb.close();

    // 2. Re-open with current CompanyDatabase (migrates v1 -> v2 -> v3 -> v4 -> v5 -> v6 -> v7 -> v8)
    const currentDb = new CompanyDatabase(dbName);
    await currentDb.open();

    expect(currentDb.verno).toBe(COMPANY_SCHEMA_VERSION);

    const migratedCompany = await currentDb.companies.get('comp_old');
    expect(migratedCompany?.name).toBe('Legacy Stores');

    // v2 upgrade backfilled isDeleted = false
    const migratedVoucher = await currentDb.vouchers.get('v_old_1');
    expect(migratedVoucher?.isDeleted).toBe(false);
    expect(migratedVoucher?.narration).toBe('Legacy v1 voucher');

    // v5 upgrade backfilled Stock Journal voucher type and Main Location godown
    expect((await currentDb.voucherTypes.get('vtype_stock_journal'))?.code).toBe('STOCK_JOURNAL');
    expect((await currentDb.godowns.get('god_main'))?.name).toBe('Main Location');

    // v6 upgrade seeded editable GST rates, HSN/SAC, and TDS natures
    expect(await currentDb.gstRates.count()).toBeGreaterThanOrEqual(4);
    expect(await currentDb.hsnSac.count()).toBeGreaterThan(0);
    expect(await currentDb.tdsNatures.count()).toBeGreaterThanOrEqual(4);

    // v8 compound index query works over migrated legacy records
    const fyScoped = await currentDb.vouchers
      .where('[financialYearId+dateIso]')
      .between(['fy_old', '2025-04-01'], ['fy_old', '2026-03-31'], true, true)
      .toArray();
    expect(fyScoped.map((v) => v.id)).toEqual(['v_old_1']);

    currentDb.close();
  });

  it('upgrades a RegistryDatabase from v1 to v2 preserving existing companies and settings', async () => {
    const regName = `mig_reg_${String(Date.now())}_${Math.random().toString(36).slice(2, 7)}`;
    createdDbs.push(regName);

    const legacyReg = new Dexie(regName);
    legacyReg.version(1).stores({
      companies: 'id, nameKey, createdAt, updatedAt',
      settings: 'key',
    });
    await legacyReg.open();
    await legacyReg.table('settings').put({ key: 'activeCompanyId', value: 'comp_1' });
    await legacyReg.table('companies').put({
      id: 'comp_1',
      name: 'Old Reg Co',
      nameKey: 'old reg co',
      state: 'Delhi',
      fyStartIso: '2025-04-01',
      booksBeginIso: '2025-04-01',
      currencySymbol: '₹',
      features: { enableGst: true, enableInventory: true, enableBillWise: true },
      dbName: 'company_comp_1',
      createdAt: '2025-04-01T00:00:00.000Z',
      updatedAt: '2025-04-01T00:00:00.000Z',
    });
    legacyReg.close();

    const migratedReg = new RegistryDatabase(regName);
    await migratedReg.open();
    expect(migratedReg.verno).toBe(REGISTRY_SCHEMA_VERSION);
    expect((await migratedReg.settings.get('activeCompanyId'))?.value).toBe('comp_1');
    expect((await migratedReg.companies.get('comp_1'))?.name).toBe('Old Reg Co');
    expect(await migratedReg.preRestoreSnapshots.count()).toBe(0);
    migratedReg.close();
  });
});
