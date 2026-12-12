import {
  DuplicateNameError,
  EntityInUseError,
  NotFoundError,
  ReservedEntityError,
  ValidationError,
} from '../core/errors';
import { normalizeName, toNameKey } from '../core/validation';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import type { GroupRecord, LedgerRecord } from './types';

export interface GroupTreeNode {
  readonly group: GroupRecord;
  readonly children: readonly GroupTreeNode[];
  readonly depth: number;
}

export interface CreateGroupInput {
  readonly name: string;
  readonly parentId: string;
}

export interface UpdateGroupInput {
  readonly name?: string;
  readonly parentId?: string;
}

/**
 * Builds a sorted tree from active (non-deleted) groups.
 */
export function buildGroupTree(groups: readonly GroupRecord[]): GroupTreeNode[] {
  const active = groups.filter((g) => !g.isDeleted);
  const childrenByParent = new Map<string | null, GroupRecord[]>();

  for (const grp of active) {
    const bucket = childrenByParent.get(grp.parentId) ?? [];
    bucket.push(grp);
    childrenByParent.set(grp.parentId, bucket);
  }

  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const buildBranch = (
    parentId: string | null,
    depth: number,
    visited: Set<string>
  ): GroupTreeNode[] => {
    const items = childrenByParent.get(parentId) ?? [];
    return items.map((group) => {
      if (visited.has(group.id)) {
        return { group, children: [], depth };
      }
      const nextVisited = new Set(visited);
      nextVisited.add(group.id);
      return {
        group,
        children: buildBranch(group.id, depth + 1, nextVisited),
        depth,
      };
    });
  };

  return buildBranch(null, 0, new Set());
}

/**
 * Returns ancestor chain from immediate parent up to primary root group.
 */
export function getGroupAncestors(groupId: string, groups: readonly GroupRecord[]): GroupRecord[] {
  const byId = new Map(groups.filter((g) => !g.isDeleted).map((g) => [g.id, g]));
  const ancestors: GroupRecord[] = [];
  const visited = new Set<string>([groupId]);
  let current = byId.get(groupId);

  while (current?.parentId) {
    if (visited.has(current.parentId)) break;
    const parent = byId.get(current.parentId);
    if (!parent) break;
    ancestors.push(parent);
    visited.add(parent.id);
    current = parent;
  }

  return ancestors;
}

/**
 * Checks whether `groupId` is equal to or descends from any ID in `ancestorIds`.
 */
export function isGroupInSubtree(
  groupId: string,
  ancestorIds: readonly string[],
  groups: readonly GroupRecord[]
): boolean {
  if (ancestorIds.includes(groupId)) return true;
  const ancestors = getGroupAncestors(groupId, groups);
  return ancestors.some((a) => ancestorIds.includes(a.id));
}

export function isDebtorOrCreditorGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(
    groupId,
    [DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, DEFAULT_GROUP_IDS.SUNDRY_CREDITORS],
    groups
  );
}

export function isBankGroup(groupId: string, groups: readonly GroupRecord[]): boolean {
  return isGroupInSubtree(
    groupId,
    [DEFAULT_GROUP_IDS.BANK_ACCOUNTS, DEFAULT_GROUP_IDS.BANK_OD_AC],
    groups
  );
}

export function wouldCreateGroupCycle(
  groupId: string,
  proposedParentId: string,
  groups: readonly GroupRecord[]
): boolean {
  if (groupId === proposedParentId) return true;
  const ancestorsOfParent = getGroupAncestors(proposedParentId, groups);
  return ancestorsOfParent.some((a) => a.id === groupId);
}

/**
 * Validates custom group creation; inherits nature & affectsGrossProfit from parent.
 */
export function prepareGroupCreate(
  input: CreateGroupInput,
  existingGroups: readonly GroupRecord[]
): {
  name: string;
  nameKey: string;
  parent: GroupRecord;
} {
  const name = normalizeName(input.name);
  if (name.length === 0) {
    throw new ValidationError('Group name is required', { field: 'name' });
  }
  const nameKey = toNameKey(name);

  const activeGroups = existingGroups.filter((g) => !g.isDeleted);
  if (activeGroups.some((g) => g.nameKey === nameKey)) {
    throw new DuplicateNameError('Group', name);
  }

  const parent = activeGroups.find((g) => g.id === input.parentId);
  if (!parent) {
    throw new NotFoundError('Parent group', input.parentId);
  }

  return { name, nameKey, parent };
}

export function prepareGroupUpdate(
  groupId: string,
  patch: UpdateGroupInput,
  existingGroups: readonly GroupRecord[]
): {
  target: GroupRecord;
  nextName: string;
  nextNameKey: string;
  nextParentId: string | null;
  nextNature: GroupRecord['nature'];
  nextAffectsGrossProfit: boolean;
} {
  const activeGroups = existingGroups.filter((g) => !g.isDeleted);
  const target = activeGroups.find((g) => g.id === groupId);
  if (!target) {
    throw new NotFoundError('Group', groupId);
  }

  if (target.isReserved) {
    throw new ReservedEntityError('edit', target.name);
  }

  const nextName = patch.name !== undefined ? normalizeName(patch.name) : target.name;
  if (nextName.length === 0) {
    throw new ValidationError('Group name is required', { field: 'name' });
  }
  const nextNameKey = toNameKey(nextName);

  if (activeGroups.some((g) => g.id !== groupId && g.nameKey === nextNameKey)) {
    throw new DuplicateNameError('Group', nextName);
  }

  const nextParentId = patch.parentId ?? target.parentId;
  if (!nextParentId) {
    throw new ValidationError('Custom group must have a parent group', { field: 'parentId' });
  }
  const nextParent = activeGroups.find((g) => g.id === nextParentId);
  if (!nextParent) {
    throw new NotFoundError('Parent group', nextParentId);
  }
  if (wouldCreateGroupCycle(groupId, nextParentId, activeGroups)) {
    throw new ValidationError('Cannot move a group under itself or its descendant');
  }

  return {
    target,
    nextName,
    nextNameKey,
    nextParentId,
    nextNature: nextParent.nature,
    nextAffectsGrossProfit: nextParent.affectsGrossProfit,
  };
}

export function assertGroupDeletable(
  groupId: string,
  existingGroups: readonly GroupRecord[],
  existingLedgers: readonly LedgerRecord[]
): GroupRecord {
  const activeGroups = existingGroups.filter((g) => !g.isDeleted);
  const target = activeGroups.find((g) => g.id === groupId);
  if (!target) {
    throw new NotFoundError('Group', groupId);
  }

  if (target.isReserved) {
    throw new ReservedEntityError('delete', target.name);
  }

  if (activeGroups.some((g) => g.parentId === groupId)) {
    throw new EntityInUseError('Group', 'has child sub-groups');
  }

  if (existingLedgers.some((l) => !l.isDeleted && l.groupId === groupId)) {
    throw new EntityInUseError('Group', 'has ledgers assigned to it');
  }

  return target;
}
