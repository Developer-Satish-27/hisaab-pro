import { createDefaultGodown } from '../accounting/defaultLedgers';
import {
  createDefaultGstRateRules,
  createDefaultHsnSacCodes,
  createDefaultTdsNatures,
} from '../accounting/defaultTaxMasters';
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
} from '../accounting/types';
import { ValidationError } from '../core/errors';
import { COMPANY_SCHEMA_VERSION } from '../data/db/companyDb';
import {
  assertSubtleCrypto,
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  derivePbkdf2AesGcmKey,
  MIN_PBKDF2_ITERATIONS,
  randomBytes,
  sha256Hex,
  utf8ToBytes,
} from './webCryptoHelpers';

export const HPBACKUP_MAGIC = 'HISAABPRO_BACKUP';
export const HPBACKUP_FORMAT_VERSION = 1;
export const HPBACKUP_AAD_V1 = 'HISAABPRO_HPBACKUP_V1';

export interface FullCompanyBackupSnapshot {
  readonly exportedAt: string;
  readonly schemaVersion: number;
  readonly company: CompanyRecord;
  readonly financialYears: FinancialYearRecord[];
  readonly groups: GroupRecord[];
  readonly ledgers: LedgerRecord[];
  readonly voucherTypes: VoucherTypeRecord[];
  readonly voucherCounters: VoucherCounterRecord[];
  readonly vouchers: VoucherRecord[];
  readonly voucherEntries: VoucherEntryRecord[];
  readonly billRefs: BillRefRecord[];
  readonly units: UnitRecord[];
  readonly stockGroups: StockGroupRecord[];
  readonly stockItems: StockItemRecord[];
  readonly godowns: GodownRecord[];
  readonly stockLines: StockLineRecord[];
  readonly hsnSac: HsnSacRecord[];
  readonly gstRates: GstRateRuleRecord[];
  readonly voucherGstLines: VoucherGstLineRecord[];
  readonly tdsNatures: TdsNatureRecord[];
  readonly tdsEntries: TdsEntryRecord[];
  readonly auditLog: AuditLogRecord[];
  readonly importBatches: ImportBatchRecord[];
  readonly settings: SettingRecord[];
  readonly ctrlBills?: CtrlBillRecord[];
  readonly ctrlTeamMembers?: CtrlTeamMemberRecord[];
}

export interface EncryptedBackupEnvelopeV1 {
  readonly magic: typeof HPBACKUP_MAGIC;
  readonly formatVersion: number;
  readonly cipher: 'AES-256-GCM';
  readonly kdf: 'PBKDF2-SHA256';
  readonly iterations: number;
  readonly saltB64: string;
  readonly ivB64: string;
  readonly aad: string;
  readonly sha256Hex: string;
  readonly meta: {
    readonly exportedAt: string;
    readonly schemaVersion: number;
  };
  readonly ciphertextB64: string;
}

export interface BackupRestoreCounts {
  readonly financialYears: number;
  readonly groups: number;
  readonly ledgers: number;
  readonly vouchers: number;
  readonly stockItems: number;
  readonly tdsEntries: number;
}

export interface BackupInspectPreview {
  readonly formatVersion: number;
  readonly encrypted: boolean;
  readonly sourceSchemaVersion: number;
  readonly migratedToSchemaVersion: number;
  readonly exportedAt: string;
  readonly companyName: string;
  readonly companyState: string;
  readonly companyId: string;
  readonly counts: BackupRestoreCounts;
  readonly checksumVerified: boolean;
  readonly snapshot: FullCompanyBackupSnapshot;
}

export function validateBackupPassphrase(passphrase: string): void {
  if (passphrase.trim().length < 6) {
    throw new ValidationError('Backup passphrase must be at least 6 characters', {
      field: 'passphrase',
    });
  }
}

