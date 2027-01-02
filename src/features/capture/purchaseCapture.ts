import { getStoredGeminiApiKey } from '../assistant/assistantEngine';

export interface CapturedBillLine {
  readonly itemName: string;
  readonly qty: number;
  readonly rate: number;
  readonly unitSymbol?: string;
  readonly hsnCode?: string;
  readonly gstPct?: number;
}

export interface CapturedPurchaseBill {
  readonly source: 'qr' | 'photo-qr' | 'photo-ocr' | 'photo-gemini' | 'text';
  readonly supplierName?: string;
  readonly gstin?: string;
  readonly phone?: string;
  readonly billNo?: string;
  readonly billingDateIso?: string;
  readonly totalAmount?: number;
  readonly taxType?: 'intra' | 'inter';
  readonly items: readonly CapturedBillLine[];
  readonly rawPayload?: string;
  readonly confidenceNote?: string;
}

const GSTIN_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/i;

function normalizeDateToIso(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (isoMatch) return clean;

  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(clean);
  if (!dmyMatch) return undefined;
  const [, dPart, mPart, yPart] = dmyMatch;
  if (!dPart || !mPart || !yPart) return undefined;
  const day = dPart.padStart(2, '0');
  const month = mPart.padStart(2, '0');
  const year = yPart.length === 2 ? `20${yPart}` : yPart;
  const mNum = Number(month);
  const dNum = Number(day);
  if (mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31) return undefined;
  return `${year}-${month}-${day}`;
}

function decodeBase64UrlUtf8(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function inferTaxType(sellerGstin?: string, buyerCompanyGstin?: string): 'intra' | 'inter' {
  if (
    sellerGstin &&
    buyerCompanyGstin &&
    sellerGstin.length >= 2 &&
    buyerCompanyGstin.length >= 2
  ) {
    return sellerGstin.slice(0, 2).toUpperCase() === buyerCompanyGstin.slice(0, 2).toUpperCase()
      ? 'intra'
      : 'inter';
  }
  return 'intra';
}

function asText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return '';
}

