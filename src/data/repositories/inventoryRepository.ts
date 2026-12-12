import { createDefaultGodown, DEFAULT_GODOWN_ID } from '../../accounting/defaultLedgers';
import { computeStockLineAmountPaise, resolveUnitChain } from '../../accounting/stock/units';
import type {
  GodownRecord,
  StockGroupRecord,
  StockItemRecord,
  StockLineRecord,
  StockValuationMethod,
  UnitRecord,
} from '../../accounting/types';
import {
  DuplicateNameError,
  EntityInUseError,
  NotFoundError,
  ValidationError,
} from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { assertPaise, type Paise } from '../../core/money';
import { normalizeName, toNameKey } from '../../core/validation';
import { getCompanyDb } from '../db/dbManager';

const VALUATION_METHOD_KEY = 'stockValuationMethod';

export async function getStockValuationMethod(dbName: string): Promise<StockValuationMethod> {
  const db = getCompanyDb(dbName);
  const row = await db.settings.get(VALUATION_METHOD_KEY);
  return row?.value === 'fifo' ? 'fifo' : 'weighted_average';
}

export async function setStockValuationMethod(
  dbName: string,
  method: StockValuationMethod
): Promise<StockValuationMethod> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    const prev = await db.settings.get(VALUATION_METHOD_KEY);
    await db.settings.put({ key: VALUATION_METHOD_KEY, value: method });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'settings',
      entityId: VALUATION_METHOD_KEY,
      action: 'update',
      summary: `Set default stock valuation method to ${method}`,
      beforeJson: JSON.stringify(prev?.value ?? 'weighted_average'),
      afterJson: JSON.stringify(method),
      timestamp: nowIso,
    });
  });
  return method;
}

export async function listUnits(dbName: string): Promise<UnitRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.units.filter((u) => !u.isDeleted).toArray();
  return [...all].sort((a, b) => a.name.localeCompare(b.name));
}

export interface CreateUnitInput {
  readonly name: string;
  readonly symbol: string;
  readonly isCompound?: boolean;
  readonly baseUnitId?: string;
  readonly conversionFactor?: number;
  readonly decimalPlaces?: number;
}

export async function createUnit(dbName: string, input: CreateUnitInput): Promise<UnitRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const name = normalizeName(input.name);
  const symbol = normalizeName(input.symbol);
  if (!name || !symbol) {
    throw new ValidationError('Unit name and symbol are required');
  }
  const nameKey = toNameKey(name);

  return db.transaction('rw', [db.units, db.auditLog], async () => {
    const existing = await db.units.filter((u) => !u.isDeleted).toArray();
    if (existing.some((u) => u.nameKey === nameKey)) {
      throw new DuplicateNameError('Unit', name);
    }

    const isCompound = Boolean(input.isCompound);
    let baseUnitId: string | undefined;
    let conversionFactor: number | undefined;
    if (isCompound) {
      if (!input.baseUnitId || !existing.some((u) => u.id === input.baseUnitId)) {
        throw new ValidationError('Select a valid base unit for compound unit');
      }
      if (!input.conversionFactor || input.conversionFactor <= 0) {
        throw new ValidationError('Conversion factor must be > 0');
      }
      baseUnitId = input.baseUnitId;
      conversionFactor = input.conversionFactor;
    }

    const record: UnitRecord = {
      id: generateUuid(),
      name,
      nameKey,
      symbol,
      isCompound,
      baseUnitId,
      conversionFactor,
      decimalPlaces: Math.max(0, Math.min(3, input.decimalPlaces ?? 2)),
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const testMap = new Map([...existing, record].map((u) => [u.id, u]));
    resolveUnitChain(record.id, testMap);

    await db.units.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'unit',
      entityId: record.id,
      action: 'create',
      summary: `Created unit ${record.name} (${record.symbol})`,
      timestamp: nowIso,
    });
    return record;
  });
}

export async function softDeleteUnit(dbName: string, unitId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.units, db.stockItems, db.auditLog], async () => {
    const unit = await db.units.get(unitId);
    if (!unit || unit.isDeleted) throw new NotFoundError('Unit', unitId);

    const [items, compoundRefs] = await Promise.all([
      db.stockItems.filter((i) => !i.isDeleted && i.unitId === unitId).count(),
      db.units.filter((u) => !u.isDeleted && u.baseUnitId === unitId).count(),
    ]);
    if (items > 0 || compoundRefs > 0) {
      throw new EntityInUseError('Unit', 'referenced by stock items or compound units');
    }

    await db.units.put({ ...unit, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'unit',
      entityId: unitId,
      action: 'soft_delete',
      summary: `Deleted unit ${unit.name}`,
      timestamp: nowIso,
    });
  });
}

export async function listStockGroups(dbName: string): Promise<StockGroupRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.stockGroups.filter((g) => !g.isDeleted).toArray();
  return [...all].sort((a, b) => a.name.localeCompare(b.name));
}

