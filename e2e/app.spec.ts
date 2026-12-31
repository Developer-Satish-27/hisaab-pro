import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function clickTallyMenu(page: Page, name: string | RegExp) {
  const item = page.getByRole('menuitem', { name });
  if (!(await item.isVisible())) {
    await page.getByTestId('sidebar-tally-toggle').click();
  }
  await item.click();
}

test.describe('HisaabPro Phase 0 PWA & Shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!window.localStorage.getItem('hisaabpro.auth.session')) {
        window.localStorage.setItem(
          'hisaabpro.auth.session',
          JSON.stringify({
            userId: 'e2e-user',
            username: 'e2etester',
            fullName: 'E2E Test Business',
            signedInAt: '2026-12-28T00:00:00.000Z',
          })
        );
      }
      if (!window.localStorage.getItem('hisaabpro.appMode')) {
        window.localStorage.setItem('hisaabpro.appMode', 'company');
      }
    });
  });

  test('is installable PWA with local assets and works offline after reload', async ({
    page,
    context,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1:4173') &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.goto('/');

    // Verify manifest link & standalone display
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBeTruthy();
    const manifestRes = await page.request.get(manifestHref ?? '/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifestJson = (await manifestRes.json()) as {
      display?: string;
      icons?: Array<{ src: string }>;
    };
    expect(manifestJson.display).toBe('standalone');
    expect(manifestJson.icons?.length).toBeGreaterThanOrEqual(2);

    // Wait for service worker to become active & controlling
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swReady).toBe(true);

    // Reload once online so SW controls the client cleanly, then go offline
    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(hasController).toBe(true);

    // Verify zero external CDN requests
    expect(externalRequests).toEqual([]);

    // Go offline and reload
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('network-status')).toContainText(/Offline|ऑफ़लाइन/);

    // Navigate to another route offline and reload
    await clickTallyMenu(page, /Masters|मास्टर्स/);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Masters|मास्टर्स/ })).toBeVisible();

    await context.setOffline(false);
  });

  test('switches language between EN and HI and persists across reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();

    await page.getByTestId('lang-btn-hi').click();
    await expect(page.getByRole('heading', { name: 'कंपनी मोड में आपका स्वागत है' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'कंपनी मोड में आपका स्वागत है' })).toBeVisible();

    await page.getByTestId('lang-btn-en').click();
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();
  });

  test('opens shortcuts overlay and handles F4-F9, Ctrl+F8/F9, Esc', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();

    // Open overlay via '?' and close via Esc
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcuts-help-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcuts-help-modal')).toBeHidden();

    // Open overlay via 'Control+/' and close via Esc
    await page.keyboard.press('Control+/');
    await expect(page.getByTestId('shortcuts-help-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shortcuts-help-modal')).toBeHidden();

    // Test F4 - F9 voucher shortcuts
    await page.keyboard.press('F4');
    await expect(page.getByRole('heading', { name: 'Contra Voucher' })).toBeVisible();

    await page.keyboard.press('F5');
    await expect(page.getByRole('heading', { name: 'Payment Voucher' })).toBeVisible();

    await page.keyboard.press('F6');
    await expect(page.getByRole('heading', { name: 'Receipt Voucher' })).toBeVisible();

    await page.keyboard.press('F7');
    await expect(page.getByRole('heading', { name: 'Journal Voucher' })).toBeVisible();

    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Sales Voucher' })).toBeVisible();

    await page.keyboard.press('F9');
    await expect(page.getByRole('heading', { name: 'Purchase Voucher' })).toBeVisible();

    await page.keyboard.press('Control+F8');
    await expect(page.getByRole('heading', { name: 'Credit Note' })).toBeVisible();

    await page.keyboard.press('Control+F9');
    await expect(page.getByRole('heading', { name: 'Debit Note' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Credit Note' })).toBeVisible();

    // Test Go-To (Alt+G) and Accept (Control+Enter)
    await page.keyboard.press('Alt+g');
    await expect(page.getByTestId('goto-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('goto-modal')).toBeHidden();

    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('shortcut-toast')).toContainText('Accept / Save');
  });

  test('renders responsive desktop (1280px) and mobile (375px) shells with >=44px tap targets', async ({
    page,
  }) => {
    // Desktop viewport
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Gateway Menu' })).toBeVisible();
    await expect(page.getByTestId('mobile-bottom-nav')).toBeHidden();

    // Arrow key + Enter navigation on desktop CtrlBooks & Tally Gateway menu
    const dashItem = page.getByRole('menuitem', { name: 'Dashboard' });
    await dashItem.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Team Members' })).toBeVisible();

    await page.getByTestId('sidebar-tally-toggle').click();
    const gatewayItem = page.getByRole('menuitem', { name: 'Accounting Gateway' });
    await gatewayItem.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Masters' })).toBeVisible();

    // Mobile viewport
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByTestId('mobile-bottom-nav')).toBeVisible();
    await expect(page.getByTestId('mobile-new-voucher-fab')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Gateway Menu' })).toBeHidden();

    // Verify mobile tap targets >= 44px
    const fabBox = await page.getByTestId('mobile-new-voucher-fab').boundingBox();
    expect(fabBox?.width).toBeGreaterThanOrEqual(44);
    expect(fabBox?.height).toBeGreaterThanOrEqual(44);

    const navBoxes = await page.locator('.mobile-nav-item').evaluateAll((els) =>
      els.map((el) => {
        const rect = (el as HTMLElement).getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      })
    );
    for (const box of navBoxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    // Open mobile New Voucher picker via FAB
    await page.getByTestId('mobile-new-voucher-fab').click();
    await expect(page.getByTestId('voucher-picker-modal')).toBeVisible();
  });

  test('creates company with 28 groups + Cash + P&L, supports Alt+C ledger quick create, and isolates two companies', async ({
    page,
  }) => {
    await page.goto('/companies');
    await expect(page.getByRole('heading', { name: 'Companies' })).toBeVisible();

    // Create Company 1
    await page.getByTestId('create-company-btn').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeVisible();
    await page.getByTestId('company-name-input').fill('Sharma Traders');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Go to Masters and verify 28 groups + Cash + Profit & Loss A/c
    await clickTallyMenu(page, 'Masters');
    await expect(page.getByTestId('masters-tab-groups')).toContainText('(28)');
    await expect(page.getByTestId('masters-tab-ledgers')).toContainText('(2)');
    await expect(page.getByTestId('ledger-row-Cash')).toBeVisible();
    await expect(page.getByTestId('ledger-row-Profit & Loss A/c')).toBeVisible();

    // Alt+C Quick Create from LedgerSelect with Dr opening balance -> shows Difference in Opening Balances
    const selectInput = page.getByTestId('ledger-select-input');
    await selectInput.focus();
    await page.keyboard.press('Alt+c');
    await expect(page.getByTestId('ledger-form-modal')).toBeVisible();
    await page.getByTestId('ledger-name-input').fill('Ravi Debtors');
    await page.getByTestId('ledger-opening-balance-input').fill('2500');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    await expect(page.getByTestId('masters-tab-ledgers')).toContainText('(3)');
    await expect(page.getByTestId('opening-balance-summary')).toContainText(
      'Difference in Opening Balances'
    );

    // Create Custom Group under Groups tab
    await page.getByTestId('masters-tab-groups').click();
    await page.getByTestId('create-group-btn').click();
    await page.getByTestId('group-name-input').fill('North Zone Debtors');
    await page.getByTestId('group-save-btn').click();
    await expect(page.getByTestId('masters-tab-groups')).toContainText('(29)');

    // Create Company 2 and verify Company 1's custom ledger/group do not leak
    await clickTallyMenu(page, 'Companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Verma Services');
    await page.getByTestId('company-wizard-submit').click();

    await clickTallyMenu(page, 'Masters');
    await expect(page.getByTestId('masters-tab-groups')).toContainText('(28)');
    await expect(page.getByTestId('masters-tab-ledgers')).toContainText('(2)');
    await expect(page.getByTestId('ledger-row-Ravi Debtors')).toHaveCount(0);
  });

  test('validates vouchers, creates Payment via keyboard, matches Day Book & Ledger report, and supports mobile steps', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Kiran Enterprises');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Create an expense ledger "Office Rent"
    await clickTallyMenu(page, 'Masters');
    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Office Rent');
    await page.getByTestId('ledger-group-select').selectOption('grp_indirect_expenses');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    // Journal (F7) must reject Cash ledger
    await page.keyboard.press('F7');
    await expect(page.getByRole('heading', { name: /Journal Voucher/ })).toBeVisible();
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('Cash');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('voucher-errors-box')).toContainText(
      /Journal voucher does not allow Cash or Bank/
    );

    // Switch to Payment (F5) and test unbalanced guard + keyboard-only save
    await page.keyboard.press('F5');
    await expect(page.getByRole('heading', { name: /Payment Voucher/ })).toBeVisible();

    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('Office Rent');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('1500');
    await expect(page.getByTestId('voucher-errors-box')).toContainText(/unbalanced/i);
    await expect(page.getByTestId('voucher-save-btn')).toBeDisabled();

    // Move forward with Enter and enter Cr Cash 1500 + narration, then save via Control+Enter
    await page.getByTestId('voucher-row-1-amount').fill('1500');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('voucher-narration-input')).toBeFocused();
    await page.getByTestId('voucher-narration-input').fill('April shop rent');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('PMT/2026-27/0001');

    // Verify in Day Book
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-daybook-link').click();
    const dayBookRow = page.getByTestId('daybook-row-PMT/2026-27/0001');
    await expect(dayBookRow).toBeVisible();
    await expect(dayBookRow).toContainText('1,500.00');
    await expect(dayBookRow).toContainText('April shop rent');

    // Verify in Ledger Vouchers report (Office Rent = 1,500.00 Dr)
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-ledger-vouchers-link').click();
    await page.getByTestId('ledger-report-select-input').focus();
    await page.getByTestId('ledger-report-select-input').fill('Office Rent');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ledger-report-closing')).toContainText('1,500.00 Dr');
    await expect(page.getByTestId('ledger-vouchers-table')).toContainText('PMT/2026-27/0001');

    // Cancel voucher in Day Book and verify Ledger closing resets to 0.00
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-daybook-link').click();
    await page.getByTestId('daybook-cancel-PMT/2026-27/0001').click();
    await expect(page.getByTestId('daybook-row-PMT/2026-27/0001')).toContainText('Cancelled');

    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-ledger-vouchers-link').click();
    await page.getByTestId('ledger-report-select-input').focus();
    await page.getByTestId('ledger-report-select-input').fill('Office Rent');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('ledger-report-closing')).toContainText('0.00');

    // Mobile step-wise voucher entry check (375px)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/vouchers/payment');
    await page.getByRole('tab', { name: /2\. Ledgers/ }).click();
    await page.getByTestId('voucher-row-0-mobile-ledger').click();
    await expect(page.getByTestId('ledger-bottom-sheet')).toBeVisible();
    await page
      .getByTestId('ledger-bottom-sheet')
      .getByRole('button', { name: /Office Rent/ })
      .click();

    await page
      .getByRole('button', { name: /Enter Amount/ })
      .first()
      .click();
    await expect(page.getByTestId('amount-keypad-modal')).toBeVisible();
    await page.getByTestId('amount-keypad-modal').getByRole('button', { name: '5' }).click();
    await page.getByTestId('amount-keypad-modal').getByRole('button', { name: '0' }).click();
    await page.getByTestId('amount-keypad-modal').getByRole('button', { name: '0' }).click();
    await page.getByTestId('keypad-done-btn').click();
    await expect(page.getByTestId('voucher-row-0-amount')).toHaveValue('500');
  });

  test('computes Trial Balance, P&L, Balance Sheet, Cash/Bank Books, supports full drill-down with Esc back, and exports Excel/Print', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Bharat Trading Co');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Create Sales, Rent, and HDFC Bank ledgers
    await clickTallyMenu(page, 'Masters');
    for (const item of [
      { name: 'Local Sales', group: 'grp_sales_accounts' },
      { name: 'Office Rent', group: 'grp_indirect_expenses' },
      { name: 'HDFC Bank', group: 'grp_bank_accounts' },
    ]) {
      await page.getByTestId('create-ledger-btn').click();
      await page.getByTestId('ledger-name-input').fill(item.name);
      await page.getByTestId('ledger-group-select').selectOption(item.group);
      await page.getByTestId('ledger-save-btn').click();
      await expect(page.getByTestId('ledger-form-modal')).toBeHidden();
    }

    // 1. Receipt (F6): HDFC Bank Dr 5000 / Local Sales Cr 5000
    await page.keyboard.press('F6');
    await expect(page.getByRole('heading', { name: /Receipt Voucher/ })).toBeVisible();
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('HDFC Bank');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('5000');
    await page.getByTestId('voucher-row-1-ledger-input').focus();
    await page.getByTestId('voucher-row-1-ledger-input').fill('Local Sales');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-1-amount').fill('5000');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('RCT/2026-27/0001');

    // 2. Payment (F5): Office Rent Dr 1200 / Cash Cr 1200
    await page.keyboard.press('F5');
    await expect(page.getByRole('heading', { name: /Payment Voucher/ })).toBeVisible();
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('Office Rent');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('1200');
    await page.getByTestId('voucher-row-1-amount').fill('1200');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('PMT/2026-27/0001');

    // 3. Trial Balance check + Excel download
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-trial-balance-link').click();
    await expect(page.getByTestId('tb-balance-ok')).toBeVisible();
    await expect(page.getByTestId('tb-total-closing')).toContainText(
      '₹ 6,200.00 Dr / ₹ 6,200.00 Cr'
    );

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('report-export-excel-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('hisaabpro-trial-balance.xlsx');

    // 4. Profit & Loss check
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-profit-loss-link').click();
    await expect(page.getByTestId('pnl-gross-profit')).toContainText('5,000.00');
    await expect(page.getByTestId('pnl-net-profit')).toContainText('3,800.00');

    // 5. Balance Sheet (desktop 2-col) + Full Drill-Down: BS -> Group -> Ledger -> Voucher -> Edit -> Esc back
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-balance-sheet-link').click();
    await expect(page.getByTestId('bs-balance-ok')).toBeVisible();
    await expect(page.getByTestId('bs-liabilities-total')).toContainText('3,800.00');
    await expect(page.getByTestId('bs-assets-total')).toContainText('3,800.00');

    // Drill-down: Balance Sheet -> Current Assets -> Bank Accounts -> HDFC Bank -> RCT/2026-27/0001 Edit
    await page.getByTestId('bs-row-grp_current_assets').click();
    await expect(
      page.getByRole('heading', { name: /Group Summary: Current Assets/ })
    ).toBeVisible();
    await page.getByTestId('gs-subgroup-Bank Accounts').click();
    await expect(page.getByRole('heading', { name: /Group Summary: Bank Accounts/ })).toBeVisible();
    await page.getByTestId('gs-ledger-HDFC Bank').click();
    await expect(page.getByTestId('ledger-vouchers-table')).toContainText('RCT/2026-27/0001');
    await page.getByTestId('ledger-vouchers-table').getByText('RCT/2026-27/0001').click();
    await expect(page.getByRole('heading', { name: /Edit Receipt Voucher/ })).toBeVisible();

    // Esc back up the drill-down stack
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ledger-vouchers-table')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: /Group Summary: Bank Accounts/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('heading', { name: /Group Summary: Current Assets/ })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: /Balance Sheet/ })).toBeVisible();

    // 6. Cash Book & Bank Book checks
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-cash-book-link').click();
    await expect(page.getByTestId('cash-book-register')).toContainText('PMT/2026-27/0001');

    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-bank-book-link').click();
    await expect(page.getByTestId('bank-book-register')).toContainText('RCT/2026-27/0001');

    // 7. Mobile Balance Sheet stacks vertically cleanly + Hindi switch preserves print/report labels
    await page.getByTestId('lang-btn-hi').click();
    await expect(page.getByRole('heading', { name: /बैंक बुक/ })).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/reports/balance-sheet');
    await expect(page.getByTestId('bs-balance-ok')).toBeVisible();
  });

  test('supports Sales/Receipt bill-wise partial settlement, Ageing matching Debtors, Party Statement share, Invoice print (EN/HI), and Bank Reconciliation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Shakti Distributors');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Create Sales Account, Customer (Sundry Debtors), and Bank Account
    await clickTallyMenu(page, 'Masters');
    for (const item of [
      { name: 'Product Sales', group: 'grp_sales_accounts' },
      { name: 'Rohan Stores', group: 'grp_sundry_debtors' },
      { name: 'ICICI Bank', group: 'grp_bank_accounts' },
    ]) {
      await page.getByTestId('create-ledger-btn').click();
      await page.getByTestId('ledger-name-input').fill(item.name);
      await page.getByTestId('ledger-group-select').selectOption(item.group);
      await page.getByTestId('ledger-save-btn').click();
      await expect(page.getByTestId('ledger-form-modal')).toBeHidden();
    }

    // 1. Sales Invoice (F8): Dr Rohan Stores ₹ 10,000, Cr Product Sales ₹ 10,000
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: /Sales/ })).toBeVisible();
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('Rohan Stores');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('10000');
    await page.getByTestId('voucher-row-1-amount').fill('10000');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('SLS/2026-27/0001');

    // Open Invoice Print page -> check EN & HI words
    await page.getByTestId('voucher-saved-print-btn').click();
    await expect(page.getByTestId('invoice-company-name')).toContainText('Shakti Distributors');
    await expect(page.getByTestId('invoice-party-name')).toContainText('Rohan Stores');
    await expect(page.getByTestId('invoice-amount-words')).toContainText(
      'Rupees Ten Thousand Only'
    );
    await page.getByTestId('lang-btn-hi').click();
    await expect(page.getByTestId('invoice-amount-words')).toContainText('हज़ार रुपये मात्र');
    await page.getByTestId('lang-btn-en').click();

    // 2. Partial Receipt into ICICI Bank (F6): Dr ICICI Bank ₹ 6,000 (blank bankDate), Cr Rohan Stores ₹ 6,000 (Agst Ref SLS/2026-27/0001)
    await page.keyboard.press('F6');
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.getByTestId('voucher-row-0-ledger-input').fill('ICICI Bank');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-1-ledger-input').focus();
    await page.getByTestId('voucher-row-1-ledger-input').fill('Rohan Stores');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('6000');
    await page.getByTestId('voucher-row-1-amount').fill('6000');

    // Open bill-wise allocation on Row 1 (Rohan Stores) -> settles ₹ 6,000 against SLS/2026-27/0001
    await page.getByTestId('voucher-row-1-bills-btn').click();
    await expect(page.getByTestId('voucher-row-1-bills-panel')).toBeVisible();
    await expect(page.getByTestId('voucher-row-1-bill-0-type')).toHaveValue('Agst Ref');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('RCT/2026-27/0001');

    // 3. Verify Bills Receivable & Ageing matches Debtors balance (₹ 4,000.00 Dr)
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-receivables-link').click();
    await expect(page.getByTestId('receivables-grand-total')).toContainText('4,000.00 Dr');
    await expect(page.getByTestId('receivables-ledger-total')).toContainText('4,000.00 Dr');

    // 4. Verify Party Statement pending bill + Share summary
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-party-statement-link').click();
    await expect(page.getByTestId('party-statement-closing')).toContainText('4,000.00 Dr');
    await expect(page.getByTestId('party-statement-bills-table')).toContainText('SLS/2026-27/0001');
    await page.getByTestId('party-statement-share-btn').click();
    await expect(page.getByTestId('party-statement-share-notice')).toBeVisible();

    // 5. Verify Bank Reconciliation (BRS): Book ₹ 6,000 Dr, Bank ₹ 0, Difference ₹ 6,000 Dr -> Reconcile -> Difference ₹ 0.00
    await clickTallyMenu(page, 'Reports');
    await page.getByTestId('reports-brs-link').click();
    await expect(page.getByTestId('brs-book-balance')).toContainText('6,000.00 Dr');
    await expect(page.getByTestId('brs-bank-balance')).toContainText('0.00 Dr');
    await expect(page.getByTestId('brs-diff-amount')).toContainText('6,000.00 Dr');

    await page.getByTestId('brs-toggle-RCT/2026-27/0001').click();
    await page.getByTestId('brs-save-btn').click();
    await expect(page.getByTestId('brs-bank-balance')).toContainText('6,000.00 Dr');
    await expect(page.getByTestId('brs-diff-amount')).toContainText('0.00 Dr');
  });

  test('supports Excel/CSV Import Wizard (template download -> upload -> dry-run -> error report -> atomic commit -> undo) and Excel exports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Narmada Books');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Open Utilities -> Import / Export Wizard
    await clickTallyMenu(page, 'Utilities');
    await page.getByTestId('utilities-open-import-btn').click();
    await expect(page.getByTestId('import-step-upload')).toBeVisible();

    // 1. Download Ledgers template (.xlsx) and verify download
    const tplDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('import-download-template-btn').click();
    const tplDownload = await tplDownloadPromise;
    expect(tplDownload.suggestedFilename()).toBe('hisaabpro-template-ledgers.xlsx');
    const tplPath = await tplDownload.path();
    expect(tplPath).toBeTruthy();

    // 2. Reject .xlsm macro file cleanly
    await page.getByTestId('import-file-input').setInputFiles({
      name: 'unsafe.xlsm',
      mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12',
      buffer: Buffer.from('dummy-macro'),
    });
    await expect(page.getByTestId('import-error-banner')).toContainText(/Macro/i);

    // 3. Re-upload the downloaded template .xlsx -> auto-map -> dry-run -> atomic commit -> Undo
    if (tplPath) {
      const tplBuf = await readFile(tplPath);
      await page.getByTestId('import-file-input').setInputFiles({
        name: tplDownload.suggestedFilename(),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: tplBuf,
      });
      await expect(page.getByTestId('import-step-map')).toBeVisible();
      await expect(page.getByTestId('import-map-name')).not.toHaveValue('');
      await page.getByTestId('import-validate-btn').click();
      await expect(page.getByTestId('import-dryrun-summary')).toBeVisible();
      await expect(page.getByTestId('dryrun-valid-count')).toHaveText('2');
      await expect(page.getByTestId('dryrun-err-count')).toHaveText('0');
      await page.getByTestId('import-commit-btn').click();
      await expect(page.getByTestId('import-status-banner')).toContainText('2 imported');
    }

    // 4. Undo Last Import reverts the batch cleanly
    await page.getByTestId('import-undo-last-btn').click();
    await expect(page.getByTestId('import-status-banner')).toContainText('2 records reverted');

    // 5. Upload mixed CSV with 1 bad row -> inspect Error Report download -> skip-errors commit
    await page.getByTestId('import-another-btn').click();
    const csvPayload = [
      'नाम,समूह,प्रारंभिक शेष,नाम/जमा',
      'बिजली बिल,Indirect Expenses,0,Dr',
      'गलत ग्रुप वाला,Unknown Group,100,Dr',
    ].join('\n');
    await page.getByTestId('import-file-input').setInputFiles({
      name: 'hindi-ledgers.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvPayload, 'utf-8'),
    });
    await expect(page.getByTestId('import-step-map')).toBeVisible();
    await page.getByTestId('import-validate-btn').click();
    await expect(page.getByTestId('dryrun-valid-count')).toHaveText('1');
    await expect(page.getByTestId('dryrun-err-count')).toHaveText('1');

    const errDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('import-download-errors-btn').click();
    const errDownload = await errDownloadPromise;
    expect(errDownload.suggestedFilename()).toBe('hisaabpro-import-errors.xlsx');

    await page.getByTestId('commit-mode-skip').click();
    await page.getByTestId('import-commit-btn').click();
    await expect(page.getByTestId('import-status-banner')).toContainText('1 imported');

    // 6. Export Ledgers Excel verifies download
    const expDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-ledgers-xlsx-btn').click();
    const expDownload = await expDownloadPromise;
    expect(expDownload.suggestedFilename()).toBe('hisaabpro-ledgers.xlsx');
  });

  test('manages Inventory Units/Godowns/Items, Item Invoice Purchase->Sales, Stock Journal transfer & auto Closing Stock in P&L/BS', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Kaveri Trading Inventory');
    await page.getByLabel('Enable Inventory').check();
    await page.getByLabel('Enable Godowns / Warehouses').check();
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Create Purchase A/c and Sales A/c ledgers
    await clickTallyMenu(page, 'Masters');
    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Purchase A/c');
    await page.getByTestId('ledger-group-select').selectOption('grp_purchase_accounts');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Sales A/c');
    await page.getByTestId('ledger-group-select').selectOption('grp_sales_accounts');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    // Switch to Inventory Masters: create Units (Pcs + compound Box = 12 Pcs), Godown, and Stock Item
    await page.getByTestId('masters-tab-inventory').click();
    await page.getByTestId('inv-subtab-units').click();
    await page.getByTestId('create-unit-btn').click();
    await page.getByTestId('unit-name-input').fill('Pieces');
    await page.getByTestId('unit-symbol-input').fill('Pcs');
    await page.getByTestId('unit-save-btn').click();
    await expect(page.getByTestId('unit-row-Pcs')).toBeVisible();

    await page.getByTestId('create-unit-btn').click();
    await page.getByTestId('unit-name-input').fill('Box');
    await page.getByTestId('unit-symbol-input').fill('Box');
    await page.getByTestId('unit-compound-checkbox').check();
    await page.getByTestId('unit-factor-input').fill('12');
    await page.getByTestId('unit-save-btn').click();
    await expect(page.getByTestId('unit-row-Box')).toBeVisible();

    await page.getByTestId('inv-subtab-godowns').click();
    await page.getByTestId('create-godown-btn').click();
    await page.getByTestId('godown-name-input').fill('Warehouse B');
    await page.getByTestId('godown-save-btn').click();
    await expect(page.getByTestId('godown-row-Warehouse B')).toBeVisible();

    await page.getByTestId('inv-subtab-items').click();
    await page.getByTestId('create-stock-item-btn').click();
    await page.getByTestId('stock-item-name-input').fill('Basmati Rice');
    await page.getByTestId('stock-item-save-btn').click();
    await expect(page.getByTestId('stock-item-row-Basmati Rice')).toBeVisible();

    // Enter Purchase Voucher (F9) in Item Invoice Mode: 1 Box (12 Pcs) @ ₹1,200 = ₹1,200 (₹100/Pcs)
    await page.keyboard.press('F9');
    await expect(page).toHaveURL(/\/vouchers\/purchase/);
    await page.getByTestId('voucher-mode-item').click();
    await page.getByTestId('voucher-row-1-ledger-input').fill('Cash');
    await page.getByTestId('voucher-row-1-ledger-input').press('Enter');
    await page.getByTestId('stock-row-0-qty').fill('1');
    await page.getByTestId('stock-row-0-unit').selectOption({ label: 'Box' });
    await page.getByTestId('stock-row-0-rate').fill('1200');
    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    // Enter Sales Voucher (F8) in Item Invoice Mode: 5 Pcs @ ₹200 = ₹1,000
    await page.keyboard.press('F8');
    await expect(page).toHaveURL(/\/vouchers\/sales/);
    await page.getByTestId('voucher-mode-item').click();
    await page.getByTestId('voucher-row-0-ledger-input').fill('Cash');
    await page.getByTestId('voucher-row-0-ledger-input').press('Enter');
    await page.getByTestId('stock-row-0-qty').fill('5');
    await page.getByTestId('stock-row-0-unit').selectOption({ label: 'Pcs' });
    await page.getByTestId('stock-row-0-rate').fill('200');
    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    // Verify Stock Summary shows 7 Pcs @ ₹100 = ₹700.00
    await page.goto('/reports/stock-summary');
    await expect(page.getByTestId('stock-summary-qty-Basmati Rice')).toContainText('7 Pcs');
    await expect(page.getByTestId('stock-summary-val-Basmati Rice')).toContainText('700.00');

    // Verify P&L Closing Stock automatically equals ₹700.00 and Gross Profit = 1000 - 1200 + 700 = ₹500.00
    await page.goto('/reports/profit-loss');
    await expect(page.getByTestId('pnl-gross-profit')).toContainText('500.00');

    // Verify Balance Sheet stays balanced with auto Closing Stock
    await page.goto('/reports/balance-sheet');
    await expect(page.getByTestId('bs-balance-ok')).toBeVisible();

    // Enter Stock Journal (Alt+F7): Transfer 3 Pcs Main Location -> Warehouse B
    await page.goto('/vouchers/stock-journal');
    await page.getByTestId('stock-row-0-qty').fill('3');
    await page.getByTestId('stock-row-1-qty').fill('3');
    const godownSelects = page.getByTestId('stock-row-1-godown');
    await godownSelects.selectOption({ label: 'Warehouse B' });
    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    // Verify Godown Stock report splits 4 Pcs in Main Location & 3 Pcs in Warehouse B
    await page.goto('/reports/godowns');
    await expect(page.getByTestId('godown-Main Location-item-Basmati Rice-qty')).toContainText(
      '4 Pcs'
    );
    await expect(page.getByTestId('godown-Warehouse B-item-Basmati Rice-qty')).toContainText(
      '3 Pcs'
    );
  });

  test('computes CGST+SGST vs IGST dynamically by state, prints GST Tax Invoice, reconciles GST Summary/GSTR-1/GSTR-3B & Payment TDS', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Mahalaxmi GST Traders');
    await page.getByTestId('company-gstin-input').fill('27ABCDE1234F1Z0');
    await page.getByLabel('Enable TDS (Tax Deducted at Source)').check();
    await page
      .getByLabel(
        'Also create standard CGST, SGST, IGST, Cess, TDS Payable & Round-Off ledgers under Duties & Taxes / Indirect Expenses'
      )
      .check();
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Verify GST & TDS Masters tab
    await clickTallyMenu(page, 'Masters');
    await page.getByTestId('masters-tab-tax').click();
    await expect(page.getByTestId('tax-masters-panel')).toBeVisible();
    await page.getByTestId('masters-tab-ledgers').click();

    // Create Sales A/c & Delhi Buyer (valid Delhi GSTIN 07ABCDE1234F1Z2)
    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Sales A/c');
    await page.getByTestId('ledger-group-select').selectOption('grp_sales_accounts');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Delhi Buyers Pvt Ltd');
    await page.getByTestId('ledger-group-select').selectOption('grp_sundry_debtors');
    await page.getByTestId('ledger-gstin-input').fill('07ABCDE1234F1Z2');
    await page.getByTestId('ledger-state-select').selectOption('Delhi');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Ramesh Contractor');
    await page.getByTestId('ledger-group-select').selectOption('grp_sundry_creditors');
    await page.getByTestId('ledger-pan-input').fill('ABCDE1234F');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    // Open Sales voucher (F8): verify Intra-State (CGST+SGST) switches dynamically to Inter-State (IGST)
    await page.keyboard.press('F8');
    await expect(page).toHaveURL(/\/vouchers\/sales/);

    await page.getByTestId('voucher-row-0-ledger-input').fill('Cash');
    await page.getByTestId('voucher-row-0-ledger-input').press('Enter');
    await page.getByTestId('voucher-row-1-ledger-input').fill('Sales A/c');
    await page.getByTestId('voucher-row-1-ledger-input').press('Enter');
    await page.getByTestId('voucher-row-1-amount').fill('1000');

    await expect(page.getByTestId('voucher-gst-cgst')).toContainText('90.00');
    await expect(page.getByTestId('voucher-gst-sgst')).toContainText('90.00');

    // Switch party to Delhi Buyers Pvt Ltd -> auto-flips Place of Supply to Delhi & computes IGST ₹180.00
    await page.getByTestId('voucher-row-0-ledger-input').fill('Delhi Buyers Pvt Ltd');
    await page.getByTestId('voucher-row-0-ledger-input').press('Enter');
    await expect(page.getByTestId('voucher-gst-igst')).toContainText('180.00');
    await expect(page.getByTestId('voucher-gst-grand-total')).toContainText('1,180.00');

    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    // Open GST Tax Invoice Print & verify mandatory GST fields
    await page.getByTestId('voucher-saved-print-btn').click();
    await expect(page.getByTestId('invoice-sheet')).toBeVisible();
    await expect(page.getByTestId('invoice-doc-title')).toContainText('TAX INVOICE');
    await expect(page.getByTestId('invoice-company-name')).toContainText('Mahalaxmi GST Traders');
    await expect(page.getByTestId('invoice-sheet')).toContainText('27ABCDE1234F1Z0');
    await expect(page.getByTestId('invoice-sheet')).toContainText('07ABCDE1234F1Z2');
    await expect(page.getByTestId('invoice-sheet')).toContainText('1,180.00');

    // Check GST Summary matches Duties & Taxes ledger balance (₹180.00 Cr)
    await page.goto('/reports/gst-summary');
    await expect(page.getByTestId('gst-summary-net-payable')).toContainText('180.00 Cr');
    await expect(page.getByTestId('gst-summary-ledger-balance')).toContainText('180.00 Cr');

    // Check GSTR-1 B2B & GSTR-3B 3.1(a)
    await page.goto('/reports/gstr-1');
    await expect(page.getByTestId('gstr1-b2b-table')).toContainText('Delhi Buyers Pvt Ltd');
    await page.goto('/reports/gstr-3b');
    await expect(page.getByTestId('gstr3b-table')).toContainText('1,000.00');
    await expect(page.getByTestId('gstr3b-table')).toContainText('180.00');

    // Enter Payment (F5) to Ramesh Contractor ₹50,000 with 194C 1% TDS = ₹500
    await page.keyboard.press('F5');
    await expect(page).toHaveURL(/\/vouchers\/payment/);
    await page.getByTestId('voucher-row-0-ledger-input').fill('Ramesh Contractor');
    await page.getByTestId('voucher-row-0-ledger-input').press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('50000');
    await page.getByTestId('voucher-apply-tds-checkbox').check();
    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    await page.goto('/reports/tds');
    await expect(page.getByTestId('tds-total-deducted')).toContainText('500.00');
    await expect(page.getByTestId('tds-outstanding-balance')).toContainText('500.00 Cr');
  });

  test('enforces App Lock PIN, backs up & restores encrypted .hpbackup identically after wipe, and closes FY with balanced next-year Trial Balance', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Vrindavan Enterprises');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    await clickTallyMenu(page, 'Masters');
    await page.getByTestId('create-ledger-btn').click();
    await page.getByTestId('ledger-name-input').fill('Sales A/c');
    await page.getByTestId('ledger-group-select').selectOption('grp_sales_accounts');
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    // Post Cash Sales ₹10,000 in FY 2026-27
    await page.keyboard.press('F8');
    await expect(page).toHaveURL(/\/vouchers\/sales/);
    await page.getByTestId('voucher-row-0-ledger-input').fill('Cash');
    await page.getByTestId('voucher-row-0-ledger-input').press('Enter');
    await page.getByTestId('voucher-row-1-ledger-input').fill('Sales A/c');
    await page.getByTestId('voucher-row-1-ledger-input').press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('10000');
    await page.getByTestId('voucher-row-1-amount').fill('10000');
    await page.getByTestId('voucher-save-btn').click();
    await expect(page.getByTestId('voucher-saved-banner')).toBeVisible();

    // 1. Enable App Lock (PIN 2580), lock, reject wrong PIN, unlock with 2580, then disable
    await page.goto('/settings');
    await page.getByTestId('applock-secret-input').fill('2580');
    await page.getByTestId('applock-confirm-input').fill('2580');
    await page.getByTestId('applock-enable-btn').click();
    await expect(page.getByTestId('applock-lock-now-btn')).toBeVisible();

    await page.getByTestId('applock-lock-now-btn').click();
    await expect(page.getByTestId('app-lock-screen')).toBeVisible();

    await page.getByTestId('app-lock-unlock-input').fill('9999');
    await page.getByTestId('app-lock-unlock-btn').click();
    await expect(page.getByTestId('app-lock-error')).toBeVisible();

    await page.getByTestId('app-lock-unlock-input').fill('2580');
    await page.getByTestId('app-lock-unlock-btn').click();
    await expect(page.getByTestId('app-lock-screen')).toBeHidden();
    await page.getByTestId('applock-disable-btn').click();
    await expect(page.getByTestId('applock-disable-btn')).toBeHidden();

    // 2. Download Encrypted .hpbackup -> Delete Company -> Wrong passphrase fails -> Right passphrase restores -> TB matches!
    await page.goto('/utilities/backup');
    await page.getByTestId('backup-passphrase-input').fill('Backup@2026');
    await page.getByTestId('backup-confirm-passphrase-input').fill('Backup@2026');

    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('backup-download-btn').click();
    const download = await dlPromise;
    expect(download.suggestedFilename()).toMatch(/\.hpbackup$/);
    const dlPath = await download.path();
    if (!dlPath) throw new Error('Missing downloaded .hpbackup file path');
    const encryptedBytes = await readFile(dlPath);

    // Delete company completely from IndexedDB
    await page.goto('/companies');
    await page.getByRole('button', { name: 'Delete Vrindavan Enterprises' }).click();
    await page.getByTestId('confirm-delete-company-btn').click();
    await expect(page.getByText('Vrindavan Enterprises')).toHaveCount(0);

    // Restore: reject wrong passphrase, preview & restore with right passphrase
    await page.goto('/utilities/backup');
    await page.getByTestId('backup-restore-file-input').setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/octet-stream',
      buffer: encryptedBytes,
    });
    await page.getByTestId('backup-restore-passphrase').fill('WrongPass');
    await page.getByTestId('backup-inspect-btn').click();
    await expect(page.getByTestId('backup-error')).toBeVisible();

    await page.getByTestId('backup-restore-passphrase').fill('Backup@2026');
    await page.getByTestId('backup-inspect-btn').click();
    await expect(page.getByTestId('backup-restore-preview')).toContainText('Vrindavan Enterprises');
    await expect(page.getByTestId('backup-restore-preview')).toContainText('1 Vouchers');
    await page.getByTestId('backup-restore-confirm-btn').click();
    await expect(page.getByTestId('backup-notice')).toContainText('Vrindavan Enterprises');

    await page.goto('/reports/trial-balance');
    await expect(page.getByTestId('tb-balance-ok')).toBeVisible();
    await expect(page.getByTestId('tb-total-closing')).toContainText(
      '10,000.00 Dr / ₹ 10,000.00 Cr'
    );

    // 3. Year-End Close FY 2026-27 -> Start FY 2027-28 with balanced Opening Trial Balance
    await page.goto('/settings');
    await page.getByTestId('yearend-preview-btn').click();
    await expect(page.getByTestId('yearend-preview-box')).toContainText('10,000.00');
    await page.getByTestId('yearend-close-btn').click();
    await expect(page.getByTestId('fy-row-2026-27')).toContainText('Closed & Locked');
    await expect(page.getByTestId('fy-row-2027-28')).toContainText('Open');

    await page.goto('/reports/trial-balance');
    await expect(page.getByTestId('tb-balance-ok')).toBeVisible();
    await expect(page.getByTestId('tb-total-closing')).toContainText(
      '10,000.00 Dr / ₹ 10,000.00 Cr'
    );
  });

  test('enforces 100-ledger Free limit with Upgrade flow, keeps existing data editable/exportable, and rejects invalid license keys offline', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Free Limit Demo Co');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Bulk import 101 user ledgers via Import Wizard CSV -> Free limit imports 100 and skips 1
    await page.goto('/utilities/import-export');
    const csvRows = ['Ledger Name,Group,Opening Balance,Dr/Cr'];
    for (let i = 1; i <= 101; i++) {
      csvRows.push(`Customer ${String(i)},Sundry Debtors,0,Dr`);
    }
    await page.getByTestId('import-file-input').setInputFiles({
      name: '101-ledgers.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvRows.join('\n'), 'utf8'),
    });
    await page.getByTestId('import-validate-btn').click();
    await expect(page.getByTestId('import-dryrun-summary')).toBeVisible();
    await page.getByTestId('import-commit-btn').click();
    await expect(page.getByTestId('import-status-banner')).toContainText('100 imported');

    // Masters shows 100 / 100 quota, old ledgers still editable & exportable, 101st opens Upgrade modal
    await clickTallyMenu(page, 'Masters');
    await expect(page.getByTestId('ledger-quota-badge')).toContainText('100 / 100');
    await expect(page.getByTestId('export-ledgers-btn')).toBeEnabled();

    await page.getByRole('button', { name: 'Edit Customer 1', exact: true }).click();
    await expect(page.getByTestId('ledger-form-modal')).toBeVisible();
    await page.getByTestId('ledger-save-btn').click();
    await expect(page.getByTestId('ledger-form-modal')).toBeHidden();

    await page.getByTestId('create-ledger-btn').click();
    await expect(page.getByTestId('upgrade-limit-modal')).toBeVisible();
    await page.getByTestId('upgrade-modal-go-btn').click();
    await expect(page).toHaveURL(/\/upgrade$/);
    await expect(page.getByTestId('upgrade-usage-meter')).toContainText('100 / 100');
    await expect(page.getByTestId('purchase-upi-link')).toBeVisible();

    // Submitting a tampered/corrupted license key shows clean error and stays on Free plan
    await page.getByTestId('license-key-input').fill('HP1-AAAAA-BBBBB-CCCCC-DDDDD');
    await page.getByTestId('activate-license-btn').click();
    await expect(page.getByTestId('license-error-banner')).toBeVisible();
    await expect(page.getByTestId('header-plan-badge')).toContainText('Free');
  });

  test('supports First-Run Onboarding + Demo Company, pure keyboard Payment flow, Hindi reports & Help/Legal screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/accounting-gateway');

    // 1. First-run onboarding guide -> 1-click Try Demo Company
    await expect(page.getByTestId('onboarding-guide-card')).toBeVisible();
    await page.getByTestId('onboarding-demo-btn').click();
    await expect(page.getByTestId('demo-company-created-banner')).toBeVisible();
    await expect(page.getByTestId('header-company-btn')).toContainText('Bharat Hardware');

    // 2. Skip onboarding persists across reload and Help can re-enable it
    await page.getByTestId('onboarding-skip-btn').click();
    await expect(page.getByTestId('onboarding-guide-card')).toBeHidden();
    await page.reload();
    await expect(page.getByTestId('onboarding-guide-card')).toBeHidden();

    // 3. Switch language to Hindi -> verify balanced Trial Balance with Hindi label
    await page.getByTestId('lang-btn-hi').click();
    await page.goto('/reports/trial-balance');
    await expect(page.getByRole('heading', { name: /ट्रायल बैलेंस/ })).toBeVisible();
    await expect(page.getByTestId('tb-balance-ok')).toBeVisible();
    await page.getByTestId('lang-btn-en').click();

    // 4. Keyboard-only Payment voucher flow (F5 -> Ledger -> Enter -> Amount -> Enter -> Narration -> Ctrl+Enter)
    await page.keyboard.press('F5');
    await expect(page.getByRole('heading', { name: /Payment Voucher/ })).toBeVisible();
    await page.getByTestId('voucher-row-0-ledger-input').focus();
    await page.keyboard.type('Shop Rent');
    await page.keyboard.press('Enter');
    await page.getByTestId('voucher-row-0-amount').fill('500');
    await page.getByTestId('voucher-row-1-amount').fill('500');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('voucher-narration-input')).toBeFocused();
    await page.keyboard.type('Keyboard-only petty rent');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('voucher-saved-banner')).toContainText('PMT/');

    // 5. Help & Legal page shows disclaimer + privacy summary and restores onboarding guide
    await clickTallyMenu(page, /Help/);
    await expect(page.getByTestId('help-legal-page')).toBeVisible();
    await expect(page.getByTestId('help-legal-page')).toContainText('drive.appdata');
    await page.getByTestId('help-show-onboarding-btn').click();
    await expect(page.getByTestId('onboarding-guide-card')).toBeVisible();
  });

  test('has zero horizontal overflow at 375px mobile across main routes and shows hero visual cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const routesToCheck = [
      '/',
      '/team',
      '/company-bank',
      '/parties',
      '/items',
      '/bills',
      '/proforma',
      '/parties-without-bills',
      '/renewals',
      '/lost-parties',
      '/accounting-gateway',
      '/companies',
      '/masters',
      '/transactions',
      '/vouchers/payment',
      '/reports',
      '/reports/trial-balance',
      '/reports/profit-loss',
      '/reports/balance-sheet',
      '/reports/day-book',
      '/utilities',
      '/utilities/import-export',
      '/utilities/backup',
      '/upgrade',
      '/settings',
      '/help',
    ];

    await page.goto('/accounting-gateway');
    await expect(page.getByTestId('hero-fallback-card')).toBeVisible();
    await expect(page.locator('.bahi-book-3d')).toBeVisible();

    for (const route of routesToCheck) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        headerRight: document.querySelector('.app-header')?.getBoundingClientRect().right ?? 0,
      }));
      expect(overflow.scrollWidth, `Route ${route} overflowed horizontally`).toBeLessThanOrEqual(
        overflow.innerWidth
      );
      expect(overflow.headerRight, `Header on ${route} exceeded viewport`).toBeLessThanOrEqual(
        overflow.innerWidth + 1
      );
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/accounting-gateway');
    const desktopHero = page
      .getByTestId('hero-3d-wrapper')
      .or(page.getByTestId('hero-fallback-card'));
    await expect(desktopHero).toBeVisible();
  });
});

