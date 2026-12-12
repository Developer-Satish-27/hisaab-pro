import {
  createDefaultGstRateRules,
  createDefaultHsnSacCodes,
  createDefaultTdsNatures,
  STANDARD_TAX_LEDGER_SPECS,
} from '../../accounting/defaultTaxMasters';
import type {
  GstRateRuleRecord,
  GstRateScope,
  GstRoundingPolicy,
  HsnSacRecord,
  LedgerRecord,
  TaxLedgerRole,
  TdsEntryRecord,
  TdsNatureRecord,
  VoucherGstLineRecord,
} from '../../accounting/types';
import { assertIsoDate, type IsoDate } from '../../core/dates';
import { DuplicateNameError, NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { assertPaise, type Paise } from '../../core/money';
import { normalizeName, toNameKey } from '../../core/validation';
import { getCompanyDb } from '../db/dbManager';

const GST_ROUNDING_POLICY_KEY = 'gstRoundingPolicy';
const GST_DEFAULT_RATE_BPS_KEY = 'gstDefaultRateBps';
const DEFAULT_INVOICE_BANK_LEDGER_KEY = 'defaultInvoiceBankLedgerId';

export interface CompanyTaxSettings {
  readonly roundingPolicy: GstRoundingPolicy;
  readonly defaultRateBps: number;
  readonly defaultBankLedgerId?: string;
}

export async function getCompanyTaxSettings(dbName: string): Promise<CompanyTaxSettings> {
  const db = getCompanyDb(dbName);
  const [policyRow, rateRow, bankRow] = await Promise.all([
    db.settings.get(GST_ROUNDING_POLICY_KEY),
    db.settings.get(GST_DEFAULT_RATE_BPS_KEY),
    db.settings.get(DEFAULT_INVOICE_BANK_LEDGER_KEY),
  ]);
  return {
    roundingPolicy: policyRow?.value === 'line' ? 'line' : 'invoice',
    defaultRateBps:
      typeof rateRow?.value === 'number' && Number.isInteger(rateRow.value) ? rateRow.value : 1800,
    defaultBankLedgerId:
      typeof bankRow?.value === 'string' && bankRow.value.length > 0 ? bankRow.value : undefined,
  };
}

export async function saveCompanyTaxSettings(
  dbName: string,
  patch: Partial<CompanyTaxSettings>
): Promise<CompanyTaxSettings> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    if (patch.roundingPolicy !== undefined) {
      await db.settings.put({ key: GST_ROUNDING_POLICY_KEY, value: patch.roundingPolicy });
    }
    if (patch.defaultRateBps !== undefined) {
      if (
        !Number.isInteger(patch.defaultRateBps) ||
        patch.defaultRateBps < 0 ||
        patch.defaultRateBps > 10_000
      ) {
        throw new ValidationError('Default GST rate must be between 0% and 100%');
      }
      await db.settings.put({ key: GST_DEFAULT_RATE_BPS_KEY, value: patch.defaultRateBps });
    }
    if (patch.defaultBankLedgerId !== undefined) {
      await db.settings.put({
        key: DEFAULT_INVOICE_BANK_LEDGER_KEY,
        value: patch.defaultBankLedgerId ?? '',
      });
    }
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'settings',
      entityId: GST_ROUNDING_POLICY_KEY,
      action: 'update',
      summary: 'Updated GST / invoice settings',
      afterJson: JSON.stringify(patch),
      timestamp: nowIso,
    });
  });

  return getCompanyTaxSettings(dbName);
}

/**
 * Consent-driven creation of standard Duties & Taxes ledgers (CGST, SGST, IGST, Cess, TDS Payable, Round-Off).
 */
