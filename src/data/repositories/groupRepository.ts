import {
  assertGroupDeletable,
  prepareGroupCreate,
  prepareGroupUpdate,
  type CreateGroupInput,
  type UpdateGroupInput,
} from '../../accounting/groups';
import type { GroupRecord } from '../../accounting/types';
import { generateUuid } from '../../core/ids';
import { getCompanyDb } from '../db/dbManager';

export async function listGroups(dbName: string): Promise<GroupRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.groups.toArray();
  return all.filter((g) => !g.isDeleted).sort((a, b) => a.name.localeCompare(b.name));
}

export async function createGroup(dbName: string, input: CreateGroupInput): Promise<GroupRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.groups, db.auditLog], async () => {
    const allGroups = await db.groups.toArray();
    const { name, nameKey, parent } = prepareGroupCreate(input, allGroups);

    const record: GroupRecord = {
      id: generateUuid(),
      name,
      nameKey,
      parentId: parent.id,
      nature: parent.nature,
      affectsGrossProfit: parent.affectsGrossProfit,
      isReserved: false,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.groups.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'group',
      entityId: record.id,
      action: 'create',
      summary: `Created group ${record.name} under ${parent.name}`,
      timestamp: nowIso,
    });

    return record;
  });
}

export async function updateGroup(
  dbName: string,
  groupId: string,
  patch: UpdateGroupInput
): Promise<GroupRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.groups, db.auditLog], async () => {
    const allGroups = await db.groups.toArray();
    const prepared = prepareGroupUpdate(groupId, patch, allGroups);

    const updated: GroupRecord = {
      ...prepared.target,
      name: prepared.nextName,
      nameKey: prepared.nextNameKey,
      parentId: prepared.nextParentId,
      nature: prepared.nextNature,
      affectsGrossProfit: prepared.nextAffectsGrossProfit,
      updatedAt: nowIso,
    };

    const toPut: GroupRecord[] = [updated];

    // Agar parent change hone se nature badla, to custom descendants me bhi nature propagate karein
    if (
      prepared.target.nature !== updated.nature ||
      prepared.target.affectsGrossProfit !== updated.affectsGrossProfit
    ) {
      const queue: string[] = [updated.id];
      const visited = new Set<string>([updated.id]);
      while (queue.length > 0) {
        const currentId = queue.shift();
        if (!currentId) continue;
        for (const g of allGroups) {
          if (!g.isDeleted && g.parentId === currentId && !visited.has(g.id) && !g.isReserved) {
            visited.add(g.id);
            queue.push(g.id);
            toPut.push({
              ...g,
              nature: updated.nature,
              affectsGrossProfit: updated.affectsGrossProfit,
              updatedAt: nowIso,
            });
          }
        }
      }
    }

    await db.groups.bulkPut(toPut);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'group',
      entityId: updated.id,
      action: 'update',
      summary: `Updated group ${updated.name}`,
      timestamp: nowIso,
    });

    return updated;
  });
}

export async function deleteGroup(dbName: string, groupId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.groups, db.ledgers, db.auditLog], async () => {
    const [allGroups, allLedgers] = await Promise.all([db.groups.toArray(), db.ledgers.toArray()]);
    const target = assertGroupDeletable(groupId, allGroups, allLedgers);

    await db.groups.put({
      ...target,
      isDeleted: true,
      updatedAt: nowIso,
    });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'group',
      entityId: target.id,
      action: 'soft_delete',
      summary: `Soft-deleted custom group ${target.name}`,
      timestamp: nowIso,
    });
  });
}
