import { computeAllLedgerBalances } from '../../accounting/balances';
import { computeDueDateIso } from '../../accounting/bills';
import type { BankMatchSuggestion, BankStatementLine } from '../../accounting/brs';
import { DEFAULT_GODOWN_ID } from '../../accounting/defaultLedgers';
import type {
  ValidatedLedgerImportItem,
  ValidatedStockItemImportItem,
  ValidatedVoucherImportItem,
} from '../../accounting/importEngine';
import { resolveUnitChain } from '../../accounting/stock/units';
import type {
  BillRefRecord,
  ImportBatchRecord,
  LedgerRecord,
  StockItemRecord,
  VoucherCounterRecord,
  VoucherEntryRecord,
  VoucherRecord,
} from '../../accounting/types';
import { formatVoucherNumber, validateVoucher } from '../../accounting/vouchers';
import { assertIsoDate, compareIsoDates, type IsoDate } from '../../core/dates';
import { NotFoundError, ValidationError } from '../../core/errors';
import { generateUuid } from '../../core/ids';
import { toNameKey } from '../../core/validation';
import { FREE_LEDGER_LIMIT } from '../../license/limits';
import { resolveIsPremium } from '../../license/licenseService';
import { getCompanyDb } from '../db/dbManager';

const LOCK_DATE_KEY = 'lockDateIso';

export type ImportCommitMode = 'atomic_strict' | 'skip_errors';

export interface CommitImportResult {
  readonly batch: ImportBatchRecord;
  readonly importedCount: number;
  readonly skippedCount: number;
}

export interface UndoImportResult {
  readonly undone: boolean;
  readonly batchId: string;
  readonly affectedRecords: number;
  readonly warningCode?: 'DEPENDENT_VOUCHERS_EXIST';
  readonly dependentVoucherNumbers?: readonly string[];
}

