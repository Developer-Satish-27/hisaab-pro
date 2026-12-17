import { isValidIsoDate, type IsoDate } from '../core/dates';
import { addPaise, subPaise, toPaise, type Paise } from '../core/money';

export type BankColumnField =
  'date' | 'narration' | 'debit' | 'credit' | 'amount' | 'type' | 'balance';

export interface BankColumnMapping {
  readonly headerRowIndex: number;
  readonly dateCol: number;
  readonly narrationCol: number;
  readonly debitCol: number;
  readonly creditCol: number;
  readonly amountCol: number;
  readonly typeCol: number;
  readonly balanceCol: number;
}

export interface BankHeaderDetection {
  readonly headers: readonly string[];
  readonly dataStartRowIndex: number;
  readonly mapping: BankColumnMapping;
  readonly confidence: 'high' | 'partial' | 'manual_needed';
}

export interface ParsedBankTransaction {
  readonly rowNumber: number;
  readonly dateIso: IsoDate;
  readonly narration: string;
  readonly kind: 'receipt' | 'payment';
  readonly amountPaise: Paise;
  readonly balancePaise?: Paise;
  readonly isDuplicate: boolean;
  readonly duplicateReason?: 'existing_entry' | 'duplicate_in_file';
}

export interface BankBalanceCheck {
  readonly hasBalanceColumn: boolean;
  readonly openingBalancePaise?: Paise;
  readonly totalReceiptsPaise: Paise;
  readonly totalPaymentsPaise: Paise;
  readonly expectedClosingPaise?: Paise;
  readonly statementClosingPaise?: Paise;
  readonly differencePaise?: Paise;
  readonly matched: boolean;
}

export interface ParsedBankStatementResult {
  readonly transactions: readonly ParsedBankTransaction[];
  readonly skippedRowsCount: number;
  readonly balanceCheck: BankBalanceCheck;
}

export interface PdfTextFragment {
  readonly str: string;
  readonly x: number;
  readonly y: number;
}

export interface ExistingBankSignature {
  readonly dateIso: IsoDate;
  readonly kind: 'receipt' | 'payment';
  readonly amountPaise: Paise;
}

const MONTH_MAP: Readonly<Record<string, string>> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeYear2(twoDigit: number): number {
  return twoDigit >= 70 ? 1900 + twoDigit : 2000 + twoDigit;
}

function toIsoIfValid(year: number, month: number, day: number): IsoDate | null {
  const candidate = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  return isValidIsoDate(candidate) ? candidate : null;
}

export function cellToCleanString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    return `${String(y)}-${pad2(m)}-${pad2(d)}`;
  }
  if (typeof raw === 'string') return raw.replace(/\u00A0/g, ' ').trim();
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return '';
}

/**
 * Parses common Indian bank statement dates:
 * - Excel serials (e.g. 46000)
 * - YYYY-MM-DD
 * - dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy
 * - dd/mm/yy, dd-mm-yy
 * - dd MMM yyyy, dd-MMM-yyyy, dd MMM yy
 */
