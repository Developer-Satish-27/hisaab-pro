import { describe, expect, it } from 'vitest';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from './defaultGroups';
import { createDefaultLedgers } from './defaultLedgers';
import {
  autoDetectColumnMapping,
  cellToText,
  parseFlexibleAmount,
  parseFlexibleDate,
  sumVoucherDraftPaise,
  validateBankStatementImportRows,
  validateLedgerImportRows,
  validateVoucherImportRows,
} from './importEngine';
import type { CompanyRecord, FinancialYearRecord, LedgerRecord } from './types';

const NOW = '2026-04-01T00:00:00Z';
const groups = createDefaultGroups(NOW);
const baseLedgers = createDefaultLedgers(NOW);

const company: CompanyRecord = {
  id: 'cmp_imp',
  dbName: 'company_cmp_imp',
  name: 'Import Co',
  nameKey: 'import co',
  address: 'Jaipur',
  state: 'Rajasthan',
  fyStartIso: '2026-04-01',
  booksBeginIso: '2026-04-01',
  currencySymbol: '₹',
  features: { enableGst: true, enableInventory: false, enableBillWise: true },
  createdAt: NOW,
  updatedAt: NOW,
};

const fys: FinancialYearRecord[] = [
  {
    id: 'fy_26',
    label: '2026-27',
    startIso: '2026-04-01',
    endIso: '2027-03-31',
    isActive: true,
    createdAt: NOW,
  },
];

