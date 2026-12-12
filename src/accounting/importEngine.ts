import { isValidIsoDate, parseDisplayDate, type IsoDate } from '../core/dates';
import { addPaise, toPaise, type Paise } from '../core/money';
import { isValidGstin, isValidPan, normalizeName, toNameKey } from '../core/validation';
import type { BankStatementLine } from './brs';
import { prepareLedgerCreate } from './ledgers';
import { computeStockLineAmountPaise, convertToBaseQtyMilli, toQtyMilli } from './stock/units';
import type {
  BalanceSide,
  CompanyRecord,
  FinancialYearRecord,
  GroupRecord,
  ImportBatchKind,
  LedgerRecord,
  StockGroupRecord,
  StockItemRecord,
  StockValuationMethod,
  UnitRecord,
  VoucherTypeCode,
} from './types';
import {
  validateVoucher,
  type VoucherDraft,
  type VoucherEntryDraft,
  type VoucherIssueCode,
} from './vouchers';

export type ColumnMapping = Readonly<Record<string, number | null>>;

export interface ImportFieldSpec {
  readonly key: string;
  readonly required: boolean;
  readonly aliases: readonly string[];
}

export const IMPORT_FIELD_SPECS: Readonly<Record<ImportBatchKind, readonly ImportFieldSpec[]>> = {
  ledgers: [
    {
      key: 'name',
      required: true,
      aliases: [
        'ledger name',
        'account name',
        'name',
        'party name',
        'particulars',
        'लेजर का नाम',
        'खाता नाम',
        'नाम',
      ],
    },
    {
      key: 'group',
      required: true,
      aliases: ['under group', 'group', 'group name', 'समूह', 'ग्रुप', 'वर्ग'],
    },
    {
      key: 'openingBalance',
      required: false,
      aliases: [
        'opening balance',
        'opening bal',
        'op balance',
        'balance',
        'प्रारंभिक शेष',
        'ओपनिंग बैलेंस',
      ],
    },
    {
      key: 'side',
      required: false,
      aliases: ['dr/cr', 'side', 'drcr', 'balance type', 'नाम/जमा', 'पक्ष'],
    },
    {
      key: 'alias',
      required: false,
      aliases: ['alias', 'short name', 'उपनाम'],
    },
    {
      key: 'isBillWise',
      required: false,
      aliases: ['bill-wise (yes/no)', 'bill-wise', 'bill wise', 'billwise', 'बिल-वाइज़'],
    },
  ],
  parties: [
    {
      key: 'name',
      required: true,
      aliases: [
        'party name',
        'ledger name',
        'name',
        'पार्टी का नाम',
        'पार्टी नाम',
        'नाम',
        'लेजर का नाम',
      ],
    },
    {
      key: 'group',
      required: true,
      aliases: ['under group', 'group', 'group name', 'समूह', 'ग्रुप'],
    },
    {
      key: 'openingBalance',
      required: false,
      aliases: ['opening balance', 'opening bal', 'balance', 'प्रारंभिक शेष', 'ओपनिंग बैलेंस'],
    },
    {
      key: 'side',
      required: false,
      aliases: ['dr/cr', 'side', 'नाम/जमा', 'पक्ष'],
    },
    {
      key: 'gstin',
      required: false,
      aliases: ['gstin', 'gst no', 'gst number', 'जीएसटीआईएन'],
    },
    {
      key: 'pan',
      required: false,
      aliases: ['pan', 'pan no', 'पैन'],
    },
    {
      key: 'state',
      required: false,
      aliases: ['state', 'राज्य'],
    },
    {
      key: 'address',
      required: false,
      aliases: ['address', 'पता'],
    },
    {
      key: 'phone',
      required: false,
      aliases: ['phone', 'mobile', 'mob', 'contact', 'फ़ोन', 'मोबाइल'],
    },
    {
      key: 'email',
      required: false,
      aliases: ['email', 'e-mail', 'ईमेल'],
    },
    {
      key: 'creditPeriodDays',
      required: false,
      aliases: ['credit period (days)', 'credit period', 'credit days', 'क्रेडिट अवधि'],
    },
    {
      key: 'creditLimit',
      required: false,
      aliases: ['credit limit', 'क्रेडिट सीमा'],
    },
  ],
  vouchers: [
    {
      key: 'date',
      required: true,
      aliases: ['date', 'voucher date', 'dt', 'तिथि', 'दिनांक'],
    },
    {
      key: 'voucherType',
      required: true,
      aliases: ['voucher type', 'type', 'vch type', 'वाउचर प्रकार', 'प्रकार'],
    },
    {
      key: 'voucherNo',
      required: false,
      aliases: ['voucher no', 'voucher no.', 'vch no', 'invoice no', 'bill no', 'वाउचर क्र.'],
    },
    {
      key: 'ledger',
      required: true,
      aliases: ['ledger', 'ledger name', 'account', 'particulars', 'लेजर', 'खाता'],
    },
    {
      key: 'debit',
      required: false,
      aliases: ['debit', 'dr', 'debit amount', 'नाम', 'नाम राशि'],
    },
    {
      key: 'credit',
      required: false,
      aliases: ['credit', 'cr', 'credit amount', 'जमा', 'जमा राशि'],
    },
    {
      key: 'narration',
      required: false,
      aliases: ['narration', 'remarks', 'description', 'विवरण'],
    },
    {
      key: 'referenceNo',
      required: false,
      aliases: ['reference no', 'reference no.', 'ref no', 'cheque no', 'संदर्भ क्र.'],
    },
  ],
  bank_statement: [
    {
      key: 'date',
      required: true,
      aliases: ['date', 'txn date', 'value date', 'तिथि', 'दिनांक'],
    },
    {
      key: 'amount',
      required: false,
      aliases: ['amount', 'txn amount', 'राशि'],
    },
    {
      key: 'side',
      required: false,
      aliases: ['dr/cr', 'cr/dr', 'type', 'side', 'नाम/जमा', 'पक्ष'],
    },
    {
      key: 'deposit',
      required: false,
      aliases: ['deposit', 'credit', 'receipt', 'जमा'],
    },
    {
      key: 'withdrawal',
      required: false,
      aliases: ['withdrawal', 'debit', 'payment', 'निकासी'],
    },
    {
      key: 'referenceNo',
      required: false,
      aliases: ['reference no', 'ref no', 'cheque no', 'utr', 'संदर्भ क्र.'],
    },
    {
      key: 'description',
      required: false,
      aliases: ['description', 'particulars', 'narration', 'विवरण'],
    },
  ],
  stock_items: [
    {
      key: 'name',
      required: true,
      aliases: [
        'item name',
        'stock item',
        'product name',
        'sku',
        'name',
        'आइटम का नाम',
        'स्टॉक आइटम',
        'नाम',
      ],
    },
    {
      key: 'unit',
      required: true,
      aliases: ['unit', 'uom', 'unit symbol', 'base unit', 'इकाई', 'यूनिट', 'माप'],
    },
    {
      key: 'stockGroup',
      required: false,
      aliases: ['stock group', 'under group', 'group', 'category', 'स्टॉक ग्रुप', 'समूह', 'ग्रुप'],
    },
    {
      key: 'openingQty',
      required: false,
      aliases: ['opening qty', 'opening quantity', 'op qty', 'qty', 'प्रारंभिक मात्रा', 'मात्रा'],
    },
    {
      key: 'openingRate',
      required: false,
      aliases: ['opening rate', 'op rate', 'rate', 'purchase rate', 'प्रारंभिक दर', 'दर', 'रेट'],
    },
    {
      key: 'hsnCode',
      required: false,
      aliases: ['hsn', 'hsn code', 'hsn/sac', 'एचएसएन', 'एचएसएन कोड'],
    },
    {
      key: 'gstRatePct',
      required: false,
      aliases: ['gst rate %', 'gst rate', 'gst %', 'gst', 'जीएसटी दर', 'जीएसटी %'],
    },
    {
      key: 'reorderLevelQty',
      required: false,
      aliases: ['reorder level', 'reorder qty', 'min qty', 'रीऑर्डर स्तर', 'न्यूनतम मात्रा'],
    },
    {
      key: 'valuationMethod',
      required: false,
      aliases: ['valuation method', 'method', 'मूल्यांकन विधि'],
    },
  ],
};

