import { addPaise, formatINR, roundHalfUpRatio, subPaise, toPaise } from '../../core/money';

export type AssistantLang = 'en' | 'hi';

export interface AssistantContext {
  readonly language: AssistantLang;
  readonly mode: 'company' | 'simple' | 'chooser';
  readonly routePath: string;
  readonly companyName?: string;
}

export interface AssistantAction {
  readonly label: string;
  readonly route: string;
}

export interface AssistantReply {
  readonly title: string;
  readonly body: string;
  readonly bullets?: readonly string[];
  readonly actions?: readonly AssistantAction[];
  readonly disclaimer?: string;
  readonly source: 'built-in' | 'gemini';
}

const GEMINI_KEY_STORAGE = 'hisaabpro.ai.geminiKey';

export function getStoredGeminiApiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (!clean) {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    }
  } catch {
    // Ignore storage error cleanly
  }
}

function tryCalculateGst(query: string, lang: AssistantLang): AssistantReply | null {
  const lower = query.toLowerCase();
  if (!lower.includes('gst') && !lower.includes('igst') && !lower.includes('cgst')) {
    return null;
  }

  const pctMatch = /(\d+(?:\.\d+)?)\s*%/.exec(lower);
  if (!pctMatch) return null;

  const ratePct = Number(pctMatch[1]);
  if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 40) return null;

  const strippedPct = lower.replace(pctMatch[0], ' ');
  const amtMatch = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)/.exec(strippedPct);
  if (!amtMatch) return null;

  let baseInputPaise = 0;
  try {
    baseInputPaise = toPaise(amtMatch[1] ?? '');
  } catch {
    return null;
  }
  if (baseInputPaise <= 0) return null;

  const rateBps = Math.round(ratePct * 100);
  const isInclusive =
    lower.includes('inclusive') ||
    lower.includes('including') ||
    lower.includes('included') ||
    lower.includes('shamil') ||
    lower.includes('साहित') ||
    lower.includes('सहित');

  let taxablePaise: number;
  let taxPaise: number;
  let totalPaise: number;

  if (isInclusive) {
    totalPaise = baseInputPaise;
    taxablePaise = roundHalfUpRatio(totalPaise, 10000, 10000 + rateBps);
    taxPaise = subPaise(totalPaise, taxablePaise);
  } else {
    taxablePaise = baseInputPaise;
    taxPaise = roundHalfUpRatio(taxablePaise, rateBps, 10000);
    totalPaise = addPaise(taxablePaise, taxPaise);
  }

  const cgst = Math.floor(taxPaise / 2);
  const sgst = taxPaise - cgst;
  const halfPct = (ratePct / 2).toFixed(ratePct % 2 === 0 ? 0 : 2);

  if (lang === 'hi') {
    return {
      title: `GST गणना (${String(ratePct)}% ${isInclusive ? 'GST सहित / Inclusive' : 'GST अलग / Exclusive'})`,
      body: isInclusive
        ? `${formatINR(totalPaise)} कुल बिल में ${String(ratePct)}% GST शामिल मानते हुए पूरा विवरण नीचे है:`
        : `${formatINR(taxablePaise)} पर ${String(ratePct)}% GST जोड़ने का पूरा विवरण नीचे है:`,
      bullets: [
        `कर योग्य मूल्य (Taxable Value): ${formatINR(taxablePaise)}`,
        `एक ही राज्य (Intra-state): CGST (${halfPct}%) = ${formatINR(cgst)} + SGST (${halfPct}%) = ${formatINR(sgst)}`,
        `दूसरे राज्य (Inter-state): IGST (${String(ratePct)}%) = ${formatINR(taxPaise)}`,
        `कुल बिल राशि (Grand Total): ${formatINR(totalPaise)}`,
      ],
      actions: [
        { label: 'All Bills खोलें', route: '/bills' },
        { label: 'GST Summary देखें', route: '/reports/gst-summary' },
      ],
      disclaimer: 'कृपया GST दरें और HSN नियम अपने चार्टर्ड अकाउंटेंट (CA) से सत्यापित करें।',
      source: 'built-in',
    };
  }

  return {
    title: `GST Breakdown (${String(ratePct)}% ${isInclusive ? 'Tax-Inclusive' : 'Tax-Exclusive'})`,
    body: isInclusive
      ? `Back-calculating ${String(ratePct)}% GST from ${formatINR(totalPaise)} gross invoice amount:`
      : `Adding ${String(ratePct)}% GST on ${formatINR(taxablePaise)} taxable amount:`,
    bullets: [
      `Taxable Value: ${formatINR(taxablePaise)}`,
      `Intra-State (Same State): CGST (${halfPct}%) = ${formatINR(cgst)} + SGST (${halfPct}%) = ${formatINR(sgst)}`,
      `Inter-State (Different State): IGST (${String(ratePct)}%) = ${formatINR(taxPaise)}`,
      `Grand Total: ${formatINR(totalPaise)}`,
    ],
    actions: [
      { label: 'Open All Bills', route: '/bills' },
      { label: 'Open GST Summary', route: '/reports/gst-summary' },
    ],
    disclaimer: 'Please verify final GST rates & HSN rules with your Chartered Accountant (CA).',
    source: 'built-in',
  };
}

