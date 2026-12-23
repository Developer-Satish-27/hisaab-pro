import Dexie, { type Table } from 'dexie';
import {
  createDefaultGstRateRules,
  createDefaultHsnSacCodes,
  createDefaultTdsNatures,
} from '../../accounting/defaultTaxMasters';
import { toNameKey } from '../../core/validation';
import type {
  AuditLogRecord,
  BillRefRecord,
  CompanyRecord,
  CtrlBillRecord,
  CtrlTeamMemberRecord,
  FinancialYearRecord,
  GodownRecord,
  GroupRecord,
  GstRateRuleRecord,
  HsnSacRecord,
  ImportBatchRecord,
  LedgerRecord,
  SettingRecord,
  StockGroupRecord,
  StockItemRecord,
  StockLineRecord,
  TdsEntryRecord,
  TdsNatureRecord,
  UnitRecord,
  VoucherCounterRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from '../../accounting/types';

export const COMPANY_SCHEMA_VERSION = 9;

export function buildCompanyDbName(companyId: string): string {
  return `company_${companyId}`;
}

export class CompanyDatabase extends Dexie {
  companies!: Table<CompanyRecord, string>;
  financialYears!: Table<FinancialYearRecord, string>;
  groups!: Table<GroupRecord, string>;
  ledgers!: Table<LedgerRecord, string>;
  voucherTypes!: Table<VoucherTypeRecord, string>;
  voucherCounters!: Table<VoucherCounterRecord, string>;
  vouchers!: Table<VoucherRecord, string>;
  voucherEntries!: Table<VoucherEntryRecord, string>;
  billRefs!: Table<BillRefRecord, string>;
  units!: Table<UnitRecord, string>;
  stockGroups!: Table<StockGroupRecord, string>;
  stockItems!: Table<StockItemRecord, string>;
  godowns!: Table<GodownRecord, string>;
  stockLines!: Table<StockLineRecord, string>;
  hsnSac!: Table<HsnSacRecord, string>;
  gstRates!: Table<GstRateRuleRecord, string>;
  voucherGstLines!: Table<VoucherGstLineRecord, string>;
  tdsNatures!: Table<TdsNatureRecord, string>;
  tdsEntries!: Table<TdsEntryRecord, string>;
  auditLog!: Table<AuditLogRecord, string>;
  importBatches!: Table<ImportBatchRecord, string>;
  settings!: Table<SettingRecord, string>;
  ctrlBills!: Table<CtrlBillRecord, string>;
  ctrlTeamMembers!: Table<CtrlTeamMemberRecord, string>;

  constructor(dbName: string) {
    super(dbName);
    applyCompanyMigrations(this);
  }
}

/**
 * Versioned schema migrations for per-company DB (`company_<uuid>`).
 * Rule: Purani migration version kabhi edit nahi karni; naya version add karein.
 */
export function applyCompanyMigrations(db: CompanyDatabase): void {
  db.version(1).stores({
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

  db.version(2)
    .stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers: 'id, nameKey, groupId, isSystem, isDeleted',
      voucherTypes: 'id, code, nameKey, isReserved',
      voucherCounters: 'id, [voucherTypeId+financialYearId]',
      vouchers: 'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted',
      voucherEntries: 'id, voucherId, ledgerId, side',
      billRefs: 'id, ledgerId, voucherId, refName, type',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, createdAt',
      settings: 'key',
    })
    .upgrade(async (tx) => {
      await tx
        .table('vouchers')
        .toCollection()
        .modify((row: { isDeleted?: boolean }) => {
          if (row.isDeleted === undefined) {
            row.isDeleted = false;
          }
        });
    });

  db.version(3).stores({
    companies: 'id, nameKey',
    financialYears: 'id, startIso, endIso, isActive',
    groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
    ledgers: 'id, nameKey, groupId, isSystem, isDeleted',
    voucherTypes: 'id, code, nameKey, isReserved',
    voucherCounters: 'id, [voucherTypeId+financialYearId]',
    vouchers: 'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted',
    voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso',
    billRefs: 'id, ledgerId, voucherId, refName, type',
    auditLog: 'id, entityType, entityId, action, timestamp',
    importBatches: 'id, kind, createdAt',
    settings: 'key',
  });

  db.version(4).stores({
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

  db.version(5)
    .stores({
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
      units: 'id, nameKey, isCompound, isDeleted',
      stockGroups: 'id, nameKey, parentId, isDeleted',
      stockItems: 'id, nameKey, stockGroupId, unitId, importBatchId, isDeleted',
      godowns: 'id, nameKey, isDefault, isDeleted',
      stockLines: 'id, voucherId, stockItemId, godownId, direction',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, status, createdAt',
      settings: 'key',
    })
    .upgrade(async (tx) => {
      const nowIso = new Date().toISOString();
      const vTypesTable = tx.table<VoucherTypeRecord, string>('voucherTypes');
      const hasStockJournal = await vTypesTable.get('vtype_stock_journal');
      if (!hasStockJournal) {
        await vTypesTable.put({
          id: 'vtype_stock_journal',
          code: 'STOCK_JOURNAL',
          name: 'Stock Journal',
          nameKey: toNameKey('Stock Journal'),
          isReserved: true,
          numberingPrefix: 'SJ/',
          nextNumber: 1,
        });
      }
      const godownsTable = tx.table<GodownRecord, string>('godowns');
      const hasMain = await godownsTable.get('god_main');
      if (!hasMain) {
        await godownsTable.put({
          id: 'god_main',
          name: 'Main Location',
          nameKey: toNameKey('Main Location'),
          location: 'Primary',
          isDefault: true,
          isDeleted: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    });

  db.version(6)
    .stores({
      companies: 'id, nameKey',
      financialYears: 'id, startIso, endIso, isActive',
      groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
      ledgers:
        'id, nameKey, groupId, isSystem, isDeleted, taxLedgerRole, tdsDeductible, importBatchId',
      voucherTypes: 'id, code, nameKey, isReserved',
      voucherCounters: 'id, [voucherTypeId+financialYearId]',
      vouchers:
        'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId',
      voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso',
      billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId',
      units: 'id, nameKey, isCompound, isDeleted',
      stockGroups: 'id, nameKey, parentId, isDeleted',
      stockItems: 'id, nameKey, stockGroupId, unitId, importBatchId, isDeleted',
      godowns: 'id, nameKey, isDefault, isDeleted',
      stockLines: 'id, voucherId, stockItemId, godownId, direction',
      hsnSac: 'id, codeKey, kind, isDeleted',
      gstRates: 'id, scope, targetKey, effectiveFromIso, isDeleted',
      voucherGstLines: 'id, voucherId, supplyDirection, supplyType, partyLedgerId, hsnCode',
      tdsNatures: 'id, section, nameKey, effectiveFromIso, isDeleted',
      tdsEntries: 'id, voucherId, dateIso, tdsNatureId, section, partyLedgerId, settledVoucherId',
      auditLog: 'id, entityType, entityId, action, timestamp',
      importBatches: 'id, kind, status, createdAt',
      settings: 'key',
    })
    .upgrade(async (tx) => {
      const nowIso = new Date().toISOString();
      const gstTable = tx.table<GstRateRuleRecord, string>('gstRates');
      if ((await gstTable.count()) === 0) {
        await gstTable.bulkPut(createDefaultGstRateRules(nowIso));
      }
      const hsnTable = tx.table<HsnSacRecord, string>('hsnSac');
      if ((await hsnTable.count()) === 0) {
        await hsnTable.bulkPut(createDefaultHsnSacCodes(nowIso));
      }
      const tdsTable = tx.table<TdsNatureRecord, string>('tdsNatures');
      if ((await tdsTable.count()) === 0) {
        await tdsTable.bulkPut(createDefaultTdsNatures(nowIso));
      }
    });

  db.version(7).stores({
    companies: 'id, nameKey',
    financialYears: 'id, startIso, endIso, isActive, isClosed',
    groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
    ledgers:
      'id, nameKey, groupId, isSystem, isDeleted, taxLedgerRole, tdsDeductible, importBatchId',
    voucherTypes: 'id, code, nameKey, isReserved',
    voucherCounters: 'id, [voucherTypeId+financialYearId]',
    vouchers:
      'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId',
    voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso',
    billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId',
    units: 'id, nameKey, isCompound, isDeleted',
    stockGroups: 'id, nameKey, parentId, isDeleted',
    stockItems: 'id, nameKey, stockGroupId, unitId, importBatchId, isDeleted',
    godowns: 'id, nameKey, isDefault, isDeleted',
    stockLines: 'id, voucherId, stockItemId, godownId, direction',
    hsnSac: 'id, codeKey, kind, isDeleted',
    gstRates: 'id, scope, targetKey, effectiveFromIso, isDeleted',
    voucherGstLines: 'id, voucherId, supplyDirection, supplyType, partyLedgerId, hsnCode',
    tdsNatures: 'id, section, nameKey, effectiveFromIso, isDeleted',
    tdsEntries: 'id, voucherId, dateIso, tdsNatureId, section, partyLedgerId, settledVoucherId',
    auditLog: 'id, entityType, entityId, action, timestamp',
    importBatches: 'id, kind, status, createdAt',
    settings: 'key',
  });

  // Phase 10 performance compound indexes for large FY voucher & BRS registers
  db.version(8).stores({
    companies: 'id, nameKey',
    financialYears: 'id, startIso, endIso, isActive, isClosed',
    groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
    ledgers:
      'id, nameKey, groupId, isSystem, isDeleted, taxLedgerRole, tdsDeductible, importBatchId',
    voucherTypes: 'id, code, nameKey, isReserved',
    voucherCounters: 'id, [voucherTypeId+financialYearId]',
    vouchers:
      'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId, [financialYearId+dateIso]',
    voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso, [ledgerId+bankDateIso]',
    billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId, [ledgerId+type]',
    units: 'id, nameKey, isCompound, isDeleted',
    stockGroups: 'id, nameKey, parentId, isDeleted',
    stockItems: 'id, nameKey, stockGroupId, unitId, importBatchId, isDeleted',
    godowns: 'id, nameKey, isDefault, isDeleted',
    stockLines: 'id, voucherId, stockItemId, godownId, direction',
    hsnSac: 'id, codeKey, kind, isDeleted',
    gstRates: 'id, scope, targetKey, effectiveFromIso, isDeleted',
    voucherGstLines: 'id, voucherId, supplyDirection, supplyType, partyLedgerId, hsnCode',
    tdsNatures: 'id, section, nameKey, effectiveFromIso, isDeleted',
    tdsEntries: 'id, voucherId, dateIso, tdsNatureId, section, partyLedgerId, settledVoucherId',
    auditLog: 'id, entityType, entityId, action, timestamp',
    importBatches: 'id, kind, status, createdAt',
    settings: 'key',
  });

  // CtrlBooks Company Mode bills, proformas & team members (backward-compatible v9)
  db.version(9).stores({
    companies: 'id, nameKey',
    financialYears: 'id, startIso, endIso, isActive, isClosed',
    groups: 'id, nameKey, parentId, nature, isReserved, isDeleted',
    ledgers:
      'id, nameKey, groupId, isSystem, isDeleted, taxLedgerRole, tdsDeductible, importBatchId',
    voucherTypes: 'id, code, nameKey, isReserved',
    voucherCounters: 'id, [voucherTypeId+financialYearId]',
    vouchers:
      'id, voucherTypeId, voucherNumber, dateIso, financialYearId, status, isDeleted, importBatchId, [financialYearId+dateIso]',
    voucherEntries: 'id, voucherId, ledgerId, side, bankDateIso, [ledgerId+bankDateIso]',
    billRefs: 'id, ledgerId, voucherId, refName, type, importBatchId, [ledgerId+type]',
    units: 'id, nameKey, isCompound, isDeleted',
    stockGroups: 'id, nameKey, parentId, isDeleted',
    stockItems: 'id, nameKey, stockGroupId, unitId, importBatchId, isDeleted',
    godowns: 'id, nameKey, isDefault, isDeleted',
    stockLines: 'id, voucherId, stockItemId, godownId, direction',
    hsnSac: 'id, codeKey, kind, isDeleted',
    gstRates: 'id, scope, targetKey, effectiveFromIso, isDeleted',
    voucherGstLines: 'id, voucherId, supplyDirection, supplyType, partyLedgerId, hsnCode',
    tdsNatures: 'id, section, nameKey, effectiveFromIso, isDeleted',
    tdsEntries: 'id, voucherId, dateIso, tdsNatureId, section, partyLedgerId, settledVoucherId',
    auditLog: 'id, entityType, entityId, action, timestamp',
    importBatches: 'id, kind, status, createdAt',
    settings: 'key',
    ctrlBills:
      'id, kind, billNumber, customerLedgerId, billingDateIso, renewalDateIso, status, isDeleted',
    ctrlTeamMembers: 'id, email, role, isDeleted',
  });
}
