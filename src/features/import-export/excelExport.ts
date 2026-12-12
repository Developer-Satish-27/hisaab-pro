import type { Workbook, Worksheet } from 'exceljs';
import type { LedgerBalanceBreakdown } from '../../accounting/balances';
import type { ReceivablesPayablesReport } from '../../accounting/bills';
import type { ImportRowError } from '../../accounting/importEngine';
import type { CashBankBookReport } from '../../accounting/reports/cashBankBook';
import type { BalanceSheetReport } from '../../accounting/reports/balanceSheet';
import type { GroupSummaryReport } from '../../accounting/reports/groupSummary';
import type { ProfitAndLossReport } from '../../accounting/reports/profitAndLoss';
import type { TrialBalanceReport } from '../../accounting/reports/trialBalance';
import type { GroupAmountSummary } from '../../accounting/reports/types';
import type {
  GstSummaryReport,
  Gstr1SummaryReport,
  Gstr3bSummaryReport,
} from '../../accounting/gst/reports';
import type { TdsReportsSummary } from '../../accounting/tds/tdsEngine';
import type { StockSummaryReport } from '../../accounting/stock/reports';
import { fromQtyMilli } from '../../accounting/stock/units';
import type {
  GroupRecord,
  ImportBatchKind,
  LedgerRecord,
  UnitRecord,
} from '../../accounting/types';
import { formatDisplayDate } from '../../core/dates';
import { formatINR, fromPaise } from '../../core/money';
import type { VoucherWithDetails } from '../../data/repositories';

export interface ExcelMeta {
  readonly companyName: string;
  readonly reportTitle: string;
  readonly fromDateIso: string;
  readonly toDateIso: string;
  readonly labels: {
    readonly period: string;
    readonly particulars: string;
    readonly opening: string;
    readonly debit: string;
    readonly credit: string;
    readonly closing: string;
    readonly liabilities: string;
    readonly assets: string;
    readonly amount: string;
    readonly grossProfit: string;
    readonly grossLoss: string;
    readonly netProfit: string;
    readonly netLoss: string;
    readonly total: string;
    readonly date: string;
    readonly voucherType: string;
    readonly voucherNo: string;
    readonly runningBalance: string;
  };
}

/**
 * Escapes leading formula characters (=, +, -, @, tab, CR) per AGENTS.md security rule.
 */
export function sanitizeExcelText(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

async function createWorkbook(): Promise<Workbook> {
  const ExcelJs = await import('exceljs');
  return new ExcelJs.Workbook();
}

function addReportHeader(sheet: Worksheet, meta: ExcelMeta, colCount: number): void {
  const titleRow = sheet.addRow([sanitizeExcelText(meta.companyName)]);
  titleRow.font = { bold: true, size: 14 };
  if (colCount > 1) {
    sheet.mergeCells(1, 1, 1, colCount);
  }

  const reportRow = sheet.addRow([sanitizeExcelText(meta.reportTitle)]);
  reportRow.font = { bold: true, size: 12 };
  if (colCount > 1) {
    sheet.mergeCells(2, 1, 2, colCount);
  }

  const periodText = `${meta.labels.period}: ${formatDisplayDate(meta.fromDateIso)} — ${formatDisplayDate(meta.toDateIso)}`;
  const periodRow = sheet.addRow([sanitizeExcelText(periodText)]);
  periodRow.font = { italic: true, size: 10 };
  if (colCount > 1) {
    sheet.mergeCells(3, 1, 3, colCount);
  }

  sheet.addRow([]);
}

function styleHeaderRow(sheet: Worksheet, rowIndex: number): void {
  const row = sheet.getRow(rowIndex);
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    };
  });
}

function paiseToNumber(paise: number): number {
  return Number(fromPaise(paise));
}

