import { toNameKey } from '../core/validation';
import { DEFAULT_GROUP_IDS } from './defaultGroups';
import type { GodownRecord, LedgerRecord, VoucherTypeRecord } from './types';

export const DEFAULT_GODOWN_ID = 'god_main';

export function createDefaultGodown(nowIso: string): GodownRecord {
  return {
    id: DEFAULT_GODOWN_ID,
    name: 'Main Location',
    nameKey: toNameKey('Main Location'),
    location: 'Primary',
    isDefault: true,
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export const DEFAULT_LEDGER_IDS = {
  CASH: 'ldg_cash',
  PROFIT_AND_LOSS: 'ldg_profit_and_loss',
} as const;

export function createDefaultLedgers(nowIso: string): LedgerRecord[] {
  return [
    {
      id: DEFAULT_LEDGER_IDS.CASH,
      name: 'Cash',
      nameKey: toNameKey('Cash'),
      groupId: DEFAULT_GROUP_IDS.CASH_IN_HAND,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: true,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: DEFAULT_LEDGER_IDS.PROFIT_AND_LOSS,
      name: 'Profit & Loss A/c',
      nameKey: toNameKey('Profit & Loss A/c'),
      groupId: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
      openingBalancePaise: 0,
      openingBalanceSide: 'Cr',
      isBillWise: false,
      isSystem: true,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultVoucherTypes(): VoucherTypeRecord[] {
  const types: readonly {
    id: string;
    code: VoucherTypeRecord['code'];
    name: string;
    prefix: string;
  }[] = [
    { id: 'vtype_contra', code: 'CONTRA', name: 'Contra', prefix: 'CNT/' },
    { id: 'vtype_payment', code: 'PAYMENT', name: 'Payment', prefix: 'PMT/' },
    { id: 'vtype_receipt', code: 'RECEIPT', name: 'Receipt', prefix: 'RCT/' },
    { id: 'vtype_journal', code: 'JOURNAL', name: 'Journal', prefix: 'JRN/' },
    { id: 'vtype_sales', code: 'SALES', name: 'Sales', prefix: 'SLS/' },
    { id: 'vtype_purchase', code: 'PURCHASE', name: 'Purchase', prefix: 'PUR/' },
    { id: 'vtype_credit_note', code: 'CREDIT_NOTE', name: 'Credit Note', prefix: 'CRN/' },
    { id: 'vtype_debit_note', code: 'DEBIT_NOTE', name: 'Debit Note', prefix: 'DBN/' },
    { id: 'vtype_stock_journal', code: 'STOCK_JOURNAL', name: 'Stock Journal', prefix: 'SJ/' },
  ];

  return types.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    nameKey: toNameKey(t.name),
    isReserved: true,
    numberingPrefix: t.prefix,
    nextNumber: 1,
  }));
}