describe('Import Engine — Parsers, Bilingual Auto-Mapping, Validators & 100-Limit', () => {
  it('auto-detects English and Hindi headers cleanly', () => {
    const map = autoDetectColumnMapping('parties', [
      'पार्टी का नाम',
      'समूह',
      'प्रारंभिक शेष',
      'नाम/जमा',
      'GSTIN',
      'राज्य',
    ]);
    expect(map.name).toBe(0);
    expect(map.group).toBe(1);
    expect(map.openingBalance).toBe(2);
    expect(map.side).toBe(3);
    expect(map.gstin).toBe(4);
    expect(map.state).toBe(5);
  });

  it('parses Excel serial dates, dd-mm-yyyy, ISO, dd-MMM-yyyy, and INR amounts', () => {
    expect(parseFlexibleDate('2026-04-01')).toBe('2026-04-01');
    expect(parseFlexibleDate('01-04-2026')).toBe('2026-04-01');
    expect(parseFlexibleDate('01/04/2026')).toBe('2026-04-01');
    expect(parseFlexibleDate('01-Apr-2026')).toBe('2026-04-01');
    // Excel serial 46113 corresponds to 2026-04-01
    expect(parseFlexibleDate(46113)).toBe('2026-04-01');
    expect(parseFlexibleDate('31-02-2026')).toBeNull();

    expect(parseFlexibleAmount('₹ 1,23,456.75')).toEqual({
      ok: true,
      absPaise: 12_345_675,
      isNegative: false,
    });
    expect(parseFlexibleAmount('(500.50)')).toEqual({
      ok: true,
      absPaise: 50_050,
      isNegative: true,
    });
    expect(parseFlexibleAmount('-250')).toEqual({
      ok: true,
      absPaise: 25_000,
      isNegative: true,
    });
    expect(parseFlexibleAmount('not-a-num')).toEqual({ ok: false });
  });

  it('validates ledger import rows with duplicates, Hindi group aliases, errors, and 100-ledger quota', () => {
    const existingCustom: LedgerRecord = {
      id: 'l_exist',
      name: 'Existing Party',
      nameKey: 'existing party',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: true,
      isSystem: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const result = validateLedgerImportRows({
      kind: 'ledgers',
      groups,
      existingLedgers: [...baseLedgers, existingCustom],
      remainingFreeSlots: 2,
      mapping: { name: 0, group: 1, openingBalance: 2, side: 3, gstin: 4 },
      rows: [
        ['अमन ट्रेडर्स', 'देनदार', '₹ 5,000', 'Dr', ''], // valid Hindi name + Hindi group (#1 slot)
        ['EXISTING PARTY', 'Sundry Debtors', '100', 'Dr', ''], // duplicate of existing DB
        ['Vendor Two', 'Sundry Creditors', '-1000', 'Dr', ''], // valid (#2 slot; negative flips Dr->Cr!)
        ['Vendor Two', 'Sundry Creditors', '500', 'Cr', ''], // duplicate inside same file
        ['Bad Group Party', 'NonExistent Group', '100', 'Dr', ''], // error: missing group
        ['Quota Overflow Ledger', 'Sundry Debtors', '0', 'Dr', ''], // limit_skipped (#3 > 2 slots)
      ],
    });

    expect(result.validItems).toHaveLength(2);
    expect(result.validItems[0]?.groupId).toBe(DEFAULT_GROUP_IDS.SUNDRY_DEBTORS);
    expect(result.validItems[1]?.openingBalancePaise).toBe(100_000);
    expect(result.validItems[1]?.openingBalanceSide).toBe('Cr');
    expect(result.duplicateSkippedRows).toBe(2);
    expect(result.limitSkippedRows).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.rowNumber).toBe(6);
    expect(result.errors[0]?.code).toBe('GROUP_NOT_FOUND');
  });

  it('groups flat voucher rows by voucher key, validates Dr=Cr, and supports bank statement formats', () => {
    const rentLedger: LedgerRecord = {
      id: 'l_rent',
      name: 'Office Rent',
      nameKey: 'office rent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const vResult = validateVoucherImportRows({
      company,
      financialYears: fys,
      groups,
      ledgers: [...baseLedgers, rentLedger],
      mapping: {
        date: 0,
        voucherType: 1,
        voucherNo: 2,
        ledger: 3,
        debit: 4,
        credit: 5,
        narration: 6,
      },
      rows: [
        ['05-04-2026', 'भुगतान', 'PMT-01', 'Office Rent', '1,500', '0', 'April rent'],
        ['05-04-2026', 'Payment', 'PMT-01', 'Cash', '0', '1,500', ''],
        ['06-04-2026', 'Payment', 'PMT-BAD', 'Office Rent', '2,000', '0', 'Unbalanced'],
        ['06-04-2026', 'Payment', 'PMT-BAD', 'Cash', '0', '1,800', ''],
      ],
    });

    expect(vResult.validVouchers).toHaveLength(1);
    expect(vResult.validVouchers[0]?.draft.voucherTypeCode).toBe('PAYMENT');
    expect(vResult.validVouchers[0]?.draft.entries).toHaveLength(2);
    expect(vResult.errors).toHaveLength(1);
    expect(vResult.errors[0]?.code).toBe('UNBALANCED_VOUCHER');

    const bsRes = validateBankStatementImportRows({
      mapping: { date: 0, deposit: 1, withdrawal: 2, referenceNo: 3, description: 4 },
      rows: [
        ['2026-04-06', '5,000', '', 'UTR-1', 'Customer payment'],
        ['2026-04-07', '', '1,500', 'CHQ-1', 'Rent cheque'],
      ],
    });
    expect(bsRes.errors).toHaveLength(0);
    expect(bsRes.lines).toHaveLength(2);
    expect(bsRes.lines[0]?.bookSide).toBe('Dr');
    expect(bsRes.lines[1]?.bookSide).toBe('Cr');
  });

  it('covers party field validation errors, amount+side bank format, Date cells, and duplicate voucher skip', () => {
    expect(cellToText(new Date('2026-04-01T00:00:00Z'))).toBe('2026-04-01T00:00:00.000Z');
    expect(cellToText({ nested: true })).toBe('');
    expect(parseFlexibleDate(new Date('2026-04-05T00:00:00Z'))).toBe('2026-04-05');
    expect(parseFlexibleDate(1)).toBe('1900-01-01');
    expect(parseFlexibleDate('2026/04/10')).toBe('2026-04-10');

    const partyErrors = validateLedgerImportRows({
      kind: 'parties',
      groups,
      existingLedgers: baseLedgers,
      remainingFreeSlots: 10,
      mapping: {
        name: 0,
        group: 1,
        openingBalance: 2,
        side: 3,
        gstin: 4,
        pan: 5,
        creditPeriodDays: 6,
        creditLimit: 7,
      },
      rows: [
        ['', 'Sundry Debtors', '0', 'Dr', '', '', '', ''],
        ['Bad Amt', 'Sundry Debtors', 'abc', 'Dr', '', '', '', ''],
        ['Bad Side', 'Sundry Debtors', '100', 'XX', '', '', '', ''],
        ['Bad GST', 'Sundry Debtors', '100', 'Dr', 'BADGST', '', '', ''],
        ['Bad PAN', 'Sundry Debtors', '100', 'Dr', '', 'BADPAN', '', ''],
        ['Bad CP', 'Sundry Debtors', '100', 'Dr', '', '', '-5', ''],
        ['Bad CL', 'Sundry Debtors', '100', 'Dr', '', '', '15', '-100'],
        [
          'Valid Party',
          'Sundry Debtors',
          '1000',
          'Dr',
          '27ABCDE1234F1Z0',
          'ABCDE1234F',
          '30',
          '50000',
        ],
      ],
    });
    expect(partyErrors.errors.map((e) => e.code)).toEqual([
      'MISSING_LEDGER_NAME',
      'INVALID_AMOUNT',
      'INVALID_SIDE',
      'INVALID_GSTIN',
      'INVALID_PAN',
      'INVALID_CREDIT_PERIOD',
      'INVALID_CREDIT_LIMIT',
    ]);
    expect(partyErrors.validItems).toHaveLength(1);
    expect(partyErrors.validItems[0]?.party?.gstin).toBe('27ABCDE1234F1Z0');

    const rentLedger: LedgerRecord = {
      id: 'l_rent2',
      name: 'Rent',
      nameKey: 'rent',
      groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
      openingBalancePaise: 0,
      openingBalanceSide: 'Dr',
      isBillWise: false,
      isSystem: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const dupVouchers = validateVoucherImportRows({
      company,
      financialYears: fys,
      groups,
      ledgers: [...baseLedgers, rentLedger],
      existingVoucherNumbersByType: new Set(['PAYMENT__pmt-old']),
      mapping: { date: 0, voucherType: 1, voucherNo: 2, ledger: 3, debit: 4, credit: 5 },
      rows: [
        ['2026-04-01', 'Payment', 'PMT-OLD', 'Rent', '100', '0'],
        ['2026-04-01', 'Payment', 'PMT-OLD', 'Cash', '0', '100'],
        ['bad-dt', 'Payment', 'V2', 'Rent', '100', '0'],
        ['2026-04-01', 'UnknownType', 'V3', 'Rent', '100', '0'],
        ['2026-04-01', 'Payment', 'V4', 'NoSuchLedger', '100', '0'],
        ['2026-04-01', 'Payment', 'V5', 'Rent', '-5', '0'],
        ['2026-04-01', 'Payment', 'V6', 'Rent', '100', '50'],
      ],
    });
    expect(dupVouchers.duplicateSkippedVouchers).toBe(1);
    expect(dupVouchers.errors).toHaveLength(5);

    expect(
      sumVoucherDraftPaise({
        voucherTypeCode: 'PAYMENT',
        dateIso: '2026-04-01',
        narration: '',
        entries: [
          { ledgerId: rentLedger.id, amountPaise: 2500, side: 'Dr' },
          { ledgerId: baseLedgers[0]?.id ?? '', amountPaise: 2500, side: 'Cr' },
        ],
      })
    ).toBe(2500);

    const bsAmountSide = validateBankStatementImportRows({
      mapping: { date: 0, amount: 1, side: 2, referenceNo: 3, description: 4 },
      rows: [
        ['bad-date', '100', 'Dr', '', ''],
        ['2026-04-05', '-500', 'Dr', 'UTR-9', 'Negative reversal'],
        ['2026-04-05', '100', 'BadSide', '', ''],
      ],
    });
    expect(bsAmountSide.errors).toHaveLength(2);
    expect(bsAmountSide.lines).toHaveLength(1);
    expect(bsAmountSide.lines[0]?.bookSide).toBe('Cr');
  });
});