export async function createStandardTaxLedgers(
  dbName: string,
  options?: { readonly includeTds?: boolean; readonly roles?: readonly TaxLedgerRole[] }
): Promise<{ created: LedgerRecord[]; existing: LedgerRecord[] }> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const includeTds = options?.includeTds ?? true;
  const targetRoles = options?.roles ? new Set(options.roles) : null;

  return db.transaction('rw', [db.ledgers, db.auditLog], async () => {
    const allLedgers = await db.ledgers.filter((l) => !l.isDeleted).toArray();
    const byRole = new Map(
      allLedgers.filter((l) => l.taxLedgerRole).map((l) => [l.taxLedgerRole, l])
    );
    const byKey = new Map(allLedgers.map((l) => [l.nameKey, l]));

    const created: LedgerRecord[] = [];
    const existing: LedgerRecord[] = [];

    for (const spec of STANDARD_TAX_LEDGER_SPECS) {
      if (spec.role === 'tds_payable' && !includeTds) continue;
      if (targetRoles && !targetRoles.has(spec.role)) continue;

      const foundByRole = byRole.get(spec.role);
      if (foundByRole) {
        existing.push(foundByRole);
        continue;
      }
      const key = toNameKey(spec.name);
      const foundByKey = byKey.get(key);
      if (foundByKey) {
        const tagged: LedgerRecord = {
          ...foundByKey,
          taxLedgerRole: spec.role,
          updatedAt: nowIso,
        };
        await db.ledgers.put(tagged);
        existing.push(tagged);
        continue;
      }

      const record: LedgerRecord = {
        id: generateUuid(),
        name: spec.name,
        nameKey: key,
        groupId: spec.groupId,
        openingBalancePaise: 0,
        openingBalanceSide: spec.defaultSide,
        isBillWise: false,
        isSystem: false,
        isDeleted: false,
        taxLedgerRole: spec.role,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await db.ledgers.put(record);
      created.push(record);
    }

    if (created.length > 0) {
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'ledger',
        entityId: 'standard_tax_ledgers',
        action: 'bulk_create',
        summary: `Auto-created ${String(created.length)} GST/TDS tax ledger(s) with user consent`,
        afterJson: JSON.stringify(created.map((c) => ({ name: c.name, role: c.taxLedgerRole }))),
        timestamp: nowIso,
      });
    }

    return { created, existing };
  });
}

export async function listHsnSacCodes(dbName: string): Promise<HsnSacRecord[]> {
  const db = getCompanyDb(dbName);
  let rows = await db.hsnSac.filter((r) => !r.isDeleted).toArray();
  if (rows.length === 0) {
    const seeds = createDefaultHsnSacCodes(new Date().toISOString());
    await db.hsnSac.bulkPut(seeds);
    rows = seeds;
  }
  return [...rows].sort((a, b) => a.code.localeCompare(b.code));
}

export async function createHsnSacCode(
  dbName: string,
  input: { readonly code: string; readonly kind: 'HSN' | 'SAC'; readonly description: string }
): Promise<HsnSacRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const code = normalizeName(input.code).toUpperCase();
  const description = normalizeName(input.description);
  if (!/^[0-9]{4,8}$/.test(code)) {
    throw new ValidationError('HSN/SAC code must be 4 to 8 digits', { field: 'code' });
  }
  if (!description) {
    throw new ValidationError('HSN/SAC description is required', { field: 'description' });
  }
  const codeKey = toNameKey(code);

  return db.transaction('rw', [db.hsnSac, db.auditLog], async () => {
    const existing = await db.hsnSac.filter((r) => !r.isDeleted).toArray();
    if (existing.some((r) => r.codeKey === codeKey)) {
      throw new DuplicateNameError('HSN/SAC Code', code);
    }
    const record: HsnSacRecord = {
      id: generateUuid(),
      code,
      codeKey,
      kind: input.kind,
      description,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await db.hsnSac.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'hsn_sac',
      entityId: record.id,
      action: 'create',
      summary: `Created ${record.kind} ${record.code} (${record.description})`,
      timestamp: nowIso,
    });
    return record;
  });
}

export async function softDeleteHsnSacCode(dbName: string, id: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.hsnSac, db.auditLog], async () => {
    const rec = await db.hsnSac.get(id);
    if (!rec || rec.isDeleted) throw new NotFoundError('HSN/SAC', id);
    await db.hsnSac.put({ ...rec, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'hsn_sac',
      entityId: id,
      action: 'soft_delete',
      summary: `Deleted ${rec.kind} ${rec.code}`,
      timestamp: nowIso,
    });
  });
}

export async function listGstRateRules(dbName: string): Promise<GstRateRuleRecord[]> {
  const db = getCompanyDb(dbName);
  let rows = await db.gstRates.filter((r) => !r.isDeleted).toArray();
  if (rows.length === 0) {
    const seeds = createDefaultGstRateRules(new Date().toISOString());
    await db.gstRates.bulkPut(seeds);
    rows = seeds;
  }
  return [...rows].sort((a, b) => b.effectiveFromIso.localeCompare(a.effectiveFromIso));
}