function sanitizePositiveNum(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(asText(val).replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Decodes Creditor Bill QR payloads across:
 * 1. Indian GST e-Invoice Signed JWT (`eyJ...`)
 * 2. Structured JSON bill QR
 * 3. UPI merchant QR (`upi://pay?...`)
 * 4. Pipe / Key-Value delimited supplier QR (`GSTIN|BILLNO|DATE|TOTAL` or `GSTIN=...;BILL=...`)
 */
export function parseCreditorBillQr(
  rawPayload: string,
  buyerCompanyGstin?: string
): CapturedPurchaseBill | null {
  const trimmed = rawPayload.trim();
  if (!trimmed) return null;

  // 1. Indian GST e-Invoice JWT payload (`header.payload.signature`)
  const parts = trimmed.split('.');
  const jwtHeader = parts[0];
  const jwtPayload = parts[1];
  if (parts.length === 3 && jwtHeader && jwtPayload && jwtHeader.startsWith('eyJ')) {
    try {
      const payloadJson = JSON.parse(decodeBase64UrlUtf8(jwtPayload)) as {
        data?: string | Record<string, unknown>;
        SellerGstin?: string;
        BuyerGstin?: string;
        DocNo?: string;
        DocDt?: string;
        TotInvVal?: number | string;
        MainHsnCode?: string;
        Irn?: string;
      };
      const dataObj: Record<string, unknown> =
        typeof payloadJson.data === 'string'
          ? (JSON.parse(payloadJson.data) as Record<string, unknown>)
          : (payloadJson.data ?? payloadJson);

      const gstin =
        typeof dataObj.SellerGstin === 'string' ? dataObj.SellerGstin.toUpperCase() : undefined;
      const buyerGstin =
        typeof dataObj.BuyerGstin === 'string'
          ? dataObj.BuyerGstin.toUpperCase()
          : buyerCompanyGstin;
      const billNo = typeof dataObj.DocNo === 'string' ? dataObj.DocNo : undefined;
      const dateIso = normalizeDateToIso(
        typeof dataObj.DocDt === 'string' ? dataObj.DocDt : undefined
      );
      const totalAmount = sanitizePositiveNum(dataObj.TotInvVal, 0);
      const hsnText = asText(dataObj.MainHsnCode).trim();
      const hsn = hsnText || undefined;

      if (gstin || billNo || totalAmount > 0) {
        return {
          source: 'qr',
          supplierName: gstin ? `GST Supplier (${gstin.slice(0, 6)})` : 'GST Supplier',
          gstin,
          billNo,
          billingDateIso: dateIso,
          totalAmount: totalAmount > 0 ? totalAmount : undefined,
          taxType: inferTaxType(gstin, buyerGstin),
          items:
            totalAmount > 0
              ? [
                  {
                    itemName: hsn ? `GST Purchase (HSN ${hsn})` : 'GST Purchase Bill',
                    qty: 1,
                    rate: totalAmount,
                    unitSymbol: 'NOS',
                    hsnCode: hsn,
                    gstPct: 0,
                  },
                ]
              : [],
          rawPayload: trimmed,
          confidenceNote: 'Decoded Indian GST e-Invoice Signed QR',
        };
      }
    } catch {
      // Continue to other formats
    }
  }

  // 2. Structured JSON QR
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const supplierName = asText(
        obj.supplierName ?? obj.supplier ?? obj.sellerName ?? obj.partyName ?? obj.party
      ).trim();
      const gstinRaw = asText(obj.gstin ?? obj.SellerGstin ?? obj.gst)
        .trim()
        .toUpperCase();
      const gstin = GSTIN_REGEX.test(gstinRaw) ? gstinRaw : undefined;
      const phone = asText(obj.phone ?? obj.mobile).trim() || undefined;
      const billNo =
        asText(obj.billNo ?? obj.invoiceNo ?? obj.invNo ?? obj.DocNo).trim() || undefined;
      const billingDateIso = normalizeDateToIso(
        asText(obj.billingDateIso ?? obj.date ?? obj.billDate ?? obj.DocDt)
      );
      const totalAmount = sanitizePositiveNum(obj.totalAmount ?? obj.total ?? obj.amount, 0);

      const rawItems = Array.isArray(obj.items) ? obj.items : [];
      const items: CapturedBillLine[] = rawItems
        .map((entry): CapturedBillLine | null => {
          if (!entry || typeof entry !== 'object') return null;
          const row = entry as Record<string, unknown>;
          const itemName = asText(row.itemName ?? row.name ?? row.item).trim();
          if (!itemName) return null;
          const qty = Math.max(1, sanitizePositiveNum(row.qty ?? row.quantity, 1));
          const rate = sanitizePositiveNum(row.rate ?? row.price, 0);
          const unitSym = asText(row.unitSymbol ?? row.unit).trim() || 'NOS';
          const hsnVal = asText(row.hsnCode ?? row.hsn).trim();
          return {
            itemName,
            qty,
            rate,
            unitSymbol: unitSym,
            hsnCode: hsnVal || undefined,
            gstPct: sanitizePositiveNum(row.gstPct ?? row.gst ?? 0, 0),
          };
        })
        .filter((x): x is CapturedBillLine => x !== null);

      const finalItems =
        items.length > 0
          ? items
          : totalAmount > 0
            ? [
                {
                  itemName: billNo ? `Purchase against ${billNo}` : 'Purchased Goods / Services',
                  qty: 1,
                  rate: totalAmount,
                  unitSymbol: 'NOS',
                  gstPct: 0,
                },
              ]
            : [];

      if (supplierName || gstin || billNo || finalItems.length > 0) {
        return {
          source: 'qr',
          supplierName: supplierName || (gstin ? `Supplier (${gstin.slice(0, 6)})` : undefined),
          gstin,
          phone,
          billNo,
          billingDateIso,
          totalAmount: totalAmount > 0 ? totalAmount : undefined,
          taxType: inferTaxType(gstin, buyerCompanyGstin),
          items: finalItems,
          rawPayload: trimmed,
          confidenceNote: 'Decoded Structured Bill QR JSON',
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. UPI Merchant QR (`upi://pay?...`)
  if (/^upi:\/\/pay/i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const pn = url.searchParams.get('pn')?.trim() || undefined;
      const amStr = url.searchParams.get('am')?.trim();
      const tn = url.searchParams.get('tn')?.trim() || undefined;
      const tr = url.searchParams.get('tr')?.trim() || undefined;
      const amt = sanitizePositiveNum(amStr, 0);
      if (pn || amt > 0) {
        return {
          source: 'qr',
          supplierName: pn,
          billNo: tn || tr,
          totalAmount: amt > 0 ? amt : undefined,
          taxType: 'intra',
          items:
            amt > 0
              ? [
                  {
                    itemName: tn ? `Purchase (${tn})` : `Purchase from ${pn ?? 'Supplier'}`,
                    qty: 1,
                    rate: amt,
                    unitSymbol: 'NOS',
                    gstPct: 0,
                  },
                ]
              : [],
          rawPayload: trimmed,
          confidenceNote: 'Decoded UPI Supplier QR',
        };
      }
    } catch {
      // Fall through
    }
  }

  // 4. Pipe / Semicolon / Key-Value delimited QR or Text QR
  if (trimmed.includes('|') || /[A-Za-z]+\s*[=:]/.test(trimmed)) {
    const kvParts = trimmed
      .split(/[|;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const gstMatch = GSTIN_REGEX.exec(trimmed);
    const gstin = gstMatch?.[1] ? gstMatch[1].toUpperCase() : undefined;

    let supplierName: string | undefined;
    let billNo: string | undefined;
    let billingDateIso: string | undefined;
    let totalAmount = 0;

    for (const part of kvParts) {
      const eq = /^([^=:]+)[=:](.+)$/.exec(part);
      if (eq && eq[1] && eq[2]) {
        const key = eq[1].trim().toLowerCase();
        const val = eq[2].trim();
        if (key.includes('name') || key.includes('supplier') || key.includes('party')) {
          supplierName = val;
        } else if (key.includes('bill') || key.includes('inv') || key.includes('doc')) {
          billNo = val;
        } else if (key.includes('date') || key === 'dt') {
          billingDateIso = normalizeDateToIso(val) ?? billingDateIso;
        } else if (key.includes('amt') || key.includes('total') || key.includes('val')) {
          totalAmount = sanitizePositiveNum(val, totalAmount);
        }
      } else {
        if (!gstin && GSTIN_REGEX.test(part)) continue;
        const dt = normalizeDateToIso(part);
        if (dt && !billingDateIso) {
          billingDateIso = dt;
          continue;
        }
        if (/^\d[\d,]*(?:\.\d+)?$/.test(part)) {
          totalAmount = sanitizePositiveNum(part, totalAmount);
          continue;
        }
        if (!GSTIN_REGEX.test(part)) {
          if (!billNo && /[A-Za-z0-9/-]*\d+[A-Za-z0-9/-]*/.test(part) && part.length <= 24) {
            billNo = part;
          } else if (!supplierName) {
            supplierName = part;
          }
        }
      }
    }

    if (gstin || billNo || totalAmount > 0 || supplierName) {
      return {
        source: 'qr',
        supplierName,
        gstin,
        billNo,
        billingDateIso,
        totalAmount: totalAmount > 0 ? totalAmount : undefined,
        taxType: inferTaxType(gstin, buyerCompanyGstin),
        items:
          totalAmount > 0
            ? [
                {
                  itemName: billNo ? `Purchase (${billNo})` : 'Purchase Bill Item',
                  qty: 1,
                  rate: totalAmount,
                  unitSymbol: 'NOS',
                  gstPct: 0,
                },
              ]
            : [],
        rawPayload: trimmed,
        confidenceNote: 'Decoded Supplier Delimited QR',
      };
    }
  }

  return parseIndianBillText(trimmed, buyerCompanyGstin);
}

/**
 * Extracts Supplier, GSTIN, Bill No, Date, Item lines, and Total from bill text / OCR output.
 */
export function parseIndianBillText(
  text: string,
  buyerCompanyGstin?: string
): CapturedPurchaseBill | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const gstMatch = GSTIN_REGEX.exec(text);
  const gstin = gstMatch?.[1] ? gstMatch[1].toUpperCase() : undefined;

  const phoneMatch = /(?:\+91[\s-]?)?([6-9]\d{9})\b/.exec(text);
  const phone = phoneMatch ? phoneMatch[1] : undefined;

  const billMatch =
    /(?:bill\s*no\.?|invoice\s*no\.?|inv\s*no\.?|inv\s*#|doc\s*no\.?|voucher\s*no\.?)\s*[:-]?\s*([A-Z0-9][A-Z0-9/-]{1,24})/i.exec(
      text
    );
  const billNo = billMatch?.[1]?.trim();

  const dateMatch =
    /(?:date|dt|dated)\s*[:-]?\s*(\d{1,4}[/-]\d{1,2}[/-]\d{2,4})|(\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b)/i.exec(
      text
    );
  const billingDateIso = normalizeDateToIso(dateMatch?.[1] ?? dateMatch?.[2]);

  const supplierLabeled = /(?:supplier|seller|from|party|m\/s|vendor)\s*[:-]?\s*([^\n\r,;]+)/i.exec(
    text
  );
  let supplierName = supplierLabeled?.[1]?.trim();
  if (!supplierName) {
    const headerCandidate = lines.find(
      (l) =>
        !/^(tax invoice|invoice|bill|gstin|date|total|qty|hsn|sr)/i.test(l) &&
        !GSTIN_REGEX.test(l) &&
        l.length >= 3 &&
        l.length <= 60
    );
    supplierName = headerCandidate;
  }

  const items: CapturedBillLine[] = [];
  for (const line of lines) {
    // Pattern A: "2 x LED Bulb @ 150" or "LED Bulb 5 pcs @ 120" or "Sugar 2 kg 90"
    const rowMatch =
      /^(?:\d+[.)]\s*)?([A-Za-z][A-Za-z0-9\s\-().]{2,36}?)\s+(\d+(?:\.\d+)?)\s*(?:pcs|pc|nos|kg|g|box|ltr|pack|unit|units)?\s*(?:x|×|@|rate|rs\.?|₹)?\s*(\d[\d,]*(?:\.\d+)?)\b(.*)$/i.exec(
        line
      );
    if (rowMatch && rowMatch[1] && rowMatch[2] && rowMatch[3]) {
      const name = rowMatch[1].trim();
      if (/^(total|grand total|sub ?total|tax|cgst|sgst|igst|round)/i.test(name)) continue;
      const qty = Math.max(1, sanitizePositiveNum(rowMatch[2], 1));
      const rate = sanitizePositiveNum(rowMatch[3], 0);
      const tail = rowMatch[4] ?? '';
      const gstTail = /(\d+(?:\.\d+)?)\s*%/.exec(tail);
      const hsnTail = /\b(\d{4}|\d{6}|\d{8})\b/.exec(tail);
      if (rate > 0) {
        items.push({
          itemName: name,
          qty,
          rate,
          unitSymbol: 'NOS',
          hsnCode: hsnTail?.[1],
          gstPct: gstTail ? sanitizePositiveNum(gstTail[1], 0) : 0,
        });
      }
    }
  }

  const totalMatch =
    /(?:grand\s*total|net\s*payable|invoice\s*total|total\s*amount|total)\s*[:-]?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(
      text
    );
  const totalAmount = totalMatch ? sanitizePositiveNum(totalMatch[1], 0) : 0;

  if (items.length === 0 && totalAmount > 0) {
    items.push({
      itemName: billNo ? `Purchase Bill (${billNo})` : 'Purchased Stock / Expense',
      qty: 1,
      rate: totalAmount,
      unitSymbol: 'NOS',
      gstPct: 0,
    });
  }

  if (!supplierName && !gstin && !billNo && items.length === 0 && totalAmount <= 0) {
    return null;
  }

  return {
    source: 'text',
    supplierName,
    gstin,
    phone,
    billNo,
    billingDateIso,
    totalAmount: totalAmount > 0 ? totalAmount : undefined,
    taxType: inferTaxType(gstin, buyerCompanyGstin),
    items,
    rawPayload: text,
    confidenceNote: 'Captured from Purchase Bill text details',
  };
}

export async function decodeQrFromImageData(imageData: ImageData): Promise<string | null> {
  const mod = await import('jsqr');
  const jsQR = mod.default;
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result ? result.data.trim() || null : null;
}

async function compressFileAndCanvas(
  file: File
): Promise<{ dataUrl: string; canvas: HTMLCanvasElement }> {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => {
        resolve(el);
      };
      el.onerror = () => {
        reject(new Error('Could not read uploaded bill image.'));
      };
      el.src = rawUrl;
    });

    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, width, height);
    }
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return { dataUrl, canvas };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