export async function listImportBatches(dbName: string): Promise<ImportBatchRecord[]> {
  const db = getCompanyDb(dbName);
  const all = await db.importBatches.toArray();
  return [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function commitLedgerImport(
  dbName: string,
  params: {
    readonly kind: 'ledgers' | 'parties';
    readonly fileName: string;
    readonly totalRows: number;
    readonly duplicateSkippedRows: number;
    readonly limitSkippedRows: number;
    readonly dryRunErrorsCount: number;
    readonly mode: ImportCommitMode;
    readonly items: readonly ValidatedLedgerImportItem[];
  }
): Promise<CommitImportResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  if (params.mode === 'atomic_strict' && params.dryRunErrorsCount > 0) {
    throw new ValidationError('Strict atomic import aborted due to validation errors', {
      issueCode: 'IMPORT_HAS_ERRORS',
    });
  }

  const premium = await resolveIsPremium();

  return db.transaction('rw', [db.groups, db.ledgers, db.importBatches, db.auditLog], async () => {
    const [groups, existingLedgers] = await Promise.all([
      db.groups.toArray(),
      db.ledgers.toArray(),
    ]);

    const activeGroups = new Map(groups.filter((g) => !g.isDeleted).map((g) => [g.id, g]));
    const activeKeys = new Set(existingLedgers.filter((l) => !l.isDeleted).map((l) => l.nameKey));
    let userCount = existingLedgers.filter((l) => !l.isSystem && !l.isDeleted).length;

    const batchId = generateUuid();
    const toInsert: LedgerRecord[] = [];
    let skipped = params.duplicateSkippedRows + params.limitSkippedRows;

    for (const item of params.items) {
      const nameKey = toNameKey(item.name);
      if (activeKeys.has(nameKey) || !activeGroups.has(item.groupId)) {
        if (params.mode === 'atomic_strict') {
          throw new ValidationError(`Ledger conflict during atomic commit: ${item.name}`, {
            issueCode: 'IMPORT_CONFLICT',
          });
        }
        skipped += 1;
        continue;
      }

      if (!premium && userCount >= FREE_LEDGER_LIMIT) {
        skipped += 1;
        continue;
      }

      const record: LedgerRecord = {
        id: generateUuid(),
        name: item.name,
        nameKey,
        alias: item.alias,
        groupId: item.groupId,
        openingBalancePaise: item.openingBalancePaise,
        openingBalanceSide: item.openingBalanceSide,
        isBillWise: item.isBillWise,
        isSystem: false,
        isDeleted: false,
        party: item.party,
        importBatchId: batchId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      toInsert.push(record);
      activeKeys.add(nameKey);
      userCount += 1;
    }

    if (toInsert.length > 0) {
      await db.ledgers.bulkPut(toInsert);
    }

    const batch: ImportBatchRecord = {
      id: batchId,
      kind: params.kind,
      fileName: params.fileName,
      totalRows: params.totalRows,
      importedCount: toInsert.length,
      skippedCount: skipped,
      errorCount: params.dryRunErrorsCount,
      status: 'committed',
      metadataJson: JSON.stringify({ createdLedgerIds: toInsert.map((l) => l.id) }),
      createdAt: nowIso,
    };
    await db.importBatches.put(batch);

    await db.auditLog.put({
      id: generateUuid(),
      entityType: 'import_batch',
      entityId: batchId,
      action: 'bulk_create',
      summary: `Imported ${String(toInsert.length)} ${params.kind} from ${params.fileName}`,
      afterJson: JSON.stringify({
        batchId,
        importedCount: toInsert.length,
        skippedCount: skipped,
      }),
      timestamp: nowIso,
    });

    return { batch, importedCount: toInsert.length, skippedCount: skipped };
  });
}

export async function commitVoucherImport(
  dbName: string,
  params: {
    readonly fileName: string;
    readonly totalRows: number;
    readonly duplicateSkippedVouchers: number;
    readonly dryRunErrorsCount: number;
    readonly mode: ImportCommitMode;
    readonly vouchers: readonly ValidatedVoucherImportItem[];
  }
): Promise<CommitImportResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  if (params.mode === 'atomic_strict' && params.dryRunErrorsCount > 0) {
    throw new ValidationError('Strict atomic import aborted due to voucher validation errors', {
      issueCode: 'IMPORT_HAS_ERRORS',
    });
  }

  return db.transaction(
    'rw',
    [
      db.companies,
      db.financialYears,
      db.groups,
      db.ledgers,
      db.voucherTypes,
      db.voucherCounters,
      db.vouchers,
      db.voucherEntries,
      db.billRefs,
      db.settings,
      db.importBatches,
      db.auditLog,
    ],
    async () => {
      const [companies, fys, groups, ledgers, vTypes, existingVouchers, existingEntries, lockRow] =
        await Promise.all([
          db.companies.toArray(),
          db.financialYears.toArray(),
          db.groups.toArray(),
          db.ledgers.toArray(),
          db.voucherTypes.toArray(),
          db.vouchers.toArray(),
          db.voucherEntries.toArray(),
          db.settings.get(LOCK_DATE_KEY),
        ]);

      const company = companies[0];
      if (!company) throw new NotFoundError('Company', dbName);

      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;
      const vTypeByCode = new Map(vTypes.map((t) => [t.code, t]));
      const ledgersById = new Map(ledgers.filter((l) => !l.isDeleted).map((l) => [l.id, l]));
      const existingBalances = computeAllLedgerBalances(
        ledgers,
        existingEntries,
        existingVouchers,
        groups
      );

      const usedVoucherKeys = new Set(
        existingVouchers
          .filter((v) => !v.isDeleted)
          .map((v) => `${v.voucherTypeId}__${v.financialYearId}__${v.voucherNumber.toLowerCase()}`)
      );

      const existingCounters = await db.voucherCounters.toArray();
      const counterByPair = new Map<string, VoucherCounterRecord>(
        existingCounters.map((c) => [`${c.voucherTypeId}__${c.financialYearId}`, c])
      );

      const batchId = generateUuid();
      const vouchersToPut: VoucherRecord[] = [];
      const entriesToPut: VoucherEntryRecord[] = [];
      const billsToPut: BillRefRecord[] = [];
      let skipped = params.duplicateSkippedVouchers;

      for (const item of params.vouchers) {
        const validation = validateVoucher(item.draft, {
          company,
          financialYears: fys,
          groups,
          ledgers,
          existingBalances,
          lockDateIso,
        });

        if (!validation.valid || !validation.financialYear) {
          if (params.mode === 'atomic_strict') {
            throw new ValidationError(`Voucher import validation failed for ${item.groupKey}`, {
              issueCode: validation.errors[0]?.code ?? 'INVALID_VOUCHER',
            });
          }
          skipped += 1;
          continue;
        }

        const vType = vTypeByCode.get(item.draft.voucherTypeCode);
        if (!vType) {
          if (params.mode === 'atomic_strict') {
            throw new NotFoundError('VoucherType', item.draft.voucherTypeCode);
          }
          skipped += 1;
          continue;
        }

        const fy = validation.financialYear;
        const pairKey = `${vType.id}__${fy.id}`;
        const prevCounter = counterByPair.get(pairKey);
        const seq = prevCounter?.nextNumber ?? 1;

        const manualNo = item.draft.voucherNumber?.trim();
        const voucherNumber =
          manualNo && manualNo.length > 0
            ? manualNo
            : formatVoucherNumber(vType.numberingPrefix, fy.label, seq);

        const dupKey = `${vType.id}__${fy.id}__${voucherNumber.toLowerCase()}`;
        if (usedVoucherKeys.has(dupKey)) {
          if (params.mode === 'atomic_strict') {
            throw new ValidationError(`Duplicate voucher number "${voucherNumber}"`, {
              issueCode: 'DUPLICATE_VOUCHER_NUMBER',
            });
          }
          skipped += 1;
          continue;
        }
        usedVoucherKeys.add(dupKey);

        counterByPair.set(pairKey, {
          id: prevCounter?.id ?? generateUuid(),
          voucherTypeId: vType.id,
          financialYearId: fy.id,
          nextNumber: manualNo ? seq : seq + 1,
        });

        const voucherId = generateUuid();
        vouchersToPut.push({
          id: voucherId,
          voucherTypeId: vType.id,
          voucherNumber,
          referenceNo: item.draft.referenceNo?.trim() || undefined,
          dateIso: item.draft.dateIso,
          financialYearId: fy.id,
          narration: item.draft.narration.trim(),
          status: 'posted',
          isDeleted: false,
          importBatchId: batchId,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        item.draft.entries.forEach((entry, idx) => {
          entriesToPut.push({
            id: generateUuid(),
            voucherId,
            ledgerId: entry.ledgerId,
            amountPaise: entry.amountPaise,
            side: entry.side,
            sequence: idx + 1,
          });

          if (company.features.enableBillWise) {
            const l = ledgersById.get(entry.ledgerId);
            if (l?.isBillWise) {
              const isInv =
                item.draft.voucherTypeCode === 'SALES' || item.draft.voucherTypeCode === 'PURCHASE';
              billsToPut.push({
                id: generateUuid(),
                ledgerId: l.id,
                voucherId,
                refName: isInv ? item.draft.referenceNo?.trim() || voucherNumber : 'On Account',
                type: isInv ? 'New Ref' : 'On Account',
                amountPaise: entry.amountPaise,
                side: entry.side,
                dueDateIso: isInv
                  ? computeDueDateIso(item.draft.dateIso, l.party?.creditPeriodDays ?? 0)
                  : undefined,
                importBatchId: batchId,
              });
            }
          }
        });
      }

      if (vouchersToPut.length > 0) {
        await db.voucherCounters.bulkPut(Array.from(counterByPair.values()));
        await db.vouchers.bulkPut(vouchersToPut);
        await db.voucherEntries.bulkPut(entriesToPut);
        if (billsToPut.length > 0) {
          await db.billRefs.bulkPut(billsToPut);
        }
      }

      const batch: ImportBatchRecord = {
        id: batchId,
        kind: 'vouchers',
        fileName: params.fileName,
        totalRows: params.totalRows,
        importedCount: vouchersToPut.length,
        skippedCount: skipped,
        errorCount: params.dryRunErrorsCount,
        status: 'committed',
        metadataJson: JSON.stringify({ createdVoucherIds: vouchersToPut.map((v) => v.id) }),
        createdAt: nowIso,
      };
      await db.importBatches.put(batch);

      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'import_batch',
        entityId: batchId,
        action: 'bulk_create',
        summary: `Imported ${String(vouchersToPut.length)} vouchers from ${params.fileName}`,
        afterJson: JSON.stringify({ batchId, importedVouchers: vouchersToPut.length, skipped }),
        timestamp: nowIso,
      });

      return { batch, importedCount: vouchersToPut.length, skippedCount: skipped };
    }
  );
}

export async function commitBankStatementReconciliation(
  dbName: string,
  params: {
    readonly fileName: string;
    readonly totalRows: number;
    readonly bankLedgerId: string;
    readonly statementLines: readonly BankStatementLine[];
    readonly suggestions: readonly BankMatchSuggestion[];
    readonly dryRunErrorsCount: number;
  }
): Promise<CommitImportResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [db.vouchers, db.voucherEntries, db.settings, db.importBatches, db.auditLog],
    async () => {
      const lockRow = await db.settings.get(LOCK_DATE_KEY);
      const lockDateIso = typeof lockRow?.value === 'string' ? lockRow.value : null;

      const batchId = generateUuid();
      const previousStates: { entryId: string; previousBankDateIso: IsoDate | null }[] = [];

      for (const match of params.suggestions) {
        const entry = await db.voucherEntries.get(match.entryId);
        if (!entry) continue;
        const voucher = await db.vouchers.get(entry.voucherId);
        if (!voucher || voucher.isDeleted || voucher.status !== 'posted') continue;
        if (lockDateIso && compareIsoDates(voucher.dateIso, lockDateIso) <= 0) {
          throw new ValidationError('Bank entry falls within locked voucher period', {
            issueCode: 'DATE_LOCKED',
          });
        }

        const nextBankDate = assertIsoDate(match.bankDateIso, 'bankDateIso');
        previousStates.push({
          entryId: entry.id,
          previousBankDateIso: entry.bankDateIso ?? null,
        });
        await db.voucherEntries.put({ ...entry, bankDateIso: nextBankDate });
      }

      const batch: ImportBatchRecord = {
        id: batchId,
        kind: 'bank_statement',
        fileName: params.fileName,
        totalRows: params.totalRows,
        importedCount: previousStates.length,
        skippedCount: Math.max(0, params.statementLines.length - previousStates.length),
        errorCount: params.dryRunErrorsCount,
        status: 'committed',
        metadataJson: JSON.stringify({
          bankLedgerId: params.bankLedgerId,
          previousBankDates: previousStates,
        }),
        createdAt: nowIso,
      };
      await db.importBatches.put(batch);

      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'import_batch',
        entityId: batchId,
        action: 'update',
        summary: `Reconciled ${String(previousStates.length)} bank entries from ${params.fileName}`,
        afterJson: JSON.stringify({ batchId, reconciledCount: previousStates.length }),
        timestamp: nowIso,
      });

      return {
        batch,
        importedCount: previousStates.length,
        skippedCount: Math.max(0, params.statementLines.length - previousStates.length),
      };
    }
  );
}