export function parseIndianBankDate(raw: unknown): IsoDate | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return toIsoIfValid(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    const utcMs = Math.round((raw - 25569) * 86_400_000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return toIsoIfValid(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
  }

  const text = cellToCleanString(raw);
  if (!text) return null;

  // Strip optional time part e.g. "12/05/2026 14:22:10"
  const datePart = text.split(/\s+\d{1,2}:\d{2}/)[0]?.trim() ?? text;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(datePart);
  if (isoMatch) {
    return toIsoIfValid(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(datePart);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const rawYear = dmyMatch[3] ?? '';
    const year = rawYear.length === 2 ? normalizeYear2(Number(rawYear)) : Number(rawYear);
    return toIsoIfValid(year, month, day);
  }

  const dMonYMatch = /^(\d{1,2})[\s./-]+([A-Za-z]{3,9})[\s./-]+(\d{2,4})$/.exec(datePart);
  if (dMonYMatch) {
    const day = Number(dMonYMatch[1]);
    const monToken = (dMonYMatch[2] ?? '').toLowerCase();
    const monStr = MONTH_MAP[monToken];
    const rawYear = dMonYMatch[3] ?? '';
    const year = rawYear.length === 2 ? normalizeYear2(Number(rawYear)) : Number(rawYear);
    if (monStr) {
      return toIsoIfValid(year, Number(monStr), day);
    }
  }

  // Fallback purely numeric Excel serial encoded as string
  if (/^\d{5}(?:\.\d+)?$/.test(datePart)) {
    const serial = Number(datePart);
    if (serial > 20000 && serial < 90000) {
      return parseIndianBankDate(serial);
    }
  }

  return null;
}

/**
 * Parses Indian formatted amounts like "1,25,000.50", "₹ 500", "Rs. 400.00 Cr", "(250.00)".
 */
export function parseIndianAmount(
  raw: unknown
): { readonly paise: Paise; readonly drCrHint?: 'Dr' | 'Cr' } | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw === 0) return null;
    const paise = Math.round(raw * 100);
    return { paise };
  }

  let text = cellToCleanString(raw);
  if (!text || text === '-' || text === '--' || text.toLowerCase() === 'nil') {
    return null;
  }

  let drCrHint: 'Dr' | 'Cr' | undefined;
  const suffixMatch = /\b(cr|credit|dr|debit)\b\.?$/i.exec(text);
  if (suffixMatch) {
    const token = (suffixMatch[1] ?? '').toLowerCase();
    drCrHint = token.startsWith('c') ? 'Cr' : 'Dr';
    text = text.slice(0, suffixMatch.index).trim();
  }

  let negative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    negative = true;
    text = text.slice(1, -1).trim();
  }

  const stripped = text
    .replace(/^(?:rs\.?|inr|₹)\s*/i, '')
    .replace(/[,\s₹]/g, '')
    .trim();
  if (!stripped || stripped === '-') return null;

  try {
    let paise = toPaise(stripped);
    if (negative && paise > 0) {
      paise = -paise;
    }
    if (paise === 0) return null;
    return { paise, drCrHint };
  } catch {
    return null;
  }
}

function classifyHeaderToken(headerText: string): BankColumnField | null {
  const h = headerText
    .toLowerCase()
    .replace(/[^\p{Script=Devanagari}a-z0-9]+/gu, ' ')
    .trim();
  if (!h) return null;

  if (
    h === 'date' ||
    h.includes('txn date') ||
    h.includes('transaction date') ||
    h.includes('value date') ||
    h.includes('posting date') ||
    h.includes('tran date') ||
    h.includes('तारीख') ||
    h.includes('दिनांक')
  ) {
    return 'date';
  }
  if (
    h.includes('narration') ||
    h.includes('description') ||
    h.includes('particular') ||
    h.includes('remark') ||
    h.includes('detail') ||
    h.includes('विवरण')
  ) {
    return 'narration';
  }
  if (
    h === 'dr' ||
    h.includes('debit') ||
    h.includes('withdrawal') ||
    h.includes('withdraw') ||
    h.includes('paid out') ||
    h.includes('डेबिट') ||
    h.includes('निकाला')
  ) {
    return 'debit';
  }
  if (
    h === 'cr' ||
    h.includes('credit') ||
    h.includes('deposit') ||
    h.includes('paid in') ||
    h.includes('क्रेडिट') ||
    h.includes('जमा')
  ) {
    return 'credit';
  }
  if (h.includes('balance') || h.includes('closing bal') || h.includes('शेष')) {
    return 'balance';
  }
  if (h === 'type' || h.includes('dr cr') || h.includes('cr dr') || h.includes('प्रकार')) {
    return 'type';
  }
  if (h.includes('amount') || h.includes('राशि')) {
    return 'amount';
  }
  return null;
}

