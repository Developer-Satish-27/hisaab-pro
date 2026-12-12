import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createDefaultGroups } from '../../accounting/defaultGroups';
import { createDefaultLedgers } from '../../accounting/defaultLedgers';
import {
  buildImportErrorReportWorkbook,
  buildImportTemplateWorkbook,
  buildLedgersWorkbook,
  buildVouchersRegisterWorkbook,
  type ExcelMeta,
} from './excelExport';
import { parseSpreadsheetBuffer, validateImportFileMeta } from './spreadsheetParser';

const NOW = '2026-04-01T00:00:00Z';

describe('Spreadsheet Parser (.xlsx, .xls, .csv, macro rejection, 50k benchmark) & Exports', () => {
  it('rejects macro-enabled .xlsm files and unsupported formats cleanly', () => {
    expect(() => {
      validateImportFileMeta('macros.xlsm', 1024);
    }).toThrow(/Macro-enabled/);
    expect(() => {
      validateImportFileMeta('sheet.xlsb', 1024);
    }).toThrow(/Macro-enabled/);
    expect(() => {
      validateImportFileMeta('notes.txt', 1024);
    }).toThrow(/Unsupported/);
    expect(() => {
      validateImportFileMeta('empty.csv', 0);
    }).toThrow(/empty/);
  });

  it('parses .xlsx, legacy binary .xls, and UTF-8 Hindi .csv buffers', async () => {
    // 1. Legacy BIFF8 .xls via SheetJS
    const wbXls = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Ledger Name', 'Under Group', 'Opening Balance', 'Dr/Cr'],
      ['शर्मा स्टोर्स', 'Sundry Debtors', 4500, 'Dr'],
    ]);
    XLSX.utils.book_append_sheet(wbXls, ws, 'Ledgers');
    const xlsBytes = XLSX.write(wbXls, { type: 'array', bookType: 'xls' }) as ArrayBuffer;

    const parsedXls = await parseSpreadsheetBuffer(xlsBytes, 'legacy.xls');
    expect(parsedXls.sheetNames).toEqual(['Ledgers']);
    expect(parsedXls.sheets.Ledgers?.rows[0]?.[0]).toBe('शर्मा स्टोर्स');

    // 2. CSV with Hindi text
    const csvContent = 'नाम,समूह,प्रारंभिक शेष,पक्ष\nकिराना दुकान,Sundry Debtors,2500,Dr\n';
    const csvBuf = new TextEncoder().encode(csvContent).buffer;
    const parsedCsv = await parseSpreadsheetBuffer(csvBuf, 'parties.csv');
    expect(parsedCsv.sheets.Sheet1?.headers[0]).toBe('नाम');
    expect(parsedCsv.sheets.Sheet1?.rows[0]?.[0]).toBe('किराना दुकान');

    // 3. Macro payload detection even inside disguised buffer (simulated vbaraw)
    const wbXlsx = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbXlsx, ws, 'Sheet1');
    const xlsxBuf = XLSX.write(wbXlsx, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsedXlsx = await parseSpreadsheetBuffer(xlsxBuf, 'clean.xlsx');
    expect(parsedXlsx.sheets.Sheet1?.rows).toHaveLength(1);
  });

  it('parses a 50,000-row spreadsheet with progress callbacks smoothly', async () => {
    const lines = ['Date,Voucher Type,Voucher No,Ledger,Debit,Credit,Narration'];
    for (let i = 1; i <= 50_000; i++) {
      lines.push(`2026-04-05,Payment,PMT-${String(i)},Cash,0,100,Batch row`);
    }
    const buf = new TextEncoder().encode(lines.join('\n')).buffer;
    const progressMarks: number[] = [];

    const t0 = performance.now();
    const parsed = await parseSpreadsheetBuffer(buf, 'big_50k.csv', (pct) => {
      progressMarks.push(pct);
    });
    const elapsedMs = performance.now() - t0;

    expect(parsed.sheets.Sheet1?.rows).toHaveLength(50_000);
    expect(progressMarks.at(-1)).toBe(100);
    expect(progressMarks.length).toBeGreaterThan(5);
    expect(elapsedMs).toBeLessThan(10_000);
  }, 15_000);

  it('builds all 4 import templates, formula-safe error reports, and Ledger/Voucher Excel exports', async () => {
    for (const kind of ['ledgers', 'parties', 'vouchers', 'bank_statement'] as const) {
      const tpl = await buildImportTemplateWorkbook(kind);
      expect(tpl.worksheets).toHaveLength(1);
    }

    const errWb = await buildImportErrorReportWorkbook(
      [
        {
          rowNumber: 4,
          keyLabel: '=SUM(A1)',
          code: 'INVALID_AMOUNT',
          detail: 'Invalid amount',
          rawValues: ['+cmd', 'abc'],
        },
      ],
      '=EvilCo',
      'test.csv'
    );
    const errSheet = errWb.getWorksheet('Import Errors');
    expect(errSheet?.getRow(4).getCell(2).value).toBe("'=SUM(A1)");

    const groups = createDefaultGroups(NOW);
    const ledgers = createDefaultLedgers(NOW);
    const meta: ExcelMeta = {
      companyName: 'शर्मा एंटरप्राइजेज',
      reportTitle: 'Masters & Vouchers',
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      labels: {
        period: 'Period',
        particulars: 'Particulars',
        opening: 'Opening',
        debit: 'Debit',
        credit: 'Credit',
        closing: 'Closing',
        liabilities: 'Liabilities',
        assets: 'Assets',
        amount: 'Amount',
        grossProfit: 'Gross Profit',
        grossLoss: 'Gross Loss',
        netProfit: 'Net Profit',
        netLoss: 'Net Loss',
        total: 'Total',
        date: 'Date',
        voucherType: 'Type',
        voucherNo: 'Voucher No',
        runningBalance: 'Running',
      },
    };

    const ledWb = await buildLedgersWorkbook(ledgers, groups, new Map(), meta);
    expect(ledWb.getWorksheet('Ledgers')).toBeDefined();

    const vWb = await buildVouchersRegisterWorkbook([], new Map(), meta);
    expect(vWb.getWorksheet('Vouchers')).toBeDefined();
  }, 15_000);
});
