import { QTY_SCALE } from '../../accounting/stock/units';

export interface VoiceCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly unitSymbol?: string;
  readonly hsnCode?: string;
  readonly godownName?: string;
  readonly openingRatePaise?: number;
  readonly gstRateBps?: number;
}

export interface ParsedVoiceSalesItem {
  readonly stockItemId?: string;
  readonly itemName: string;
  readonly qty: number;
  readonly rate: number | null;
  readonly unitSymbol?: string;
  readonly hsnCode?: string;
  readonly godownName?: string;
  readonly gstPct?: number;
  readonly rawSegment: string;
}

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
  thousand: 1000,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhah: 6,
  cheh: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  chalis: 40,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  hazaar: 1000,
  hajar: 1000,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  छः: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  बीस: 20,
  पच्चीस: 25,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  सौ: 100,
  हज़ार: 1000,
  हजार: 1000,
};

const UNIT_TOKENS: Readonly<Record<string, string>> = {
  kg: 'KG',
  kgs: 'KG',
  kilo: 'KG',
  kilogram: 'KG',
  किलो: 'KG',
  ग्राम: 'GM',
  gm: 'GM',
  gram: 'GM',
  pc: 'PCS',
  pcs: 'PCS',
  piece: 'PCS',
  pieces: 'PCS',
  पीस: 'PCS',
  नग: 'NOS',
  nos: 'NOS',
  no: 'NOS',
  unit: 'NOS',
  units: 'NOS',
  box: 'BOX',
  boxes: 'BOX',
  बॉक्स: 'BOX',
  पेटी: 'BOX',
  packet: 'PKT',
  packets: 'PKT',
  pkt: 'PKT',
  पैकेट: 'PKT',
  litre: 'LTR',
  liter: 'LTR',
  litres: 'LTR',
  ltr: 'LTR',
  लीटर: 'LTR',
  dozen: 'DOZ',
  दर्जन: 'DOZ',
  bag: 'BAG',
  बोरी: 'BAG',
};

const NOISE_WORDS = new Set([
  'add',
  'sale',
  'sell',
  'item',
  'stock',
  'of',
  'the',
  'a',
  'an',
  'at',
  'for',
  'per',
  'ka',
  'ki',
  'ke',
  'ko',
  'se',
  'me',
  'mein',
  'wali',
  'wala',
  'banao',
  'jodo',
  'jodein',
  'dalo',
  'daalo',
  'becha',
  'जोड़ें',
  'डालो',
  'का',
  'की',
  'के',
]);

function normalizeSpokenNumbers(input: string): string {
  // Replace Devanagari numerals ०-९ -> 0-9
  let out = '';
  for (const ch of input) {
    const idx = DEVANAGARI_DIGITS.indexOf(ch);
    out += idx >= 0 ? String(idx) : ch;
  }

  // Collapse spoken Hindi/English number words including simple multiplier phrases ("2 sau" -> 200)
  const tokens = out.split(/\s+/).filter(Boolean);
  const resolved: string[] = [];
  for (const raw of tokens) {
    if (!raw) continue;
    const clean = raw.toLowerCase().replace(/^[,.;:!?]+|[,.;:!?]+$/g, '');
    const wordVal = NUMBER_WORDS[clean];
    if (wordVal !== undefined) {
      const lastToken = resolved[resolved.length - 1];
      if (
        (wordVal === 100 || wordVal === 1000) &&
        lastToken !== undefined &&
        /^\d+(?:\.\d+)?$/.test(lastToken)
      ) {
        const prev = Number(lastToken);
        resolved[resolved.length - 1] = String(prev * wordVal);
      } else {
        resolved.push(String(wordVal));
      }
    } else {
      resolved.push(raw);
    }
  }
  return resolved.join(' ');
}

