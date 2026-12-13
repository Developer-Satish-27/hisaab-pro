import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { QTY_SCALE } from '../../accounting/stock/units';
import {
  getOrCreateSimpleWorkspace,
  listCompanies,
} from '../../data/repositories/companyRepository';
import {
  clearSimpleDemoData,
  createSimpleParty,
  loadSimpleWorkspaceSnapshot,
  recordSimpleMoney,
  recordSimpleTrade,
  saveSimpleItemOrService,
  seedSimpleDemoData,
} from '../../data/repositories/simpleWorkspaceRepository';
import { listVouchersWithEntries } from '../../data/repositories/voucherRepository';
import { changeAppLanguage } from '../../i18n';
import { CompanyProvider } from '../company/CompanyContext';
import { AppModeProvider } from '../mode/AppModeContext';
import { SimpleModeShell } from './SimpleModeShell';

describe('Phase 2 & 3: Aasaan Mode accounting & UI', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await changeAppLanguage('hi');
  });

  it('creates isolated workspace defaults, keeps Company list clean, and maintains double-entry ΣDr = ΣCr', async () => {
    const ws = await getOrCreateSimpleWorkspace();
    expect(ws.profileMode).toBe('simple');
    expect(await listCompanies()).toEqual([]);

    const snap0 = await loadSimpleWorkspaceSnapshot('2026-12-10');
    expect(snap0.defaults.cash.name).toBe('Cash');
    expect(snap0.defaults.bank.name).toBe('Bank Account');
    expect(snap0.defaults.sales.name).toBe('Sales Account');
    expect(snap0.defaults.purchase.name).toBe('Purchase Account');
    expect(snap0.defaults.expense.name).toBe('General Expenses');

    const rice = await saveSimpleItemOrService(ws.dbName, {
      isService: false,
      name: 'Sugar (1kg)',
      ratePaise: 5000,
      openingQtyMilli: 6 * QTY_SCALE,
      lowStockAlertMilli: 3 * QTY_SCALE,
    });
    expect(rice.openingValuePaise).toBe(30000);

    const svc = await saveSimpleItemOrService(ws.dbName, {
      isService: true,
      name: 'Tailoring Alteration',
      ratePaise: 15000,
    });
    expect(svc.openingQtyMilli).toBe(0);
    expect(svc.openingValuePaise).toBe(0);

    const cust = await createSimpleParty(ws.dbName, {
      kind: 'customer',
      name: 'Asha Kirana',
      phone: '9876500000',
    });

    const supp = await createSimpleParty(ws.dbName, {
      kind: 'supplier',
      name: 'Sharma Traders',
    });

    // Purchase 2 pcs on credit (₹100)
    await recordSimpleTrade({
      workspace: ws,
      kind: 'purchase',
      dateIso: '2026-12-10',
      paymentMode: 'credit',
      partyLedgerId: supp.id,
      amountPaise: 10000,
      itemId: rice.id,
      qtyMilli: 2 * QTY_SCALE,
    });

    // Credit sale 6 pcs (₹300) -> leaves 2 pcs (<= low stock threshold 3!)
    await recordSimpleTrade({
      workspace: ws,
      kind: 'sale',
      dateIso: '2026-12-10',
      paymentMode: 'credit',
      partyLedgerId: cust.id,
      amountPaise: 30000,
      itemId: rice.id,
      qtyMilli: 6 * QTY_SCALE,
    });

    // Cash receipt ₹100 from Asha
    await recordSimpleMoney({
      workspace: ws,
      kind: 'receipt',
      dateIso: '2026-12-10',
      cashOrBank: 'cash',
      counterpartyLedgerId: cust.id,
      amountPaise: 10000,
    });

    // Verify all underlying vouchers satisfy ΣDr == ΣCr
    const vouchers = await listVouchersWithEntries(ws.dbName);
    expect(vouchers.length).toBeGreaterThanOrEqual(3);
    for (const v of vouchers) {
      const dr = v.entries.filter((e) => e.side === 'Dr').reduce((s, e) => s + e.amountPaise, 0);
      const cr = v.entries.filter((e) => e.side === 'Cr').reduce((s, e) => s + e.amountPaise, 0);
      expect(dr).toBeGreaterThan(0);
      expect(dr).toBe(cr);
    }

    const snap1 = await loadSimpleWorkspaceSnapshot('2026-12-10');
    expect(snap1.todaySalesPaise).toBe(30000);
    expect(snap1.todayPurchasePaise).toBe(10000);
    expect(snap1.cashBalancePaise).toBe(10000);
    expect(snap1.receivablePaise).toBe(20000);
    expect(snap1.payablePaise).toBe(10000);
    expect(snap1.lowStockItems.map((i) => i.item.name)).toContain('Sugar (1kg)');
  });

  it('seeds demo data and removes it in one tap while preserving user entries', async () => {
    const ws = await getOrCreateSimpleWorkspace();
    const baseline = (await loadSimpleWorkspaceSnapshot('2026-12-10')).todaySalesPaise;
    await recordSimpleTrade({
      workspace: ws,
      kind: 'sale',
      dateIso: '2026-12-10',
      paymentMode: 'cash',
      amountPaise: 45000,
      narration: 'Real shop sale',
    });

    await seedSimpleDemoData('2026-12-10');
    const withDemo = await loadSimpleWorkspaceSnapshot('2026-12-10');
    expect(withDemo.demoActive).toBe(true);
    expect(withDemo.todaySalesPaise).toBeGreaterThan(baseline + 45000);

    await clearSimpleDemoData(ws.dbName);
    const afterClear = await loadSimpleWorkspaceSnapshot('2026-12-10');
    expect(afterClear.demoActive).toBe(false);
    expect(afterClear.todaySalesPaise).toBe(baseline + 45000);
  });

  it('renders Aasaan Mode in plain Hindi without accounting jargon and saves a Sale via UI', async () => {
    const user = userEvent.setup();
    render(
      <CompanyProvider>
        <AppModeProvider>
          <SimpleModeShell />
        </AppModeProvider>
      </CompanyProvider>
    );

    expect(
      await screen.findByTestId('simple-home-view', {}, { timeout: 4000 })
    ).toBeInTheDocument();
    const shellText = screen.getByTestId('simple-mode-shell').textContent;
    expect(shellText).not.toMatch(/\bDr\b|\bCr\b|\bVoucher\b|\bJournal\b/i);

    await user.click(screen.getByTestId('simple-btn-sale'));
    expect(await screen.findByTestId('simple-form-sale')).toBeInTheDocument();

    await user.type(screen.getByTestId('simple-trade-amount'), '750');
    await user.click(screen.getByTestId('simple-trade-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('simple-home-view')).toBeInTheDocument();
    });
    expect(screen.getByTestId('metric-today-sales').textContent).toContain('750.00');
  });
});
