import {
  prepareLedgerCreate,
  prepareLedgerUpdate,
  type CreateLedgerInput,
  type UpdateLedgerInput,
} from '../../accounting/ledgers';
import type { LedgerRecord } from '../../accounting/types';
import { NotFoundError, ReservedEntityError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { toNameKey } from '../../core/validation';
import { assertCanCreateLedgers } from '../../license/limits';
import { resolveIsPremium } from '../../license/licenseService';
import { getCompanyDb } from '../db/dbManager';

export async function listLedgers(dbName: string): Promise<LedgerRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.ledgers.toArray();
  return all.filter((l) => !l.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getLedger(
  dbName: string,
  ledgerId: string
): Promise<LedgerRecord | undefined> {
  const db = getCompanyDb(dbName);
  const found = await db.ledgers.get(ledgerId);
  return found && !found.isDeleted ? found : undefined;
}

export async function createLedger(
  dbName: string,
  input: CreateLedgerInput,
  options?: { isPremium?: boolean }
): Promise<LedgerRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const premium = options?.isPremium ?? (await resolveIsPremium());

  return db.transaction('rw', [db.groups, db.ledgers, db.auditLog], async () => {
    const [groups, existingLedgers] = await Promise.all([
      db.groups.toArray(),
      db.ledgers.toArray(),
    ]);

    assertCanCreateLedgers(existingLedgers, 1, premium);
    const prepared = prepareLedgerCreate(input, groups, existingLedgers);

    const record: LedgerRecord = {
      ...prepared,
      id: generateUuid(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.ledgers.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'ledger',
      entityId: record.id,
      action: 'create',
      summary: `Created ledger ${record.name}`,
      timestamp: nowIso,
    });

    return record;
  });
}

export async function createLedgersBulk(
  dbName: string,
  inputs: readonly CreateLedgerInput[],
  options?: { isPremium?: boolean; skipDuplicates?: boolean }
): Promise<LedgerRecord[]> {
  if (inputs.length === 0) return [];
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const premium = options?.isPremium ?? (await resolveIsPremium());
  const skipDuplicates = options?.skipDuplicates ?? false;

  return db.transaction('rw', [db.groups, db.ledgers, db.auditLog], async () => {
    const [groups, existingLedgers] = await Promise.all([
      db.groups.toArray(),
      db.ledgers.toArray(),
    ]);

    const workingLedgers = [...existingLedgers];
    const toCreate: LedgerRecord[] = [];
    const seenKeys = new Set(existingLedgers.filter((l) => !l.isDeleted).map((l) => l.nameKey));

    for (const item of inputs) {
      const candidateKey = toNameKey(item.name);
      if (skipDuplicates && seenKeys.has(candidateKey)) {
        continue;
      }
      const prepared = prepareLedgerCreate(item, groups, workingLedgers);
      const record: LedgerRecord = {
        ...prepared,
        id: generateUuid(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      seenKeys.add(record.nameKey);
      workingLedgers.push(record);
      toCreate.push(record);
    }

    if (toCreate.length === 0) return [];

    // Free limit check total batch add par lagayein
    assertCanCreateLedgers(existingLedgers, toCreate.length, premium);

    await db.ledgers.bulkPut(toCreate);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'ledger',
      entityId: toCreate[0]?.id ?? 'bulk',
      action: 'bulk_create',
      summary: `Created ${String(toCreate.length)} ledgers from template`,
      timestamp: nowIso,
    });

    return toCreate;
  });
}

export async function updateLedger(
  dbName: string,
  ledgerId: string,
  patch: UpdateLedgerInput
): Promise<LedgerRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.groups, db.ledgers, db.auditLog], async () => {
    const [groups, existingLedgers] = await Promise.all([
      db.groups.toArray(),
      db.ledgers.toArray(),
    ]);

    const prepared = prepareLedgerUpdate(ledgerId, patch, groups, existingLedgers);
    const updated: LedgerRecord = {
      ...prepared,
      updatedAt: nowIso,
    };

    await db.ledgers.put(updated);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'ledger',
      entityId: updated.id,
      action: 'update',
      summary: `Updated ledger ${updated.name}`,
      timestamp: nowIso,
    });

    return updated;
  });
}

export async function softDeleteLedger(dbName: string, ledgerId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.ledgers, db.auditLog], async () => {
    const target = await db.ledgers.get(ledgerId);
    if (!target || target.isDeleted) {
      throw new NotFoundError('Ledger', ledgerId);
    }
    if (target.isSystem) {
      throw new ReservedEntityError('delete', target.name);
    }

    await db.ledgers.put({
      ...target,
      isDeleted: true,
      updatedAt: nowIso,
    });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'ledger',
      entityId: target.id,
      action: 'soft_delete',
      summary: `Soft-deleted ledger ${target.name}`,
      timestamp: nowIso,
    });
  });
}