async function tryGeminiBillVision(
  dataUrl: string,
  buyerCompanyGstin?: string
): Promise<CapturedPurchaseBill | null> {
  const apiKey = getStoredGeminiApiKey();
  const isOnline = typeof navigator === 'undefined' ? false : navigator.onLine;
  if (!apiKey || !isOnline) return null;

  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    'Extract Indian Purchase / Tax Invoice fields as strict JSON ONLY (no markdown).',
    'Keys: supplierName, gstin, phone, billNo, billingDateIso (YYYY-MM-DD), totalAmount (number),',
    'items: [{ itemName, qty (number), rate (number), unitSymbol, hsnCode, gstPct (number) }].',
  ].join(' ');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: base64Data } }],
          },
        ],
        generationConfig: { temperature: 0.1, maxOutputTokens: 800 },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const jsonMatch = /\{[\s\S]*\}/.exec(rawText);
    if (!jsonMatch) return null;
    const parsed = parseCreditorBillQr(jsonMatch[0], buyerCompanyGstin);
    return parsed
      ? { ...parsed, source: 'photo-gemini', confidenceNote: 'Extracted via Gemini Vision OCR' }
      : null;
  } catch {
    return null;
  }
}

/**
 * Captures purchase bill image, runs local QR scan (BarcodeDetector + jsQR), optional browser
 * TextDetector / Gemini Vision OCR, and returns compressed image + extracted fields cleanly.
 */
