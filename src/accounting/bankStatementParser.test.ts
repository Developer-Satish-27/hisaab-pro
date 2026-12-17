import { describe, expect, it } from 'vitest';
import {
  detectBankHeaderAndMapping,
  extractBankMatrixFromPdfPages,
  parseBankStatementRows,
  parseIndianAmount,
  parseIndianBankDate,
} from './bankStatementParser';
import { generateDevanagariPdfBytes } from '../features/simple/pdfExport';

describe('Phase 4: Indian Bank Statement Parser', () => {
  it('parses Indian date formats and Excel serials safely', () => {
    expect(parseIndianBankDate('05/12/2026')).toBe('2026-12-05');
    expect(parseIndianBankDate('05-04-26')).toBe('2026-04-05');
    expect(parseIndianBankDate('14 Nov 2026')).toBe('2026-11-14');
    expect(parseIndianBankDate('2026-01-31')).toBe('2026-01-31');
    expect(parseIndianBankDate(46000)).toBe('2025-12-09');
    expect(parseIndianBankDate('31/02/2026')).toBeNull();
    expect(parseIndianBankDate('not-a-date')).toBeNull();
  });

  it('parses Indian grouped amounts, ₹ symbols, parentheses, and Dr/Cr suffixes', () => {
    expect(parseIndianAmount('1,25,000.50')).toEqual({ paise: 12500050, drCrHint: undefined });
    expect(parseIndianAmount('₹ 500')).toEqual({ paise: 50000, drCrHint: undefined });
    expect(parseIndianAmount('Rs. 400.00 Cr')).toEqual({ paise: 40000, drCrHint: 'Cr' });
    expect(parseIndianAmount('(250.00)')).toEqual({ paise: -25000, drCrHint: undefined });
    expect(parseIndianAmount('-')).toBeNull();
  });

  it('detects headers below bank metadata rows, tracks duplicates, and verifies opening/closing balance', () => {
    const matrix: unknown[][] = [
      ['State Bank Statement', '', '', '', ''],
      ['Account No: 123456789', '', '', '', ''],
      ['', '', '', '', ''],
      ['Txn Date', 'Particulars', 'Withdrawal', 'Deposit', 'Balance'],
      ['01/12/2026', 'UPI Receipt Ramesh', '', '1,500.00', '11,500.00'],
      ['02/12/2026', 'Electricity Bill', '500.00', '', '11,000.00'],
      ['02/12/2026', 'Electricity Bill', '500.00', '', '10,500.00'],
    ];

    const detection = detectBankHeaderAndMapping(matrix);
    expect(detection.confidence).toBe('high');
    expect(detection.dataStartRowIndex).toBe(4);

    const parsed = parseBankStatementRows(matrix, detection.mapping, detection.dataStartRowIndex, [
      { dateIso: '2026-12-01', kind: 'receipt', amountPaise: 150000 },
    ]);

    expect(parsed.transactions).toHaveLength(3);
    expect(parsed.transactions[0]?.kind).toBe('receipt');
    expect(parsed.transactions[0]?.isDuplicate).toBe(true);
    expect(parsed.transactions[0]?.duplicateReason).toBe('existing_entry');

    expect(parsed.transactions[1]?.kind).toBe('payment');
    expect(parsed.transactions[1]?.isDuplicate).toBe(false);

    expect(parsed.transactions[2]?.isDuplicate).toBe(true);
    expect(parsed.transactions[2]?.duplicateReason).toBe('duplicate_in_file');

    expect(parsed.balanceCheck.hasBalanceColumn).toBe(true);
    expect(parsed.balanceCheck.openingBalancePaise).toBe(1000000);
    expect(parsed.balanceCheck.totalReceiptsPaise).toBe(150000);
    expect(parsed.balanceCheck.totalPaymentsPaise).toBe(100000);
    expect(parsed.balanceCheck.matched).toBe(true);
  });

  it('detects Hindi headers and single Amount + Dr/Cr columns', () => {
    const matrix: unknown[][] = [
      ['तारीख', 'विवरण', 'राशि', 'प्रकार'],
      ['10/12/2026', 'ग्राहक भुगतान', '2,000.00', 'Cr'],
      ['11/12/2026', 'किराया भुगतान', '800.00', 'Dr'],
    ];

    const detection = detectBankHeaderAndMapping(matrix);
    expect(detection.confidence).toBe('high');

    const parsed = parseBankStatementRows(matrix, detection.mapping, detection.dataStartRowIndex);
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]?.kind).toBe('receipt');
    expect(parsed.transactions[0]?.amountPaise).toBe(200000);
    expect(parsed.transactions[1]?.kind).toBe('payment');
    expect(parsed.transactions[1]?.amountPaise).toBe(80000);
  });

  it('reconstructs tabular rows from PDF text fragments and generates valid PDF bytes', async () => {
    const matrix = extractBankMatrixFromPdfPages([
      [
        { str: 'Txn Date', x: 40, y: 700 },
        { str: 'Narration', x: 140, y: 700 },
        { str: 'Deposit', x: 340, y: 700 },
        { str: 'Withdrawal', x: 440, y: 700 },
        { str: '05/12/2026', x: 40, y: 680 },
        { str: 'NEFT Client', x: 140, y: 680 },
        { str: '3,200.00', x: 340, y: 680 },
      ],
    ]);

    expect(matrix).toHaveLength(2);
    const detection = detectBankHeaderAndMapping(matrix);
    const parsed = parseBankStatementRows(matrix, detection.mapping, detection.dataStartRowIndex);
    expect(parsed.transactions[0]?.amountPaise).toBe(320000);
    expect(parsed.transactions[0]?.kind).toBe('receipt');

    const pdfBytes = await generateDevanagariPdfBytes({
      title: 'बैंक बुक — Bank Account',
      subtitle: 'Period: 01-12-2026 — 13-12-2026',
      sections: [
        {
          tableHeaders: ['Date', 'Details', 'In', 'Out'],
          tableRows: [['05-12-2026', 'NEFT Client', '₹ 3,200.00', '-']],
        },
      ],
    });
    const header = new TextDecoder().decode(pdfBytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });
});
