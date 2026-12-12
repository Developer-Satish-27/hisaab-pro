import { cellToText } from '../../accounting/importEngine';
import { ValidationError } from '../../core/errors';

export const MAX_IMPORT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safety limit

export interface ParsedSheetMatrix {
  readonly name: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

export interface ParsedWorkbookData {
  readonly fileName: string;
  readonly sheetNames: readonly string[];
  readonly sheets: Readonly<Record<string, ParsedSheetMatrix>>;
}

export type SpreadsheetWorkerRequest = {
  readonly type: 'parse';
  readonly buffer: ArrayBuffer;
  readonly fileName: string;
};

export type SpreadsheetWorkerResponse =
  | { readonly type: 'progress'; readonly pct: number; readonly rowsParsed: number }
  | { readonly type: 'result'; readonly parsed: ParsedWorkbookData }
  | { readonly type: 'error'; readonly code: string; readonly message: string };

const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv']);

export function getFileExtension(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  return dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';
}

export function validateImportFileMeta(fileName: string, byteLength: number): void {
  const ext = getFileExtension(fileName);
  if (ext === '.xlsm' || ext === '.xlsb') {
    throw new ValidationError('Macro-enabled Excel files (.xlsm / .xlsb) are rejected for safety', {
      issueCode: 'MACRO_FILE_REJECTED',
    });
  }
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ValidationError(
      `Unsupported file format "${ext || 'unknown'}". Use .xlsx, .xls, or .csv`,
      {
        issueCode: 'UNSUPPORTED_FILE_FORMAT',
      }
    );
  }
  if (byteLength <= 0) {
    throw new ValidationError('Selected file is empty', { issueCode: 'EMPTY_FILE' });
  }
  if (byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new ValidationError('File size exceeds the 15 MB limit', {
      issueCode: 'FILE_TOO_LARGE',
    });
  }
}

/**
 * Parses an uploaded `.xlsx`, `.xls`, or `.csv` ArrayBuffer via SheetJS (`xlsx@0.20.3`),
 * rejecting any macro payload (`vbaraw`) and reporting incremental row progress for large files.
 */
export async function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  onProgress?: (pct: number, rowsParsed: number) => void
): Promise<ParsedWorkbookData> {
  validateImportFileMeta(fileName, buffer.byteLength);
  onProgress?.(10, 0);

  const XLSX = await import('xlsx');
  onProgress?.(25, 0);

  const isCsv = getFileExtension(fileName) === '.csv';
  const workbook = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(new Uint8Array(buffer)).replace(/^\uFEFF/, ''), {
        type: 'string',
        cellDates: false,
        cellFormula: false,
        cellHTML: false,
      })
    : XLSX.read(new Uint8Array(buffer), {
        type: 'array',
        cellDates: false,
        cellFormula: false,
        cellHTML: false,
      });

  if (workbook.vbaraw !== undefined) {
    throw new ValidationError('Macro payload detected inside workbook; macros are not allowed', {
      issueCode: 'MACRO_FILE_REJECTED',
    });
  }

  onProgress?.(55, 0);

  const sheetNames = [...workbook.SheetNames];
  if (sheetNames.length === 0) {
    throw new ValidationError('Workbook has no worksheets', { issueCode: 'EMPTY_WORKBOOK' });
  }

  const sheets: Record<string, ParsedSheetMatrix> = {};
  let totalParsedRows = 0;

  for (let sIdx = 0; sIdx < sheetNames.length; sIdx++) {
    const sheetName = sheetNames[sIdx];
    if (!sheetName) continue;
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: true,
    });

    const firstRow = matrix[0] ?? [];
    const headers = firstRow.map((cell, idx) => {
      const txt = cellToText(cell).trim();
      return txt || `Column ${String(idx + 1)}`;
    });

    const dataRows: unknown[][] = [];
    const rawCount = Math.max(0, matrix.length - 1);
    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (row) {
        dataRows.push(row);
      }
      totalParsedRows += 1;
      if (r % 2500 === 0) {
        const sheetFrac = rawCount > 0 ? r / rawCount : 1;
        const pct = Math.min(98, 55 + Math.round(((sIdx + sheetFrac) / sheetNames.length) * 43));
        onProgress?.(pct, totalParsedRows);
      }
    }

    sheets[sheetName] = {
      name: sheetName,
      headers,
      rows: dataRows,
    };
  }

  onProgress?.(100, totalParsedRows);
  return {
    fileName,
    sheetNames,
    sheets,
  };
}

/**
 * Parses an uploaded spreadsheet inside a dedicated Web Worker so 50k-row / ~10MB files
 * keep the UI responsive with smooth progress updates.
 */
export async function parseSpreadsheetInWorker(
  file: File,
  onProgress?: (pct: number, rowsParsed: number) => void
): Promise<ParsedWorkbookData> {
  validateImportFileMeta(file.name, file.size);
  const buffer = await file.arrayBuffer();

  if (typeof Worker === 'undefined') {
    return parseSpreadsheetBuffer(buffer, file.name, onProgress);
  }

  return new Promise<ParsedWorkbookData>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./importWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      void parseSpreadsheetBuffer(buffer, file.name, onProgress).then(resolve, reject);
      return;
    }

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<SpreadsheetWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.pct, msg.rowsParsed);
        return;
      }
      if (msg.type === 'result') {
        cleanup();
        resolve(msg.parsed);
        return;
      }
      cleanup();
      reject(new ValidationError(msg.message, { issueCode: msg.code }));
    };

    worker.onerror = () => {
      cleanup();
      // Fallback safely to chunked async parse if worker failed to load in offline test shim
      void file
        .arrayBuffer()
        .then((buf) => parseSpreadsheetBuffer(buf, file.name, onProgress))
        .then(resolve, reject);
    };

    const req: SpreadsheetWorkerRequest = {
      type: 'parse',
      buffer,
      fileName: file.name,
    };
    worker.postMessage(req, [buffer]);
  });
}