function tryCalculateTds(query: string, lang: AssistantLang): AssistantReply | null {
  const lower = query.toLowerCase();
  if (
    !lower.includes('tds') &&
    !lower.includes('194c') &&
    !lower.includes('194j') &&
    !lower.includes('194i') &&
    !lower.includes('194h') &&
    !lower.includes('194q')
  ) {
    return null;
  }

  const amtMatch = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)/.exec(lower.replace(/194[a-z]?/g, ' '));
  if (!amtMatch) return null;

  let grossPaise = 0;
  try {
    grossPaise = toPaise(amtMatch[1] ?? '');
  } catch {
    return null;
  }
  if (grossPaise <= 0) return null;

  let section = '194C (Contractor — Ind/HUF)';
  let rateBps = 100;
  if (lower.includes('194j')) {
    section = '194J (Professional / Technical Fees)';
    rateBps = lower.includes('tech') || lower.includes('2%') ? 200 : 1000;
  } else if (lower.includes('194i') || lower.includes('rent')) {
    section = '194I (Rent — Land/Building)';
    rateBps = 1000;
  } else if (lower.includes('194h') || lower.includes('comm')) {
    section = '194H (Commission / Brokerage)';
    rateBps = 200;
  } else if (lower.includes('194q')) {
    section = '194Q (Purchase of Goods > ₹50L)';
    rateBps = 10;
  } else if (lower.includes('company') || lower.includes('2%')) {
    section = '194C (Contractor — Company/Firm)';
    rateBps = 200;
  }

  const withoutPan =
    lower.includes('without pan') || lower.includes('no pan') || lower.includes('bina pan');
  if (withoutPan) {
    rateBps = 2000;
    section = `${section} [No PAN u/s 206AA]`;
  }

  const tdsPaise = roundHalfUpRatio(grossPaise, rateBps, 10000);
  const netPayablePaise = subPaise(grossPaise, tdsPaise);
  const pctStr = (rateBps / 100).toFixed(rateBps % 100 === 0 ? 0 : 1);

  if (lang === 'hi') {
    return {
      title: `TDS गणना — धारा ${section}`,
      body: `${formatINR(grossPaise)} के भुगतान पर ${pctStr}% की दर से TDS:`,
      bullets: [
        `Dr खर्चा / पार्टी खाता: ${formatINR(grossPaise)}`,
        `Cr TDS Payable (${pctStr}%): ${formatINR(tdsPaise)}`,
        `Cr बैंक / नकद (पार्टी को शुद्ध भुगतान): ${formatINR(netPayablePaise)}`,
        `नोट: PAN न होने पर धारा 206AA के तहत 20% TDS कटता है।`,
      ],
      actions: [{ label: 'TDS रिपोर्ट देखें', route: '/reports/tds' }],
      disclaimer: 'TDS कटौती से पहले कृपया अपने CA से नवीनतम सीमा और दरें सत्यापित करें।',
      source: 'built-in',
    };
  }

  return {
    title: `TDS Calculation — Section ${section}`,
    body: `At ${pctStr}% TDS on ${formatINR(grossPaise)} gross payment:`,
    bullets: [
      `Dr Expense / Party A/c: ${formatINR(grossPaise)}`,
      `Cr TDS Payable (${pctStr}%): ${formatINR(tdsPaise)}`,
      `Cr Bank / Cash (Net Payable to Party): ${formatINR(netPayablePaise)}`,
      `Rule: Without valid PAN, Section 206AA applies 20% TDS.`,
    ],
    actions: [{ label: 'Open TDS Reports', route: '/reports/tds' }],
    disclaimer: 'Disclaimer: Please verify current TDS thresholds & sections with your CA.',
    source: 'built-in',
  };
}

interface KnowledgeTopic {
  readonly id: string;
  readonly keywords: readonly string[];
  readonly buildReply: (query: string, ctx: AssistantContext) => AssistantReply;
}

