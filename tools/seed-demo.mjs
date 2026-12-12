import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

async function main() {
  const entrySource = `
    import 'fake-indexeddb/auto';
    import { createCompany } from './src/data/repositories/companyRepository.ts';
    import { loadReportRawVouchers } from './src/data/repositories/voucherRepository.ts';
    import { listGroups } from './src/data/repositories/groupRepository.ts';
    import { listLedgers } from './src/data/repositories/ledgerRepository.ts';
    import { seedDemoVouchers50k } from './src/data/repositories/demoSeeder.ts';
    import { buildTrialBalance } from './src/accounting/reports/trialBalance.ts';
    import { buildProfitAndLoss } from './src/accounting/reports/profitAndLoss.ts';
    import { buildBalanceSheet } from './src/accounting/reports/balanceSheet.ts';

    export async function runBenchmark(count = 50000) {
      const company = await createCompany({
        name: 'Demo 50k Enterprise',
        state: 'Maharashtra',
        fyStartIso: '2026-04-01',
        booksBeginIso: '2026-04-01',
        features: { enableGst: true, enableInventory: false, enableBillWise: true },
      });

      const seeded = await seedDemoVouchers50k(company.dbName, count);

      const tRead0 = performance.now();
      const [groups, ledgers, raw] = await Promise.all([
        listGroups(company.dbName),
        listLedgers(company.dbName),
        loadReportRawVouchers(company.dbName),
      ]);
      const readMs = Math.round(performance.now() - tRead0);

      const period = {
        fromDateIso: seeded.fyStartIso,
        toDateIso: seeded.fyEndIso,
        booksBeginIso: company.booksBeginIso,
      };
      const dataset = { groups, ledgers, vouchers: raw.vouchers, entries: raw.entries };

      const tTb0 = performance.now();
      const tb = buildTrialBalance(dataset, period);
      const tbMs = Math.round(performance.now() - tTb0);

      const tPl0 = performance.now();
      const pl = buildProfitAndLoss(dataset, period);
      const plMs = Math.round(performance.now() - tPl0);

      const tBs0 = performance.now();
      const bs = buildBalanceSheet(dataset, period);
      const bsMs = Math.round(performance.now() - tBs0);

      return {
        vouchersSeeded: raw.vouchers.length,
        entriesSeeded: raw.entries.length,
        seedMs: seeded.elapsedMs,
        readMs,
        tbMs,
        plMs,
        bsMs,
        tbBalanced: tb.isClosingBalanced,
        bsBalanced: bs.isBalanced,
        netProfitPaise: pl.netProfitPaise,
      };
    }
  `;

  const tmpOut = path.join(process.cwd(), `.seed-demo-bundle-${Date.now()}.tmp.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: entrySource,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpOut,
      packages: 'external',
      define: { 'import.meta.env': '{}' },
    });

    const mod = await import(pathToFileURL(tmpOut).href);
    const count = Number(process.argv[2] ?? 50_000);
    const stats = await mod.runBenchmark(count);
    console.log('=== HisaabPro 50k Voucher Performance Benchmark ===');
    console.log(JSON.stringify(stats, null, 2));

    if (!stats.tbBalanced || !stats.bsBalanced) {
      console.error('ERROR: Trial Balance or Balance Sheet did not balance!');
      process.exit(1);
    }
  } finally {
    if (fs.existsSync(tmpOut)) {
      fs.unlinkSync(tmpOut);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