/**
 * Scans up to first 25 rows of a sheet/PDF matrix to locate the bank header row
 * and map Date, Narration, Debit, Credit, Amount, Type, and Balance columns.
 */
export function detectBankHeaderAndMapping(
  matrixRows: readonly (readonly unknown[])[]
): BankHeaderDetection {
  let bestRowIdx = 0;
  let bestScore = -1;
  let bestMapping: BankColumnMapping = {
    headerRowIndex: 0,
    dateCol: -1,
    narrationCol: -1,
    debitCol: -1,
    creditCol: -1,
    amountCol: -1,
    typeCol: -1,
    balanceCol: -1,
  };

  const scanLimit = Math.min(matrixRows.length, 25);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrixRows[r];
    if (!row || row.length === 0) continue;

    let dateCol = -1;
    let narrationCol = -1;
    let debitCol = -1;
    let creditCol = -1;
    let amountCol = -1;
    let typeCol = -1;
    let balanceCol = -1;
    let score = 0;

    row.forEach((cell, colIdx) => {
      const txt = cellToCleanString(cell);
      const field = classifyHeaderToken(txt);
      if (field === 'date' && dateCol === -1) {
        dateCol = colIdx;
        score += 2;
      } else if (field === 'narration' && narrationCol === -1) {
        narrationCol = colIdx;
        score += 2;
      } else if (field === 'debit' && debitCol === -1) {
        debitCol = colIdx;
        score += 2;
      } else if (field === 'credit' && creditCol === -1) {
        creditCol = colIdx;
        score += 2;
      } else if (field === 'amount' && amountCol === -1) {
        amountCol = colIdx;
        score += 1;
      } else if (field === 'type' && typeCol === -1) {
        typeCol = colIdx;
        score += 1;
      } else if (field === 'balance' && balanceCol === -1) {
        balanceCol = colIdx;
        score += 1;
      }
    });

    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
      bestMapping = {
        headerRowIndex: r,
        dateCol,
        narrationCol,
        debitCol,
        creditCol,
        amountCol,
        typeCol,
        balanceCol,
      };
    }
  }

  const headerRow = matrixRows[bestRowIdx] ?? [];
  const colCount = Math.max(
    headerRow.length,
    ...matrixRows.slice(bestRowIdx, bestRowIdx + 5).map((r) => r.length)
  );
  const headers = Array.from({ length: colCount }, (_, idx) => {
    const label = cellToCleanString(headerRow[idx]);
    return label || `Column ${String(idx + 1)}`;
  });

  const hasDate = bestMapping.dateCol >= 0;
  const hasMoney =
    (bestMapping.debitCol >= 0 && bestMapping.creditCol >= 0) || bestMapping.amountCol >= 0;

  const confidence: BankHeaderDetection['confidence'] =
    hasDate && hasMoney ? 'high' : hasDate || hasMoney ? 'partial' : 'manual_needed';

  return {
    headers,
    dataStartRowIndex: bestScore >= 2 ? bestRowIdx + 1 : 0,
    mapping: bestMapping,
    confidence,
  };
}

function makeTxnSignature(
  dateIso: IsoDate,
  kind: 'receipt' | 'payment',
  amountPaise: Paise
): string {
  return `${dateIso}|${kind}|${String(amountPaise)}`;
}