test.describe('Simple Mode — Phase 1 Mode Chooser & Isolation', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!window.localStorage.getItem('hisaabpro.auth.session')) {
        window.localStorage.setItem(
          'hisaabpro.auth.session',
          JSON.stringify({
            userId: 'e2e-user',
            username: 'e2etester',
            fullName: 'E2E Test Business',
            signedInAt: '2026-12-28T00:00:00.000Z',
          })
        );
      }
    });
  });

  test('shows full-screen Mode Chooser on fresh visit, toggles EN/HI, and switches cleanly between Company & Aasaan Mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');

    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await expect(page.getByTestId('mode-card-company')).toBeVisible();
    await expect(page.getByTestId('mode-card-simple')).toBeVisible();

    const chooserOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(chooserOverflow.scrollWidth).toBeLessThanOrEqual(chooserOverflow.innerWidth);

    // Switch to Hindi and back on Mode Chooser
    await page.getByTestId('mode-lang-hi').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('किस काम के लिए');
    await page.getByTestId('mode-lang-en').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('What will you use');

    // Select Company Mode -> opens CtrlBooks Dashboard
    await page.getByTestId('mode-select-company-btn').click();
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();

    // Switch mode via Header "Change Mode" button directly (desktop & mobile) -> enter Aasaan Mode
    await page.getByTestId('header-change-mode-btn').click();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();

    await page.getByTestId('mode-select-simple-btn').click();
    await expect(page.getByTestId('simple-mode-shell')).toBeVisible();

    // Switch back from Aasaan Mode -> Company Mode -> back to Aasaan Mode via Header
    await page.getByTestId('simple-change-mode-btn').click();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.getByTestId('mode-select-company-btn').click();
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();

    const companyHeaderOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(companyHeaderOverflow.scrollWidth).toBeLessThanOrEqual(companyHeaderOverflow.innerWidth);

    await page.getByTestId('header-change-mode-btn').click();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.getByTestId('mode-select-simple-btn').click();
    await expect(page.getByTestId('simple-mode-shell')).toBeVisible();
  });

  test('runs full Aasaan Mode shopkeeper workflow at 360px width without jargon', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.getByTestId('mode-select-simple-btn').click();

    await expect(page.getByTestId('simple-home-view')).toBeVisible();
    // Defaults to simple Hindi with zero accounting jargon
    await expect(page.getByTestId('simple-mode-shell')).toContainText('आज की बिक्री');

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Dismiss guided tour cleanly
    await page.getByTestId('simple-tour-skip').click();
    await expect(page.getByTestId('simple-guided-tour')).toBeHidden();

    // Add a Good in Maal ya Seva
    await page.getByTestId('simple-btn-items').click();
    await page.getByTestId('simple-item-name').fill('Sugar Pack');
    await page.getByTestId('simple-item-rate').fill('50');
    await page.getByTestId('simple-item-opening').fill('10');
    await page.getByTestId('simple-item-submit').click();
    await expect(page.getByTestId('simple-items-view')).toContainText('Sugar Pack');

    // Also test Service toggle hides qty field
    await page.getByTestId('simple-item-type-service').click();
    await expect(page.getByTestId('simple-item-opening')).toBeHidden();
    await page.getByRole('button', { name: /होम पर वापस|Back to Home/ }).click();

    // Record a Sale (Bikri)
    await page.getByTestId('simple-btn-sale').click();
    await page.getByTestId('simple-trade-amount').fill('250');
    await page.getByTestId('simple-trade-submit').click();
    await expect(page.getByTestId('metric-today-sales')).toContainText('250.00');

    // Toggle Demo data on & off
    await page.getByTestId('simple-demo-toggle').click();
    await expect(page.getByTestId('metric-receivable')).not.toHaveText('₹ 0.00');
    await page.getByTestId('simple-demo-toggle').click();
    await expect(page.getByTestId('metric-receivable')).toHaveText('₹ 0.00');
    await expect(page.getByTestId('metric-today-sales')).toContainText('250.00');
  });

  test('uploads CSV and text PDF bank statements locally and exports Bank Book', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByTestId('mode-select-simple-btn').click();
    await page.getByTestId('simple-tour-skip').click();

    await page.getByTestId('simple-btn-bank').click();
    await expect(page.getByTestId('simple-bank-view')).toBeVisible();

    // 1) Upload sample CSV bank statement
    const csvContent = [
      'Date,Narration,Withdrawal,Deposit,Balance',
      '05/12/2026,UPI Ramesh Kirana,,1200.00,11200.00',
      '06/12/2026,Shop Electricity Bill,450.00,,10750.00',
    ].join('\n');

    await page.getByTestId('simple-bank-file-input').setInputFiles({
      name: 'bank-statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvContent, 'utf8'),
    });

    await expect(page.getByTestId('simple-bank-preview')).toBeVisible();
    await expect(page.getByTestId('simple-bank-preview')).toContainText('UPI Ramesh Kirana');
    await expect(page.getByTestId('simple-bank-preview')).toContainText('1,200.00');
    await page.getByTestId('simple-bank-import-btn').click();
    await expect(page.getByTestId('simple-status-banner')).toContainText('2');

    // 2) Upload a generated text-based PDF bank statement & verify local pdf.js worker extraction
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pdfPage = doc.addPage([600, 400]);
    const drawRow = (y: number, cols: [number, string][]) => {
      for (const [x, txt] of cols) {
        pdfPage.drawText(txt, { x, y, size: 10, font });
      }
    };
    drawRow(350, [
      [30, 'Txn Date'],
      [120, 'Description'],
      [320, 'Deposit'],
      [420, 'Withdrawal'],
      [510, 'Balance'],
    ]);
    drawRow(330, [
      [30, '08/12/2026'],
      [120, 'NEFT Customer'],
      [320, '2,500.00'],
      [510, '13,250.00'],
    ]);
    const pdfBytes = await doc.save();

    await page.getByTestId('simple-bank-file-input').setInputFiles({
      name: 'statement.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBytes),
    });

    await expect(page.getByTestId('simple-bank-preview')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('simple-bank-preview')).toContainText('NEFT Customer');
    await page.getByTestId('simple-bank-import-btn').click();
    await expect(page.getByTestId('simple-status-banner')).toContainText('1');

    // 3) Trigger Bank Book Excel download
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('simple-bank-export-xlsx').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.xlsx');
  });

  test('opens Hindi User Manual, downloads manual PDF, and shows offline video message cleanly', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await page.getByTestId('mode-select-simple-btn').click();

    await page.getByTestId('simple-manual-btn').click();
    await expect(page.getByTestId('simple-manual-view')).toBeVisible();
    await expect(page.getByTestId('simple-manual-view')).toContainText('पहली बिक्री कैसे लिखें');

    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('simple-manual-download-pdf').click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toBe('hisaabpro-aasaan-manual.pdf');

    // Toggle offline -> video shows clear Hindi offline message, manual stays readable
    await context.setOffline(true);
    await expect(page.getByTestId('simple-manual-offline-video-msg')).toBeVisible();
    await expect(page.getByTestId('simple-manual-view')).toContainText('बैंक स्टेटमेंट');
    await context.setOffline(false);
  });
});

