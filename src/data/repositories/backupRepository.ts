import type { CompanyRecord } from '../../accounting/types';
import { NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { closeCompanyDb, getCompanyDb, getRegistryDb } from '../db/dbManager';
import type { PreRestoreSnapshotRecord } from '../db/registryDb';
import {
  decryptAndInspectBackup,
  encryptBackupSnapshot,
  type BackupInspectPreview,
  type FullCompanyBackupSnapshot,
} from '../../security/backupCrypto';
import { COMPANY_SCHEMA_VERSION } from '../db/companyDb';

const LAST_BACKUP_META_KEY = 'lastBackupMeta';
const AUTO_SAVE_DIR_HANDLE_KEY = 'autoSaveDirectoryHandle';
const AUTO_BACKUP_CONFIG_KEY = 'autoBackupConfig';

export interface LastBackupMeta {
  readonly companyId: string;
  readonly companyName: string;
  readonly lastBackupAtIso: string;
  readonly target: 'local' | 'folder' | 'google_drive';
  readonly mutationsSinceBackup: number;
}

export interface AutoBackupConfig {
  readonly enabled: boolean;
  readonly onOpen: boolean;
  readonly everyNChanges: number;
  readonly maxDriveBackups: number;
  readonly googleClientId?: string;
}

export async function exportFullCompanyBackup(
  companyId: string
): Promise<FullCompanyBackupSnapshot> {
  const regDb = getRegistryDb();
  const company = await regDb.companies.get(companyId);
  if (!company) throw new NotFoundError('Company', companyId);

  const db = getCompanyDb(company.dbName);
  const [
    financialYears,
    groups,
    ledgers,
    voucherTypes,
    voucherCounters,
    vouchers,
    voucherEntries,
    billRefs,
    units,
    stockGroups,
    stockItems,
    godowns,
    stockLines,
    hsnSac,
    gstRates,
    voucherGstLines,
    tdsNatures,
    tdsEntries,
    auditLog,
    importBatches,
    settings,
    ctrlBills,
    ctrlTeamMembers,
  ] = await Promise.all([
    db.financialYears.toArray(),
    db.groups.toArray(),
    db.ledgers.toArray(),
    db.voucherTypes.toArray(),
    db.voucherCounters.toArray(),
    db.vouchers.toArray(),
    db.voucherEntries.toArray(),
    db.billRefs.toArray(),
    db.units.toArray(),
    db.stockGroups.toArray(),
    db.stockItems.toArray(),
    db.godowns.toArray(),
    db.stockLines.toArray(),
    db.hsnSac.toArray(),
    db.gstRates.toArray(),
    db.voucherGstLines.toArray(),
    db.tdsNatures.toArray(),
    db.tdsEntries.toArray(),
    db.auditLog.toArray(),
    db.importBatches.toArray(),
    db.settings.toArray(),
    db.ctrlBills.toArray(),
    db.ctrlTeamMembers.toArray(),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: COMPANY_SCHEMA_VERSION,
    company,
    financialYears,
    groups,
    ledgers,
    voucherTypes,
    voucherCounters,
    vouchers,
    voucherEntries,
    billRefs,
    units,
    stockGroups,
    stockItems,
    godowns,
    stockLines,
    hsnSac,
    gstRates,
    voucherGstLines,
    tdsNatures,
    tdsEntries,
    auditLog,
    importBatches,
    settings,
    ctrlBills,
    ctrlTeamMembers,
  };
}

export async function exportEncryptedCompanyBackup(
  companyId: string,
  passphrase: string,
  options?: { readonly iterations?: number }
): Promise<{
  readonly filename: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly snapshot: FullCompanyBackupSnapshot;
}> {
  const snapshot = await exportFullCompanyBackup(companyId);
  const bytes = await encryptBackupSnapshot(snapshot, passphrase, options);
  const safeName = snapshot.company.nameKey.replace(/[^a-z0-9]+/g, '-') || 'company';
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return {
    filename: `hisaabpro-${safeName}-${stamp}.hpbackup`,
    bytes,
    snapshot,
  };
}

export async function createPreRestoreAutoSnapshot(
  companyId: string
): Promise<PreRestoreSnapshotRecord | null> {
  const regDb = getRegistryDb();
  const existing = await regDb.companies.get(companyId);
  if (!existing) return null;

  const snapshot = await exportFullCompanyBackup(companyId);
  const record: PreRestoreSnapshotRecord = {
    id: generateUuid(),
    companyId: existing.id,
    companyName: existing.name,
    createdAt: new Date().toISOString(),
    reason: 'pre_restore',
    snapshotJson: JSON.stringify(snapshot),
  };

  await regDb.transaction('rw', [regDb.preRestoreSnapshots], async () => {
    await regDb.preRestoreSnapshots.put(record);
    // Keep last 5 automatic pre-restore recovery points
    const all = await regDb.preRestoreSnapshots.orderBy('createdAt').reverse().toArray();
    const extra = all.slice(5);
    for (const old of extra) {
      await regDb.preRestoreSnapshots.delete(old.id);
    }
  });

  return record;
}

export async function listPreRestoreSnapshots(): Promise<PreRestoreSnapshotRecord[]> {
  const regDb = getRegistryDb();
  return regDb.preRestoreSnapshots.orderBy('createdAt').reverse().toArray();
}

export async function restoreCompanyFromPreview(
  preview: BackupInspectPreview,
  options?: { readonly targetCompanyId?: string; readonly skipPreSnapshot?: boolean }
): Promise<{
  readonly company: CompanyRecord;
  readonly preRestoreSnapshot: PreRestoreSnapshotRecord | null;
}> {
  const snapshot = preview.snapshot;
  const regDb = getRegistryDb();

  const existingSameCompany = await regDb.companies.get(
    options?.targetCompanyId ?? snapshot.company.id
  );
  let preRestoreSnapshot: PreRestoreSnapshotRecord | null = null;
  if (!options?.skipPreSnapshot && existingSameCompany) {
    preRestoreSnapshot = await createPreRestoreAutoSnapshot(existingSameCompany.id);
  }

  const targetCompany: CompanyRecord = {
    ...snapshot.company,
    updatedAt: new Date().toISOString(),
  };

  closeCompanyDb(targetCompany.dbName);
  const cDb = getCompanyDb(targetCompany.dbName);
  await cDb.open();

  try {
    const tables = [
      cDb.companies,
      cDb.financialYears,
      cDb.groups,
      cDb.ledgers,
      cDb.voucherTypes,
      cDb.voucherCounters,
      cDb.vouchers,
      cDb.voucherEntries,
      cDb.billRefs,
      cDb.units,
      cDb.stockGroups,
      cDb.stockItems,
      cDb.godowns,
      cDb.stockLines,
      cDb.hsnSac,
      cDb.gstRates,
      cDb.voucherGstLines,
      cDb.tdsNatures,
      cDb.tdsEntries,
      cDb.auditLog,
      cDb.importBatches,
      cDb.settings,
      cDb.ctrlBills,
      cDb.ctrlTeamMembers,
    ];

    await cDb.transaction('rw', tables, async () => {
      for (const tbl of tables) {
        await tbl.clear();
      }
      await cDb.companies.put(targetCompany);
      if (snapshot.financialYears.length > 0)
        await cDb.financialYears.bulkPut(snapshot.financialYears);
      if (snapshot.groups.length > 0) await cDb.groups.bulkPut(snapshot.groups);
      if (snapshot.ledgers.length > 0) await cDb.ledgers.bulkPut(snapshot.ledgers);
      if (snapshot.voucherTypes.length > 0) await cDb.voucherTypes.bulkPut(snapshot.voucherTypes);
      if (snapshot.voucherCounters.length > 0) {
        await cDb.voucherCounters.bulkPut(snapshot.voucherCounters);
      }
      if (snapshot.vouchers.length > 0) await cDb.vouchers.bulkPut(snapshot.vouchers);
      if (snapshot.voucherEntries.length > 0) {
        await cDb.voucherEntries.bulkPut(snapshot.voucherEntries);
      }
      if (snapshot.billRefs.length > 0) await cDb.billRefs.bulkPut(snapshot.billRefs);
      if (snapshot.units.length > 0) await cDb.units.bulkPut(snapshot.units);
      if (snapshot.stockGroups.length > 0) await cDb.stockGroups.bulkPut(snapshot.stockGroups);
      if (snapshot.stockItems.length > 0) await cDb.stockItems.bulkPut(snapshot.stockItems);
      if (snapshot.godowns.length > 0) await cDb.godowns.bulkPut(snapshot.godowns);
      if (snapshot.stockLines.length > 0) await cDb.stockLines.bulkPut(snapshot.stockLines);
      if (snapshot.hsnSac.length > 0) await cDb.hsnSac.bulkPut(snapshot.hsnSac);
      if (snapshot.gstRates.length > 0) await cDb.gstRates.bulkPut(snapshot.gstRates);
      if (snapshot.voucherGstLines.length > 0) {
        await cDb.voucherGstLines.bulkPut(snapshot.voucherGstLines);
      }
      if (snapshot.tdsNatures.length > 0) await cDb.tdsNatures.bulkPut(snapshot.tdsNatures);
      if (snapshot.tdsEntries.length > 0) await cDb.tdsEntries.bulkPut(snapshot.tdsEntries);
      if (snapshot.auditLog.length > 0) await cDb.auditLog.bulkPut(snapshot.auditLog);
      if (snapshot.importBatches.length > 0)
        await cDb.importBatches.bulkPut(snapshot.importBatches);
      if (snapshot.settings.length > 0) await cDb.settings.bulkPut(snapshot.settings);
      if (snapshot.ctrlBills && snapshot.ctrlBills.length > 0) {
        await cDb.ctrlBills.bulkPut(snapshot.ctrlBills);
      }
      if (snapshot.ctrlTeamMembers && snapshot.ctrlTeamMembers.length > 0) {
        await cDb.ctrlTeamMembers.bulkPut(snapshot.ctrlTeamMembers);
      }
    });

    await regDb.transaction('rw', [regDb.companies, regDb.settings], async () => {
      await regDb.companies.put(targetCompany);
      await regDb.settings.put({ key: 'activeCompanyId', value: targetCompany.id });
    });
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError(
      err instanceof Error
        ? `Backup restore failed safely: ${err.message}`
        : 'Backup restore failed'
    );
  }

  return { company: targetCompany, preRestoreSnapshot };
}

export async function inspectAndRestoreBackupBytes(
  fileBytes: Uint8Array,
  passphrase?: string
): Promise<{
  readonly preview: BackupInspectPreview;
  readonly company: CompanyRecord;
  readonly preRestoreSnapshot: PreRestoreSnapshotRecord | null;
}> {
  const preview = await decryptAndInspectBackup(fileBytes, passphrase);
  const res = await restoreCompanyFromPreview(preview);
  return { preview, ...res };
}

export async function getLastBackupMeta(): Promise<LastBackupMeta | null> {
  const regDb = getRegistryDb();
  const row = await regDb.settings.get(LAST_BACKUP_META_KEY);
  if (!row || typeof row.value !== 'object' || row.value === null) return null;
  return row.value as LastBackupMeta;
}

export async function recordBackupCompleted(params: {
  readonly companyId: string;
  readonly companyName: string;
  readonly target: LastBackupMeta['target'];
}): Promise<LastBackupMeta> {
  const regDb = getRegistryDb();
  const meta: LastBackupMeta = {
    companyId: params.companyId,
    companyName: params.companyName,
    lastBackupAtIso: new Date().toISOString(),
    target: params.target,
    mutationsSinceBackup: 0,
  };
  await regDb.settings.put({ key: LAST_BACKUP_META_KEY, value: meta });
  return meta;
}

export async function incrementMutationsSinceBackup(): Promise<number> {
  const meta = await getLastBackupMeta();
  if (!meta) return 1;
  const regDb = getRegistryDb();
  const next = (meta.mutationsSinceBackup || 0) + 1;
  await regDb.settings.put({
    key: LAST_BACKUP_META_KEY,
    value: { ...meta, mutationsSinceBackup: next },
  });
  return next;
}

export async function getAutoBackupConfig(): Promise<AutoBackupConfig> {
  const regDb = getRegistryDb();
  const row = await regDb.settings.get(AUTO_BACKUP_CONFIG_KEY);
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { enabled: false, onOpen: true, everyNChanges: 10, maxDriveBackups: 10 };
  }
  const raw = row.value as Partial<AutoBackupConfig>;
  return {
    enabled: Boolean(raw.enabled),
    onOpen: raw.onOpen ?? true,
    everyNChanges:
      typeof raw.everyNChanges === 'number' && raw.everyNChanges >= 1 ? raw.everyNChanges : 10,
    maxDriveBackups:
      typeof raw.maxDriveBackups === 'number' && raw.maxDriveBackups >= 1
        ? raw.maxDriveBackups
        : 10,
    googleClientId: typeof raw.googleClientId === 'string' ? raw.googleClientId : undefined,
  };
}

export async function saveAutoBackupConfig(config: AutoBackupConfig): Promise<AutoBackupConfig> {
  const regDb = getRegistryDb();
  await regDb.settings.put({ key: AUTO_BACKUP_CONFIG_KEY, value: config });
  return config;
}

export async function saveAutoSaveDirectoryHandle(
  handle: FileSystemDirectoryHandle | null
): Promise<void> {
  const regDb = getRegistryDb();
  if (!handle) {
    await regDb.settings.delete(AUTO_SAVE_DIR_HANDLE_KEY);
    return;
  }
  await regDb.settings.put({ key: AUTO_SAVE_DIR_HANDLE_KEY, value: handle });
}

export async function getAutoSaveDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  const regDb = getRegistryDb();
  const row = await regDb.settings.get(AUTO_SAVE_DIR_HANDLE_KEY);
  return (row?.value as FileSystemDirectoryHandle | undefined) ?? null;
}

export async function writeEncryptedBackupToDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  filename: string,
  bytes: Uint8Array<ArrayBuffer>
): Promise<boolean> {
  const handleWithPerm = dirHandle as FileSystemDirectoryHandle & {
    queryPermission?: (desc: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
    requestPermission?: (desc: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  };
  let perm = handleWithPerm.queryPermission
    ? await handleWithPerm.queryPermission({ mode: 'readwrite' })
    : 'granted';
  if (perm !== 'granted' && handleWithPerm.requestPermission) {
    perm = await handleWithPerm.requestPermission({ mode: 'readwrite' });
  }
  if (perm !== 'granted') return false;

  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(bytes);
  await writable.close();
  return true;
}
