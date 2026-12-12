import { addPaise, type Paise } from '../../core/money';
import {
  fromSignedPaise,
  runningBalance,
  type LedgerVouchersStatement,
  type SignedBalance,
  type VoucherWithEntriesBundle,
} from '../balances';
import { DEFAULT_GROUP_IDS } from '../defaultGroups';
import { isGroupInSubtree } from '../groups';
import { resolvePeriodBalances } from './aggregate';
import type { LedgerReportRow, ReportDataset, ReportPeriodInput } from './types';

export interface CashBankBookReport {
  readonly kind: 'cash' | 'bank';
  readonly accounts: readonly LedgerReportRow[];
  readonly totalOpening: SignedBalance;
  readonly totalPeriodDrPaise: Paise;
  readonly totalPeriodCrPaise: Paise;
  readonly totalClosing: SignedBalance;
  readonly selectedStatement: LedgerVouchersStatement | null;
}

export function buildCashOrBankBook(
  kind: 'cash' | 'bank',
  dataset: ReportDataset,
  period: ReportPeriodInput,
  selectedLedgerId?: string
): CashBankBookReport {
  const balancesByLedgerId = resolvePeriodBalances(dataset, period);
  const targetGroups =
    kind === 'cash'
      ? [DEFAULT_GROUP_IDS.CASH_IN_HAND]
      : [DEFAULT_GROUP_IDS.BANK_ACCOUNTS, DEFAULT_GROUP_IDS.BANK_OD_AC];

  const accounts: LedgerReportRow[] = [];
  let openingSigned = 0;
  let totalPeriodDrPaise = 0;
  let totalPeriodCrPaise = 0;
  let closingSigned = 0;

  for (const ledger of dataset.ledgers) {
    if (ledger.isDeleted) continue;
    if (!isGroupInSubtree(ledger.groupId, targetGroups, dataset.groups)) continue;
    const bal = balancesByLedgerId.get(ledger.id);
    if (!bal) continue;

    accounts.push({
      ledger,
      opening: bal.opening,
      periodDrPaise: bal.periodDrPaise,
      periodCrPaise: bal.periodCrPaise,
      closing: bal.closing,
    });
    openingSigned = addPaise(openingSigned, bal.opening.signedPaise);
    totalPeriodDrPaise = addPaise(totalPeriodDrPaise, bal.periodDrPaise);
    totalPeriodCrPaise = addPaise(totalPeriodCrPaise, bal.periodCrPaise);
    closingSigned = addPaise(closingSigned, bal.closing.signedPaise);
  }

  accounts.sort((a, b) => a.ledger.name.localeCompare(b.ledger.name));

  const activeLedger =
    (selectedLedgerId
      ? accounts.find((a) => a.ledger.id === selectedLedgerId)?.ledger
      : undefined) ??
    accounts[0]?.ledger ??
    null;

  let selectedStatement: LedgerVouchersStatement | null = null;
  if (activeLedger) {
    const ledgersById = new Map(dataset.ledgers.map((l) => [l.id, l]));
    const voucherTypesById = new Map((dataset.voucherTypes ?? []).map((vt) => [vt.id, vt]));
    const entriesByVoucher = new Map<string, (typeof dataset.entries)[number][]>();
    for (const e of dataset.entries) {
      const list = entriesByVoucher.get(e.voucherId) ?? [];
      list.push(e);
      entriesByVoucher.set(e.voucherId, list);
    }

    const bundles: VoucherWithEntriesBundle[] = dataset.vouchers.map((v) => {
      const vt = voucherTypesById.get(v.voucherTypeId);
      return {
        voucher: v,
        entries: entriesByVoucher.get(v.id) ?? [],
        voucherTypeName: vt?.name ?? v.voucherTypeId,
        voucherTypeCode: vt?.code ?? '',
      };
    });

    selectedStatement = runningBalance(activeLedger, bundles, ledgersById, dataset.groups, {
      fromDateIso: period.fromDateIso,
      toDateIso: period.toDateIso,
    });
  }

  return {
    kind,
    accounts,
    totalOpening: fromSignedPaise(openingSigned, 'Dr'),
    totalPeriodDrPaise,
    totalPeriodCrPaise,
    totalClosing: fromSignedPaise(closingSigned, 'Dr'),
    selectedStatement,
  };
}