export function parseBankStatementRows(
  matrixRows: readonly (readonly unknown[])[],
  mapping: BankColumnMapping,
  dataStartRowIndex: number,
  existingEntries: readonly ExistingBankSignature[] = []
): ParsedBankStatementResult {
  const existingSet = new Set(
    existingEntries.map((e) => makeTxnSignature(e.dateIso, e.kind, e.amountPaise))
  );
  const seenInFile = new Set<string>();
  const transactions: ParsedBankTransaction[] = [];
  let skippedRowsCount = 0;

  for (let r = dataStartRowIndex; r < matrixRows.length; r++) {
    const row = matrixRows[r];
    if (!row || row.every((cell) => cellToCleanString(cell) === '')) {
      continue;
    }

    const dateIso = mapping.dateCol >= 0 ? parseIndianBankDate(row[mapping.dateCol]) : null;
    if (!dateIso) {
      skippedRowsCount += 1;
      continue;
    }

    const narration =
      (mapping.narrationCol >= 0 ? cellToCleanString(row[mapping.narrationCol]) : '') ||
      'Bank transaction';

    let kind: 'receipt' | 'payment' | null = null;
    let amountPaise = 0;

    const debitParsed = mapping.debitCol >= 0 ? parseIndianAmount(row[mapping.debitCol]) : null;
    const creditParsed = mapping.creditCol >= 0 ? parseIndianAmount(row[mapping.creditCol]) : null;

    if (
      creditParsed &&
      Math.abs(creditParsed.paise) > 0 &&
      (!debitParsed || debitParsed.paise === 0)
    ) {
      kind = 'receipt';
      amountPaise = Math.abs(creditParsed.paise);
    } else if (debitParsed && Math.abs(debitParsed.paise) > 0) {
      kind = 'payment';
      amountPaise = Math.abs(debitParsed.paise);
    } else if (mapping.amountCol >= 0) {
      const amtParsed = parseIndianAmount(row[mapping.amountCol]);
      if (amtParsed && amtParsed.paise !== 0) {
        const typeStr =
          mapping.typeCol >= 0 ? cellToCleanString(row[mapping.typeCol]).toLowerCase() : '';
        if (
          amtParsed.drCrHint === 'Cr' ||
          typeStr.startsWith('c') ||
          typeStr.includes('dep') ||
          typeStr.includes('जमा')
        ) {
          kind = 'receipt';
        } else if (
          amtParsed.drCrHint === 'Dr' ||
          typeStr.startsWith('d') ||
          typeStr.includes('with') ||
          typeStr.includes('निकाला') ||
          amtParsed.paise < 0
        ) {
          kind = 'payment';
        } else {
          kind = 'receipt';
        }
        amountPaise = Math.abs(amtParsed.paise);
      }
    }

    if (!kind || amountPaise <= 0) {
      skippedRowsCount += 1;
      continue;
    }

    const balParsed = mapping.balanceCol >= 0 ? parseIndianAmount(row[mapping.balanceCol]) : null;
    const balancePaise = balParsed
      ? balParsed.drCrHint === 'Dr'
        ? -Math.abs(balParsed.paise)
        : balParsed.paise
      : undefined;

    const sig = makeTxnSignature(dateIso, kind, amountPaise);
    const matchesExisting = existingSet.has(sig);
    const matchesInFile = seenInFile.has(sig);
    seenInFile.add(sig);

    transactions.push({
      rowNumber: r + 1,
      dateIso,
      narration,
      kind,
      amountPaise,
      balancePaise,
      isDuplicate: matchesExisting || matchesInFile,
      duplicateReason: matchesExisting
        ? 'existing_entry'
        : matchesInFile
          ? 'duplicate_in_file'
          : undefined,
    });
  }

  let totalReceiptsPaise = 0;
  let totalPaymentsPaise = 0;
  for (const txn of transactions) {
    if (txn.kind === 'receipt') {
      totalReceiptsPaise = addPaise(totalReceiptsPaise, txn.amountPaise);
    } else {
      totalPaymentsPaise = addPaise(totalPaymentsPaise, txn.amountPaise);
    }
  }

  const withBal = transactions.filter((t) => t.balancePaise !== undefined);
  let balanceCheck: BankBalanceCheck = {
    hasBalanceColumn: false,
    totalReceiptsPaise,
    totalPaymentsPaise,
    matched: true,
  };

  if (withBal.length >= 1) {
    const first = withBal[0];
    const last = withBal[withBal.length - 1];
    if (first && last && first.balancePaise !== undefined && last.balancePaise !== undefined) {
      // Infer opening before first transaction (works for chronological ascending statements)
      const firstIsChronologicalLast =
        transactions.length >= 2 &&
        (transactions[0]?.dateIso ?? '') > (transactions[transactions.length - 1]?.dateIso ?? '');

      if (!firstIsChronologicalLast) {
        const inferredOpening =
          first.kind === 'receipt'
            ? subPaise(first.balancePaise, first.amountPaise)
            : addPaise(first.balancePaise, first.amountPaise);
        const expectedClosing = subPaise(
          addPaise(inferredOpening, totalReceiptsPaise),
          totalPaymentsPaise
        );
        const diff = subPaise(last.balancePaise, expectedClosing);
        balanceCheck = {
          hasBalanceColumn: true,
          openingBalancePaise: inferredOpening,
          totalReceiptsPaise,
          totalPaymentsPaise,
          expectedClosingPaise: expectedClosing,
          statementClosingPaise: last.balancePaise,
          differencePaise: diff,
          matched: diff === 0,
        };
      } else {
        // Descending order statement: last row is oldest, first row is newest closing
        const oldest = last;
        const newest = first;
        if (oldest.balancePaise !== undefined && newest.balancePaise !== undefined) {
          const inferredOpening =
            oldest.kind === 'receipt'
              ? subPaise(oldest.balancePaise, oldest.amountPaise)
              : addPaise(oldest.balancePaise, oldest.amountPaise);
          const expectedClosing = subPaise(
            addPaise(inferredOpening, totalReceiptsPaise),
            totalPaymentsPaise
          );
          const diff = subPaise(newest.balancePaise, expectedClosing);
          balanceCheck = {
            hasBalanceColumn: true,
            openingBalancePaise: inferredOpening,
            totalReceiptsPaise,
            totalPaymentsPaise,
            expectedClosingPaise: expectedClosing,
            statementClosingPaise: newest.balancePaise,
            differencePaise: diff,
            matched: diff === 0,
          };
        }
      }
    }
  }

  return {
    transactions,
    skippedRowsCount,
    balanceCheck,
  };
}

