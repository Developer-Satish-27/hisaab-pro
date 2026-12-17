import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface PdfTableSection {
  readonly heading?: string;
  readonly paragraphs?: readonly string[];
  readonly tableHeaders?: readonly string[];
  readonly tableRows?: readonly (readonly string[])[];
}

export interface DevanagariPdfDocumentSpec {
  readonly title: string;
  readonly subtitle?: string;
  readonly footerNote?: string;
  readonly sections: readonly PdfTableSection[];
}

interface TextLine {
  readonly text: string;
  readonly kind: 'title' | 'subtitle' | 'heading' | 'body' | 'tableHeader' | 'tableRow';
  readonly cells?: readonly string[];
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) {
      out.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out;
}

function flattenSpecToLines(spec: DevanagariPdfDocumentSpec): TextLine[] {
  const lines: TextLine[] = [{ text: spec.title, kind: 'title' }];
  if (spec.subtitle) {
    lines.push({ text: spec.subtitle, kind: 'subtitle' });
  }
  for (const sec of spec.sections) {
    if (sec.heading) {
      lines.push({ text: sec.heading, kind: 'heading' });
    }
    if (sec.paragraphs) {
      for (const p of sec.paragraphs) {
        for (const wrapped of wrapLine(p, 72)) {
          lines.push({ text: wrapped, kind: 'body' });
        }
      }
    }
    if (sec.tableHeaders && sec.tableHeaders.length > 0) {
      lines.push({
        text: sec.tableHeaders.join(' | '),
        kind: 'tableHeader',
        cells: sec.tableHeaders,
      });
    }
    if (sec.tableRows) {
      for (const row of sec.tableRows) {
        lines.push({
          text: row.join(' | '),
          kind: 'tableRow',
          cells: row,
        });
      }
    }
  }
  return lines;
}

function stripNonWinAnsi(text: string): string {
  // Fallback only used inside headless non-canvas test runners (jsdom)
  return text.replace(/[^\x20-\x7E]/g, '?');
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode PDF page image'));
          return;
        }
        void blob.arrayBuffer().then((buf) => {
          resolve(new Uint8Array(buf));
        }, reject);
      },
      'image/png',
      1.0
    );
  });
}

/**
 * Generates an A4 multi-page PDF with crisp Devanagari & Hindi shaping by rendering pages
 * through the local browser text shaper (Noto Sans Devanagari bundled offline) and embedding PNG pages via pdf-lib.
 */
export async function generateDevanagariPdfBytes(
  spec: DevanagariPdfDocumentSpec
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const lines = flattenSpecToLines(spec);

  const canUseCanvas =
    typeof document !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !navigator.userAgent.toLowerCase().includes('jsdom');
  let probeCtx: CanvasRenderingContext2D | null = null;
  if (canUseCanvas) {
    const probeCanvas = document.createElement('canvas');
    probeCtx = probeCanvas.getContext('2d');
  }

  if (!probeCtx) {
    // Non-browser headless test fallback (jsdom)
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    let page = pdfDoc.addPage([595.28, 841.89]);
    let y = 795;
    for (const ln of lines) {
      if (y < 55) {
        page = pdfDoc.addPage([595.28, 841.89]);
        y = 795;
      }
      page.drawText(stripNonWinAnsi(ln.text), {
        x: 40,
        y,
        size: ln.kind === 'title' ? 14 : 10,
        font,
        color: rgb(0.1, 0.1, 0.12),
      });
      y -= ln.kind === 'title' ? 22 : 15;
    }
    return pdfDoc.save();
  }

  if ('fonts' in document) {
    await document.fonts.ready;
  }

  const pageWidthPx = 1190;
  const pageHeightPx = 1684;
  const marginX = 72;
  const maxY = pageHeightPx - 95;
  const lineHeightMap: Record<TextLine['kind'], number> = {
    title: 48,
    subtitle: 34,
    heading: 40,
    body: 28,
    tableHeader: 36,
    tableRow: 32,
  };

  let idx = 0;
  let pageNumber = 1;

  while (idx < lines.length || pageNumber === 1) {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidthPx;
    canvas.height = pageHeightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);

    let y = 84;
    const fontFamily = '"Noto Sans Devanagari", "Noto Sans", sans-serif';

    while (idx < lines.length) {
      const line = lines[idx];
      if (!line) break;
      const step = lineHeightMap[line.kind];
      if (y + step > maxY) {
        break;
      }

      if (line.kind === 'title') {
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 32px ${fontFamily}`;
        ctx.fillText(line.text, marginX, y);
        y += step;
      } else if (line.kind === 'subtitle') {
        ctx.fillStyle = '#475569';
        ctx.font = `400 20px ${fontFamily}`;
        ctx.fillText(line.text, marginX, y);
        y += step + 8;
      } else if (line.kind === 'heading') {
        y += 12;
        ctx.fillStyle = '#0f766e';
        ctx.font = `700 24px ${fontFamily}`;
        ctx.fillText(line.text, marginX, y);
        y += step;
      } else if (line.kind === 'tableHeader' && line.cells) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(marginX, y - 24, pageWidthPx - marginX * 2, 34);
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 18px ${fontFamily}`;
        const colW = (pageWidthPx - marginX * 2) / line.cells.length;
        line.cells.forEach((cell, cIdx) => {
          ctx.fillText(cell.slice(0, 26), marginX + 8 + cIdx * colW, y);
        });
        y += step;
      } else if (line.kind === 'tableRow' && line.cells) {
        ctx.fillStyle = '#1e293b';
        ctx.font = `400 17px ${fontFamily}`;
        const colW = (pageWidthPx - marginX * 2) / line.cells.length;
        line.cells.forEach((cell, cIdx) => {
          ctx.fillText(cell.slice(0, 28), marginX + 8 + cIdx * colW, y);
        });
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(marginX, y + 8);
        ctx.lineTo(pageWidthPx - marginX, y + 8);
        ctx.stroke();
        y += step;
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.font = `400 19px ${fontFamily}`;
        ctx.fillText(line.text, marginX, y);
        y += step;
      }

      idx += 1;
    }

    // Footer
    ctx.fillStyle = '#64748b';
    ctx.font = `400 15px ${fontFamily}`;
    const footerLeft = spec.footerNote ?? 'HisaabPro (Offline PWA)';
    ctx.fillText(footerLeft, marginX, pageHeightPx - 36);
    ctx.fillText(`Page ${String(pageNumber)}`, pageWidthPx - marginX - 70, pageHeightPx - 36);

    const pngBytes = await canvasToPngBytes(canvas);
    const pngImage = await pdfDoc.embedPng(pngBytes);
    const pdfPage = pdfDoc.addPage([595.28, 841.89]);
    pdfPage.drawImage(pngImage, {
      x: 0,
      y: 0,
      width: 595.28,
      height: 841.89,
    });

    pageNumber += 1;
  }

  return pdfDoc.save();
}

export function triggerBlobDownload(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const safeBytes = new Uint8Array(bytes);
  const blob = new Blob([safeBytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}