function findBestCatalogMatch(
  itemQuery: string,
  catalogItems: readonly VoiceCatalogItem[]
): VoiceCatalogItem | undefined {
  const q = itemQuery.toLowerCase().trim();
  if (!q) return undefined;

  const exact = catalogItems.find((c) => c.name.toLowerCase().trim() === q);
  if (exact) return exact;

  const contains = catalogItems.find(
    (c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())
  );
  if (contains) return contains;

  const qWords = q.split(/\s+/).filter((w) => w.length >= 2);
  let best: VoiceCatalogItem | undefined;
  let bestScore = 0;
  for (const item of catalogItems) {
    const itemWords = item.name.toLowerCase().split(/\s+/);
    let score = 0;
    for (const qw of qWords) {
      if (itemWords.some((iw) => iw.includes(qw) || qw.includes(iw))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore > 0 ? best : undefined;
}

function parseSingleVoiceSegment(
  rawSegment: string,
  catalogItems: readonly VoiceCatalogItem[]
): ParsedVoiceSalesItem | null {
  const normalized = normalizeSpokenNumbers(rawSegment).trim();
  if (!normalized) return null;

  let working = normalized;
  let rate: number | null = null;
  let qty: number | null = null;
  let unitSymbol: string | undefined;

  // 1. Explicit Price / Rate patterns
  const priceBeforeMatch =
    /(?:@|price|rate|rs\.?|inr|₹|कीमत|दाम|भाव|mulya)\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(
      working
    );
  if (priceBeforeMatch?.[1]) {
    rate = Number(priceBeforeMatch[1].replace(/,/g, ''));
    working = working.replace(priceBeforeMatch[0], ' ');
  } else {
    const priceAfterMatch =
      /(\d[\d,]*(?:\.\d+)?)\s*(?:rupaye|rupees|rupee|rs\.?|₹|रुपये|रुपए|रुपया|each|per\s*\w+)/i.exec(
        working
      );
    if (priceAfterMatch?.[1]) {
      rate = Number(priceAfterMatch[1].replace(/,/g, ''));
      working = working.replace(priceAfterMatch[0], ' ');
    }
  }

  // 2. Explicit Qty + Unit or Qty keyword patterns
  const qtyLabelMatch = /(?:qty|quantity|मात्रा)\s*[:=-]?\s*(\d+(?:\.\d+)?)/i.exec(working);
  if (qtyLabelMatch?.[1]) {
    qty = Number(qtyLabelMatch[1]);
    working = working.replace(qtyLabelMatch[0], ' ');
  } else {
    const unitPattern = Object.keys(UNIT_TOKENS).join('|');
    const qtyUnitRegex = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${unitPattern})(?=\\s|$|[,.;:])`, 'i');
    const qtyUnitMatch = qtyUnitRegex.exec(working);
    if (qtyUnitMatch?.[1] && qtyUnitMatch[2]) {
      qty = Number(qtyUnitMatch[1]);
      unitSymbol = UNIT_TOKENS[qtyUnitMatch[2].toLowerCase()];
      working = working.replace(qtyUnitMatch[0], ' ');
    }
  }

  // 3. Remaining bare numbers (e.g. "2 LED Bulb 150" or "Router 3 1200")
  const remainingNums = [...working.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\b/g)];
  const firstBare = remainingNums[0];
  const lastBare = remainingNums[remainingNums.length - 1];
  if (
    qty === null &&
    rate === null &&
    firstBare?.[1] &&
    lastBare?.[1] &&
    remainingNums.length >= 2
  ) {
    qty = Number(firstBare[1].replace(/,/g, ''));
    rate = Number(lastBare[1].replace(/,/g, ''));
    working = working.replace(firstBare[0], ' ').replace(lastBare[0], ' ');
  } else if (qty === null && firstBare?.[1] && remainingNums.length === 1) {
    qty = Number(firstBare[1].replace(/,/g, ''));
    working = working.replace(firstBare[0], ' ');
  } else if (rate === null && qty !== null && firstBare?.[1] && remainingNums.length === 1) {
    rate = Number(firstBare[1].replace(/,/g, ''));
    working = working.replace(firstBare[0], ' ');
  }

  // Clean item words
  const words = working
    .replace(/[@₹]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => {
      const lower = w.toLowerCase();
      return Boolean(w) && !NOISE_WORDS.has(lower) && !UNIT_TOKENS[lower];
    });

  const cleanName = words.join(' ').trim();
  const matched = findBestCatalogMatch(cleanName, catalogItems);
  const itemName = matched?.name ?? cleanName;
  if (!itemName) return null;

  const finalQty = qty !== null && Number.isFinite(qty) && qty > 0 ? qty : 1;
  const catalogRate =
    matched?.openingRatePaise !== undefined && matched.openingRatePaise > 0
      ? matched.openingRatePaise / 100
      : null;
  const finalRate = rate !== null && Number.isFinite(rate) && rate >= 0 ? rate : catalogRate;

  return {
    stockItemId: matched?.id,
    itemName,
    qty: finalQty,
    rate: finalRate,
    unitSymbol: unitSymbol ?? matched?.unitSymbol ?? 'NOS',
    hsnCode: matched?.hsnCode,
    godownName: matched?.godownName,
    gstPct: matched?.gstRateBps !== undefined ? matched.gstRateBps / 100 : undefined,
    rawSegment,
  };
}

/**
 * Parses Hindi, English, or Hinglish spoken sales commands into structured line items.
 * Example: "5 pcs LED Bulb price 150 and 2 kg Sugar 45"
 */
export function parseVoiceSalesCommand(
  transcript: string,
  catalogItems: readonly VoiceCatalogItem[]
): ParsedVoiceSalesItem[] {
  const clean = transcript.trim();
  if (!clean) return [];

  const segments = clean
    .split(/\s*(?:,|;|\band\b|\baur\b|और|तथा)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const parsed: ParsedVoiceSalesItem[] = [];
  for (const seg of segments) {
    const item = parseSingleVoiceSegment(seg, catalogItems);
    if (item) {
      parsed.push(item);
    }
  }
  return parsed;
}

export function scaleQtyForSimpleMode(qty: number): number {
  return Math.max(QTY_SCALE, Math.round(qty * QTY_SCALE));
}