export function cellToText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return String(val);
  }
  if (val instanceof Date && Number.isFinite(val.getTime())) {
    return val.toISOString();
  }
  return '';
}

function cleanHeader(h: unknown): string {
  return cellToText(h).trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Auto-detects column mapping by matching English and Hindi header aliases.
 */
export function autoDetectColumnMapping(
  kind: ImportBatchKind,
  headers: readonly string[]
): Record<string, number | null> {
  const specs = IMPORT_FIELD_SPECS[kind];
  const normalizedHeaders = headers.map((h) => cleanHeader(h));
  const usedCols = new Set<number>();
  const mapping: Record<string, number | null> = {};

  for (const spec of specs) {
    let foundIdx: number | null = null;
    for (const alias of spec.aliases) {
      const idx = normalizedHeaders.findIndex((h, i) => !usedCols.has(i) && h === alias);
      if (idx >= 0) {
        foundIdx = idx;
        break;
      }
    }
    if (foundIdx === null) {
      for (const alias of spec.aliases) {
        if (alias.length < 3) continue;
        const idx = normalizedHeaders.findIndex((h, i) => !usedCols.has(i) && h.includes(alias));
        if (idx >= 0) {
          foundIdx = idx;
          break;
        }
      }
    }
    if (foundIdx !== null) {
      usedCols.add(foundIdx);
    }
    mapping[spec.key] = foundIdx;
  }

  return mapping;
}

const MONTH_ABBR: Readonly<Record<string, string>> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

/**
 * Parses Excel serial dates, ISO YYYY-MM-DD, dd-mm-yyyy, dd/mm/yyyy, dd-MMM-yyyy, or Date objects.
 */
export function parseFlexibleDate(raw: unknown): IsoDate | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    const y = String(raw.getUTCFullYear()).padStart(4, '0');
    const m = String(raw.getUTCMonth() + 1).padStart(2, '0');
    const d = String(raw.getUTCDate()).padStart(2, '0');
    const candidate = `${y}-${m}-${d}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const serial = Math.floor(raw);
    if (serial < 1 || serial > 2958465) return null;
    // Excel epoch: 1899-12-30 UTC (accounts for Excel's spurious 1900-02-29 leap year for serial >= 60)
    const adjusted = serial < 60 ? serial + 1 : serial;
    const ms = Date.UTC(1899, 11, 30) + adjusted * 86_400_000;
    const dt = new Date(ms);
    const y = String(dt.getUTCFullYear()).padStart(4, '0');
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const candidate = `${y}-${m}-${d}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  const str = cellToText(raw).trim();
  if (!str) return null;

  if (isValidIsoDate(str)) return str;

  // Numeric string Excel serial (e.g. "46113")
  if (/^\d{4,6}$/.test(str)) {
    return parseFlexibleDate(Number(str));
  }

  const slashOrDashDmy = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(str);
  if (slashOrDashDmy) {
    const dd = (slashOrDashDmy[1] ?? '').padStart(2, '0');
    const mm = (slashOrDashDmy[2] ?? '').padStart(2, '0');
    const yyyy = slashOrDashDmy[3] ?? '';
    const dmyCandidate = `${dd}-${mm}-${yyyy}`;
    return parseDisplayDate(dmyCandidate);
  }

  const ymdSlash = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(str);
  if (ymdSlash) {
    const candidate = `${ymdSlash[1] ?? ''}-${(ymdSlash[2] ?? '').padStart(2, '0')}-${(ymdSlash[3] ?? '').padStart(2, '0')}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  const ddMonYyyy = /^(\d{1,2})[\s/\-.]([a-zA-Z]{3})[\s/\-.](\d{4})$/.exec(str);
  if (ddMonYyyy) {
    const mm = MONTH_ABBR[(ddMonYyyy[2] ?? '').toLowerCase()];
    if (mm) {
      const candidate = `${ddMonYyyy[3] ?? ''}-${mm}-${(ddMonYyyy[1] ?? '').padStart(2, '0')}`;
      return isValidIsoDate(candidate) ? candidate : null;
    }
  }

  return null;
}

/**
 * Parses amounts supporting commas, ₹, INR, leading minus, and "(1,000)" accounting brackets.
 */
export function parseFlexibleAmount(
  raw: unknown
): { ok: true; absPaise: Paise; isNegative: boolean } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, absPaise: 0, isNegative: false };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { ok: false };
    const absPaise = toPaise(Math.abs(raw));
    return { ok: true, absPaise, isNegative: raw < 0 && absPaise > 0 };
  }
  let text = cellToText(raw).trim();
  if (!text) return { ok: true, absPaise: 0, isNegative: false };

  let bracketNeg = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    bracketNeg = true;
    text = text.slice(1, -1).trim();
  }
  text = text.replace(/inr|rs\.?/gi, '').trim();
  try {
    const signed = toPaise(text);
    const isNegative = (signed < 0 || bracketNeg) && signed !== 0;
    return { ok: true, absPaise: Math.abs(signed), isNegative };
  } catch {
    return { ok: false };
  }
}

const GROUP_ALIASES: Readonly<Record<string, string>> = {
  देनदार: 'sundry debtors',
  debtors: 'sundry debtors',
  लेनदार: 'sundry creditors',
  creditors: 'sundry creditors',
  बैंक: 'bank accounts',
  bank: 'bank accounts',
  नकद: 'cash-in-hand',
  cash: 'cash-in-hand',
  बिक्री: 'sales accounts',
  sales: 'sales accounts',
  खरीद: 'purchase accounts',
  purchase: 'purchase accounts',
  'अप्रत्यक्ष व्यय': 'indirect expenses',
  'प्रत्यक्ष व्यय': 'direct expenses',
  'अप्रत्यक्ष आय': 'indirect incomes',
  'प्रत्यक्ष आय': 'direct incomes',
  'पूँजी खाता': 'capital account',
  'स्थायी संपत्ति': 'fixed assets',
};

export function resolveGroupByName(
  rawGroup: string,
  groupsByNameKey: ReadonlyMap<string, GroupRecord>
): GroupRecord | null {
  const key = toNameKey(rawGroup);
  if (!key) return null;
  const direct = groupsByNameKey.get(key);
  if (direct) return direct;
  const aliasKey = GROUP_ALIASES[key];
  if (aliasKey) {
    return groupsByNameKey.get(aliasKey) ?? null;
  }
  return null;
}

const VOUCHER_TYPE_ALIASES: Readonly<Record<string, VoucherTypeCode>> = {
  contra: 'CONTRA',
  कॉन्ट्रा: 'CONTRA',
  payment: 'PAYMENT',
  पेमेंट: 'PAYMENT',
  भुगतान: 'PAYMENT',
  receipt: 'RECEIPT',
  रसीद: 'RECEIPT',
  प्राप्ति: 'RECEIPT',
  journal: 'JOURNAL',
  जर्नल: 'JOURNAL',
  sales: 'SALES',
  sale: 'SALES',
  बिक्री: 'SALES',
  सेल्स: 'SALES',
  purchase: 'PURCHASE',
  खरीद: 'PURCHASE',
  परचेज़: 'PURCHASE',
  'credit note': 'CREDIT_NOTE',
  credit_note: 'CREDIT_NOTE',
  'क्रेडिट नोट': 'CREDIT_NOTE',
  'debit note': 'DEBIT_NOTE',
  debit_note: 'DEBIT_NOTE',
  'डेबिट नोट': 'DEBIT_NOTE',
};

export function resolveVoucherTypeCode(rawType: string): VoucherTypeCode | null {
  const key = toNameKey(rawType);
  return VOUCHER_TYPE_ALIASES[key] ?? null;
}

export interface ImportRowError {
  readonly rowNumber: number; // 1-based spreadsheet row number (header = row 1, first data row = row 2)
  readonly keyLabel: string;
  readonly code: string;
  readonly detail: string;
  readonly rawValues: readonly string[];
}

export interface ValidatedLedgerImportItem {
  readonly rowNumber: number;
  readonly name: string;
  readonly alias?: string;
  readonly groupId: string;
  readonly openingBalancePaise: Paise;
  readonly openingBalanceSide: BalanceSide;
  readonly isBillWise: boolean;
  readonly party?: {
    readonly gstin?: string;
    readonly pan?: string;
    readonly state?: string;
    readonly address?: string;
    readonly phone?: string;
    readonly email?: string;
    readonly creditPeriodDays?: number;
    readonly creditLimitPaise?: Paise;
  };
}

export interface LedgerImportDryRun {
  readonly kind: 'ledgers' | 'parties';
  readonly totalRows: number;
  readonly validItems: readonly ValidatedLedgerImportItem[];
  readonly duplicateSkippedRows: number;
  readonly limitSkippedRows: number;
  readonly errors: readonly ImportRowError[];
}

function readCellText(row: readonly unknown[], colIdx: number | null | undefined): string {
  if (colIdx === null || colIdx === undefined || colIdx < 0) return '';
  return cellToText(row[colIdx]).trim();
}

function parseBoolYesNo(val: string): boolean | undefined {
  const norm = val.trim().toLowerCase();
  if (!norm) return undefined;
  if (['yes', 'y', 'true', '1', 'हाँ'].includes(norm)) return true;
  if (['no', 'n', 'false', '0', 'नहीं'].includes(norm)) return false;
  return undefined;
}

function parseSide(raw: string, invert: boolean): BalanceSide | null {
  const norm = raw.trim().toLowerCase();
  let side: BalanceSide = 'Dr';
  if (norm === '' || norm === 'dr' || norm === 'debit' || norm === 'नाम') {
    side = 'Dr';
  } else if (norm === 'cr' || norm === 'credit' || norm === 'जमा') {
    side = 'Cr';
  } else {
    return null;
  }
  if (invert) {
    return side === 'Dr' ? 'Cr' : 'Dr';
  }
  return side;
}

export function validateLedgerImportRows(params: {
  readonly kind: 'ledgers' | 'parties';
  readonly rows: readonly (readonly unknown[])[];
  readonly mapping: ColumnMapping;
  readonly groups: readonly GroupRecord[];
  readonly existingLedgers: readonly LedgerRecord[];
  readonly remainingFreeSlots: number | null; // null when unlimited / premium
  readonly startRowNumber?: number;
}): LedgerImportDryRun {
  const {
    kind,
    rows,
    mapping,
    groups,
    existingLedgers,
    remainingFreeSlots,
    startRowNumber = 2,
  } = params;

  const activeGroups = groups.filter((g) => !g.isDeleted);
  const groupsByNameKey = new Map<string, GroupRecord>(activeGroups.map((g) => [g.nameKey, g]));
  const existingKeys = new Set(existingLedgers.filter((l) => !l.isDeleted).map((l) => l.nameKey));
  const batchSeenKeys = new Set<string>();

  const validItems: ValidatedLedgerImportItem[] = [];
  const errors: ImportRowError[] = [];
  let duplicateSkippedRows = 0;
  let limitSkippedRows = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rowNumber = startRowNumber + i;
    const rawValues = row.map((cell) => cellToText(cell));

    // Ignore completely blank trailing rows
    if (rawValues.every((v) => v.trim() === '')) continue;

    const name = normalizeName(readCellText(row, mapping.name));
    const groupText = readCellText(row, mapping.group);
    if (!name) {
      errors.push({
        rowNumber,
        keyLabel: groupText || `Row ${String(rowNumber)}`,
        code: 'MISSING_LEDGER_NAME',
        detail: 'Ledger / Party name is required',
        rawValues,
      });
      continue;
    }

    const nameKey = toNameKey(name);
    if (existingKeys.has(nameKey) || batchSeenKeys.has(nameKey)) {
      duplicateSkippedRows += 1;
      continue;
    }

    const group = resolveGroupByName(groupText, groupsByNameKey);
    if (!group) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'GROUP_NOT_FOUND',
        detail: `Group "${groupText || '(empty)'}" does not match any existing group`,
        rawValues,
      });
      continue;
    }

    const opRaw =
      mapping.openingBalance !== null && mapping.openingBalance !== undefined
        ? row[mapping.openingBalance]
        : undefined;
    const parsedAmt = parseFlexibleAmount(opRaw);
    if (!parsedAmt.ok) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_AMOUNT',
        detail: `Invalid opening balance "${cellToText(opRaw)}"`,
        rawValues,
      });
      continue;
    }

    const parsedSide = parseSide(readCellText(row, mapping.side), parsedAmt.isNegative);
    if (!parsedSide) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_SIDE',
        detail: `Side must be Dr or Cr`,
        rawValues,
      });
      continue;
    }

    const gstin = readCellText(row, mapping.gstin).toUpperCase() || undefined;
    const pan = readCellText(row, mapping.pan).toUpperCase() || undefined;
    if (gstin && !isValidGstin(gstin)) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_GSTIN',
        detail: `Invalid GSTIN "${gstin}"`,
        rawValues,
      });
      continue;
    }
    if (pan && !isValidPan(pan)) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_PAN',
        detail: `Invalid PAN "${pan}"`,
        rawValues,
      });
      continue;
    }

    const cpText = readCellText(row, mapping.creditPeriodDays);
    let creditPeriodDays: number | undefined;
    if (cpText) {
      const n = Number(cpText);
      if (!Number.isInteger(n) || n < 0) {
        errors.push({
          rowNumber,
          keyLabel: name,
          code: 'INVALID_CREDIT_PERIOD',
          detail: `Invalid credit period "${cpText}"`,
          rawValues,
        });
        continue;
      }
      creditPeriodDays = n;
    }

    const clRaw =
      mapping.creditLimit !== null && mapping.creditLimit !== undefined
        ? row[mapping.creditLimit]
        : undefined;
    const parsedLimit = parseFlexibleAmount(clRaw);
    if (!parsedLimit.ok || parsedLimit.isNegative) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_CREDIT_LIMIT',
        detail: `Invalid credit limit`,
        rawValues,
      });
      continue;
    }

    if (remainingFreeSlots !== null && validItems.length >= remainingFreeSlots) {
      limitSkippedRows += 1;
      continue;
    }

    const billWiseParsed = parseBoolYesNo(readCellText(row, mapping.isBillWise));
    const alias = readCellText(row, mapping.alias) || undefined;
    const state = readCellText(row, mapping.state) || undefined;
    const address = readCellText(row, mapping.address) || undefined;
    const phone = readCellText(row, mapping.phone) || undefined;
    const email = readCellText(row, mapping.email) || undefined;

    const candidate = {
      name,
      alias,
      groupId: group.id,
      openingBalancePaise: parsedAmt.absPaise,
      openingBalanceSide: parsedSide,
      isBillWise:
        billWiseParsed ??
        (group.nameKey === 'sundry debtors' || group.nameKey === 'sundry creditors'),
      party:
        kind === 'parties' ||
        gstin ||
        pan ||
        state ||
        address ||
        phone ||
        email ||
        creditPeriodDays ||
        parsedLimit.absPaise > 0
          ? {
              gstin,
              pan,
              state,
              address,
              phone,
              email,
              creditPeriodDays,
              creditLimitPaise: parsedLimit.absPaise > 0 ? parsedLimit.absPaise : undefined,
            }
          : undefined,
    };

    try {
      prepareLedgerCreate(candidate, groups, existingLedgers);
    } catch (err) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'LEDGER_VALIDATION_FAILED',
        detail: err instanceof Error ? err.message : 'Invalid ledger row',
        rawValues,
      });
      continue;
    }

    batchSeenKeys.add(nameKey);
    validItems.push({
      rowNumber,
      name,
      alias,
      groupId: candidate.groupId,
      openingBalancePaise: candidate.openingBalancePaise,
      openingBalanceSide: candidate.openingBalanceSide,
      isBillWise: candidate.isBillWise,
      party: candidate.party,
    });
  }

  return {
    kind,
    totalRows: validItems.length + duplicateSkippedRows + limitSkippedRows + errors.length,
    validItems,
    duplicateSkippedRows,
    limitSkippedRows,
    errors,
  };
}

export interface ValidatedVoucherImportItem {
  readonly groupKey: string;
  readonly rowNumbers: readonly number[];
  readonly draft: VoucherDraft;
}

export interface VoucherImportDryRun {
  readonly kind: 'vouchers';
  readonly totalRows: number;
  readonly validVouchers: readonly ValidatedVoucherImportItem[];
  readonly duplicateSkippedVouchers: number;
  readonly errors: readonly ImportRowError[];
}

export function validateVoucherImportRows(params: {
  readonly rows: readonly (readonly unknown[])[];
  readonly mapping: ColumnMapping;
  readonly company: CompanyRecord;
  readonly financialYears: readonly FinancialYearRecord[];
  readonly groups: readonly GroupRecord[];
  readonly ledgers: readonly LedgerRecord[];
  readonly existingVoucherNumbersByType?: ReadonlySet<string>;
  readonly lockDateIso?: IsoDate | null;
  readonly startRowNumber?: number;
}): VoucherImportDryRun {
  const {
    rows,
    mapping,
    company,
    financialYears,
    groups,
    ledgers,
    existingVoucherNumbersByType,
    lockDateIso,
    startRowNumber = 2,
  } = params;

  const activeLedgers = ledgers.filter((l) => !l.isDeleted);
  const ledgersByNameKey = new Map<string, LedgerRecord>(activeLedgers.map((l) => [l.nameKey, l]));

  interface RawGroupLine {
    readonly rowNumber: number;
    readonly rawValues: readonly string[];
    readonly ledgerId: string;
    readonly side: BalanceSide;
    readonly amountPaise: Paise;
    readonly narration: string;
    readonly referenceNo: string;
  }

  interface VoucherGroupBucket {
    readonly key: string;
    readonly voucherTypeCode: VoucherTypeCode;
    readonly dateIso: IsoDate;
    readonly voucherNumber?: string;
    readonly lines: RawGroupLine[];
    hasRowError: boolean;
  }

  const buckets = new Map<string, VoucherGroupBucket>();
  const errors: ImportRowError[] = [];
  let nonEmptyRowCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rowNumber = startRowNumber + i;
    const rawValues = row.map((c) => cellToText(c));
    if (rawValues.every((v) => v.trim() === '')) continue;
    nonEmptyRowCount += 1;

    const rawDate =
      mapping.date !== null && mapping.date !== undefined ? row[mapping.date] : undefined;
    const dateIso = parseFlexibleDate(rawDate);
    const rawType = readCellText(row, mapping.voucherType);
    const vTypeCode = resolveVoucherTypeCode(rawType);
    const voucherNo = readCellText(row, mapping.voucherNo);
    const ledgerName = readCellText(row, mapping.ledger);
    const debitRaw =
      mapping.debit !== null && mapping.debit !== undefined ? row[mapping.debit] : undefined;
    const creditRaw =
      mapping.credit !== null && mapping.credit !== undefined ? row[mapping.credit] : undefined;
    const narration = readCellText(row, mapping.narration);
    const referenceNo = readCellText(row, mapping.referenceNo);

    const bucketKey = voucherNo
      ? `${vTypeCode ?? rawType}__${dateIso ?? cellToText(rawDate)}__${voucherNo.toLowerCase()}`
      : `SINGLE__${String(rowNumber)}`;

    const failRow = (code: string, detail: string) => {
      errors.push({
        rowNumber,
        keyLabel: voucherNo || ledgerName || `Row ${String(rowNumber)}`,
        code,
        detail,
        rawValues,
      });
      const existingBucket = buckets.get(bucketKey);
      if (existingBucket) {
        existingBucket.hasRowError = true;
      }
    };

    if (!dateIso) {
      failRow('INVALID_DATE', `Invalid date "${cellToText(rawDate)}"`);
      continue;
    }
    if (!vTypeCode) {
      failRow('INVALID_VOUCHER_TYPE', `Unknown voucher type "${rawType || '(empty)'}"`);
      continue;
    }

    const ledger = ledgersByNameKey.get(toNameKey(ledgerName));
    if (!ledger) {
      failRow('LEDGER_NOT_FOUND', `Ledger "${ledgerName || '(empty)'}" not found`);
      continue;
    }

    const drAmt = parseFlexibleAmount(debitRaw);
    const crAmt = parseFlexibleAmount(creditRaw);
    if (!drAmt.ok || drAmt.isNegative || !crAmt.ok || crAmt.isNegative) {
      failRow('INVALID_AMOUNT', 'Debit/Credit amounts must be non-negative valid numbers');
      continue;
    }

    if (
      (drAmt.absPaise > 0 && crAmt.absPaise > 0) ||
      (drAmt.absPaise === 0 && crAmt.absPaise === 0)
    ) {
      failRow(
        'INVALID_DR_CR_LINE',
        'Each row must have exactly one positive Debit or Credit amount'
      );
      continue;
    }

    const line: RawGroupLine = {
      rowNumber,
      rawValues,
      ledgerId: ledger.id,
      side: drAmt.absPaise > 0 ? 'Dr' : 'Cr',
      amountPaise: drAmt.absPaise > 0 ? drAmt.absPaise : crAmt.absPaise,
      narration,
      referenceNo,
    };

    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.lines.push(line);
    } else {
      buckets.set(bucketKey, {
        key: bucketKey,
        voucherTypeCode: vTypeCode,
        dateIso,
        voucherNumber: voucherNo || undefined,
        lines: [line],
        hasRowError: false,
      });
    }
  }

  const validVouchers: ValidatedVoucherImportItem[] = [];
  let duplicateSkippedVouchers = 0;

  for (const bucket of buckets.values()) {
    if (bucket.hasRowError) continue;

    if (bucket.voucherNumber && existingVoucherNumbersByType) {
      const dupKey = `${bucket.voucherTypeCode}__${bucket.voucherNumber.toLowerCase()}`;
      if (existingVoucherNumbersByType.has(dupKey)) {
        duplicateSkippedVouchers += 1;
        continue;
      }
    }

    const entries: VoucherEntryDraft[] = bucket.lines.map((l) => ({
      ledgerId: l.ledgerId,
      amountPaise: l.amountPaise,
      side: l.side,
    }));
    const firstNarration = bucket.lines.find((l) => l.narration)?.narration ?? '';
    const firstRef = bucket.lines.find((l) => l.referenceNo)?.referenceNo || undefined;

    const draft: VoucherDraft = {
      voucherTypeCode: bucket.voucherTypeCode,
      dateIso: bucket.dateIso,
      voucherNumber: bucket.voucherNumber,
      referenceNo: firstRef,
      narration: firstNarration,
      entries,
    };

    const result = validateVoucher(draft, {
      company,
      financialYears,
      groups,
      ledgers,
      lockDateIso,
    });

    if (!result.valid) {
      const firstIssue: VoucherIssueCode | 'INVALID_VOUCHER' =
        result.errors[0]?.code ?? 'INVALID_VOUCHER';
      const firstRow = bucket.lines[0];
      errors.push({
        rowNumber: firstRow?.rowNumber ?? startRowNumber,
        keyLabel: bucket.voucherNumber ?? bucket.dateIso,
        code: firstIssue,
        detail: `${bucket.voucherTypeCode} ${bucket.voucherNumber ?? ''} validation failed: ${firstIssue}`,
        rawValues: firstRow?.rawValues ?? [],
      });
      continue;
    }

    validVouchers.push({
      groupKey: bucket.key,
      rowNumbers: bucket.lines.map((l) => l.rowNumber),
      draft,
    });
  }

  return {
    kind: 'vouchers',
    totalRows: nonEmptyRowCount,
    validVouchers,
    duplicateSkippedVouchers,
    errors,
  };
}

export interface BankStatementImportDryRun {
  readonly kind: 'bank_statement';
  readonly totalRows: number;
  readonly lines: readonly BankStatementLine[];
  readonly errors: readonly ImportRowError[];
}

export function validateBankStatementImportRows(params: {
  readonly rows: readonly (readonly unknown[])[];
  readonly mapping: ColumnMapping;
  readonly startRowNumber?: number;
}): BankStatementImportDryRun {
  const { rows, mapping, startRowNumber = 2 } = params;
  const lines: BankStatementLine[] = [];
  const errors: ImportRowError[] = [];
  let nonEmpty = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rowNumber = startRowNumber + i;
    const rawValues = row.map((c) => cellToText(c));
    if (rawValues.every((v) => v.trim() === '')) continue;
    nonEmpty += 1;

    const rawDate =
      mapping.date !== null && mapping.date !== undefined ? row[mapping.date] : undefined;
    const dateIso = parseFlexibleDate(rawDate);
    if (!dateIso) {
      errors.push({
        rowNumber,
        keyLabel: cellToText(rawDate),
        code: 'INVALID_DATE',
        detail: `Invalid transaction date "${cellToText(rawDate)}"`,
        rawValues,
      });
      continue;
    }

    const refNo = readCellText(row, mapping.referenceNo) || undefined;
    const description = readCellText(row, mapping.description) || refNo || 'Statement entry';

    let amountPaise = 0;
    let bookSide: BalanceSide = 'Dr';

    const hasDepositWithdrawal =
      (mapping.deposit !== null && mapping.deposit !== undefined) ||
      (mapping.withdrawal !== null && mapping.withdrawal !== undefined);

    if (hasDepositWithdrawal && (mapping.amount === null || mapping.amount === undefined)) {
      const depRaw =
        mapping.deposit !== null && mapping.deposit !== undefined
          ? row[mapping.deposit]
          : undefined;
      const wdRaw =
        mapping.withdrawal !== null && mapping.withdrawal !== undefined
          ? row[mapping.withdrawal]
          : undefined;
      const dep = parseFlexibleAmount(depRaw);
      const wd = parseFlexibleAmount(wdRaw);
      if (!dep.ok || dep.isNegative || !wd.ok || wd.isNegative) {
        errors.push({
          rowNumber,
          keyLabel: dateIso,
          code: 'INVALID_AMOUNT',
          detail: 'Deposit/Withdrawal amount is invalid',
          rawValues,
        });
        continue;
      }
      if ((dep.absPaise > 0 && wd.absPaise > 0) || (dep.absPaise === 0 && wd.absPaise === 0)) {
        errors.push({
          rowNumber,
          keyLabel: dateIso,
          code: 'INVALID_AMOUNT',
          detail: 'Provide either Deposit or Withdrawal (> 0)',
          rawValues,
        });
        continue;
      }
      amountPaise = dep.absPaise > 0 ? dep.absPaise : wd.absPaise;
      bookSide = dep.absPaise > 0 ? 'Dr' : 'Cr';
    } else {
      const amtRaw =
        mapping.amount !== null && mapping.amount !== undefined ? row[mapping.amount] : undefined;
      const parsed = parseFlexibleAmount(amtRaw);
      if (!parsed.ok || parsed.absPaise <= 0) {
        errors.push({
          rowNumber,
          keyLabel: dateIso,
          code: 'INVALID_AMOUNT',
          detail: `Invalid amount "${cellToText(amtRaw)}"`,
          rawValues,
        });
        continue;
      }
      const parsedSide = parseSide(readCellText(row, mapping.side), parsed.isNegative);
      if (!parsedSide) {
        errors.push({
          rowNumber,
          keyLabel: dateIso,
          code: 'INVALID_SIDE',
          detail: 'Dr/Cr side must be Dr or Cr',
          rawValues,
        });
        continue;
      }
      amountPaise = parsed.absPaise;
      bookSide = parsedSide;
    }

    lines.push({
      id: `imp_stmt_${String(rowNumber)}`,
      dateIso,
      description,
      referenceNo: refNo,
      amountPaise,
      bookSide,
    });
  }

  return {
    kind: 'bank_statement',
    totalRows: nonEmpty,
    lines,
    errors,
  };
}

export function sumVoucherDraftPaise(draft: VoucherDraft): Paise {
  return draft.entries.reduce(
    (sum, e) => (e.side === 'Dr' ? addPaise(sum, e.amountPaise) : sum),
    0
  );
}

export interface ValidatedStockItemImportItem {
  readonly rowNumber: number;
  readonly name: string;
  readonly stockGroupId?: string;
  readonly unitId: string;
  readonly openingQtyMilli: number;
  readonly openingRatePaise: Paise;
  readonly openingValuePaise: Paise;
  readonly hsnCode?: string;
  readonly gstRateBps?: number;
  readonly reorderLevelMilli?: number;
  readonly valuationMethod?: StockValuationMethod;
}

export interface StockItemImportDryRun {
  readonly kind: 'stock_items';
  readonly totalRows: number;
  readonly validItems: readonly ValidatedStockItemImportItem[];
  readonly duplicateSkippedRows: number;
  readonly errors: readonly ImportRowError[];
}

function parseOptionalQtyMilli(raw: unknown): { ok: true; value: number } | { ok: false } {
  const txt = cellToText(raw).trim();
  if (!txt) return { ok: true, value: 0 };
  try {
    return { ok: true, value: toQtyMilli(txt) };
  } catch {
    return { ok: false };
  }
}

function parseValuationMethodCell(raw: string): StockValuationMethod | null | undefined {
  const norm = raw.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!norm) return undefined;
  if (norm === 'weighted average' || norm === 'average' || norm === 'avg') {
    return 'weighted_average';
  }
  if (norm === 'fifo') return 'fifo';
  return null;
}

export function validateStockItemImportRows(params: {
  readonly rows: readonly (readonly unknown[])[];
  readonly mapping: ColumnMapping;
  readonly units: readonly UnitRecord[];
  readonly stockGroups: readonly StockGroupRecord[];
  readonly existingItems: readonly StockItemRecord[];
  readonly startRowNumber?: number;
}): StockItemImportDryRun {
  const { rows, mapping, units, stockGroups, existingItems, startRowNumber = 2 } = params;

  const activeUnits = units.filter((u) => !u.isDeleted);
  const unitsById = new Map(activeUnits.map((u) => [u.id, u]));
  const unitByKey = new Map<string, UnitRecord>();
  for (const u of activeUnits) {
    unitByKey.set(toNameKey(u.symbol), u);
    if (!unitByKey.has(u.nameKey)) {
      unitByKey.set(u.nameKey, u);
    }
  }

  const groupByKey = new Map(stockGroups.filter((g) => !g.isDeleted).map((g) => [g.nameKey, g]));
  const existingKeys = new Set(existingItems.filter((i) => !i.isDeleted).map((i) => i.nameKey));
  const seenKeys = new Set<string>();

  const validItems: ValidatedStockItemImportItem[] = [];
  const errors: ImportRowError[] = [];
  let duplicateSkippedRows = 0;
  let totalRows = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const rowNumber = startRowNumber + i;
    const rawValues = row.map((cell) => cellToText(cell));
    if (rawValues.every((v) => v.trim() === '')) continue;
    totalRows += 1;

    const name = normalizeName(readCellText(row, mapping.name));
    if (!name) {
      errors.push({
        rowNumber,
        keyLabel: `Row ${String(rowNumber)}`,
        code: 'MISSING_ITEM_NAME',
        detail: 'Stock item name is required',
        rawValues,
      });
      continue;
    }

    const nameKey = toNameKey(name);
    if (existingKeys.has(nameKey) || seenKeys.has(nameKey)) {
      duplicateSkippedRows += 1;
      continue;
    }

    const unitText = readCellText(row, mapping.unit);
    const matchedUnit = unitText ? unitByKey.get(toNameKey(unitText)) : undefined;
    if (!matchedUnit) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: unitText ? 'UNIT_NOT_FOUND' : 'MISSING_UNIT',
        detail: unitText
          ? `Unit "${unitText}" does not match any existing unit`
          : 'Unit is required for stock item',
        rawValues,
      });
      continue;
    }

    const groupText = readCellText(row, mapping.stockGroup);
    let stockGroupId: string | undefined;
    if (groupText) {
      const matchedGroup = groupByKey.get(toNameKey(groupText));
      if (!matchedGroup) {
        errors.push({
          rowNumber,
          keyLabel: name,
          code: 'STOCK_GROUP_NOT_FOUND',
          detail: `Stock Group "${groupText}" does not match any existing stock group`,
          rawValues,
        });
        continue;
      }
      stockGroupId = matchedGroup.id;
    }

    const qtyRaw =
      mapping.openingQty !== null && mapping.openingQty !== undefined
        ? row[mapping.openingQty]
        : undefined;
    const parsedQty = parseOptionalQtyMilli(qtyRaw);
    if (!parsedQty.ok) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_QTY',
        detail: `Invalid opening quantity "${cellToText(qtyRaw)}"`,
        rawValues,
      });
      continue;
    }

    const rateRaw =
      mapping.openingRate !== null && mapping.openingRate !== undefined
        ? row[mapping.openingRate]
        : undefined;
    const parsedRate = parseFlexibleAmount(rateRaw);
    if (!parsedRate.ok || parsedRate.isNegative) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_RATE',
        detail: `Invalid opening rate "${cellToText(rateRaw)}"`,
        rawValues,
      });
      continue;
    }

    const gstText = readCellText(row, mapping.gstRatePct).replace(/%/g, '').trim();
    let gstRateBps: number | undefined;
    if (gstText) {
      const gstPct = Number(gstText);
      if (!Number.isFinite(gstPct) || gstPct < 0 || gstPct > 100) {
        errors.push({
          rowNumber,
          keyLabel: name,
          code: 'INVALID_GST_RATE',
          detail: `Invalid GST rate "${gstText}"`,
          rawValues,
        });
        continue;
      }
      gstRateBps = Math.round(gstPct * 100);
    }

    const reorderRaw =
      mapping.reorderLevelQty !== null && mapping.reorderLevelQty !== undefined
        ? row[mapping.reorderLevelQty]
        : undefined;
    const parsedReorder = parseOptionalQtyMilli(reorderRaw);
    if (!parsedReorder.ok) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_REORDER_LEVEL',
        detail: `Invalid reorder level "${cellToText(reorderRaw)}"`,
        rawValues,
      });
      continue;
    }

    const methodText = readCellText(row, mapping.valuationMethod);
    const valuationMethod = parseValuationMethodCell(methodText);
    if (valuationMethod === null) {
      errors.push({
        rowNumber,
        keyLabel: name,
        code: 'INVALID_VALUATION_METHOD',
        detail: `Invalid valuation method "${methodText}" (expected Weighted Average or FIFO)`,
        rawValues,
      });
      continue;
    }

    const baseQtyMilli = convertToBaseQtyMilli(parsedQty.value, matchedUnit.id, unitsById);
    const reorderBaseMilli =
      cellToText(reorderRaw).trim() === ''
        ? undefined
        : convertToBaseQtyMilli(parsedReorder.value, matchedUnit.id, unitsById);
    const openingValuePaise = computeStockLineAmountPaise(parsedQty.value, parsedRate.absPaise, 0);
    const ratePerBaseUnit =
      baseQtyMilli > 0 && baseQtyMilli !== parsedQty.value
        ? Math.round((openingValuePaise * QTY_SCALE_FACTOR) / baseQtyMilli)
        : parsedRate.absPaise;

    seenKeys.add(nameKey);
    validItems.push({
      rowNumber,
      name,
      stockGroupId,
      unitId: matchedUnit.id,
      openingQtyMilli: baseQtyMilli,
      openingRatePaise: ratePerBaseUnit,
      openingValuePaise,
      hsnCode: readCellText(row, mapping.hsnCode) || undefined,
      gstRateBps,
      reorderLevelMilli: reorderBaseMilli,
      valuationMethod,
    });
  }

  return {
    kind: 'stock_items',
    totalRows,
    validItems,
    duplicateSkippedRows,
    errors,
  };
}

const QTY_SCALE_FACTOR = 1000;
