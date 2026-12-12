import Dexie, { type Table } from 'dexie';
import type { CompanyRecord, SettingRecord } from '../../accounting/types';

export const REGISTRY_DB_NAME = 'hisaabpro_registry';
export const REGISTRY_SCHEMA_VERSION = 2;

export interface PreRestoreSnapshotRecord {
  readonly id: string;
  readonly companyId: string;
  readonly companyName: string;
  readonly createdAt: string;
  readonly reason: 'pre_restore';
  readonly snapshotJson: string;
}

export class RegistryDatabase extends Dexie {
  companies!: Table<CompanyRecord, string>;
  settings!: Table<SettingRecord, string>;
  preRestoreSnapshots!: Table<PreRestoreSnapshotRecord, string>;

  constructor(name: string = REGISTRY_DB_NAME) {
    super(name);
    applyRegistryMigrations(this);
  }
}

/**
 * Versioned schema migrations for registry DB.
 * Rule: Purani migration version kabhi edit nahi karni; naya version add karein.
 */
export function applyRegistryMigrations(db: RegistryDatabase): void {
  db.version(1).stores({
    companies: 'id, nameKey, createdAt, updatedAt',
    settings: 'key',
  });

  db.version(2).stores({
    companies: 'id, nameKey, createdAt, updatedAt',
    settings: 'key',
    preRestoreSnapshots: 'id, companyId, createdAt',
  });
}