/**
 * Undoes an import batch cleanly inside a single Dexie transaction.
 * For ledgers/parties batches, checks if subsequent vouchers reference those ledgers and emits
 * a structured warning unless `forceCascade` is explicitly passed.
 */
export async function commitStockItemImport(
  dbName: string,
  params: {
    readonly fileName: string;
    readonly totalRows: number;
    readonly duplicateSkippedRows: number;
    readonly dryRunErrorsCount: number;
    readonly mode: ImportCommitMode;
    readonly items: readonly ValidatedStockItemImportItem[];
  }
): Promise<CommitImportResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  if (params.mode === 'atomic_strict' && params.dryRunErrorsCount > 0) {
    throw new ValidationError('Strict atomic import aborted due to stock item validation errors', {
      issueCode: 'IMPORT_HAS_ERRORS',
    });
  }

  return db.transaction(
    'rw',
    [db.units, db.godowns, db.stockItems, db.importBatches, db.auditLog],
    async () => {
      const [units, godowns, existingItems] = await Promise.all([
        db.units.toArray(),
        db.godowns.filter((g) => !g.isDeleted).toArray(),
        db.stockItems.toArray(),
      ]);

      const activeUnits = new Map(units.filter((u) => !u.isDeleted).map((u) => [u.id, u]));
      const defaultGodown =
        godowns.find((g) => g.isDefault)?.id ?? godowns[0]?.id ?? DEFAULT_GODOWN_ID;
      const activeKeys = new Set(existingItems.filter((i) => !i.isDeleted).map((i) => i.nameKey));

      const batchId = generateUuid();
      const toInsert: StockItemRecord[] = [];
      let skipped = params.duplicateSkippedRows;

      for (const item of params.items) {
        const nameKey = toNameKey(item.name);
        if (activeKeys.has(nameKey) || !activeUnits.has(item.unitId)) {
          if (params.mode === 'atomic_strict') {
            throw new ValidationError(`Stock item conflict during atomic commit: ${item.name}`, {
              issueCode: 'IMPORT_CONFLICT',
            });
          }
          skipped += 1;
          continue;
        }

        const { baseUnitId } = resolveUnitChain(item.unitId, activeUnits);
        activeKeys.add(nameKey);
        toInsert.push({
          id: generateUuid(),
          name: item.name,
          nameKey,
          stockGroupId: item.stockGroupId ?? null,
          unitId: baseUnitId,
          openingQtyMilli: item.openingQtyMilli,
          openingRatePaise: item.openingRatePaise,
          openingValuePaise: item.openingValuePaise,
          openingGodownId: defaultGodown,
          hsnCode: item.hsnCode,
          gstRateBps: item.gstRateBps,
          reorderLevelMilli: item.reorderLevelMilli,
          valuationMethod: item.valuationMethod,
          importBatchId: batchId,
          isDeleted: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (toInsert.length > 0) {
        await db.stockItems.bulkPut(toInsert);
      }

      const batch: ImportBatchRecord = {
        id: batchId,
        kind: 'stock_items',
        fileName: params.fileName,
        totalRows: params.totalRows,
        importedCount: toInsert.length,
        skippedCount: skipped,
        errorCount: params.dryRunErrorsCount,
        status: 'committed',
        metadataJson: JSON.stringify({ createdItemIds: toInsert.map((i) => i.id) }),
        createdAt: nowIso,
      };
      await db.importBatches.put(batch);

      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'import_batch',
        entityId: batchId,
        action: 'bulk_create',
        summary: `Imported ${String(toInsert.length)} stock items from ${params.fileName}`,
        afterJson: JSON.stringify({
          batchId,
          importedCount: toInsert.length,
          skippedCount: skipped,
        }),
        timestamp: nowIso,
      });

      return { batch, importedCount: toInsert.length, skippedCount: skipped };
    }
  );
}