export async function buildTrialBalanceWorkbook(
  report: TrialBalanceReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Trial Balance');
  addReportHeader(sheet, meta, 5);

  const headerRow = sheet.addRow([
    meta.labels.particulars,
    meta.labels.opening,
    meta.labels.debit,
    meta.labels.credit,
    meta.labels.closing,
  ]);
  styleHeaderRow(sheet, headerRow.number);

  const appendNode = (node: GroupAmountSummary, depth: number) => {
    if (
      node.openingSignedPaise === 0 &&
      node.periodDrPaise === 0 &&
      node.periodCrPaise === 0 &&
      node.closingSignedPaise === 0 &&
      node.ledgers.length === 0 &&
      node.children.length === 0
    ) {
      return;
    }

    const indent = '  '.repeat(depth);
    const openSide = node.openingSignedPaise >= 0 ? 'Dr' : 'Cr';
    const closeSide = node.closingSignedPaise >= 0 ? 'Dr' : 'Cr';
    const row = sheet.addRow([
      sanitizeExcelText(`${indent}${node.group.name}`),
      formatINR(Math.abs(node.openingSignedPaise), { showSymbol: false, side: openSide }),
      paiseToNumber(node.periodDrPaise),
      paiseToNumber(node.periodCrPaise),
      formatINR(Math.abs(node.closingSignedPaise), { showSymbol: false, side: closeSide }),
    ]);
    row.font = { bold: depth === 0 };

    for (const child of node.children) {
      appendNode(child, depth + 1);
    }
    for (const l of node.ledgers) {
      const lIndent = '  '.repeat(depth + 1);
      sheet.addRow([
        sanitizeExcelText(`${lIndent}${l.ledger.name}`),
        formatINR(l.opening.amountPaise, { showSymbol: false, side: l.opening.side }),
        paiseToNumber(l.periodDrPaise),
        paiseToNumber(l.periodCrPaise),
        formatINR(l.closing.amountPaise, { showSymbol: false, side: l.closing.side }),
      ]);
    }
  };

  for (const root of report.rows) {
    appendNode(root, 0);
  }

  const totalRow = sheet.addRow([
    meta.labels.total,
    `${formatINR(report.totalOpeningDrPaise, { showSymbol: false })} Dr / ${formatINR(report.totalOpeningCrPaise, { showSymbol: false })} Cr`,
    paiseToNumber(report.totalPeriodDrPaise),
    paiseToNumber(report.totalPeriodCrPaise),
    `${formatINR(report.totalClosingDrPaise, { showSymbol: false })} Dr / ${formatINR(report.totalClosingCrPaise, { showSymbol: false })} Cr`,
  ]);
  totalRow.font = { bold: true };
  sheet.columns = [{ width: 38 }, { width: 22 }, { width: 16 }, { width: 16 }, { width: 24 }];
  return wb;
}

export async function buildProfitLossWorkbook(
  report: ProfitAndLossReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Profit and Loss');
  addReportHeader(sheet, meta, 4);

  const header = sheet.addRow([
    meta.labels.particulars,
    meta.labels.amount,
    meta.labels.particulars,
    meta.labels.amount,
  ]);
  styleHeaderRow(sheet, header.number);

  const drRows: { label: string; amt: number }[] = [];
  const crRows: { label: string; amt: number }[] = [];

  if (report.stockIncludedInTrading) {
    drRows.push({ label: 'Opening Stock', amt: paiseToNumber(report.openingStockPaise) });
    crRows.push({ label: 'Closing Stock', amt: paiseToNumber(report.closingStockPaise) });
  }
  for (const l of report.tradingDebitLines) {
    drRows.push({ label: l.label, amt: paiseToNumber(l.amountPaise) });
  }
  for (const l of report.tradingCreditLines) {
    crRows.push({ label: l.label, amt: paiseToNumber(l.amountPaise) });
  }

  if (report.grossProfitPaise >= 0) {
    drRows.push({ label: meta.labels.grossProfit, amt: paiseToNumber(report.grossProfitPaise) });
  } else {
    crRows.push({ label: meta.labels.grossLoss, amt: paiseToNumber(-report.grossProfitPaise) });
  }

  const maxTrading = Math.max(drRows.length, crRows.length);
  for (let i = 0; i < maxTrading; i++) {
    const d = drRows[i];
    const c = crRows[i];
    sheet.addRow([
      d ? sanitizeExcelText(d.label) : '',
      d ? d.amt : '',
      c ? sanitizeExcelText(c.label) : '',
      c ? c.amt : '',
    ]);
  }

  const indDr: { label: string; amt: number }[] = [];
  const indCr: { label: string; amt: number }[] = [];
  if (report.grossProfitPaise >= 0) {
    indCr.push({ label: meta.labels.grossProfit, amt: paiseToNumber(report.grossProfitPaise) });
  } else {
    indDr.push({ label: meta.labels.grossLoss, amt: paiseToNumber(-report.grossProfitPaise) });
  }
  for (const l of report.indirectDebitLines) {
    indDr.push({ label: l.label, amt: paiseToNumber(l.amountPaise) });
  }
  for (const l of report.indirectCreditLines) {
    indCr.push({ label: l.label, amt: paiseToNumber(l.amountPaise) });
  }
  if (report.netProfitPaise >= 0) {
    indDr.push({ label: meta.labels.netProfit, amt: paiseToNumber(report.netProfitPaise) });
  } else {
    indCr.push({ label: meta.labels.netLoss, amt: paiseToNumber(-report.netProfitPaise) });
  }

  sheet.addRow([]);
  const maxInd = Math.max(indDr.length, indCr.length);
  for (let i = 0; i < maxInd; i++) {
    const d = indDr[i];
    const c = indCr[i];
    const row = sheet.addRow([
      d ? sanitizeExcelText(d.label) : '',
      d ? d.amt : '',
      c ? sanitizeExcelText(c.label) : '',
      c ? c.amt : '',
    ]);
    if (i === maxInd - 1) row.font = { bold: true };
  }

  sheet.columns = [{ width: 32 }, { width: 16 }, { width: 32 }, { width: 16 }];
  return wb;
}

