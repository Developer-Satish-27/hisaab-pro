import Dexie from 'dexie';
import { CompanyDatabase } from './companyDb';
import { RegistryDatabase } from './registryDb';

let registryInstance: RegistryDatabase | null = null;
const companyInstances = new Map<string, CompanyDatabase>();

export function getRegistryDb(): RegistryDatabase {
  if (!registryInstance) {
    registryInstance = new RegistryDatabase();
  }
  return registryInstance;
}

export function getCompanyDb(dbName: string): CompanyDatabase {
  const existing = companyInstances.get(dbName);
  if (existing) {
    return existing;
  }
  const db = new CompanyDatabase(dbName);
  companyInstances.set(dbName, db);
  return db;
}

export function closeCompanyDb(dbName: string): void {
  const existing = companyInstances.get(dbName);
  if (existing) {
    existing.close();
    companyInstances.delete(dbName);
  }
}

export async function deleteCompanyDb(dbName: string): Promise<void> {
  closeCompanyDb(dbName);
  await Dexie.delete(dbName);
}

/**
 * Closes all cached Dexie instances (useful during test teardown).
 */
export function closeAllDatabases(): void {
  for (const db of companyInstances.values()) {
    db.close();
  }
  companyInstances.clear();
  if (registryInstance) {
    registryInstance.close();
    registryInstance = null;
  }
}
