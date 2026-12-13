import { createDefaultGroups } from '../../accounting/defaultGroups';
import {
  createDefaultGodown,
  createDefaultLedgers,
  createDefaultVoucherTypes,
} from '../../accounting/defaultLedgers';
import {
  createDefaultGstRateRules,
  createDefaultHsnSacCodes,
  createDefaultTdsNatures,
} from '../../accounting/defaultTaxMasters';
import type {
  CompanyFeatures,
  CompanyProfileMode,
  CompanyRecord,
  GstRegistrationType,
} from '../../accounting/types';
import {
  assertIsoDate,
  buildFinancialYearFromStartDate,
  compareIsoDates,
  getFinancialYearRange,
  todayIso,
} from '../../core/dates';
import { DuplicateNameError, NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { isValidGstin, normalizeName, toNameKey } from '../../core/validation';
import { buildCompanyDbName, COMPANY_SCHEMA_VERSION } from '../db/companyDb';
import { deleteCompanyDb, getCompanyDb, getRegistryDb } from '../db/dbManager';
import type { FullCompanyBackupSnapshot } from '../../security/backupCrypto';
import { exportFullCompanyBackup } from './backupRepository';

const ACTIVE_COMPANY_KEY = 'activeCompanyId';
const SIMPLE_WORKSPACE_COMPANY_KEY = 'simpleWorkspaceCompanyId';

export interface CreateCompanyInput {
  readonly name: string;
  readonly address?: string;
  readonly state: string;
  readonly fyStartIso: string;
  readonly booksBeginIso: string;
  readonly gstin?: string;
  readonly gstRegistrationType?: GstRegistrationType;
  readonly currencySymbol?: string;
  readonly profileMode?: CompanyProfileMode;
  readonly features: CompanyFeatures;
}

export interface CompanyBackupSnapshot {
  readonly exportedAt: string;
  readonly schemaVersion: number;
  readonly company: CompanyRecord;
  readonly financialYears: unknown[];
  readonly groups: unknown[];
  readonly ledgers: unknown[];
  readonly voucherTypes: unknown[];
  readonly vouchers: unknown[];
  readonly voucherEntries: unknown[];
  readonly billRefs: unknown[];
  readonly auditLog: unknown[];
}

export async function listCompanies(options?: {
  includeSimple?: boolean;
}): Promise<CompanyRecord[]> {
  const db = getRegistryDb();
  const rows = await db.companies.orderBy('createdAt').toArray();
  return options?.includeSimple ? rows : rows.filter((c) => c.profileMode !== 'simple');
}

export async function getCompany(companyId: string): Promise<CompanyRecord | undefined> {
  const db = getRegistryDb();
  return db.companies.get(companyId);
}

export async function getActiveCompanyId(): Promise<string | null> {
  const db = getRegistryDb();
  const row = await db.settings.get(ACTIVE_COMPANY_KEY);
  return typeof row?.value === 'string' ? row.value : null;
}

export async function setActiveCompanyId(companyId: string): Promise<CompanyRecord> {
  const db = getRegistryDb();
  const company = await db.companies.get(companyId);
  if (!company) {
    throw new NotFoundError('Company', companyId);
  }
  await db.settings.put({ key: ACTIVE_COMPANY_KEY, value: company.id });
  return company;
}

export async function getActiveCompany(): Promise<CompanyRecord | null> {
  const activeId = await getActiveCompanyId();
  if (activeId) {
    const found = await getCompany(activeId);
    if (found && found.profileMode !== 'simple') return found;
  }
  const all = await listCompanies();
  const first = all[0] ?? null;
  if (first) {
    await setActiveCompanyId(first.id);
  }
  return first;
}

/**
 * Returns the dedicated isolated workspace (`company_<uuid>`) for Aasaan (Simple) Mode.
 * Never mixes with Company Mode workspaces (`profileMode: 'simple'`).
 */
export async function getOrCreateSimpleWorkspace(): Promise<CompanyRecord> {
  const registryDb = getRegistryDb();
  const setting = await registryDb.settings.get(SIMPLE_WORKSPACE_COMPANY_KEY);
  if (typeof setting?.value === 'string') {
    const existing = await registryDb.companies.get(setting.value);
    if (existing) {
      return existing;
    }
  }
  const existingSimple = (await listCompanies({ includeSimple: true })).find(
    (c) => c.profileMode === 'simple'
  );
  if (existingSimple) {
    await registryDb.settings.put({
      key: SIMPLE_WORKSPACE_COMPANY_KEY,
      value: existingSimple.id,
    });
    return existingSimple;
  }

  const fyRange = getFinancialYearRange(todayIso());
  return createCompany({
    name: 'Mera Hisaab (Aasaan Mode)',
    state: 'Maharashtra',
    fyStartIso: fyRange.startIso,
    booksBeginIso: fyRange.startIso,
    currencySymbol: '₹',
    profileMode: 'simple',
    features: {
      enableGst: false,
      enableInventory: true,
      enableBillWise: false,
      enableGodowns: false,
      enableTds: false,
    },
  });
}

export async function createCompany(input: CreateCompanyInput): Promise<CompanyRecord> {
  const name = normalizeName(input.name);
  if (name.length === 0) {
    throw new ValidationError('Company name is required', { field: 'name' });
  }
  const nameKey = toNameKey(name);

  const state = normalizeName(input.state);
  if (state.length === 0) {
    throw new ValidationError('State is required', { field: 'state' });
  }

  const fyStartIso = assertIsoDate(input.fyStartIso, 'fyStartIso');
  const booksBeginIso = assertIsoDate(input.booksBeginIso, 'booksBeginIso');
  if (compareIsoDates(booksBeginIso, fyStartIso) < 0) {
    throw new ValidationError('Books beginning date cannot be earlier than FY start date', {
      field: 'booksBeginIso',
    });
  }

  const gstin = input.gstin?.trim().toUpperCase();
  if (gstin && gstin.length > 0 && !isValidGstin(gstin)) {
    throw new ValidationError('Invalid GSTIN format', { field: 'gstin' });
  }

  const registryDb = getRegistryDb();
  const existing = await registryDb.companies.where('nameKey').equals(nameKey).first();
  if (existing) {
    throw new DuplicateNameError('Company', name);
  }

  const id = generateUuid();
  const dbName = buildCompanyDbName(id);
  const nowIso = new Date().toISOString();

  const regType: GstRegistrationType =
    input.gstRegistrationType ??
    (input.features.enableGst ? (gstin ? 'Regular' : 'Unregistered') : 'Unregistered');

  const company: CompanyRecord = {
    id,
    dbName,
    name,
    nameKey,
    address: input.address?.trim() ?? '',
    state,
    fyStartIso,
    booksBeginIso,
    gstin: gstin && gstin.length > 0 ? gstin : undefined,
    gstRegistrationType: regType,
    currencySymbol: input.currencySymbol?.trim() || '₹',
    profileMode: input.profileMode ?? 'company',
    features: input.features,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const fyRange = buildFinancialYearFromStartDate(fyStartIso);
  const companyDb = getCompanyDb(dbName);

  // Per-company DB seed: atomic Dexie transaction across all starting tables
  try {
    await companyDb.transaction(
      'rw',
      [
        companyDb.companies,
        companyDb.financialYears,
        companyDb.groups,
        companyDb.ledgers,
        companyDb.voucherTypes,
        companyDb.godowns,
        companyDb.gstRates,
        companyDb.hsnSac,
        companyDb.tdsNatures,
        companyDb.settings,
        companyDb.auditLog,
      ],
      async () => {
        await companyDb.companies.put(company);
        await companyDb.financialYears.put({
          id: generateUuid(),
          label: fyRange.label,
          startIso: fyRange.startIso,
          endIso: fyRange.endIso,
          isActive: true,
          createdAt: nowIso,
        });
        await companyDb.groups.bulkPut(createDefaultGroups(nowIso));
        await companyDb.ledgers.bulkPut(createDefaultLedgers(nowIso));
        await companyDb.voucherTypes.bulkPut(createDefaultVoucherTypes());
        await companyDb.godowns.put(createDefaultGodown(nowIso));
        await companyDb.gstRates.bulkPut(createDefaultGstRateRules(nowIso));
        await companyDb.hsnSac.bulkPut(createDefaultHsnSacCodes(nowIso));
        await companyDb.tdsNatures.bulkPut(createDefaultTdsNatures(nowIso));
        await companyDb.settings.put({ key: 'schemaVersion', value: COMPANY_SCHEMA_VERSION });
        await companyDb.auditLog.put({
          id: generateUuid(),
          entityType: 'company',
          entityId: company.id,
          action: 'create',
          summary: `Created company ${company.name} with 28 default groups and Cash + P&L A/c ledgers`,
          timestamp: nowIso,
        });
      }
    );

    await registryDb.transaction('rw', [registryDb.companies, registryDb.settings], async () => {
      await registryDb.companies.put(company);
      if (company.profileMode === 'simple') {
        await registryDb.settings.put({ key: SIMPLE_WORKSPACE_COMPANY_KEY, value: company.id });
      } else {
        await registryDb.settings.put({ key: ACTIVE_COMPANY_KEY, value: company.id });
      }
    });
  } catch (err) {
    await deleteCompanyDb(dbName);
    throw err;
  }

  return company;
}

export async function exportCompanyBackupSnapshot(
  companyId: string
): Promise<FullCompanyBackupSnapshot> {
  return exportFullCompanyBackup(companyId);
}

export async function updateCompanyGstProfile(
  companyId: string,
  patch: {
    readonly state?: string;
    readonly gstin?: string;
    readonly gstRegistrationType?: GstRegistrationType;
  }
): Promise<CompanyRecord> {
  const registryDb = getRegistryDb();
  const existing = await registryDb.companies.get(companyId);
  if (!existing) throw new NotFoundError('Company', companyId);

  const nextState = patch.state !== undefined ? normalizeName(patch.state) : existing.state;
  if (!nextState) {
    throw new ValidationError('State is required', { field: 'state' });
  }
  const nextGstin =
    patch.gstin !== undefined ? patch.gstin.trim().toUpperCase() || undefined : existing.gstin;
  if (nextGstin && !isValidGstin(nextGstin)) {
    throw new ValidationError('Invalid GSTIN format or checksum', { field: 'gstin' });
  }

  const nowIso = new Date().toISOString();
  const updated: CompanyRecord = {
    ...existing,
    state: nextState,
    gstin: nextGstin,
    gstRegistrationType:
      patch.gstRegistrationType ??
      existing.gstRegistrationType ??
      (nextGstin ? 'Regular' : 'Unregistered'),
    updatedAt: nowIso,
  };

  const cDb = getCompanyDb(existing.dbName);
  await Promise.all([
    registryDb.companies.put(updated),
    cDb.transaction('rw', [cDb.companies, cDb.auditLog], async () => {
      await cDb.companies.put(updated);
      await cDb.auditLog.put({
        id: generateUuid(),
        entityType: 'company',
        entityId: companyId,
        action: 'update',
        summary: `Updated GST profile (${updated.gstRegistrationType ?? 'Regular'}, ${updated.state})`,
        afterJson: JSON.stringify({
          state: updated.state,
          gstin: updated.gstin,
          gstRegistrationType: updated.gstRegistrationType,
        }),
        timestamp: nowIso,
      });
    }),
  ]);
  return updated;
}

export async function updateCompanyFeatures(
  companyId: string,
  patch: Partial<CompanyFeatures>
): Promise<CompanyRecord> {
  const registryDb = getRegistryDb();
  const existing = await registryDb.companies.get(companyId);
  if (!existing) throw new NotFoundError('Company', companyId);

  const nowIso = new Date().toISOString();
  const updated: CompanyRecord = {
    ...existing,
    features: {
      ...existing.features,
      ...patch,
    },
    updatedAt: nowIso,
  };

  const cDb = getCompanyDb(existing.dbName);
  await Promise.all([
    registryDb.companies.put(updated),
    cDb.transaction('rw', [cDb.companies, cDb.auditLog], async () => {
      await cDb.companies.put(updated);
      await cDb.auditLog.put({
        id: generateUuid(),
        entityType: 'company',
        entityId: companyId,
        action: 'update',
        summary: 'Updated company features',
        afterJson: JSON.stringify(updated.features),
        timestamp: nowIso,
      });
    }),
  ]);
  return updated;
}

export async function deleteCompany(companyId: string): Promise<void> {
  const registryDb = getRegistryDb();
  const company = await registryDb.companies.get(companyId);
  if (!company) {
    throw new NotFoundError('Company', companyId);
  }

  await deleteCompanyDb(company.dbName);

  await registryDb.transaction('rw', [registryDb.companies, registryDb.settings], async () => {
    await registryDb.companies.delete(companyId);
    const activeRow = await registryDb.settings.get(ACTIVE_COMPANY_KEY);
    if (activeRow?.value === companyId) {
      const remaining = (await registryDb.companies.orderBy('createdAt').toArray()).find(
        (c) => c.profileMode !== 'simple'
      );
      if (remaining) {
        await registryDb.settings.put({ key: ACTIVE_COMPANY_KEY, value: remaining.id });
      } else {
        await registryDb.settings.delete(ACTIVE_COMPANY_KEY);
      }
    }
    const simpleRow = await registryDb.settings.get(SIMPLE_WORKSPACE_COMPANY_KEY);
    if (simpleRow?.value === companyId) {
      await registryDb.settings.delete(SIMPLE_WORKSPACE_COMPANY_KEY);
    }
  });
}