function buildSpecificJournalEntry(query: string, lang: AssistantLang): AssistantReply | null {
  const q = query.toLowerCase();
  const entries: readonly {
    readonly match: readonly string[];
    readonly enTitle: string;
    readonly hiTitle: string;
    readonly dr: string;
    readonly cr: string;
    readonly voucher: string;
    readonly enNote: string;
    readonly hiNote: string;
  }[] = [
    {
      match: ['rent', 'kiraya', 'किराया'],
      enTitle: 'Journal Entry: Shop / Office Rent Paid',
      hiTitle: 'जर्नल एंट्री: दुकान / ऑफिस किराया भुगतान',
      dr: 'Rent Expense A/c (Indirect Expenses)',
      cr: 'Cash / Bank A/c',
      voucher: 'F5 Payment',
      enNote: 'Use F5 Payment voucher in HisaabPro (or Paisa Diya in Aasaan Mode).',
      hiNote: 'HisaabPro में F5 Payment वाउचर (या आसान मोड में "पैसा दिया") का उपयोग करें।',
    },
    {
      match: ['salary', 'wages', 'staff', 'vetan', 'वेतन'],
      enTitle: 'Journal Entry: Staff Salary Paid',
      hiTitle: 'जर्नल एंट्री: स्टाफ वेतन भुगतान',
      dr: 'Salary Expense A/c (Indirect Expenses)',
      cr: 'Bank / Cash A/c',
      voucher: 'F5 Payment',
      enNote: 'Salary increases expense (Debit) and reduces Cash/Bank (Credit).',
      hiNote: 'वेतन खर्चा बढ़ने पर Dr और बैंक/नकद कम होने पर Cr होता है।',
    },
    {
      match: ['capital', 'invest', 'shuru', 'पूंजी'],
      enTitle: 'Journal Entry: Capital Introduced by Owner',
      hiTitle: 'जर्नल एंट्री: मालिक द्वारा व्यापार में पूंजी (Capital) लगाना',
      dr: 'Cash / Bank A/c',
      cr: 'Capital A/c (Capital Account)',
      voucher: 'F6 Receipt',
      enNote: 'Record in F6 Receipt since business receives money from proprietor.',
      hiNote: 'व्यापार में पैसा आने पर F6 Receipt वाउचर में दर्ज करें।',
    },
    {
      match: ['deposit', 'withdraw', 'bank transfer', 'contra', 'jama', 'nikala', 'बैंक में जमा'],
      enTitle: 'Journal Entry: Cash Deposited / Withdrawn (Bank <-> Cash)',
      hiTitle: 'जर्नल एंट्री: बैंक में नकद जमा या निकासी',
      dr: 'Deposit: Bank A/c | Withdraw: Cash A/c',
      cr: 'Deposit: Cash A/c | Withdraw: Bank A/c',
      voucher: 'F4 Contra',
      enNote: 'Always use F4 Contra for Cash-to-Bank, Bank-to-Cash, or Bank-to-Bank transfers.',
      hiNote: 'Cash व Bank के बीच लेन-देन के लिए हमेशा F4 Contra वाउचर चुनें।',
    },
    {
      match: ['depreciation', 'ghisawat', 'मूल्यह्रास'],
      enTitle: 'Journal Entry: Depreciation on Fixed Asset',
      hiTitle: 'जर्नल एंट्री: स्थायी संपत्ति पर मूल्यह्रास (Depreciation)',
      dr: 'Depreciation A/c (Indirect Expenses)',
      cr: 'Fixed Asset A/c (e.g. Machinery / Furniture)',
      voucher: 'F7 Journal',
      enNote: 'Non-cash adjustment entry — enter using F7 Journal.',
      hiNote: 'नकद रहित समायोजन होने से इसे F7 Journal में दर्ज करें।',
    },
    {
      match: ['bad debt', 'dooba', 'dubat', 'डूबंत'],
      enTitle: 'Journal Entry: Bad Debts Written Off',
      hiTitle: 'जर्नल एंट्री: डूबंत ऋण (Bad Debts)',
      dr: 'Bad Debts A/c (Indirect Expenses)',
      cr: 'Customer / Debtor A/c',
      voucher: 'F7 Journal',
      enNote: 'Reduces customer receivable balance and records expense.',
      hiNote: 'इससे ग्राहक का बकाया कम होता है और खर्चा दर्ज हो जाता है।',
    },
    {
      match: ['credit note', 'sales return', 'wapsi', 'बिक्री वापसी'],
      enTitle: 'Journal Entry: Sales Return (Credit Note)',
      hiTitle: 'जर्नल एंट्री: बिक्री वापसी (Credit Note)',
      dr: 'Sales Account (+ Output GST reversal)',
      cr: 'Customer A/c',
      voucher: 'Ctrl+F8 Credit Note',
      enNote: 'Reverses revenue & GST output liability cleanly.',
      hiNote: 'इससे बिक्री और Output GST दोनों सही से कम हो जाते हैं।',
    },
    {
      match: ['debit note', 'purchase return', 'खरीद वापसी'],
      enTitle: 'Journal Entry: Purchase Return (Debit Note)',
      hiTitle: 'जर्नल एंट्री: खरीद वापसी (Debit Note)',
      dr: 'Supplier A/c',
      cr: 'Purchase Account (+ Input GST reversal)',
      voucher: 'Ctrl+F9 Debit Note',
      enNote: 'Reduces supplier payable balance & input tax credit.',
      hiNote: 'इससे सप्लायर को देना बकाया और Input GST कम हो जाते हैं।',
    },
  ];

  for (const item of entries) {
    if (item.match.some((kw) => q.includes(kw))) {
      return {
        title: lang === 'hi' ? item.hiTitle : item.enTitle,
        body: lang === 'hi' ? item.hiNote : item.enNote,
        bullets: [
          `Dr (नाम): ${item.dr}`,
          `Cr (जमा): ${item.cr}`,
          `${lang === 'hi' ? 'सुझावित वाउचर' : 'Voucher Type'}: ${item.voucher}`,
        ],
        actions: [{ label: lang === 'hi' ? 'Vouchers खोलें' : 'Open Vouchers', route: '/vouchers' }],
        source: 'built-in',
      };
    }
  }
  return null;
}