export async function buildBalanceSheetWorkbook(
  report: BalanceSheetReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Balance Sheet');
  addReportHeader(sheet, meta, 4);

  const header = sheet.addRow([
    meta.labels.liabilities,
    meta.labels.amount,
    meta.labels.assets,
    meta.labels.amount,
  ]);
  styleHeaderRow(sheet, header.number);

  const maxRows = Math.max(report.liabilities.length, report.assets.length);
  for (let i = 0; i < maxRows; i++) {
    const l = report.liabilities[i];
    const a = report.assets[i];
    sheet.addRow([
      l ? sanitizeExcelText(l.label) : '',
      l ? paiseToNumber(l.amountPaise) : '',
      a ? sanitizeExcelText(a.label) : '',
      a ? paiseToNumber(a.amountPaise) : '',
    ]);
  }

  const totalRow = sheet.addRow([
    meta.labels.total,
    paiseToNumber(report.totalLiabilitiesPaise),
    meta.labels.total,
    paiseToNumber(report.totalAssetsPaise),
  ]);
  totalRow.font = { bold: true };
  sheet.columns = [{ width: 34 }, { width: 16 }, { width: 34 }, { width: 16 }];
  return wb;
}

export async function buildGroupSummaryWorkbook(
  report: GroupSummaryReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Group Summary');
  addReportHeader(sheet, meta, 5);

  const header = sheet.addRow([
    meta.labels.particulars,
    meta.labels.opening,
    meta.labels.debit,
    meta.labels.credit,
    meta.labels.closing,
  ]);
  styleHeaderRow(sheet, header.number);

  for (const sg of report.subGroups) {
    const oSide = sg.openingSignedPaise >= 0 ? 'Dr' : 'Cr';
    const cSide = sg.closingSignedPaise >= 0 ? 'Dr' : 'Cr';
    const row = sheet.addRow([
      sanitizeExcelText(sg.group.name),
      formatINR(Math.abs(sg.openingSignedPaise), { showSymbol: false, side: oSide }),
      paiseToNumber(sg.periodDrPaise),
      paiseToNumber(sg.periodCrPaise),
      formatINR(Math.abs(sg.closingSignedPaise), { showSymbol: false, side: cSide }),
    ]);
    row.font = { bold: true };
  }

  for (const l of report.ledgers) {
    sheet.addRow([
      sanitizeExcelText(l.ledger.name),
      formatINR(l.opening.amountPaise, { showSymbol: false, side: l.opening.side }),
      paiseToNumber(l.periodDrPaise),
      paiseToNumber(l.periodCrPaise),
      formatINR(l.closing.amountPaise, { showSymbol: false, side: l.closing.side }),
    ]);
  }

  const totalRow = sheet.addRow([
    meta.labels.total,
    formatINR(report.opening.amountPaise, { showSymbol: false, side: report.opening.side }),
    paiseToNumber(report.periodDrPaise),
    paiseToNumber(report.periodCrPaise),
    formatINR(report.closing.amountPaise, { showSymbol: false, side: report.closing.side }),
  ]);
  totalRow.font = { bold: true };
  sheet.columns = [{ width: 34 }, { width: 20 }, { width: 16 }, { width: 16 }, { width: 20 }];
  return wb;
}

