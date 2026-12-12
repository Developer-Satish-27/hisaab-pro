import type { IsoDate } from '../../core/dates';
import type { Paise } from '../../core/money';
import type { LedgerBalanceBreakdown, SignedBalance } from '../balances';
import type {
  GroupRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
  VoucherTypeRecord,
} from '../types';

export interface ReportPeriodInput {
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly booksBeginIso?: IsoDate;
  readonly openingStockOverridePaise?: Paise;
  readonly closingStockOverridePaise?: Paise;
}

export interface ReportDataset {
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly vouchers: readonly VoucherRecord[];
  readonly entries: readonly VoucherEntryRecord[];
  readonly voucherTypes?: readonly VoucherTypeRecord[];
  readonly balancesByLedgerId?: ReadonlyMap<string, LedgerBalanceBreakdown>;
}

export interface LedgerReportRow {
  readonly ledger: LedgerRecord;
  readonly opening: SignedBalance;
  readonly periodDrPaise: Paise;
  readonly periodCrPaise: Paise;
  readonly closing: SignedBalance;
}

export interface GroupAmountSummary {
  readonly group: GroupRecord;
  readonly openingSignedPaise: Paise;
  readonly periodDrPaise: Paise;
  readonly periodCrPaise: Paise;
  readonly closingSignedPaise: Paise;
  readonly children: readonly GroupAmountSummary[];
  readonly ledgers: readonly LedgerReportRow[];
}