test.describe('Company Mode — CtrlBooks 10-Module Billing & 3-Device Sync UI', () => {
  test('creates Team, Party, Item, Tax Invoice, previews 5 templates, and shows Backup + 3-Device Sync at 1280px and 360px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'hisaabpro.auth.session',
        JSON.stringify({
          userId: 'e2e-user',
          username: 'e2etester',
          fullName: 'E2E Test Business',
          signedInAt: '2026-12-28T00:00:00.000Z',
        })
      );
      window.localStorage.setItem('hisaabpro.appMode', 'company');
    });

    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Zenith Digital Systems');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // 1. Open CtrlBooks Dashboard
    await page.goto('/');
    await expect(page.getByTestId('ctrl-dashboard-page')).toBeVisible();

    // 2. Quick Create Team Member
    await page.getByTestId('ctrl-quick-create-team').click();
    await expect(page.getByTestId('ctrl-team-modal')).toBeVisible();
    await page.getByTestId('ctrl-team-name').fill('Ananya Sales');
    await page.getByTestId('ctrl-team-email').fill('ananya@zenith.in');
    await page.getByTestId('ctrl-team-submit').click();
    await expect(page.getByTestId('ctrl-team-modal')).toBeHidden();

    // 3. Quick Create Party
    await page.getByTestId('ctrl-quick-create-party').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeVisible();
    await page.getByTestId('ctrl-party-name').fill('Sunrise Mart');
    await page.getByTestId('ctrl-party-phone').fill('9876501234');
    await page.getByTestId('ctrl-party-email').fill('billing@sunrisemart.in');
    await page.getByTestId('ctrl-party-submit').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeHidden();

    // 4. Quick Create Item
    await page.getByTestId('ctrl-quick-create-item').click();
    await expect(page.getByTestId('ctrl-item-modal')).toBeVisible();
    await page.getByTestId('ctrl-item-name').fill('Annual ERP License');
    await page.getByTestId('ctrl-item-rate').fill('1000');
    await page.getByTestId('ctrl-item-submit').click();
    await expect(page.getByTestId('ctrl-item-modal')).toBeHidden();

    // 5. Quick Create Bill -> auto-loads Party & Catalog Item, updates Overall Revenue on Dashboard
    await page.getByTestId('ctrl-quick-create-bill').click();
    await expect(page.getByTestId('ctrl-bill-modal')).toBeVisible();
    await page.getByTestId('ctrl-bill-customer').selectOption({ index: 1 });
    await expect(page.getByTestId('ctrl-bill-item-select-0')).not.toHaveValue('');
    await page.getByTestId('ctrl-bill-item-rate-0').fill('1000');
    await page.getByTestId('ctrl-bill-submit').click();
    await expect(page.getByTestId('ctrl-bill-modal')).toBeHidden();

    await expect(page.getByTestId('ctrl-overall-revenue')).toContainText('1,050.00');

    // 6. Visit All Bills & inspect 5 Invoice Templates in Preview Modal
    await page.goto('/bills');
    await expect(page.getByTestId('ctrl-all-bills-page')).toBeVisible();
    const previewBtn = page.locator('[data-testid^="ctrl-view-bill-"]').first();
    await previewBtn.click();
    await expect(page.getByTestId('ctrl-invoice-preview-modal')).toBeVisible();

    for (const tpl of ['minimal', 'tally', 'modern', 'classic', 'wholesale']) {
      await page.getByTestId('ctrl-template-switcher').selectOption(tpl);
      await expect(page.getByTestId('ctrl-template-switcher')).toHaveValue(tpl);
    }
    await page.getByRole('button', { name: /Close/i }).first().click();

    // 7. Backup & Sync exposes Local, Google Drive, and 3-Device OTP Sync card
    await page.goto('/utilities/backup');
    await expect(page.getByTestId('cloud-otp-sync-card')).toBeVisible();

    // 8. Verify 360px mobile CtrlBooks layout with zero horizontal overflow
    await page.setViewportSize({ width: 360, height: 780 });
    for (const route of ['/', '/bills', '/parties', '/items']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    }
  });
});