export async function buildCashBankBookWorkbook(
  report: CashBankBookReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet(report.kind === 'cash' ? 'Cash Book' : 'Bank Book');
  addReportHeader(sheet, meta, 7);

  if (report.selectedStatement) {
    const header = sheet.addRow([
      meta.labels.date,
      meta.labels.particulars,
      meta.labels.voucherType,
      meta.labels.voucherNo,
      meta.labels.debit,
      meta.labels.credit,
      meta.labels.runningBalance,
    ]);
    styleHeaderRow(sheet, header.number);

    sheet.addRow([
      '',
      sanitizeExcelText(`${report.selectedStatement.ledger.name} — ${meta.labels.opening}`),
      '',
      '',
      '',
      '',
      formatINR(report.selectedStatement.opening.amountPaise, {
        showSymbol: false,
        side: report.selectedStatement.opening.side,
      }),
    ]);

    for (const row of report.selectedStatement.rows) {
      sheet.addRow([
        formatDisplayDate(row.voucher.dateIso),
        sanitizeExcelText(row.particulars),
        sanitizeExcelText(row.voucherTypeName),
        sanitizeExcelText(row.voucher.voucherNumber),
        row.drPaise > 0 ? paiseToNumber(row.drPaise) : '',
        row.crPaise > 0 ? paiseToNumber(row.crPaise) : '',
        formatINR(row.runningBalance.amountPaise, {
          showSymbol: false,
          side: row.runningBalance.side,
        }),
      ]);
    }

    const closingRow = sheet.addRow([
      '',
      meta.labels.closing,
      '',
      '',
      paiseToNumber(report.selectedStatement.periodDrPaise),
      paiseToNumber(report.selectedStatement.periodCrPaise),
      formatINR(report.selectedStatement.closing.amountPaise, {
        showSymbol: false,
        side: report.selectedStatement.closing.side,
      }),
    ]);
    closingRow.font = { bold: true };
  }

  sheet.columns = [
    { width: 14 },
    { width: 32 },
    { width: 14 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
    { width: 20 },
  ];
  return wb;
}

export async function buildReceivablesPayablesWorkbook(
  report: ReceivablesPayablesReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet(report.kind === 'receivables' ? 'Receivables' : 'Payables');
  const colCount = 3 + report.buckets.length;
  addReportHeader(sheet, meta, colCount);

  const headerRow = sheet.addRow([
    meta.labels.particulars,
    ...report.buckets.map((b) => `${b.label} d`),
    'Overdue',
    meta.labels.closing,
  ]);
  styleHeaderRow(sheet, headerRow.number);

  for (const party of report.parties) {
    sheet.addRow([
      sanitizeExcelText(party.ledger.name),
      ...party.bucketSignedPaise.map((val) => paiseToNumber(val)),
      party.overduePaise > 0
        ? formatINR(party.overduePaise, { showSymbol: false, side: party.overdueSide })
        : '0.00',
      formatINR(party.netOutstanding.amountPaise, {
        showSymbol: false,
        side: party.netOutstanding.side,
      }),
    ]);
  }

  const totalRow = sheet.addRow([
    meta.labels.total,
    ...report.bucketTotalsSignedPaise.map((val) => paiseToNumber(val)),
    '',
    formatINR(report.grandTotal.amountPaise, {
      showSymbol: false,
      side: report.grandTotal.side,
    }),
  ]);
  totalRow.font = { bold: true };

  sheet.columns = [
    { width: 30 },
    ...report.buckets.map(() => ({ width: 15 })),
    { width: 16 },
    { width: 20 },
  ];
  return wb;
}

const TEMPLATE_SPECS: Readonly<
  Record<
    ImportBatchKind,
    {
      readonly sheetName: string;
      readonly headers: readonly string[];
      readonly rows: readonly (readonly (string | number)[])[];
    }
  >
> = {
  ledgers: {
    sheetName: 'Ledgers',
    headers: [
      'Ledger Name',
      'Under Group',
      'Opening Balance',
      'Dr/Cr',
      'Alias',
      'Bill-wise (Yes/No)',
    ],
    rows: [
      ['Office Electricity', 'Indirect Expenses', 0, 'Dr', 'Bijli Khata', 'No'],
      ['HDFC Current A/c', 'Bank Accounts', 25000, 'Dr', 'HDFC Main', 'No'],
    ],
  },
  parties: {
    sheetName: 'Parties',
    headers: [
      'Party Name',
      'Under Group',
      'Opening Balance',
      'Dr/Cr',
      'GSTIN',
      'PAN',
      'State',
      'Address',
      'Phone',
      'Email',
      'Credit Period (Days)',
      'Credit Limit',
    ],
    rows: [
      [
        'Sharma General Store',
        'Sundry Debtors',
        12500,
        'Dr',
        '27ABCDE1234F1Z0',
        'ABCDE1234F',
        'Maharashtra',
        'MG Road, Pune',
        '9876543210',
        'sharma@example.com',
        15,
        100000,
      ],
      [
        'Verma Wholesale Co',
        'Sundry Creditors',
        8500,
        'Cr',
        '',
        '',
        'Delhi',
        'Sadar Bazar, Delhi',
        '9811122233',
        '',
        30,
        200000,
      ],
    ],
  },
  vouchers: {
    sheetName: 'Vouchers',
    headers: [
      'Date',
      'Voucher Type',
      'Voucher No',
      'Ledger',
      'Debit',
      'Credit',
      'Narration',
      'Reference No',
    ],
    rows: [
      [
        '01-04-2026',
        'Payment',
        'PMT-IMP-01',
        'Office Electricity',
        1500,
        0,
        'Electricity bill paid',
        'UTR-1001',
      ],
      ['01-04-2026', 'Payment', 'PMT-IMP-01', 'Cash', 0, 1500, 'Electricity bill paid', 'UTR-1001'],
    ],
  },
  bank_statement: {
    sheetName: 'Bank Statement',
    headers: ['Date', 'Amount', 'Dr/Cr', 'Reference No', 'Description'],
    rows: [
      ['02-04-2026', 5000, 'Dr', 'NEFT-991', 'Customer payment received'],
      ['03-04-2026', 1500, 'Cr', 'CHQ-101', 'Rent cheque cleared'],
    ],
  },
  stock_items: {
    sheetName: 'Stock Items',
    headers: [
      'Item Name',
      'Stock Group',
      'Unit',
      'Opening Qty',
      'Opening Rate',
      'HSN',
      'GST Rate %',
      'Reorder Level',
      'Valuation Method',
    ],
    rows: [
      ['Basmati Rice 25Kg', '', 'Pcs', 20, 1200, '1006', 5, 5, 'Weighted Average'],
      ['Cooking Oil 1L', '', 'Pcs', 50, 140, '1512', 12, 10, 'FIFO'],
    ],
  },
};

export async function buildImportTemplateWorkbook(kind: ImportBatchKind): Promise<Workbook> {
  const spec = TEMPLATE_SPECS[kind];
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet(spec.sheetName);

  const headerRow = sheet.addRow([...spec.headers]);
  styleHeaderRow(sheet, headerRow.number);
  for (const row of spec.rows) {
    sheet.addRow(row.map((cell) => (typeof cell === 'string' ? sanitizeExcelText(cell) : cell)));
  }

  sheet.columns = spec.headers.map((h) => ({ width: Math.max(16, h.length + 4) }));
  return wb;
}

export async function buildImportErrorReportWorkbook(
  errors: readonly ImportRowError[],
  companyName: string,
  fileName: string
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Import Errors');

  sheet.addRow([sanitizeExcelText(`${companyName} — Import Error Report (${fileName})`)]).font = {
    bold: true,
    size: 13,
  };
  sheet.addRow([]);

  const headerRow = sheet.addRow(['Row #', 'Item / Key', 'Error Code', 'Reason', 'Raw Values']);
  styleHeaderRow(sheet, headerRow.number);

  for (const err of errors) {
    sheet.addRow([
      err.rowNumber,
      sanitizeExcelText(err.keyLabel),
      sanitizeExcelText(err.code),
      sanitizeExcelText(err.detail),
      sanitizeExcelText(err.rawValues.join(' | ')),
    ]);
  }

  sheet.columns = [{ width: 10 }, { width: 24 }, { width: 22 }, { width: 42 }, { width: 54 }];
  return wb;
}

export async function buildLedgersWorkbook(
  ledgers: readonly LedgerRecord[],
  groups: readonly GroupRecord[],
  balancesById: ReadonlyMap<string, LedgerBalanceBreakdown>,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Ledgers');
  addReportHeader(sheet, meta, 7);

  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const headerRow = sheet.addRow([
    meta.labels.particulars,
    'Alias',
    'Group',
    meta.labels.opening,
    meta.labels.closing,
    'GSTIN',
    'State / Phone',
  ]);
  styleHeaderRow(sheet, headerRow.number);

  for (const ledger of ledgers.filter((l) => !l.isDeleted)) {
    const grp = groupsById.get(ledger.groupId);
    const bal = balancesById.get(ledger.id);
    const closingText = bal
      ? formatINR(bal.closing.amountPaise, { showSymbol: false, side: bal.closing.side })
      : formatINR(ledger.openingBalancePaise, {
          showSymbol: false,
          side: ledger.openingBalanceSide,
        });
    sheet.addRow([
      sanitizeExcelText(ledger.name),
      sanitizeExcelText(ledger.alias ?? ''),
      sanitizeExcelText(grp?.name ?? ''),
      formatINR(ledger.openingBalancePaise, {
        showSymbol: false,
        side: ledger.openingBalanceSide,
      }),
      closingText,
      sanitizeExcelText(ledger.party?.gstin ?? ''),
      sanitizeExcelText([ledger.party?.state, ledger.party?.phone].filter(Boolean).join(' / ')),
    ]);
  }

  sheet.columns = [
    { width: 28 },
    { width: 18 },
    { width: 22 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 22 },
  ];
  return wb;
}

export async function buildVouchersRegisterWorkbook(
  bundles: readonly VoucherWithDetails[],
  ledgersById: ReadonlyMap<string, LedgerRecord>,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Vouchers');
  addReportHeader(sheet, meta, 8);

  const headerRow = sheet.addRow([
    meta.labels.date,
    meta.labels.voucherType,
    meta.labels.voucherNo,
    meta.labels.particulars,
    meta.labels.debit,
    meta.labels.credit,
    'Narration',
    'Reference No',
  ]);
  styleHeaderRow(sheet, headerRow.number);

  for (const bundle of bundles) {
    if (bundle.voucher.status === 'cancelled' || bundle.voucher.isDeleted) continue;
    for (const entry of bundle.entries) {
      const ledgerName = ledgersById.get(entry.ledgerId)?.name ?? entry.ledgerId;
      sheet.addRow([
        formatDisplayDate(bundle.voucher.dateIso),
        sanitizeExcelText(bundle.voucherType.name),
        sanitizeExcelText(bundle.voucher.voucherNumber),
        sanitizeExcelText(ledgerName),
        entry.side === 'Dr' ? paiseToNumber(entry.amountPaise) : 0,
        entry.side === 'Cr' ? paiseToNumber(entry.amountPaise) : 0,
        sanitizeExcelText(bundle.voucher.narration),
        sanitizeExcelText(bundle.voucher.referenceNo ?? ''),
      ]);
    }
  }

  sheet.columns = [
    { width: 14 },
    { width: 16 },
    { width: 18 },
    { width: 28 },
    { width: 14 },
    { width: 14 },
    { width: 32 },
    { width: 18 },
  ];
  return wb;
}

export async function buildStockSummaryWorkbook(
  report: StockSummaryReport,
  units: readonly UnitRecord[],
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('Stock Summary');
  addReportHeader(sheet, meta, 9);
  const unitsById = new Map(units.map((u) => [u.id, u]));

  const headerRow = sheet.addRow([
    'Item Name',
    'Unit',
    'Opening Qty',
    'Opening Value',
    'Inward Qty',
    'Outward Qty',
    'Closing Qty',
    'Closing Rate',
    'Closing Value',
  ]);
  styleHeaderRow(sheet, headerRow.number);

  for (const s of report.items) {
    const unit = unitsById.get(s.item.unitId);
    const dec = unit?.decimalPlaces ?? 2;
    sheet.addRow([
      sanitizeExcelText(s.item.name),
      sanitizeExcelText(unit?.symbol ?? ''),
      fromQtyMilli(s.openingQtyMilli, dec),
      paiseToNumber(s.openingValuePaise),
      fromQtyMilli(s.inwardQtyMilli, dec),
      fromQtyMilli(s.outwardQtyMilli, dec),
      fromQtyMilli(s.closingQtyMilli, dec),
      paiseToNumber(s.closingRatePaise),
      paiseToNumber(s.closingValuePaise),
    ]);
  }

  const totalRow = sheet.addRow([
    meta.labels.total,
    '',
    '',
    paiseToNumber(report.totalOpeningValuePaise),
    '',
    '',
    '',
    '',
    paiseToNumber(report.totalClosingValuePaise),
  ]);
  totalRow.font = { bold: true };
  sheet.columns = [
    { width: 28 },
    { width: 10 },
    { width: 14 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
  ];
  return wb;
}

export async function downloadWorkbook(workbook: Workbook, filename: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number): string {
  const str = typeof value === 'number' ? String(value) : sanitizeExcelText(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[],
  filename: string
): void {
  const csvLines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(',')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function buildGstSummaryWorkbook(
  report: GstSummaryReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('GST Summary');
  addReportHeader(sheet, meta, 6);

  const headerRow = sheet.addRow(['Particulars', 'CGST', 'SGST', 'IGST', 'Cess', 'Total']);
  styleHeaderRow(sheet, headerRow.number);

  const pushHeadRow = (label: string, h: GstSummaryReport['outputTax'], bold = false) => {
    const r = sheet.addRow([
      sanitizeExcelText(label),
      paiseToNumber(h.cgstPaise),
      paiseToNumber(h.sgstPaise),
      paiseToNumber(h.igstPaise),
      paiseToNumber(h.cessPaise),
      paiseToNumber(h.totalPaise),
    ]);
    if (bold) r.font = { bold: true };
  };

  pushHeadRow('Output Tax Liability', report.outputTax);
  pushHeadRow('Reverse Charge (RCM) Liability', report.rcmTaxLiability);
  pushHeadRow('Less: Eligible Input Tax Credit (ITC)', report.inputItc);
  pushHeadRow('Net GST Payable / (Credit)', report.netPayable, true);

  sheet.addRow([]);
  const recRow = sheet.addRow([
    sanitizeExcelText('Books Duties & Taxes Net Ledger Balance (Cr +ve / Dr -ve)'),
    paiseToNumber(report.ledgerReconciliation.cgstNetLedgerPaise),
    paiseToNumber(report.ledgerReconciliation.sgstNetLedgerPaise),
    paiseToNumber(report.ledgerReconciliation.igstNetLedgerPaise),
    paiseToNumber(report.ledgerReconciliation.cessNetLedgerPaise),
    paiseToNumber(report.ledgerReconciliation.totalNetLedgerPaise),
  ]);
  recRow.font = { italic: true };

  sheet.columns = [
    { width: 34 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
  ];
  return wb;
}

export async function buildGstr1Workbook(
  report: Gstr1SummaryReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();

  const b2bSheet = wb.addWorksheet('B2B Invoices');
  addReportHeader(b2bSheet, meta, 11);
  const b2bHdr = b2bSheet.addRow([
    'Party GSTIN',
    'Party Name',
    'Invoice No',
    'Invoice Date',
    'Place of Supply',
    'RCM',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Cess',
  ]);
  styleHeaderRow(b2bSheet, b2bHdr.number);
  for (const r of report.b2b) {
    b2bSheet.addRow([
      sanitizeExcelText(r.partyGstin),
      sanitizeExcelText(r.partyName),
      sanitizeExcelText(r.voucherNumber),
      formatDisplayDate(r.dateIso),
      sanitizeExcelText(r.placeOfSupply),
      r.isReverseCharge ? 'Y' : 'N',
      paiseToNumber(r.taxablePaise),
      paiseToNumber(r.cgstPaise),
      paiseToNumber(r.sgstPaise),
      paiseToNumber(r.igstPaise),
      paiseToNumber(r.cessPaise),
    ]);
  }
  b2bSheet.columns = Array.from({ length: 11 }, (_, idx) => ({
    width: idx === 1 ? 26 : 16,
  }));

  const b2cSheet = wb.addWorksheet('B2C Summary');
  addReportHeader(b2cSheet, meta, 8);
  const b2cHdr = b2cSheet.addRow([
    'Bucket',
    'Place of Supply',
    'Rate (%)',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Cess',
  ]);
  styleHeaderRow(b2cSheet, b2cHdr.number);
  for (const r of report.b2c) {
    b2cSheet.addRow([
      r.bucket,
      sanitizeExcelText(r.placeOfSupply),
      r.gstRateBps / 100,
      paiseToNumber(r.taxablePaise),
      paiseToNumber(r.cgstPaise),
      paiseToNumber(r.sgstPaise),
      paiseToNumber(r.igstPaise),
      paiseToNumber(r.cessPaise),
    ]);
  }
  b2cSheet.columns = Array.from({ length: 8 }, () => ({ width: 16 }));

  const cdnrSheet = wb.addWorksheet('CDNR Credit-Debit Notes');
  addReportHeader(cdnrSheet, meta, 10);
  const cdnrHdr = cdnrSheet.addRow([
    'Party GSTIN',
    'Party Name',
    'Note No',
    'Date',
    'Place of Supply',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Cess',
  ]);
  styleHeaderRow(cdnrSheet, cdnrHdr.number);
  for (const r of report.cdnr) {
    cdnrSheet.addRow([
      sanitizeExcelText(r.partyGstin),
      sanitizeExcelText(r.partyName),
      sanitizeExcelText(r.voucherNumber),
      formatDisplayDate(r.dateIso),
      sanitizeExcelText(r.placeOfSupply),
      paiseToNumber(r.taxablePaise),
      paiseToNumber(r.cgstPaise),
      paiseToNumber(r.sgstPaise),
      paiseToNumber(r.igstPaise),
      paiseToNumber(r.cessPaise),
    ]);
  }
  cdnrSheet.columns = Array.from({ length: 10 }, () => ({ width: 16 }));

  const hsnSheet = wb.addWorksheet('HSN Summary');
  addReportHeader(hsnSheet, meta, 7);
  const hsnHdr = hsnSheet.addRow([
    'HSN/SAC',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Cess',
    'Total Tax',
  ]);
  styleHeaderRow(hsnSheet, hsnHdr.number);
  for (const r of report.hsnSummary) {
    hsnSheet.addRow([
      sanitizeExcelText(r.hsnCode),
      paiseToNumber(r.taxablePaise),
      paiseToNumber(r.cgstPaise),
      paiseToNumber(r.sgstPaise),
      paiseToNumber(r.igstPaise),
      paiseToNumber(r.cessPaise),
      paiseToNumber(r.totalTaxPaise),
    ]);
  }
  hsnSheet.columns = Array.from({ length: 7 }, () => ({ width: 16 }));

  return wb;
}

export async function buildGstr3bWorkbook(
  report: Gstr3bSummaryReport,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();
  const sheet = wb.addWorksheet('GSTR-3B Summary');
  addReportHeader(sheet, meta, 6);

  const hdr = sheet.addRow(['Nature of Supplies', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess']);
  styleHeaderRow(sheet, hdr.number);

  sheet.addRow([
    '3.1(a) Outward taxable supplies (other than zero/nil/exempt)',
    paiseToNumber(report.outwardTaxable31a.taxablePaise),
    paiseToNumber(report.outwardTaxable31a.igstPaise),
    paiseToNumber(report.outwardTaxable31a.cgstPaise),
    paiseToNumber(report.outwardTaxable31a.sgstPaise),
    paiseToNumber(report.outwardTaxable31a.cessPaise),
  ]);
  sheet.addRow([
    '3.1(c) Other outward supplies (Nil / Exempt / Composition)',
    paiseToNumber(report.outwardExemptNilComp31c.taxablePaise),
    0,
    0,
    0,
    0,
  ]);
  sheet.addRow([
    '3.1(d) Inward supplies liable to Reverse Charge (RCM)',
    paiseToNumber(report.inwardRcm31d.taxablePaise),
    paiseToNumber(report.inwardRcm31d.igstPaise),
    paiseToNumber(report.inwardRcm31d.cgstPaise),
    paiseToNumber(report.inwardRcm31d.sgstPaise),
    paiseToNumber(report.inwardRcm31d.cessPaise),
  ]);
  sheet.addRow([
    '4(A) Eligible ITC',
    0,
    paiseToNumber(report.eligibleItc4a.igstPaise),
    paiseToNumber(report.eligibleItc4a.cgstPaise),
    paiseToNumber(report.eligibleItc4a.sgstPaise),
    paiseToNumber(report.eligibleItc4a.cessPaise),
  ]);
  const netRow = sheet.addRow([
    '6.1 Net Tax Payable (3.1a + 3.1d - 4A)',
    '',
    paiseToNumber(report.netTaxPayable.igstPaise),
    paiseToNumber(report.netTaxPayable.cgstPaise),
    paiseToNumber(report.netTaxPayable.sgstPaise),
    paiseToNumber(report.netTaxPayable.cessPaise),
  ]);
  netRow.font = { bold: true };

  sheet.columns = [
    { width: 44 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
  ];
  return wb;
}

export async function buildTdsWorkbook(
  report: TdsReportsSummary,
  meta: ExcelMeta
): Promise<Workbook> {
  const wb = await createWorkbook();

  const secSheet = wb.addWorksheet('TDS Section Summary');
  addReportHeader(secSheet, meta, 5);
  const secHdr = secSheet.addRow([
    'Section',
    'Nature of Payment',
    'Deductions',
    'Gross Paid/Credited',
    'TDS Deducted',
  ]);
  styleHeaderRow(secSheet, secHdr.number);
  for (const s of report.sectionSummary) {
    secSheet.addRow([
      sanitizeExcelText(s.section),
      sanitizeExcelText(s.natureName),
      s.deductionCount,
      paiseToNumber(s.grossAmountPaise),
      paiseToNumber(s.tdsAmountPaise),
    ]);
  }
  const secTot = secSheet.addRow([
    meta.labels.total,
    '',
    '',
    paiseToNumber(report.totalGrossPaise),
    paiseToNumber(report.totalTdsDeductedPaise),
  ]);
  secTot.font = { bold: true };
  secSheet.columns = [{ width: 14 }, { width: 32 }, { width: 12 }, { width: 18 }, { width: 16 }];

  const partySheet = wb.addWorksheet('TDS Party Wise');
  addReportHeader(partySheet, meta, 5);
  const pHdr = partySheet.addRow(['Party Name', 'PAN', 'Section', 'Gross Amount', 'TDS Deducted']);
  styleHeaderRow(partySheet, pHdr.number);
  for (const p of report.partySummary) {
    partySheet.addRow([
      sanitizeExcelText(p.partyName),
      sanitizeExcelText(p.pan || (p.withoutPan ? 'MISSING' : '')),
      sanitizeExcelText(p.section),
      paiseToNumber(p.grossAmountPaise),
      paiseToNumber(p.tdsAmountPaise),
    ]);
  }
  partySheet.columns = [{ width: 28 }, { width: 14 }, { width: 12 }, { width: 18 }, { width: 16 }];

  return wb;
}