export function computeSnapshotCounts(snapshot: FullCompanyBackupSnapshot): BackupRestoreCounts {
  return {
    financialYears: snapshot.financialYears.length,
    groups: snapshot.groups.filter((g) => !g.isDeleted).length,
    ledgers: snapshot.ledgers.filter((l) => !l.isDeleted).length,
    vouchers: snapshot.vouchers.filter((v) => !v.isDeleted).length,
    stockItems: snapshot.stockItems.filter((i) => !i.isDeleted).length,
    tdsEntries: snapshot.tdsEntries.length,
  };
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

/**
 * Migrates any historical backup snapshot (v1..v7 plain or encrypted) cleanly into the latest v7 structure.
 */
export function migrateBackupSnapshot(raw: unknown): {
  readonly sourceSchemaVersion: number;
  readonly snapshot: FullCompanyBackupSnapshot;
} {
  if (!raw || typeof raw !== 'object') {
    throw new ValidationError('Invalid backup payload: expected JSON object');
  }
  const obj = raw as Record<string, unknown>;
  const companyRaw = obj.company as CompanyRecord | undefined;
  if (!companyRaw || !companyRaw.id || !companyRaw.name || !companyRaw.dbName) {
    throw new ValidationError('Invalid backup payload: missing company metadata');
  }

  const sourceSchemaVersion =
    typeof obj.schemaVersion === 'number' && Number.isInteger(obj.schemaVersion)
      ? obj.schemaVersion
      : 1;
  if (sourceSchemaVersion < 1 || sourceSchemaVersion > COMPANY_SCHEMA_VERSION + 2) {
    throw new ValidationError(`Unsupported backup schema version: ${String(sourceSchemaVersion)}`);
  }

  const nowIso = typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString();

  // v1 -> v2 backfill: normalize vouchers.isDeleted + reconstruct missing voucherCounters
  const vouchers = asArray<VoucherRecord>(obj.vouchers).map((v) => ({
    ...v,
    isDeleted: typeof v.isDeleted === 'boolean' ? v.isDeleted : false,
  }));
  const voucherTypes = asArray<VoucherTypeRecord>(obj.voucherTypes);
  const financialYears = asArray<FinancialYearRecord>(obj.financialYears);
  let voucherCounters = asArray<VoucherCounterRecord>(obj.voucherCounters);
  if (voucherCounters.length === 0 && voucherTypes.length > 0 && financialYears.length > 0) {
    const built: VoucherCounterRecord[] = [];
    for (const fy of financialYears) {
      for (const vt of voucherTypes) {
        built.push({
          id: `${vt.id}__${fy.id}`,
          voucherTypeId: vt.id,
          financialYearId: fy.id,
          nextNumber: vt.nextNumber || 1,
        });
      }
    }
    voucherCounters = built;
  }

  // v5 backfill: ensure Main Location godown exists
  let godowns = asArray<GodownRecord>(obj.godowns);
  if (godowns.length === 0) {
    godowns = [createDefaultGodown(nowIso)];
  }

  // v6 backfill: ensure default GST slabs, HSN/SAC codes, TDS natures exist
  let gstRates = asArray<GstRateRuleRecord>(obj.gstRates);
  if (gstRates.length === 0) {
    gstRates = createDefaultGstRateRules(nowIso);
  }
  let hsnSac = asArray<HsnSacRecord>(obj.hsnSac);
  if (hsnSac.length === 0) {
    hsnSac = createDefaultHsnSacCodes(nowIso);
  }
  let tdsNatures = asArray<TdsNatureRecord>(obj.tdsNatures);
  if (tdsNatures.length === 0) {
    tdsNatures = createDefaultTdsNatures(nowIso);
  }

  const rawFeat = companyRaw.features as Partial<CompanyRecord['features']> | undefined;
  const company: CompanyRecord = {
    ...companyRaw,
    gstRegistrationType:
      companyRaw.gstRegistrationType ?? (companyRaw.gstin ? 'Regular' : 'Unregistered'),
    features: {
      enableGst: Boolean(rawFeat?.enableGst),
      enableInventory: Boolean(rawFeat?.enableInventory),
      enableBillWise: Boolean(rawFeat?.enableBillWise),
      enableGodowns: Boolean(rawFeat?.enableGodowns),
      enableTds: Boolean(rawFeat?.enableTds),
    },
  };

  const settings = asArray<SettingRecord>(obj.settings).filter((s) => typeof s.key === 'string');
  const withoutVer = settings.filter((s) => s.key !== 'schemaVersion');
  withoutVer.push({ key: 'schemaVersion', value: COMPANY_SCHEMA_VERSION });

  const snapshot: FullCompanyBackupSnapshot = {
    exportedAt: nowIso,
    schemaVersion: COMPANY_SCHEMA_VERSION,
    company,
    financialYears,
    groups: asArray<GroupRecord>(obj.groups),
    ledgers: asArray<LedgerRecord>(obj.ledgers),
    voucherTypes,
    voucherCounters,
    vouchers,
    voucherEntries: asArray<VoucherEntryRecord>(obj.voucherEntries),
    billRefs: asArray<BillRefRecord>(obj.billRefs),
    units: asArray<UnitRecord>(obj.units),
    stockGroups: asArray<StockGroupRecord>(obj.stockGroups),
    stockItems: asArray<StockItemRecord>(obj.stockItems),
    godowns,
    stockLines: asArray<StockLineRecord>(obj.stockLines),
    hsnSac,
    gstRates,
    voucherGstLines: asArray<VoucherGstLineRecord>(obj.voucherGstLines),
    tdsNatures,
    tdsEntries: asArray<TdsEntryRecord>(obj.tdsEntries),
    auditLog: asArray<AuditLogRecord>(obj.auditLog),
    importBatches: asArray<ImportBatchRecord>(obj.importBatches),
    settings: withoutVer,
    ctrlBills: asArray<CtrlBillRecord>(obj.ctrlBills),
    ctrlTeamMembers: asArray<CtrlTeamMemberRecord>(obj.ctrlTeamMembers),
  };

  return { sourceSchemaVersion, snapshot };
}

/**
 * Encrypts a company snapshot into a versioned `.hpbackup` envelope using
 * AES-256-GCM + PBKDF2-SHA256 (>= 600,000 iterations) + random salt & IV + SHA-256 checksum.
 */
export async function encryptBackupSnapshot(
  snapshot: FullCompanyBackupSnapshot,
  passphrase: string,
  options?: { readonly iterations?: number }
): Promise<Uint8Array<ArrayBuffer>> {
  validateBackupPassphrase(passphrase);
  const subtle = assertSubtleCrypto();
  const iterations = options?.iterations ?? MIN_PBKDF2_ITERATIONS;
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const plaintextBytes = utf8ToBytes(JSON.stringify(snapshot));
  const checksum = await sha256Hex(plaintextBytes);

  const key = await derivePbkdf2AesGcmKey(passphrase, salt, iterations, ['encrypt']);
  const ciphertext = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: utf8ToBytes(HPBACKUP_AAD_V1),
      tagLength: 128,
    },
    key,
    plaintextBytes
  );

  const envelope: EncryptedBackupEnvelopeV1 = {
    magic: HPBACKUP_MAGIC,
    formatVersion: HPBACKUP_FORMAT_VERSION,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    aad: HPBACKUP_AAD_V1,
    sha256Hex: checksum,
    meta: {
      exportedAt: snapshot.exportedAt,
      schemaVersion: snapshot.schemaVersion,
    },
    ciphertextB64: bytesToBase64(new Uint8Array(ciphertext)),
  };

  return utf8ToBytes(JSON.stringify(envelope));
}

