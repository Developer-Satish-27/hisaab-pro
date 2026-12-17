import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  extractBankMatrixFromPdfPages,
  type PdfTextFragment,
} from '../../accounting/bankStatementParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfReadOutcome =
  | { readonly status: 'ok'; readonly matrixRows: string[][] }
  | { readonly status: 'password_required' }
  | { readonly status: 'wrong_password' }
  | { readonly status: 'scanned_pdf' }
  | { readonly status: 'error'; readonly message: string };

interface PdfTransformItem {
  readonly str: string;
  readonly transform: readonly number[];
}

function isPdfTextItem(value: unknown): value is PdfTransformItem {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { str?: unknown; transform?: unknown };
  return (
    typeof candidate.str === 'string' &&
    Array.isArray(candidate.transform) &&
    candidate.transform.length >= 6
  );
}

/**
 * Extracts tabular text rows from a text-based PDF 100% locally in the browser using pdf.js.
 * Prompts for password on encrypted PDFs and detects image/scanned PDFs cleanly.
 */
export async function readBankStatementPdf(file: File, password?: string): Promise<PdfReadOutcome> {
  try {
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      password: password || undefined,
    });
    const pdfDoc = await loadingTask.promise;

    const pages: PdfTextFragment[][] = [];
    let totalNonSpaceChars = 0;

    for (let pageNo = 1; pageNo <= pdfDoc.numPages; pageNo++) {
      const page = await pdfDoc.getPage(pageNo);
      const textContent = await page.getTextContent();
      const frags: PdfTextFragment[] = [];

      for (const rawItem of textContent.items) {
        if (!isPdfTextItem(rawItem)) continue;
        const trimmed = rawItem.str.trim();
        if (!trimmed) continue;
        totalNonSpaceChars += trimmed.replace(/\s+/g, '').length;
        const x = Number(rawItem.transform[4] ?? 0);
        const y = Number(rawItem.transform[5] ?? 0);
        frags.push({ str: rawItem.str, x, y });
      }
      pages.push(frags);
    }

    if (totalNonSpaceChars < 25) {
      return { status: 'scanned_pdf' };
    }

    const matrixRows = extractBankMatrixFromPdfPages(pages);
    if (matrixRows.length === 0) {
      return { status: 'scanned_pdf' };
    }

    return { status: 'ok', matrixRows };
  } catch (err) {
    const pdfErr = err as { name?: unknown; code?: unknown; message?: unknown };
    if (pdfErr.name === 'PasswordException') {
      return pdfErr.code === 2 ? { status: 'wrong_password' } : { status: 'password_required' };
    }
    return {
      status: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