const KNOWLEDGE_TOPICS: readonly KnowledgeTopic[] = [
  {
    id: 'opening_balance_diff',
    keywords: ['opening balance', 'difference in opening', 'opening diff', 'शुरुआती अंतर'],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: '"Difference in Opening Balances" क्यों दिखता है?',
            body: 'दोहरी प्रविष्टि (Double-Entry) में सभी खातों के शुरुआती नाम (Dr) और जमा (Cr) का कुल योग बराबर होना ज़रूरी है।',
            bullets: [
              'जब कुल Opening Dr और Opening Cr अलग होते हैं, तो अंतर Balance Sheet में "Difference in Opening Balances" के रूप में दिखता है।',
              'इसे ठीक करने के लिए Masters -> Ledgers में जाकर अपनी Capital, Cash, Bank और पुराने ग्राहकों/सप्लायर्स के सही Opening Balance (Dr/Cr) दर्ज करें।',
              'ध्यान रखें: Capital और Loans/Creditors सामान्यतः Cr होते हैं; Cash, Bank, Fixed Assets और Debtors Dr होते हैं।',
            ],
            actions: [
              { label: 'Masters खोलें', route: '/masters' },
              { label: 'Balance Sheet देखें', route: '/reports/balance-sheet' },
            ],
            source: 'built-in',
          }
        : {
            title: 'How to Fix "Difference in Opening Balances"',
            body: 'In double-entry accounting, total Opening Debit (Dr) balances across all ledgers must equal total Opening Credit (Cr) balances.',
            bullets: [
              'When Opening Dr ≠ Opening Cr, HisaabPro automatically displays the gap as "Difference in Opening Balances" on the Balance Sheet.',
              'Go to Masters -> Ledgers and verify opening sides: Assets & Sundry Debtors are Dr; Capital, Loans & Sundry Creditors are Cr.',
              'Once total Opening Dr equals total Opening Cr, the difference disappears automatically.',
            ],
            actions: [
              { label: 'Open Masters', route: '/masters' },
              { label: 'Open Balance Sheet', route: '/reports/balance-sheet' },
            ],
            source: 'built-in',
          },
  },
  {
    id: 'trial_balance_mismatch',
    keywords: [
      'trial balance',
      'balance sheet',
      'pnl',
      'profit',
      'mismatch',
      'equal',
      'बराबर',
      'ट्रायल',
    ],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'Trial Balance / P&L / Balance Sheet समस्या समाधान',
            body: 'HisaabPro में हर सेव वाउचर ΣDr = ΣCr नियम का पालन करता है, फिर भी अंतर दिखने पर ये जाँचें:',
            bullets: [
              '1. Opening Balances का कुल Dr और Cr बराबर रखें (वरना Balance Sheet अंतर दिखाएगी)।',
              '2. सही Group चुनें: Direct Expenses/Purchase/Sales Gross Profit पर असर डालते हैं; Indirect Expenses Net Profit पर।',
              '3. किसी भी ग्रुप या लेजर पर क्लिक करके Voucher तक Drill-Down करें और Esc से वापस आएँ।',
            ],
            actions: [
              { label: 'Trial Balance खोलें', route: '/reports/trial-balance' },
              { label: 'Profit & Loss देखें', route: '/reports/profit-loss' },
            ],
            source: 'built-in',
          }
        : {
            title: 'Trial Balance, P&L & Balance Sheet Troubleshooting',
            body: 'Every saved voucher enforces ΣDr = ΣCr. Check these points if totals look unexpected:',
            bullets: [
              '1. Verify Opening Dr equals Opening Cr in Masters -> Ledgers.',
              '2. Verify Group Classification: Purchase/Sales/Direct items calculate Gross Profit; Indirect items affect Net Profit.',
              '3. Closing Stock flows automatically from Inventory Stock-in-Hand into Trading P&L & Balance Sheet.',
              '4. Click any Group -> Ledger -> Voucher to drill down, then press Esc to step back.',
            ],
            actions: [
              { label: 'Open Trial Balance', route: '/reports/trial-balance' },
              { label: 'Open Balance Sheet', route: '/reports/balance-sheet' },
            ],
            source: 'built-in',
          },
  },
  {
    id: 'journal_cash_error',
    keywords: [
      'journal',
      'cash not allowed',
      'f7',
      'contra',
      'f4',
      'payment',
      'f5',
      'receipt',
      'f6',
    ],
    buildReply: (q, ctx) => {
      const specific = buildSpecificJournalEntry(q, ctx.language);
      if (specific) return specific;
      return ctx.language === 'hi'
        ? {
            title: 'Journal (F7) व Voucher प्रकार के नियम',
            body: 'Tally-शैली नियम के अनुसार F7 Journal में Cash या Bank लेजर नहीं चुना जा सकता।',
            bullets: [
              'F4 Contra: Cash ↔ Bank या एक Bank से दूसरे Bank ट्रांसफर।',
              'F5 Payment: Cash या Bank से किसी को भुगतान (Cr Cash/Bank, Dr Expense/Party)।',
              'F6 Receipt: Cash या Bank में पैसा प्राप्त (Dr Cash/Bank, Cr Customer/Income)।',
              'F7 Journal: बिना नकद/बैंक वाले समायोजन (Depreciation, Bad Debts, TDS प्रावधान)।',
            ],
            actions: [{ label: 'Vouchers खोलें', route: '/vouchers' }],
            source: 'built-in',
          }
        : {
            title: 'Voucher Types & Why F7 Journal Blocks Cash/Bank',
            body: 'Following Tally accounting discipline, F7 Journal only handles non-cash/non-bank adjustment entries.',
            bullets: [
              'F4 Contra: Cash <-> Bank deposit/withdrawal or Bank <-> Bank transfer.',
              'F5 Payment: Money going out via Cash or Bank.',
              'F6 Receipt: Money coming into Cash or Bank.',
              'F7 Journal: Non-cash adjustments (Depreciation, Bad Debts, Accrued Expenses, Provisions).',
            ],
            actions: [{ label: 'Open Vouchers', route: '/vouchers' }],
            source: 'built-in',
          };
    },
  },
  {
    id: 'golden_rules',
    keywords: ['golden rule', 'debit', 'credit', 'dr cr', 'dr/cr', 'नियम', 'नामे', 'जमा'],
    buildReply: (q, ctx) => {
      const specific = buildSpecificJournalEntry(q, ctx.language);
      if (specific) return specific;
      return ctx.language === 'hi'
        ? {
            title: 'अकाउंटिंग के 3 सुनहरे नियम (Golden Rules of Dr / Cr)',
            body: 'किसी भी एंट्री को Dr (नाम) या Cr (जमा) करने का सबसे आसान तरीका:',
            bullets: [
              '1. व्यक्तिगत खाता (Personal — व्यक्ति/ग्राहक/बैंक): पाने वाले को Debit (Dr), देने वाले को Credit (Cr)।',
              '2. वास्तविक खाता (Real — संपत्ति/नकद/माल): जो व्यापार में आए उसे Debit (Dr), जो जाए उसे Credit (Cr)।',
              '3. नाममात्र खाता (Nominal — खर्चा/आय): सभी खर्च व हानि Debit (Dr), सभी आय व लाभ Credit (Cr)।',
            ],
            source: 'built-in',
          }
        : {
            title: '3 Golden Rules of Accounting (Debit & Credit)',
            body: 'Quick rulebook for every journal entry:',
            bullets: [
              '1. Personal A/c (People, Parties, Banks): Debit the receiver, Credit the giver.',
              '2. Real A/c (Cash, Assets, Stock): Debit what comes in, Credit what goes out.',
              '3. Nominal A/c (Expenses, Losses, Incomes): Debit all expenses & losses, Credit all incomes & gains.',
            ],
            source: 'built-in',
          };
    },
  },
  {
    id: 'bank_statement_pdf',
    keywords: ['bank statement', 'photo', 'scanned pdf', 'csv', 'brs', 'reconcil', 'बैंक स्टेटमेंट'],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'बैंक स्टेटमेंट अपलोड व मिलान (BRS) मदद',
            body: 'HisaabPro ब्राउज़र के अंदर ही CSV, Excel (.xlsx/.xls) और Text PDF पढ़ता है — डेटा सर्वर पर नहीं जाता।',
            bullets: [
              'अगर "Photo/Scanned PDF" संदेश दिखे, तो अपनी नेटबैंकिंग से Excel/CSV स्टेटमेंट डाउनलोड करके अपलोड करें।',
              'Company Mode BRS में Book Balance और Bank Balance का अंतर उन एंट्रीज़ से होता है जिन पर "Bank Date" खाली है।',
              'बैंक स्टेटमेंट की डुप्लिकेट लाइनें अपने आप अलग दिखती हैं ताकि दो बार एंट्री न हो।',
            ],
            actions: [{ label: 'Bank Reconciliation खोलें', route: '/reports/bank-reconciliation' }],
            source: 'built-in',
          }
        : {
            title: 'Bank Statement Upload & Bank Reconciliation (BRS)',
            body: 'All CSV, Excel (.xlsx/.xls), and text-based PDFs are parsed locally inside your browser.',
            bullets: [
              'If a PDF shows a "Photo/Scanned PDF" warning, download the Excel (.xlsx) or CSV statement from netbanking and upload it instead.',
              'In Company Mode BRS, Book vs Bank balance difference equals unreconciled entries lacking a Bank Clearance Date.',
              'Duplicate rows already recorded are automatically flagged during preview.',
            ],
            actions: [{ label: 'Open Bank Reconciliation', route: '/reports/bank-reconciliation' }],
            source: 'built-in',
          },
  },
  {
    id: 'backup_sync_otp',
    keywords: [
      'backup',
      'restore',
      'drive',
      'supabase',
      '3 device',
      'sync',
      'pin',
      'forgot',
      'otp',
      'बैकअप',
    ],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'डेटा बैकअप, 3-डिवाइस सिंक व सुरक्षा गाइड',
            body: 'आपका पूरा हिसाब डिवाइस के ऑफ़लाइन IndexedDB में सुरक्षित रहता है। डेटा खोने से बचाने के लिए:',
            bullets: [
              '1. Encrypted .hpbackup: Backup & Sync से पासफ़्रेज़ लगाकर AES-GCM-256 फ़ाइल डाउनलोड करें; Restore से पहले पुराना ऑटो-स्नैपशॉट बनता है।',
              '2. Google Drive Sync: ऐप-ओनली appDataFolder स्कोप में एन्क्रिप्टेड बैकअप सेव करें।',
              '3. 3-Device Supabase Cloud Sync: Backup & Sync -> Cloud Account में Supabase URL + Anon Key डालकर OTP से अधिकतम 3 डिवाइस पर सिंक चलाएँ।',
              '4. App Lock PIN भूलने पर सुरक्षा हेतु डेटा रीसेट होकर बैकअप से ही वापस आ सकता है — इसलिए नियमित बैकअप लें।',
            ],
            actions: [{ label: 'Backup & Sync खोलें', route: '/utilities/backup' }],
            source: 'built-in',
          }
        : {
            title: 'Backup, Restore, PIN Recovery & 3-Device Cloud Sync',
            body: 'Your books live locally on your device. Protect them using these three layers:',
            bullets: [
              '1. Encrypted .hpbackup: Export an AES-256 encrypted snapshot in Backup & Sync. Restoring automatically saves a pre-restore safety snapshot.',
              '2. Google Drive Sync: Connects cleanly using least-privilege drive.appdata scope.',
              '3. 3-Device Sync (Supabase): Add your Supabase URL + public Anon Key inside Backup & Sync / Team Members to sync across up to 3 OTP-verified devices.',
              '4. App Lock Warning: If you forget your App Lock PIN, data cannot be unlocked without wiping & restoring from backup.',
            ],
            actions: [{ label: 'Open Backup & Sync', route: '/utilities/backup' }],
            source: 'built-in',
          },
  },
  {
    id: 'bills_proforma_templates',
    keywords: ['bill', 'proforma', 'invoice', 'template', 'whatsapp', 'renew', 'party', 'प्रोफॉर्मा'],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'बिल, प्रोफॉर्मा व 5 इनवॉइस टेम्पलेट्स गाइड',
            body: 'Company Mode में CtrlBooks शैली के सभी 10 मॉड्यूल सीधे काम करते हैं:',
            bullets: [
              'Proforma Invoice: केवल कोटेशन है — यह लेजर या स्टॉक नहीं बदलता। एक क्लिक में इसे Tax Invoice में बदलें।',
              'Tax Invoice (All Bills): सेव करते ही बैलेंस्ड SALES वाउचर (CGST+SGST या IGST) पोस्ट होता है।',
              '5 Invoice Templates: Preview में Minimal, Tally, Modern, Classic, Wholesale और Original/Duplicate/Challan कॉपी चुनकर PDF या WhatsApp भेजें।',
            ],
            actions: [
              { label: 'All Bills खोलें', route: '/bills' },
              { label: 'Proforma खोलें', route: '/proforma' },
            ],
            source: 'built-in',
          }
        : {
            title: 'Bills, Proforma Conversion & 5 Invoice Templates',
            body: 'Company Mode runs the 10-module billing workspace backed by balanced double-entry accounting:',
            bullets: [
              'Proforma Invoice: Quotation only (does not alter ledger balances). Convert any Proforma into a Tax Invoice with 1 click.',
              'All Bills: Creating a Tax Invoice posts a balanced SALES voucher automatically and removes the customer from Parties Without Bills.',
              'Preview & Share: Choose among Minimal, Tally, Modern, Classic, and Wholesale templates, Original/Duplicate/Challan copies, PDF, or WhatsApp.',
            ],
            actions: [
              { label: 'Open All Bills', route: '/bills' },
              { label: 'Open Proforma', route: '/proforma' },
            ],
            source: 'built-in',
          },
  },
  {
    id: 'gst_rules_itc',
    keywords: ['gst', 'cgst', 'sgst', 'igst', 'gstr', 'hsn', 'rcm', 'composition', 'itc'],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'GST नियम, CGST+SGST vs IGST व GSTR रिपोर्ट्स',
            body: 'भारतीय GST के मुख्य नियम जो HisaabPro अपने आप लागू करता है:',
            bullets: [
              'एक ही राज्य (Intra-State): कंपनी का राज्य और Place of Supply एक हों → CGST + SGST (आधा-आधा)।',
              'दूसरा राज्य (Inter-State): राज्य अलग हों → पूरा IGST।',
              'ITC (Input Tax Credit): नेट देय GST = Output Tax − Input Tax। Reverse Charge और Composition नियम GST Settings में सेट कर सकते हैं।',
              'टिप: "10000 par 18% GST" लिखकर मुझसे तुरंत गणना करवाएँ!',
            ],
            actions: [
              { label: 'GST Summary खोलें', route: '/reports/gst-summary' },
              { label: 'GSTR-1 / 3B देखें', route: '/reports/gstr-1' },
            ],
            disclaimer: 'अंतिम रिटर्न दाखिल करने से पहले कृपया CA से मिलान अवश्य कराएँ।',
            source: 'built-in',
          }
        : {
            title: 'GST Rules (CGST+SGST vs IGST), ITC & GSTR-1 / 3B',
            body: 'How GST works in India and inside HisaabPro:',
            bullets: [
              'Intra-State (Company State = Place of Supply): Splits equally into CGST + SGST.',
              'Inter-State (Different States): Charges full IGST.',
              'Net GST Payable = Output Tax minus eligible Input Tax Credit (ITC). Composition dealers do not collect GST.',
              'Tip: Ask me e.g. "18% GST on 10000" or "inclusive GST 1180 18%" for an exact breakdown!',
            ],
            actions: [
              { label: 'Open GST Summary', route: '/reports/gst-summary' },
              { label: 'Open GSTR-1', route: '/reports/gstr-1' },
            ],
            disclaimer: 'Please verify tax rates & returns with your Chartered Accountant (CA).',
            source: 'built-in',
          },
  },
  {
    id: 'tds_sections',
    keywords: ['tds', 'pan', '206aa', 'deduct', 'section', 'टीडीएस'],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'TDS कटौती की प्रमुख धाराएँ व नियम',
            body: 'भुगतान करते समय लागू प्रमुख धाराएँ (Company Settings में संपादन योग्य):',
            bullets: [
              '194C (ठेकेदार / कॉन्ट्रैक्ट): व्यक्तिगत/HUF के लिए 1%, कंपनी/फर्म के लिए 2%।',
              '194J (प्रोफेशनल / टेक्निकल फीस): 10% (टेक्निकल सेवाओं पर 2%)।',
              '194I (किराया): मशीन/उपकरण 2%, जमीन/इमारत 10%।',
              '194H (कमीशन): 2% | बिना PAN (धारा 206AA): सीधा 20%।',
              'टिप: "TDS 194C on 50000" लिखकर तुरंत गणना देखें!',
            ],
            actions: [{ label: 'TDS रिपोर्ट खोलें', route: '/reports/tds' }],
            disclaimer: 'कृपया अपने CA से नवीनतम सीमाएँ व छूट सत्यापित करें।',
            source: 'built-in',
          }
        : {
            title: 'TDS Sections, Rates & PAN Rule (Sec 206AA)',
            body: 'Editable TDS Nature of Payment rates in HisaabPro:',
            bullets: [
              '194C (Contractors): 1% for Individual/HUF, 2% for Company/Firm.',
              '194J (Professional / Technical): 10% (2% technical).',
              '194I (Rent): 2% Plant & Machinery, 10% Land & Building.',
              '194H (Commission): 2% | No PAN u/s 206AA: Flat 20% deduction.',
              'Tip: Ask "TDS 194J on 50000" for instant Dr/Cr breakup!',
            ],
            actions: [{ label: 'Open TDS Reports', route: '/reports/tds' }],
            disclaimer: 'Disclaimer: Please verify current TDS thresholds & rates with your CA.',
            source: 'built-in',
          },
  },
  {
    id: 'inventory_stock',
    keywords: [
      'stock',
      'fifo',
      'weighted',
      'average',
      'godown',
      'negative stock',
      'inventory',
      'माल',
    ],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'स्टॉक मूल्यांकन (FIFO vs Weighted Average) व गोदाम',
            body: 'स्टॉक की गति हमेशा आपके वाउचर से ही निकलती है (अलग से स्टॉक एडिट करने की जरूरत नहीं):',
            bullets: [
              'Weighted Average (डिफ़ॉल्ट): हर खरीद पर औसत दर अपडेट होती है।',
              'FIFO (First-In First-Out): सबसे पहले खरीदा गया माल सबसे पहले बिकता माना जाता है।',
              'Negative Stock Warning: माल 0 से कम होने पर ऐप चेतावनी देता है लेकिन काम रोकता नहीं।',
              'Stock Journal (Alt+F7): दो गोदामों के बीच माल ट्रांसफर करने के लिए।',
            ],
            actions: [{ label: 'Stock Summary खोलें', route: '/reports/stock-summary' }],
            source: 'built-in',
          }
        : {
            title: 'Inventory Valuation (FIFO vs Average), Godowns & Closing Stock',
            body: 'Stock quantities & values derive directly from vouchers as your single source of truth:',
            bullets: [
              'Weighted Average (default) recalculates unit cost across remaining inventory; FIFO sells oldest batches first.',
              'Closing Stock updates Gross Profit in Profit & Loss automatically.',
              'Negative Stock warns without blocking billing so shop operations never halt.',
            ],
            actions: [{ label: 'Open Stock Summary', route: '/reports/stock-summary' }],
            source: 'built-in',
          },
  },
  {
    id: 'shortcuts_and_mode',
    keywords: [
      'shortcut',
      'keyboard',
      'mode',
      'profile',
      'limit',
      '100',
      'upgrade',
      'excel',
      'import',
    ],
    buildReply: (_q, ctx) =>
      ctx.language === 'hi'
        ? {
            title: 'शॉर्टकट, मोड स्विच, 100-लेजर सीमा व प्रोफ़ाइल मदद',
            body: 'ऐप से जुड़ी अन्य सभी ज़रूरी सुविधाएँ:',
            bullets: [
              'शॉर्टकट: "?" से पूरी सूची देखें। F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase, Ctrl+Enter Save, Alt+C नया लेजर।',
              'मोड बदलें व प्रोफ़ाइल: ऊपर Profile बटन से फोटो व नाम अपडेट करें; Change Mode से Company और Personal (Aasaan) के बीच जाएँ।',
              'Free 100-Ledger Limit: 100 खातों के बाद भी पुराना डेटा पढ़ना, एडिट, बैकअप और एक्सपोर्ट हमेशा खुला रहता है।',
            ],
            actions: [
              { label: 'Import / Export खोलें', route: '/utilities/import-export' },
              { label: 'Settings खोलें', route: '/settings' },
            ],
            source: 'built-in',
          }
        : {
            title: 'Shortcuts, Mode Switching, Profile & 100-Ledger Free Plan',
            body: 'Quick solutions for workspace navigation & account tools:',
            bullets: [
              'Keyboard Shortcuts: Press "?" anywhere. F4–F9 open vouchers, Alt+C creates a ledger, Ctrl+A or Ctrl+Enter saves, Esc goes back.',
              'Profile & Default Mode: Tap your Name/Avatar pill in the top header to update Photo, Name, Username, or default Login Mode.',
              'Free 100-Ledger Limit: Existing ledgers, bills, reports & backups NEVER lock even above 100.',
            ],
            actions: [
              { label: 'Open Import / Export', route: '/utilities/import-export' },
              { label: 'Open Settings', route: '/settings' },
            ],
            source: 'built-in',
          },
  },
];