test.describe('Pre-App AuthGate — Sliding Sign In / Sign Up & Animated Book', () => {
  test('shows Login/Book split card before app opens, swaps sides smoothly on Sign Up / Login toggle, works offline on mobile & desktop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // Lands on AuthGate BEFORE ModeChooser or Dashboard
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await expect(page.getByTestId('mode-chooser-screen')).toHaveCount(0);

    const cardBox = await page.getByTestId('auth-split-card').boundingBox();
    const wedgeLoginBox = await page.getByTestId('auth-book-panel').boundingBox();
    const loginFormBox = await page.getByTestId('auth-login-panel').boundingBox();
    expect(cardBox).toBeTruthy();
    expect(wedgeLoginBox).toBeTruthy();
    expect(loginFormBox).toBeTruthy();
    if (!cardBox || !wedgeLoginBox || !loginFormBox) {
      throw new Error('Missing split card geometry boxes');
    }
    // Login state: Form on left, Animated Book Wedge on right
    expect(loginFormBox.x).toBeLessThan(wedgeLoginBox.x);

    // Verify floating rotating Bahi-Khata book has active CSS animation
    const bookAnimName = await page
      .locator('.auth-showcase-wedge .bahi-book-orbit')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(bookAnimName).toContain('bahi-float-spin');

    // Click Sign Up -> Book Wedge smoothly slides to left and Sign Up form appears on right
    await page.getByTestId('auth-switch-to-signup').click();
    await expect(page.getByTestId('auth-split-card')).toHaveClass(/is-signup/);
    await page.waitForTimeout(750);

    const wedgeSignupBox = await page.getByTestId('auth-book-panel').boundingBox();
    const signupFormBox = await page.getByTestId('auth-signup-panel').boundingBox();
    if (!wedgeSignupBox || !signupFormBox) {
      throw new Error('Missing signup geometry boxes');
    }
    expect(wedgeSignupBox.x).toBeLessThan(signupFormBox.x);
    expect(wedgeSignupBox.x).toBeLessThan(wedgeLoginBox.x - 150);

    // Click Login -> smoothly returns to original side
    await page.getByTestId('auth-switch-to-login').click();
    await expect(page.getByTestId('auth-split-card')).not.toHaveClass(/is-signup/);
    await page.waitForTimeout(750);
    const wedgeBackBox = await page.getByTestId('auth-book-panel').boundingBox();
    expect(wedgeBackBox?.x).toBeGreaterThan(loginFormBox.x);

    // Switch back to Sign Up -> Step 1 Details (no Password, no 1/2/3 dots) -> Step 2 Unified OTP -> Step 3 Username + Passwords + Default Mode
    await page.getByTestId('auth-switch-to-signup').click();
    await expect(page.locator('.auth-step-dot')).toHaveCount(0);
    await expect(page.getByTestId('auth-signup-password')).toHaveCount(0);

    await page.getByTestId('auth-signup-fullname').fill('Sharma Traders');
    await page.getByTestId('auth-signup-mobile').fill('9876543210');
    await page.getByTestId('auth-signup-email').fill('sharma@traders.in');
    await page.getByTestId('auth-send-otp-btn').click();

    await expect(page.getByTestId('auth-demo-otp-banner')).toBeVisible();
    await expect(page.getByTestId('auth-otp-input')).toBeVisible();
    const unifiedOtp =
      (await page.getByTestId('auth-demo-otp-banner').getAttribute('data-demo-otp')) ?? '';
    expect(unifiedOtp).toHaveLength(6);
    // Typing the 6-digit unified OTP verifies both Mobile & Email and opens Step 3 automatically
    await page.getByTestId('auth-otp-input').fill(unifiedOtp);

    await expect(page.getByTestId('auth-custom-username-input')).toBeVisible();
    await page.getByTestId('auth-custom-username-input').fill('sharma_co');
    await expect(page.getByTestId('auth-username-availability')).toContainText(/available/i);
    await page.getByTestId('auth-signup-password').fill('secret99');
    await page.getByTestId('auth-signup-confirm-password').fill('secret99');
    await page.getByTestId('auth-choose-company').click();
    await page.getByTestId('auth-signup-submit').click();

    // Chosen default mode (Company) opens directly and survives reload
    await expect(page.getByTestId('ctrl-dashboard-empty')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('ctrl-dashboard-empty')).toBeVisible();

    // Update Profile (name + photo) cleanly and verify persistence after reload
    await page.getByTestId('header-profile-btn').click();
    await expect(page.getByTestId('profile-modal')).toBeVisible();
    await page.getByTestId('profile-fullname-input').fill('Sharma Group');
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    await page.getByTestId('profile-avatar-input').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await page.getByTestId('profile-save-btn').click();
    await expect(page.getByTestId('profile-notice')).toBeVisible();
    await page.getByTestId('profile-close-btn').click();
    await expect(page.getByTestId('header-profile-btn')).toContainText('Sharma Group');
    await page.reload();
    await expect(page.getByTestId('header-profile-btn')).toContainText('Sharma Group');

    // Sign Out -> Login using custom username `sharma_co` -> Company Mode opens by default
    await page.getByTestId('header-signout-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await page.getByTestId('auth-login-username').fill('sharma_co');
    await page.getByTestId('auth-login-password').fill('secret99');
    await page.getByTestId('auth-login-submit').click();
    await expect(page.getByTestId('ctrl-dashboard-empty')).toBeVisible();

    // Mobile 360px: desktop showcase text is hidden, form lives on the 3D flipping book, zero overflow
    await page.getByTestId('header-signout-btn').click();
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await expect(page.getByTestId('auth-book-panel')).toBeHidden();

    const mobileTrack = page.getByTestId('auth-forms-track');
    const transformStyle = await mobileTrack.evaluate((el) => getComputedStyle(el).transformStyle);
    expect(transformStyle).toBe('preserve-3d');

    await page.getByTestId('auth-switch-to-signup').click();
    await page.waitForTimeout(800);
    const flippedMatrix = await mobileTrack.evaluate((el) => getComputedStyle(el).transform);
    expect(flippedMatrix).toContain('matrix3d');

    await page.getByTestId('auth-switch-to-login').click();
    await page.waitForTimeout(800);
    await expect(page.getByTestId('auth-split-card')).not.toHaveClass(/is-signup/);

    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
  });
});