export async function createGstRateRule(
  dbName: string,
  input: {
    readonly scope: GstRateScope;
    readonly targetKey?: string;
    readonly label: string;
    readonly gstRateBps: number;
    readonly cessRateBps?: number;
    readonly effectiveFromIso: IsoDate;
  }
): Promise<GstRateRuleRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const label = normalizeName(input.label);
  if (!label) throw new ValidationError('GST rate label is required', { field: 'label' });
  const effectiveFromIso = assertIsoDate(input.effectiveFromIso, 'effectiveFromIso');
  const cessRateBps = input.cessRateBps ?? 0;
  if (
    !Number.isInteger(input.gstRateBps) ||
    input.gstRateBps < 0 ||
    input.gstRateBps > 10_000 ||
    !Number.isInteger(cessRateBps) ||
    cessRateBps < 0 ||
    cessRateBps > 10_000
  ) {
    throw new ValidationError('GST and Cess rates must be valid percentages (0-100%)');
  }
  if (input.scope !== 'default' && !input.targetKey?.trim()) {
    throw new ValidationError('Target HSN/Item/Ledger is required for scoped rate rules');
  }

  const record: GstRateRuleRecord = {
    id: generateUuid(),
    scope: input.scope,
    targetKey: input.scope === 'default' ? undefined : input.targetKey?.trim(),
    label,
    gstRateBps: input.gstRateBps,
    cessRateBps,
    effectiveFromIso,
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.transaction('rw', [db.gstRates, db.auditLog], async () => {
    await db.gstRates.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'gst_rate',
      entityId: record.id,
      action: 'create',
      summary: `Created GST rate rule ${record.label} (${String(record.gstRateBps / 100)}% from ${record.effectiveFromIso})`,
      timestamp: nowIso,
    });
  });

  return record;
}

export async function softDeleteGstRateRule(dbName: string, id: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.gstRates, db.auditLog], async () => {
    const rec = await db.gstRates.get(id);
    if (!rec || rec.isDeleted) throw new NotFoundError('GstRateRule', id);
    await db.gstRates.put({ ...rec, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'gst_rate',
      entityId: id,
      action: 'soft_delete',
      summary: `Deleted GST rate rule ${rec.label}`,
      timestamp: nowIso,
    });
  });
}

export async function listTdsNatures(dbName: string): Promise<TdsNatureRecord[]> {
  const db = getCompanyDb(dbName);
  let rows = await db.tdsNatures.filter((r) => !r.isDeleted).toArray();
  if (rows.length === 0) {
    const seeds = createDefaultTdsNatures(new Date().toISOString());
    await db.tdsNatures.bulkPut(seeds);
    rows = seeds;
  }
  return [...rows].sort(
    (a, b) =>
      a.section.localeCompare(b.section) || b.effectiveFromIso.localeCompare(a.effectiveFromIso)
  );
}

export async function saveTdsNature(
  dbName: string,
  input: {
    readonly id?: string;
    readonly section: string;
    readonly name: string;
    readonly rateIndHufBps: number;
    readonly rateOthersBps: number;
    readonly noPanRateBps?: number;
    readonly singleThresholdPaise: Paise;
    readonly annualThresholdPaise: Paise;
    readonly effectiveFromIso: IsoDate;
  }
): Promise<TdsNatureRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const section = normalizeName(input.section).toUpperCase();
  const name = normalizeName(input.name);
  if (!section || !name) {
    throw new ValidationError('TDS Section and Nature name are required');
  }
  const effectiveFromIso = assertIsoDate(input.effectiveFromIso, 'effectiveFromIso');
  const singleThresholdPaise = assertPaise(input.singleThresholdPaise, 'singleThresholdPaise');
  const annualThresholdPaise = assertPaise(input.annualThresholdPaise, 'annualThresholdPaise');

  const record: TdsNatureRecord = {
    id: input.id ?? generateUuid(),
    section,
    name,
    nameKey: toNameKey(name),
    rateIndHufBps: input.rateIndHufBps,
    rateOthersBps: input.rateOthersBps,
    noPanRateBps: input.noPanRateBps ?? 2000,
    singleThresholdPaise,
    annualThresholdPaise,
    effectiveFromIso,
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.transaction('rw', [db.tdsNatures, db.auditLog], async () => {
    await db.tdsNatures.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'tds_nature',
      entityId: record.id,
      action: input.id ? 'update' : 'create',
      summary: `${input.id ? 'Updated' : 'Created'} TDS section ${record.section} (${record.name}) from ${record.effectiveFromIso}`,
      timestamp: nowIso,
    });
  });

  return record;
}

export async function softDeleteTdsNature(dbName: string, id: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.tdsNatures, db.auditLog], async () => {
    const rec = await db.tdsNatures.get(id);
    if (!rec || rec.isDeleted) throw new NotFoundError('TdsNature', id);
    await db.tdsNatures.put({ ...rec, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'tds_nature',
      entityId: id,
      action: 'soft_delete',
      summary: `Deleted TDS nature ${rec.section} (${rec.name})`,
      timestamp: nowIso,
    });
  });
}

export async function listVoucherGstLines(dbName: string): Promise<VoucherGstLineRecord[]> {
  const db = getCompanyDb(dbName);
  return db.voucherGstLines.toArray();
}

export async function listTdsEntries(dbName: string): Promise<TdsEntryRecord[]> {
  const db = getCompanyDb(dbName);
  return db.tdsEntries.toArray();
}