export function resolveOfflineAssistantReply(
  query: string,
  ctx: AssistantContext
): AssistantReply | null {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const gstCalc = tryCalculateGst(trimmed, ctx.language);
  if (gstCalc) return gstCalc;

  const tdsCalc = tryCalculateTds(trimmed, ctx.language);
  if (tdsCalc) return tdsCalc;

  const specificJournal = buildSpecificJournalEntry(trimmed, ctx.language);
  if (specificJournal) return specificJournal;

  const lower = trimmed.toLowerCase();
  let bestTopic: KnowledgeTopic | null = null;
  let bestScore = 0;

  for (const topic of KNOWLEDGE_TOPICS) {
    let score = 0;
    for (const kw of topic.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  if (bestTopic && bestScore > 0) {
    return bestTopic.buildReply(trimmed, ctx);
  }

  return null;
}

export async function askAssistant(query: string, ctx: AssistantContext): Promise<AssistantReply> {
  const offlineMatch = resolveOfflineAssistantReply(query, ctx);
  if (offlineMatch) return offlineMatch;

  const geminiKey = getStoredGeminiApiKey();
  const isOnline = typeof navigator === 'undefined' ? false : navigator.onLine;

  if (geminiKey && isOnline) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const systemPrompt = [
        'You are HisaabPro AI Saathi, an expert assistant for BOTH:',
        '1) HisaabPro App (Company Mode with 10 CtrlBooks modules + Tally F4-F9 double-entry + Inventory + GST/TDS + Encrypted .hpbackup + Google Drive + 3-Device Supabase Sync, AND Aasaan Mode for shops).',
        '2) Indian Accounting, Bookkeeping (Dr/Cr journal entries), GST, TDS, and Financial Reports.',
        `Respond concisely in ${ctx.language === 'hi' ? 'simple Hindi (Devanagari)' : 'clear English'}.`,
        `Current user context: mode=${ctx.mode}, route=${ctx.routePath}${ctx.companyName ? `, company=${ctx.companyName}` : ''}.`,
        'If giving tax/legal advice, remind user to verify with their CA.',
      ].join(' ');

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nQuestion: ${query}` }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 500 },
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return {
            title: ctx.language === 'hi' ? 'AI सहायक उत्तर' : 'AI Assistant Answer',
            body: text,
            source: 'gemini',
          };
        }
      }
    } catch {
      // Fall back cleanly to offline help below
    }
  }

  if (ctx.language === 'hi') {
    return {
      title: 'HisaabPro AI साथी — कैसे मदद कर सकता हूँ?',
      body: 'आप मुझसे ऐप की किसी भी समस्या या अकाउंटिंग/GST/TDS के सवाल पूछ सकते हैं। उदाहरण:',
      bullets: [
        'ऐप मदद: "Trial Balance mismatch", "Difference in Opening Balances", "Backup & 3-Device Sync", "Scanned PDF bank statement"',
        'GST / TDS गणना: "18% GST on 10000", "inclusive GST 1180 18%", "TDS 194C on 50000"',
        'जर्नल एंट्री: "Rent paid entry", "Cash deposit entry", "Depreciation entry", "Golden Rules of Dr/Cr"',
      ],
      actions:
        ctx.mode === 'company'
          ? [
              { label: 'All Bills', route: '/bills' },
              { label: 'Trial Balance', route: '/reports/trial-balance' },
              { label: 'Backup & Sync', route: '/utilities/backup' },
            ]
          : undefined,
      source: 'built-in',
    };
  }

  return {
    title: 'HisaabPro AI Assistant — Ask Anything',
    body: 'I can solve both HisaabPro app issues and Indian Accounting / GST / TDS questions offline:',
    bullets: [
      'App Help: "Difference in Opening Balances", "Trial Balance mismatch", "F7 Journal Cash error", "Backup & 3-Device Sync", "Bank statement scanned PDF"',
      'Live Tax Math: "18% GST on 10000", "inclusive GST 1180 18%", "TDS 194C on 50000"',
      'Accounting & Journal Entries: "Rent paid entry", "Depreciation entry", "Bad debts", "Golden Rules of Dr/Cr"',
    ],
    actions:
      ctx.mode === 'company'
        ? [
            { label: 'All Bills', route: '/bills' },
            { label: 'Trial Balance', route: '/reports/trial-balance' },
            { label: 'Backup & Sync', route: '/utilities/backup' },
          ]
        : undefined,
    source: 'built-in',
  };
}
