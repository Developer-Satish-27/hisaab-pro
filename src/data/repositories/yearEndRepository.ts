import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import type {
  FinancialYearRecord,
  LedgerRecord,
  VoucherCounterRecord,
} from '../../accounting/types';
import {
  computeYearEndCarryForward,
  type YearEndComputationPreview,
} from '../../accounting/yearEnd';
import { compareIsoDates } from '../../core/dates';
import { NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { toNameKey } from '../../core/validation';
import { getCompanyDb } from '../db/dbManager';
import { getLockDate } from './voucherRepository';

export async function switchActiveFinancialYear(
  dbName: string,
  fyId: string
): Promise<FinancialYearRecord> {
  const db = getCompanyDb(dbName);
  const target = await db.financialYears.get(fyId);
  if (!target) throw new NotFoundError('FinancialYear', fyId);

  const nowIso = new Date().toISOString();
  await db.transaction('rw', [db.financialYears, db.auditLog], async () => {
    const all = await db.financialYears.toArray();
    for (const fy of all) {
      await db.financialYears.put({ ...fy, isActive: fy.id === fyId });
    }
    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'financial_year',
      entityId: fyId,
      action: 'update',
      summary: `Switched active Financial Year view to ${target.label}`,
      timestamp: nowIso,
    });
  });

  return { ...target, isActive: true };
}

export async function previewYearEndClose(
  dbName: string,
  options?: { readonly fyId?: string; readonly transferToLedgerId?: string }
): Promise<YearEndComputationPreview> {
  const db = getCompanyDb(dbName);
  const [fys, groups, ledgers, voucherTypes, vouchers, entries, stockItems, stockLines, methodRow] =
    await Promise.all([
      db.financialYears.toArray(),
      db.groups.toArray(),
      db.ledgers.toArray(),
      db.voucherTypes.toArray(),
      db.vouchers.toArray(),
      db.voucherEntries.toArray(),
      db.stockItems.toArray(),
      db.stockLines.toArray(),
      db.settings.get('stockValuationMethod'),
    ]);

  const targetFy =
    (options?.fyId ? fys.find((f) => f.id === options.fyId) : undefined) ??
    fys.find((f) => f.isActive && !f.isClosed) ??
    fys.find((f) => !f.isClosed) ??
    fys[0];

  if (!targetFy) {
    throw new NotFoundError('FinancialYear', options?.fyId ?? 'active');
  }

  return computeYearEndCarryForward({
    oldFy: targetFy,
    groups,
    ledgers,
    voucherTypes,
    vouchers,
    entries,
    stockItems,
    stockLines,
    defaultValuationMethod: methodRow?.value === 'fifo' ? 'fifo' : 'weighted_average',
    transferToLedgerId: options?.transferToLedgerId ?? DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS,
  });
}

/**
 * Atomically closes `oldFy`, locks transactions up to `oldFy.endIso`,
 * creates the new Financial Year with fresh voucher numbering counters,
 * and saves carried-forward Balance Sheet + Stock openings on the new FY.
 */
