import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import type {
  GroupRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
} from '../../accounting/types';
import { generateUuid } from '../../core/ids';
import { getCompanyDb } from '../db/dbManager';

export interface DemoSeedResult {
  readonly count: number;
  readonly elapsedMs: number;
  readonly fyStartIso: string;
  readonly fyEndIso: string;
  readonly groups: GroupRecord[];
  readonly ledgers: LedgerRecord[];
  readonly vouchers: VoucherRecord[];
  readonly entries: VoucherEntryRecord[];
}

/**
 * Bulk-seeds `totalCount` balanced vouchers (default 50,000) into an active company DB
 * in IndexedDB chunks for performance benchmarking (`npm run seed:demo`).
 */
export async function seedDemoVouchers50k(
  dbName: string,
  totalCount = 50_000,
  onProgress?: (written: number) => void
): Promise<DemoSeedResult> {
  const db = getCompanyDb(dbName);
  const [fys, groups, ledgers, vTypes] = await Promise.all([
    db.financialYears.toArray(),
    db.groups.toArray(),
    db.ledgers.toArray(),
    db.voucherTypes.toArray(),
  ]);

  const fy = fys.find((f) => f.isActive) ?? fys[0];
  if (!fy) {
    throw new Error('No Financial Year found for company');
  }

  const nowIso = new Date().toISOString();
  const demoLedgerSpecs: readonly { id: string; name: string; groupId: string }[] = [
    { id: 'ldg_demo_sales', name: 'Demo Sales', groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS },
    {
      id: 'ldg_demo_purchase',
      name: 'Demo Purchases',
      groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
    },
    { id: 'ldg_demo_rent', name: 'Demo Rent', groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES },
    { id: 'ldg_demo_bank', name: 'Demo Bank', groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS },
    { id: 'ldg_demo_debtor', name: 'Demo Debtor', groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS },
    { id: 'ldg_demo_creditor', name: 'Demo Creditor', groupId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS },
  ];

  const existingIds = new Set(ledgers.map((l) => l.id));
  const extraLedgers: LedgerRecord[] = [];
  for (const spec of demoLedgerSpecs) {
    if (!existingIds.has(spec.id)) {
      extraLedgers.push({
        id: spec.id,
        name: spec.name,
        nameKey: spec.name.toLowerCase(),
        groupId: spec.groupId,
        openingBalancePaise: 0,
        openingBalanceSide: 'Dr',
        isBillWise: false,
        isSystem: false,
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
  if (extraLedgers.length > 0) {
    await db.ledgers.bulkPut(extraLedgers);
  }

  const allLedgers = [...ledgers, ...extraLedgers];
  const paymentType = vTypes.find((vt) => vt.code === 'PAYMENT') ?? vTypes[0];
  const receiptType = vTypes.find((vt) => vt.code === 'RECEIPT') ?? vTypes[0];
  const journalType = vTypes.find((vt) => vt.code === 'JOURNAL') ?? vTypes[0];
  if (!paymentType || !receiptType || !journalType) {
    throw new Error('Missing voucher types');
  }

  const startTime = performance.now();
  const BATCH_SIZE = 2500;
  const startYear = Number(fy.startIso.slice(0, 4));
  const vouchers: VoucherRecord[] = new Array<VoucherRecord>(totalCount);
  const entries: VoucherEntryRecord[] = new Array<VoucherEntryRecord>(totalCount * 2);

  for (let i = 0; i < totalCount; i++) {
    const voucherId = `v_demo_${String(i + 1)}`;
    const monthOffset = i % 12;
    const m = ((3 + monthOffset) % 12) + 1;
    const y = m >= 4 ? startYear : startYear + 1;
    const d = (i % 28) + 1;
    const dateIso = `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const amountPaise = ((i % 50) + 1) * 1000;
    const mode = i % 3;

    const vt = mode === 0 ? paymentType : mode === 1 ? receiptType : journalType;
    const drLedgerId =
      mode === 0 ? 'ldg_demo_rent' : mode === 1 ? DEFAULT_LEDGER_IDS.CASH : 'ldg_demo_purchase';
    const crLedgerId =
      mode === 0 ? DEFAULT_LEDGER_IDS.CASH : mode === 1 ? 'ldg_demo_sales' : 'ldg_demo_creditor';

    vouchers[i] = {
      id: voucherId,
      voucherTypeId: vt.id,
      voucherNumber: `DEMO/${fy.label}/${String(i + 1).padStart(6, '0')}`,
      dateIso,
      financialYearId: fy.id,
      narration: `Demo entry #${String(i + 1)}`,
      status: 'posted',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    entries[i * 2] = {
      id: `${voucherId}_1`,
      voucherId,
      ledgerId: drLedgerId,
      amountPaise,
      side: 'Dr',
      sequence: 1,
    };
    entries[i * 2 + 1] = {
      id: `${voucherId}_2`,
      voucherId,
      ledgerId: crLedgerId,
      amountPaise,
      side: 'Cr',
      sequence: 2,
    };
  }

  for (let offset = 0; offset < totalCount; offset += BATCH_SIZE) {
    const vSlice = vouchers.slice(offset, offset + BATCH_SIZE);
    const eSlice = entries.slice(offset * 2, (offset + BATCH_SIZE) * 2);
    await db.transaction('rw', [db.vouchers, db.voucherEntries], async () => {
      await db.vouchers.bulkPut(vSlice);
      await db.voucherEntries.bulkPut(eSlice);
    });
    onProgress?.(Math.min(offset + BATCH_SIZE, totalCount));
  }

  await db.auditLog.put({
    id: generateUuid(),
    entityType: 'voucher',
    entityId: 'demo_50k',
    action: 'bulk_create',
    summary: `Seeded ${String(totalCount)} demo vouchers`,
    timestamp: nowIso,
  });

  return {
    count: totalCount,
    elapsedMs: Math.round(performance.now() - startTime),
    fyStartIso: fy.startIso,
    fyEndIso: fy.endIso,
    groups,
    ledgers: allLedgers,
    vouchers,
    entries,
  };
}