export async function undoImportBatch(
  dbName: string,
  batchId: string,
  options?: { readonly forceCascade?: boolean }
): Promise<UndoImportResult> {
  const db = getCompanyDb(dbName);
  const nowIso = new Date().toISOString();

  return db.transaction(
    'rw',
    [
      db.ledgers,
      db.stockItems,
      db.stockLines,
      db.vouchers,
      db.voucherEntries,
      db.billRefs,
      db.importBatches,
      db.auditLog,
    ],
    async () => {
      const batch = await db.importBatches.get(batchId);
      if (!batch) throw new NotFoundError('ImportBatch', batchId);
      if (batch.status === 'undone') {
        return { undone: false, batchId, affectedRecords: 0 };
      }

      let affectedRecords = 0;

      if (batch.kind === 'ledgers' || batch.kind === 'parties') {
        const batchLedgers = await db.ledgers
          .where('importBatchId')
          .equals(batchId)
          .filter((l) => !l.isDeleted)
          .toArray();
        const batchLedgerIds = new Set(batchLedgers.map((l) => l.id));

        if (batchLedgerIds.size > 0) {
          const allEntries = await db.voucherEntries.toArray();
          const voucherIdsReferencingBatch = new Set<string>();
          for (const e of allEntries) {
            if (batchLedgerIds.has(e.ledgerId)) {
              voucherIdsReferencingBatch.add(e.voucherId);
            }
          }

          if (voucherIdsReferencingBatch.size > 0) {
            const refVouchers = (
              await Promise.all(
                Array.from(voucherIdsReferencingBatch).map((vId) => db.vouchers.get(vId))
              )
            ).filter((v): v is VoucherRecord => Boolean(v && !v.isDeleted));

            if (refVouchers.length > 0 && !options?.forceCascade) {
              return {
                undone: false,
                batchId,
                affectedRecords: 0,
                warningCode: 'DEPENDENT_VOUCHERS_EXIST',
                dependentVoucherNumbers: refVouchers.map((v) => v.voucherNumber),
              };
            }

            if (refVouchers.length > 0 && options?.forceCascade) {
              await db.vouchers.bulkPut(
                refVouchers.map((v) => ({ ...v, isDeleted: true, updatedAt: nowIso }))
              );
              affectedRecords += refVouchers.length;
            }
          }

          await db.ledgers.bulkPut(
            batchLedgers.map((l) => ({ ...l, isDeleted: true, updatedAt: nowIso }))
          );
          affectedRecords += batchLedgers.length;
        }
      } else if (batch.kind === 'stock_items') {
        const batchItems = await db.stockItems
          .where('importBatchId')
          .equals(batchId)
          .filter((i) => !i.isDeleted)
          .toArray();
        const batchItemIds = new Set(batchItems.map((i) => i.id));

        if (batchItemIds.size > 0) {
          const allStockLines = await db.stockLines.toArray();
          const voucherIdsReferencingBatch = new Set<string>();
          for (const line of allStockLines) {
            if (batchItemIds.has(line.stockItemId)) {
              voucherIdsReferencingBatch.add(line.voucherId);
            }
          }

          if (voucherIdsReferencingBatch.size > 0) {
            const refVouchers = (
              await Promise.all(
                Array.from(voucherIdsReferencingBatch).map((vId) => db.vouchers.get(vId))
              )
            ).filter((v): v is VoucherRecord => Boolean(v && !v.isDeleted));

            if (refVouchers.length > 0 && !options?.forceCascade) {
              return {
                undone: false,
                batchId,
                affectedRecords: 0,
                warningCode: 'DEPENDENT_VOUCHERS_EXIST',
                dependentVoucherNumbers: refVouchers.map((v) => v.voucherNumber),
              };
            }

            if (refVouchers.length > 0 && options?.forceCascade) {
              await db.vouchers.bulkPut(
                refVouchers.map((v) => ({ ...v, isDeleted: true, updatedAt: nowIso }))
              );
              affectedRecords += refVouchers.length;
            }
          }

          await db.stockItems.bulkPut(
            batchItems.map((item) => ({ ...item, isDeleted: true, updatedAt: nowIso }))
          );
          affectedRecords += batchItems.length;
        }
      } else if (batch.kind === 'vouchers') {
        const batchVouchers = await db.vouchers
          .where('importBatchId')
          .equals(batchId)
          .filter((v) => !v.isDeleted)
          .toArray();

        if (batchVouchers.length > 0) {
          await db.vouchers.bulkPut(
            batchVouchers.map((v) => ({ ...v, isDeleted: true, updatedAt: nowIso }))
          );
          await db.billRefs.where('importBatchId').equals(batchId).delete();
          affectedRecords += batchVouchers.length;
        }
      } else if (batch.metadataJson) {
        const parsedMeta = JSON.parse(batch.metadataJson) as {
          previousBankDates?: { entryId: string; previousBankDateIso: IsoDate | null }[];
        };
        for (const item of parsedMeta.previousBankDates ?? []) {
          const entry = await db.voucherEntries.get(item.entryId);
          if (!entry) continue;
          await db.voucherEntries.put({
            ...entry,
            bankDateIso: item.previousBankDateIso ?? undefined,
          });
          affectedRecords += 1;
        }
      }

      const updatedBatch: ImportBatchRecord = {
        ...batch,
        status: 'undone',
        undoneAt: nowIso,
      };
      await db.importBatches.put(updatedBatch);

      await db.auditLog.put({
        id: generateUuid(),
        entityType: 'import_batch',
        entityId: batchId,
        action: 'soft_delete',
        summary: `Undid import batch (${batch.kind}) — reverted ${String(affectedRecords)} records`,
        afterJson: JSON.stringify({ batchId, affectedRecords }),
        timestamp: nowIso,
      });

      return { undone: true, batchId, affectedRecords };
    }
  );
}

export async function undoLastImportBatch(
  dbName: string,
  options?: { readonly forceCascade?: boolean }
): Promise<UndoImportResult | null> {
  const batches = await listImportBatches(dbName);
  const latestCommitted = batches.find((b) => b.status !== 'undone');
  if (!latestCommitted) return null;
  return undoImportBatch(dbName, latestCommitted.id, options);
}