export async function createStockGroup(
  dbName: string,
  input: { readonly name: string; readonly parentId?: string | null }
): Promise<StockGroupRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const name = normalizeName(input.name);
  if (!name) throw new ValidationError('Stock group name is required');
  const nameKey = toNameKey(name);

  return db.transaction('rw', [db.stockGroups, db.auditLog], async () => {
    const existing = await db.stockGroups.filter((g) => !g.isDeleted).toArray();
    if (existing.some((g) => g.nameKey === nameKey)) {
      throw new DuplicateNameError('Stock Group', name);
    }

    const parentId = input.parentId ?? null;
    if (parentId && !existing.some((g) => g.id === parentId)) {
      throw new NotFoundError('StockGroup', parentId);
    }

    const record: StockGroupRecord = {
      id: generateUuid(),
      name,
      nameKey,
      parentId,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await db.stockGroups.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'stock_group',
      entityId: record.id,
      action: 'create',
      summary: `Created stock group ${record.name}`,
      timestamp: nowIso,
    });
    return record;
  });
}

export async function softDeleteStockGroup(dbName: string, groupId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.stockGroups, db.stockItems, db.auditLog], async () => {
    const grp = await db.stockGroups.get(groupId);
    if (!grp || grp.isDeleted) throw new NotFoundError('StockGroup', groupId);

    const [childCount, itemCount] = await Promise.all([
      db.stockGroups.filter((g) => !g.isDeleted && g.parentId === groupId).count(),
      db.stockItems.filter((i) => !i.isDeleted && i.stockGroupId === groupId).count(),
    ]);
    if (childCount > 0 || itemCount > 0) {
      throw new EntityInUseError('Stock Group', 'contains sub-groups or stock items');
    }

    await db.stockGroups.put({ ...grp, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'stock_group',
      entityId: groupId,
      action: 'soft_delete',
      summary: `Deleted stock group ${grp.name}`,
      timestamp: nowIso,
    });
  });
}

export async function listGodowns(dbName: string): Promise<GodownRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.godowns.filter((g) => !g.isDeleted).toArray();
  if (all.length === 0) {
    const main = createDefaultGodown(new Date().toISOString());
    await db.godowns.put(main);
    return [main];
  }
  return [...all].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
  );
}

export async function createGodown(
  dbName: string,
  input: { readonly name: string; readonly location?: string }
): Promise<GodownRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const name = normalizeName(input.name);
  if (!name) throw new ValidationError('Godown name is required');
  const nameKey = toNameKey(name);

  return db.transaction('rw', [db.godowns, db.auditLog], async () => {
    const existing = await db.godowns.filter((g) => !g.isDeleted).toArray();
    if (existing.some((g) => g.nameKey === nameKey)) {
      throw new DuplicateNameError('Godown', name);
    }

    const record: GodownRecord = {
      id: generateUuid(),
      name,
      nameKey,
      location: input.location?.trim() || undefined,
      isDefault: false,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await db.godowns.put(record);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'godown',
      entityId: record.id,
      action: 'create',
      summary: `Created godown ${record.name}`,
      timestamp: nowIso,
    });
    return record;
  });
}

export async function listStockItems(dbName: string): Promise<StockItemRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.stockItems.filter((i) => !i.isDeleted).toArray();
  return [...all].sort((a, b) => a.name.localeCompare(b.name));
}

export interface CreateStockItemInput {
  readonly name: string;
  readonly alias?: string;
  readonly stockGroupId?: string | null;
  readonly unitId: string;
  readonly hsnCode?: string;
  readonly gstRateBps?: number;
  readonly reorderLevelMilli?: number;
  readonly valuationMethod?: StockValuationMethod;
  readonly openingQtyMilli?: number;
  readonly openingRatePaise?: Paise;
  readonly openingValuePaise?: Paise;
  readonly openingGodownId?: string;
}

export async function createStockItem(
  dbName: string,
  input: CreateStockItemInput
): Promise<StockItemRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();
  const name = normalizeName(input.name);
  if (!name) throw new ValidationError('Stock item name is required');
  const nameKey = toNameKey(name);

  return db.transaction(
    'rw',
    [db.units, db.stockGroups, db.godowns, db.stockItems, db.auditLog],
    async () => {
      const [existing, unit, godowns] = await Promise.all([
        db.stockItems.filter((i) => !i.isDeleted).toArray(),
        db.units.get(input.unitId),
        db.godowns.filter((g) => !g.isDeleted).toArray(),
      ]);

      if (existing.some((i) => i.nameKey === nameKey)) {
        throw new DuplicateNameError('Stock Item', name);
      }
      if (!unit || unit.isDeleted) {
        throw new NotFoundError('Unit', input.unitId);
      }
      if (input.stockGroupId) {
        const sg = await db.stockGroups.get(input.stockGroupId);
        if (!sg || sg.isDeleted) throw new NotFoundError('StockGroup', input.stockGroupId);
      }

      const openingQtyMilli = input.openingQtyMilli ?? 0;
      const openingRatePaise = assertPaise(input.openingRatePaise ?? 0, 'openingRatePaise');
      if (openingQtyMilli < 0 || openingRatePaise < 0) {
        throw new ValidationError('Opening stock quantity and rate cannot be negative');
      }
      const openingValuePaise =
        input.openingValuePaise !== undefined
          ? assertPaise(input.openingValuePaise, 'openingValuePaise')
          : computeStockLineAmountPaise(openingQtyMilli, openingRatePaise, 0);

      const defaultGodown =
        godowns.find((g) => g.isDefault)?.id ?? godowns[0]?.id ?? DEFAULT_GODOWN_ID;

      const record: StockItemRecord = {
        id: generateUuid(),
        name,
        nameKey,
        alias: input.alias?.trim() || undefined,
        stockGroupId: input.stockGroupId ?? null,
        unitId: unit.id,
        hsnCode: input.hsnCode?.trim() || undefined,
        gstRateBps: input.gstRateBps,
        reorderLevelMilli: input.reorderLevelMilli,
        valuationMethod: input.valuationMethod,
        openingQtyMilli,
        openingRatePaise,
        openingValuePaise,
        openingGodownId: input.openingGodownId ?? defaultGodown,
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.stockItems.put(record);
      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'stock_item',
        entityId: record.id,
        action: 'create',
        summary: `Created stock item ${record.name}`,
        timestamp: nowIso,
      });
      return record;
    }
  );
}