export async function capturePurchaseBillFromImage(
  file: File,
  buyerCompanyGstin?: string
): Promise<{ readonly photoDataUrl: string; readonly captured: CapturedPurchaseBill | null }> {
  const { dataUrl, canvas } = await compressFileAndCanvas(file);
  const ctx = canvas.getContext('2d');

  // 1. Check for embedded QR code inside uploaded bill photo (100% offline)
  if (ctx) {
    try {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qrText = await decodeQrFromImageData(imgData);
      if (qrText) {
        const parsedQr = parseCreditorBillQr(qrText, buyerCompanyGstin);
        if (parsedQr) {
          return {
            photoDataUrl: dataUrl,
            captured: {
              ...parsedQr,
              source: 'photo-qr',
              confidenceNote: 'Captured from QR code inside bill photo',
            },
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Check native browser TextDetector API if available (Chrome offline)
  const textDetCtor = (
    window as unknown as {
      TextDetector?: new () => {
        detect: (img: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
      };
    }
  ).TextDetector;
  if (textDetCtor) {
    try {
      const detector = new textDetCtor();
      const blocks = await detector.detect(canvas);
      const combined = blocks
        .map((b) => b.rawValue ?? '')
        .filter(Boolean)
        .join('\n');
      const parsedText = parseIndianBillText(combined, buyerCompanyGstin);
      if (parsedText) {
        return {
          photoDataUrl: dataUrl,
          captured: {
            ...parsedText,
            source: 'photo-ocr',
            confidenceNote: 'Captured via device offline OCR',
          },
        };
      }
    } catch {
      // Continue cleanly
    }
  }

  // 3. Optional Gemini Vision fallback when user has stored API key & is online
  const geminiResult = await tryGeminiBillVision(dataUrl, buyerCompanyGstin);
  if (geminiResult) {
    return { photoDataUrl: dataUrl, captured: geminiResult };
  }

  // 4. Keep compressed bill photo attached; allow filename hint / manual quick check
  return {
    photoDataUrl: dataUrl,
    captured: null,
  };
}