export async function closeFinancialYear(
  dbName: string,
  options?: { readonly fyId?: string; readonly transferToLedgerId?: string }
): Promise<{
  readonly closedFy: FinancialYearRecord;
  readonly newFy: FinancialYearRecord;
  readonly preview: YearEndComputationPreview;
}> {
  const db = getCompanyDb(dbName);
  const preview = await previewYearEndClose(dbName, options);

  if (preview.oldFy.isClosed) {
    throw new ValidationError(`Financial Year ${preview.oldFy.label} is already closed`);
  }

  const transferTarget = await db.ledgers.get(preview.transferToLedgerId);
  if (!transferTarget || transferTarget.isDeleted) {
    throw new NotFoundError('Transfer Ledger', preview.transferToLedgerId);
  }

  const nowIso = new Date().toISOString();
  const existingLock = await getLockDate(dbName);
  const nextLockIso =
    existingLock && compareIsoDates(existingLock, preview.oldFy.endIso) > 0
      ? existingLock
      : preview.oldFy.endIso;

  const newFyId = generateUuid();
  let carriedLedgers = [...preview.carriedLedgerOpenings];

  const tables = [
    db.financialYears,
    db.ledgers,
    db.voucherTypes,
    db.voucherCounters,
    db.settings,
    db.auditLog,
  ];

  let newFyRecord!: FinancialYearRecord;
  let closedFyRecord!: FinancialYearRecord;

  await db.transaction('rw', tables, async () => {
    if (preview.needsStockLedgerCreation && preview.closingStockPaise !== 0) {
      const stockLedger: LedgerRecord = {
        id: generateUuid(),
        name: 'Stock-in-Hand',
        nameKey: toNameKey('Stock-in-Hand'),
        groupId: DEFAULT_GROUP_IDS.STOCK_IN_HAND,
        openingBalancePaise: 0,
        openingBalanceSide: 'Dr',
        isBillWise: false,
        isSystem: false,
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await db.ledgers.put(stockLedger);
      carriedLedgers = [
        ...carriedLedgers,
        {
          ledgerId: stockLedger.id,
          openingBalancePaise: Math.abs(preview.closingStockPaise),
          openingBalanceSide: preview.closingStockPaise >= 0 ? 'Dr' : 'Cr',
        },
      ];
    }

    closedFyRecord = {
      ...preview.oldFy,
      isActive: false,
      isClosed: true,
      closedAt: nowIso,
      transferToLedgerId: preview.transferToLedgerId,
      closedNetProfitPaise: preview.netProfitPaise,
      closedStockValuePaise: preview.closingStockPaise,
    };

    const existingNew = (await db.financialYears.toArray()).find(
      (f) => f.startIso === preview.nextFyRange.startIso && f.endIso === preview.nextFyRange.endIso
    );
    if (existingNew) {
      throw new ValidationError(`Next Financial Year ${preview.nextFyRange.label} already exists`);
    }

    const allFys = await db.financialYears.toArray();
    for (const f of allFys) {
      if (f.id === preview.oldFy.id) {
        await db.financialYears.put(closedFyRecord);
      } else if (f.isActive) {
        await db.financialYears.put({ ...f, isActive: false });
      }
    }

    newFyRecord = {
      id: newFyId,
      label: preview.nextFyRange.label,
      startIso: preview.nextFyRange.startIso,
      endIso: preview.nextFyRange.endIso,
      isActive: true,
      isClosed: false,
      carriedLedgerOpenings: carriedLedgers,
      carriedStockOpenings: preview.carriedStockOpenings,
      createdAt: nowIso,
    };
    await db.financialYears.put(newFyRecord);

    // Seed fresh voucher numbering sequences starting at 1 for the new FY
    const vTypes = await db.voucherTypes.toArray();
    const counters: VoucherCounterRecord[] = vTypes.map((vt) => ({
      id: `${vt.id}__${newFyId}`,
      voucherTypeId: vt.id,
      financialYearId: newFyId,
      nextNumber: 1,
    }));
    await db.voucherCounters.bulkPut(counters);

    // Period lock old FY automatically
    await db.settings.put({ key: 'lockDateIso', value: nextLockIso });

    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'financial_year',
      entityId: preview.oldFy.id,
      action: 'year_end_close',
      summary: `Closed FY ${preview.oldFy.label} -> Started FY ${newFyRecord.label} (Net Profit ${String(preview.netProfitPaise)}p, Closing Stock ${String(preview.closingStockPaise)}p)`,
      afterJson: JSON.stringify({
        closedFyId: closedFyRecord.id,
        newFyId: newFyRecord.id,
        netProfitPaise: preview.netProfitPaise,
        closingStockPaise: preview.closingStockPaise,
      }),
      timestamp: nowIso,
    });
  });

  return { closedFy: closedFyRecord, newFy: newFyRecord, preview };
}
