import { describe, expect, it } from 'vitest';
import { buildReceivablesPayablesReport } from '../../accounting/bills';
import { createDefaultGroups, DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { createDefaultLedgers } from '../../accounting/defaultLedgers';
import {
  buildBalanceSheet,
  buildCashOrBankBook,
  buildGroupSummary,
  buildProfitAndLoss,
  buildTrialBalance,
} from '../../accounting/reports';
import {
  buildBalanceSheetWorkbook,
  buildCashBankBookWorkbook,
  buildGroupSummaryWorkbook,
  buildProfitLossWorkbook,
  buildReceivablesPayablesWorkbook,
  buildTrialBalanceWorkbook,
  sanitizeExcelText,
  type ExcelMeta,
} from './excelExport';

const NOW = '2026-04-01T00:00:00.000Z';

describe('ExcelJS report export & formula-injection safety', () => {
  it('escapes formula injection prefixes cleanly', () => {
    expect(sanitizeExcelText('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeExcelText('+123')).toBe("'+123");
    expect(sanitizeExcelText('-123')).toBe("'-123");
    expect(sanitizeExcelText('@cmd')).toBe("'@cmd");
    expect(sanitizeExcelText('शर्मा ट्रेडर्स')).toBe('शर्मा ट्रेडर्स');
  });

  it('generates valid ExcelJS workbooks with company header, period, and Hindi/English labels', async () => {
    const groups = createDefaultGroups(NOW);
    const defaults = createDefaultLedgers(NOW);
    const ds = { groups, ledgers: defaults, vouchers: [], entries: [] };
    const period = {
      fromDateIso: '2026-04-01',
      toDateIso: '2027-03-31',
      booksBeginIso: '2026-04-01',
    };

    const meta: ExcelMeta = {
      companyName: 'शर्मा ट्रेडर्स प्रा. लि.',
      reportTitle: 'ट्रायल बैलेंस (Trial Balance)',
      fromDateIso: period.fromDateIso,
      toDateIso: period.toDateIso,
      labels: {
        period: 'अवधि',
        particulars: 'विवरण',
        opening: 'प्रारंभिक शेष',
        debit: 'नाम (Dr)',
        credit: 'जमा (Cr)',
        closing: 'अंतिम शेष',
        liabilities: 'दायित्व',
        assets: 'संपत्तियाँ',
        amount: 'राशि (₹)',
        grossProfit: 'सकल लाभ',
        grossLoss: 'सकल हानि',
        netProfit: 'शुद्ध लाभ',
        netLoss: 'शुद्ध हानि',
        total: 'कुल योग',
        date: 'तिथि',
        voucherType: 'प्रकार',
        voucherNo: 'वाउचर क्र.',
        runningBalance: 'चालू शेष',
      },
    };

    const tbWb = await buildTrialBalanceWorkbook(buildTrialBalance(ds, period), meta);
    const tbSheet = tbWb.getWorksheet('Trial Balance');
    expect(tbSheet?.getCell('A1').value).toBe('शर्मा ट्रेडर्स प्रा. लि.');
    expect(tbSheet?.getCell('A3').text).toContain('01-04-2026');
    const tbBuf = await tbWb.xlsx.writeBuffer();
    expect(tbBuf.byteLength).toBeGreaterThan(1000);

    const plWb = await buildProfitLossWorkbook(buildProfitAndLoss(ds, period), meta);
    expect(plWb.getWorksheet('Profit and Loss')).toBeDefined();

    const bsWb = await buildBalanceSheetWorkbook(buildBalanceSheet(ds, period), meta);
    expect(bsWb.getWorksheet('Balance Sheet')).toBeDefined();

    const gsWb = await buildGroupSummaryWorkbook(
      buildGroupSummary(DEFAULT_GROUP_IDS.CURRENT_ASSETS, ds, period),
      meta
    );
    expect(gsWb.getWorksheet('Group Summary')).toBeDefined();

    const cbWb = await buildCashBankBookWorkbook(buildCashOrBankBook('cash', ds, period), meta);
    expect(cbWb.getWorksheet('Cash Book')).toBeDefined();

    const recWb = await buildReceivablesPayablesWorkbook(
      buildReceivablesPayablesReport({
        kind: 'receivables',
        groups,
        ledgers: defaults,
        vouchers: [],
        entries: [],
        billRefs: [],
        asOfDateIso: '2026-04-30',
        booksBeginIso: '2026-04-01',
      }),
      meta
    );
    expect(recWb.getWorksheet('Receivables')).toBeDefined();
  }, 15_000);
});