test.describe('HisaabPro AI Saathi Assistant', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (!window.localStorage.getItem('hisaabpro.auth.session')) {
        window.localStorage.setItem(
          'hisaabpro.auth.session',
          JSON.stringify({
            userId: 'e2e-ai-user',
            username: 'ai_tester',
            fullName: 'AI Assistant Shop',
            signedInAt: '2026-12-31T00:00:00.000Z',
          })
        );
      }
      if (!window.localStorage.getItem('hisaabpro.appMode')) {
        window.localStorage.setItem('hisaabpro.appMode', 'company');
      }
    });
  });

  test('solves GST calculations, app navigation issues, and fits cleanly on desktop & 360px mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const fab = page.getByTestId('ai-assistant-fab');
    await expect(fab).toBeVisible();
    await fab.click();

    const panel = page.getByTestId('ai-assistant-panel');
    await expect(panel).toBeVisible();

    // 1. App problem quick chip (shown on initial screen) with clickable navigation button
    await page.getByTestId('ai-chip-trialBalance').click();
    const replies = page.getByTestId('ai-assistant-reply');
    await expect(replies.first()).toContainText(/Trial Balance/i);
    await replies
      .first()
      .getByRole('button', { name: /Open Trial Balance/i })
      .click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/\/reports\/trial-balance/);

    // 2. Live integer-paise GST calculation via composer input
    await fab.click();
    await expect(panel).toBeVisible();
    await page.getByTestId('ai-assistant-input').fill('18% GST on 10000');
    await page.getByTestId('ai-assistant-send').click();
    await expect(page.getByTestId('ai-assistant-reply').nth(1)).toContainText('11,800.00');
    await page.getByTestId('ai-assistant-close').click();
    await expect(panel).toBeHidden();

    // 3. Mobile 360px layout: zero horizontal overflow and no overlap with right mobile-fab
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(fab).toBeVisible();
    const fabBox = await fab.boundingBox();
    expect(fabBox).not.toBeNull();
    const mobileNewFab = page.locator('.mobile-fab');
    if (await mobileNewFab.isVisible()) {
      const rightFabBox = await mobileNewFab.boundingBox();
      expect(rightFabBox).not.toBeNull();
      if (fabBox && rightFabBox) {
        expect(fabBox.x + fabBox.width).toBeLessThan(rightFabBox.x);
      }
    }

    await fab.click();
    await expect(panel).toBeVisible();
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
  });
});