function parseJsonStrict(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ValidationError('Backup file is corrupted or not valid JSON/HPBACKUP');
  }
}

export function isEncryptedBackupEnvelope(parsed: unknown): parsed is EncryptedBackupEnvelopeV1 {
  return (
    Boolean(parsed) &&
    typeof parsed === 'object' &&
    (parsed as { magic?: unknown }).magic === HPBACKUP_MAGIC
  );
}

/**
 * Decrypts, verifies version + AES-GCM auth tag + inner SHA-256 checksum,
 * migrates older schemas to v7, and returns a Restore Preview without mutating IndexedDB.
 */
export async function decryptAndInspectBackup(
  fileBytes: Uint8Array,
  passphrase?: string
): Promise<BackupInspectPreview> {
  let text: string;
  try {
    text = bytesToUtf8(fileBytes);
  } catch {
    throw new ValidationError('Backup file encoding is invalid or corrupted');
  }

  const parsed = parseJsonStrict(text);

  if (isEncryptedBackupEnvelope(parsed)) {
    if (!passphrase || passphrase.trim().length === 0) {
      throw new ValidationError('Passphrase is required to decrypt this .hpbackup file', {
        code: 'PASSPHRASE_REQUIRED',
      });
    }
    if (parsed.formatVersion < 1 || parsed.formatVersion > HPBACKUP_FORMAT_VERSION) {
      throw new ValidationError(
        `Unsupported .hpbackup format version: ${String(parsed.formatVersion)}`
      );
    }
    if ((parsed.cipher as string) !== 'AES-256-GCM' || (parsed.kdf as string) !== 'PBKDF2-SHA256') {
      throw new ValidationError('Unsupported backup cipher or KDF algorithm');
    }
    if (!Number.isInteger(parsed.iterations) || parsed.iterations < MIN_PBKDF2_ITERATIONS) {
      throw new ValidationError('Backup KDF iteration count is below security minimum');
    }

    let salt: Uint8Array<ArrayBuffer>;
    let iv: Uint8Array<ArrayBuffer>;
    let cipherBytes: Uint8Array<ArrayBuffer>;
    try {
      salt = base64ToBytes(parsed.saltB64);
      iv = base64ToBytes(parsed.ivB64);
      cipherBytes = base64ToBytes(parsed.ciphertextB64);
    } catch {
      throw new ValidationError('Corrupted backup header encoding');
    }

    const subtle = assertSubtleCrypto();
    const key = await derivePbkdf2AesGcmKey(passphrase, salt, parsed.iterations, ['decrypt']);

    let plainBuf: ArrayBuffer;
    try {
      plainBuf = await subtle.decrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: utf8ToBytes(parsed.aad || HPBACKUP_AAD_V1),
          tagLength: 128,
        },
        key,
        cipherBytes
      );
    } catch {
      throw new ValidationError('Wrong passphrase or corrupted encrypted backup file', {
        code: 'DECRYPT_FAILED',
      });
    }

    const plainBytes = new Uint8Array(plainBuf);
    const computedHex = await sha256Hex(plainBytes);
    if (computedHex !== parsed.sha256Hex) {
      throw new ValidationError('Backup checksum mismatch — file may be tampered or corrupted', {
        code: 'CHECKSUM_MISMATCH',
      });
    }

    const rawSnapshot = parseJsonStrict(bytesToUtf8(plainBytes));
    const { sourceSchemaVersion, snapshot } = migrateBackupSnapshot(rawSnapshot);
    return {
      formatVersion: parsed.formatVersion,
      encrypted: true,
      sourceSchemaVersion,
      migratedToSchemaVersion: COMPANY_SCHEMA_VERSION,
      exportedAt: snapshot.exportedAt,
      companyName: snapshot.company.name,
      companyState: snapshot.company.state,
      companyId: snapshot.company.id,
      counts: computeSnapshotCounts(snapshot),
      checksumVerified: true,
      snapshot,
    };
  }

  // Legacy unencrypted JSON backup snapshot migration fallback
  const { sourceSchemaVersion, snapshot } = migrateBackupSnapshot(parsed);
  return {
    formatVersion: 0,
    encrypted: false,
    sourceSchemaVersion,
    migratedToSchemaVersion: COMPANY_SCHEMA_VERSION,
    exportedAt: snapshot.exportedAt,
    companyName: snapshot.company.name,
    companyState: snapshot.company.state,
    companyId: snapshot.company.id,
    counts: computeSnapshotCounts(snapshot),
    checksumVerified: false,
    snapshot,
  };
}
