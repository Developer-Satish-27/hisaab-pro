import { formatDisplayDate, type IsoDate } from '../../core/dates';
import { formatINR, fromPaise, type Paise } from '../../core/money';
import { sanitizeExcelText } from '../import-export/excelExport';
import { generateDevanagariPdfBytes, triggerBlobDownload } from './pdfExport';

export interface SimpleBankBookRow {
  readonly dateIso: IsoDate;
  readonly particulars: string;
  readonly narration: string;
  readonly kind: 'receipt' | 'payment';
  readonly amountPaise: Paise;
}

export interface SimpleBankBookExportOptions {
  readonly bankName: string;
  readonly fromDateIso: IsoDate;
  readonly toDateIso: IsoDate;
  readonly rows: readonly SimpleBankBookRow[];
  readonly labels: {
    readonly title: string;
    readonly date: string;
    readonly details: string;
    readonly moneyIn: string;
    readonly moneyOut: string;
    readonly note: string;
    readonly period: string;
  };
}

export async function exportSimpleBankBookExcel(opts: SimpleBankBookExportOptions): Promise<void> {
  const ExcelJs = await import('exceljs');
  const wb = new ExcelJs.Workbook();
  const sheet = wb.addWorksheet('Bank Book');

  sheet.addRow([sanitizeExcelText(`${opts.labels.title} — ${opts.bankName}`)]);
  sheet.addRow([
    sanitizeExcelText(
      `${opts.labels.period}: ${formatDisplayDate(opts.fromDateIso)} — ${formatDisplayDate(opts.toDateIso)}`
    ),
  ]);
  sheet.addRow([]);

  const headerRow = sheet.addRow([
    opts.labels.date,
    opts.labels.details,
    opts.labels.moneyIn,
    opts.labels.moneyOut,
    opts.labels.note,
  ]);
  headerRow.font = { bold: true };

  for (const r of opts.rows) {
    const amt = Number(fromPaise(r.amountPaise));
    sheet.addRow([
      formatDisplayDate(r.dateIso),
      sanitizeExcelText(r.particulars),
      r.kind === 'receipt' ? amt : 0,
      r.kind === 'payment' ? amt : 0,
      sanitizeExcelText(r.narration),
    ]);
  }

  sheet.columns = [{ width: 14 }, { width: 28 }, { width: 16 }, { width: 16 }, { width: 32 }];

  const buffer = await wb.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer);
  triggerBlobDownload(
    bytes,
    `bank-book-${opts.fromDateIso}-to-${opts.toDateIso}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export async function exportSimpleBankBookPdf(opts: SimpleBankBookExportOptions): Promise<void> {
  const tableRows = opts.rows.map((r) => [
    formatDisplayDate(r.dateIso),
    r.particulars,
    r.kind === 'receipt' ? formatINR(r.amountPaise) : '-',
    r.kind === 'payment' ? formatINR(r.amountPaise) : '-',
  ]);

  const bytes = await generateDevanagariPdfBytes({
    title: `${opts.labels.title} — ${opts.bankName}`,
    subtitle: `${opts.labels.period}: ${formatDisplayDate(opts.fromDateIso)} — ${formatDisplayDate(opts.toDateIso)}`,
    sections: [
      {
        tableHeaders: [
          opts.labels.date,
          opts.labels.details,
          opts.labels.moneyIn,
          opts.labels.moneyOut,
        ],
        tableRows,
      },
    ],
  });

  triggerBlobDownload(
    bytes,
    `bank-book-${opts.fromDateIso}-to-${opts.toDateIso}.pdf`,
    'application/pdf'
  );
}