export async function updateStockItem(
  dbName: string,
  itemId: string,
  patch: Partial<CreateStockItemInput>
): Promise<StockItemRecord> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction('rw', [db.units, db.stockItems, db.auditLog], async () => {
    const existing = await db.stockItems.get(itemId);
    if (!existing || existing.isDeleted) throw new NotFoundError('StockItem', itemId);

    const nextName = patch.name !== undefined ? normalizeName(patch.name) : existing.name;
    if (!nextName) throw new ValidationError('Stock item name is required');
    const nextKey = toNameKey(nextName);

    const dup = await db.stockItems
      .filter((i) => !i.isDeleted && i.id !== itemId && i.nameKey === nextKey)
      .first();
    if (dup) throw new DuplicateNameError('Stock Item', nextName);

    const nextQty = patch.openingQtyMilli ?? existing.openingQtyMilli;
    const nextRate = patch.openingRatePaise ?? existing.openingRatePaise;
    const nextValue =
      patch.openingValuePaise !== undefined
        ? assertPaise(patch.openingValuePaise, 'openingValuePaise')
        : patch.openingQtyMilli !== undefined || patch.openingRatePaise !== undefined
          ? computeStockLineAmountPaise(nextQty, nextRate, 0)
          : existing.openingValuePaise;

    const updated: StockItemRecord = {
      ...existing,
      name: nextName,
      nameKey: nextKey,
      alias: patch.alias !== undefined ? patch.alias.trim() || undefined : existing.alias,
      stockGroupId: patch.stockGroupId !== undefined ? patch.stockGroupId : existing.stockGroupId,
      unitId: patch.unitId ?? existing.unitId,
      hsnCode: patch.hsnCode !== undefined ? patch.hsnCode.trim() || undefined : existing.hsnCode,
      gstRateBps: patch.gstRateBps !== undefined ? patch.gstRateBps : existing.gstRateBps,
      reorderLevelMilli:
        patch.reorderLevelMilli !== undefined
          ? patch.reorderLevelMilli
          : existing.reorderLevelMilli,
      valuationMethod:
        patch.valuationMethod !== undefined ? patch.valuationMethod : existing.valuationMethod,
      openingQtyMilli: nextQty,
      openingRatePaise: nextRate,
      openingValuePaise: nextValue,
      openingGodownId: patch.openingGodownId ?? existing.openingGodownId,
      updatedAt: nowIso,
    };

    await db.stockItems.put(updated);
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'stock_item',
      entityId: itemId,
      action: 'update',
      summary: `Updated stock item ${updated.name}`,
      beforeJson: JSON.stringify(existing),
      afterJson: JSON.stringify(updated),
      timestamp: nowIso,
    });
    return updated;
  });
}

export async function softDeleteStockItem(dbName: string, itemId: string): Promise<void> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.stockItems, db.stockLines, db.vouchers, db.auditLog], async () => {
    const existing = await db.stockItems.get(itemId);
    if (!existing || existing.isDeleted) throw new NotFoundError('StockItem', itemId);

    const lines = await db.stockLines.where('stockItemId').equals(itemId).toArray();
    for (const line of lines) {
      const v = await db.vouchers.get(line.voucherId);
      if (v && !v.isDeleted) {
        throw new EntityInUseError('Stock Item', 'referenced by existing vouchers');
      }
    }

    await db.stockItems.put({ ...existing, isDeleted: true, updatedAt: nowIso });
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'stock_item',
      entityId: itemId,
      action: 'soft_delete',
      summary: `Deleted stock item ${existing.name}`,
      timestamp: nowIso,
    });
  });
}

export async function listStockLines(dbName: string): Promise<StockLineRecord[]> {
  const db = getCompanyDb(dbName);
  return db.stockLines.toArray();
}