/**
 * Reconstructs tabular matrix rows from PDF text fragments grouped by Y-line and split by column gaps.
 */
export function extractBankMatrixFromPdfPages(
  pages: readonly (readonly PdfTextFragment[])[]
): string[][] {
  const allRows: string[][] = [];

  for (const fragments of pages) {
    if (fragments.length === 0) continue;

    // PDF Y increases bottom-to-top; sort descending Y then ascending X
    const sorted = [...fragments]
      .filter((f) => f.str.trim().length > 0)
      .sort((a, b) => {
        if (Math.abs(a.y - b.y) > 3) return b.y - a.y;
        return a.x - b.x;
      });

    const lines: PdfTextFragment[][] = [];
    for (const frag of sorted) {
      const lastLine = lines[lines.length - 1];
      const anchor = lastLine?.[0];
      if (!lastLine || !anchor || Math.abs(frag.y - anchor.y) > 3) {
        lines.push([frag]);
      } else {
        lastLine.push(frag);
      }
    }

    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      // Merge fragments whose horizontal gap is small (< 12pt) into same cell, larger gap -> new cell
      const cells: string[] = [];
      let currentCell = '';
      let prevEndX: number | null = null;

      for (const frag of line) {
        const piece = frag.str.trim();
        if (!piece) continue;
        if (prevEndX !== null && frag.x - prevEndX > 14) {
          cells.push(currentCell.trim());
          currentCell = piece;
        } else {
          currentCell = currentCell ? `${currentCell} ${piece}` : piece;
        }
        prevEndX = frag.x + Math.max(piece.length * 4.5, 10);
      }
      if (currentCell.trim()) {
        cells.push(currentCell.trim());
      }
      if (cells.length > 0) {
        allRows.push(cells);
      }
    }
  }

  return allRows;
}
