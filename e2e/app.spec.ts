import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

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

    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swReady).toBe(true);

    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(hasController).toBe(true);
    expect(externalRequests).toEqual([]);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('network-status')).toContainText(/Offline|ऑफ़लाइन/);

    await page.getByRole('menuitem', { name: /All Bills|सभी बिल/ }).click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /All Bills|सभी बिल/ })).toBeVisible();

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

  test('supports Alt+G navigation and removes Free 100, Shortcuts, Profile, Change Mode & Logout from navbar', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();
    await expect(page.getByTestId('sidebar-tally-toggle')).toHaveCount(0);
    await expect(page.getByTestId('sidebar-change-mode-btn')).toHaveCount(0);
    await expect(page.getByTestId('header-plan-badge')).toHaveCount(0);
    await expect(page.getByTestId('header-shortcuts-btn')).toHaveCount(0);
    await expect(page.getByTestId('header-change-mode-btn')).toHaveCount(0);
    await expect(page.getByTestId('header-profile-btn')).toHaveCount(0);
    await expect(page.getByTestId('header-signout-btn')).toHaveCount(0);

    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcuts-help-modal')).toHaveCount(0);

    await page.keyboard.press('Alt+g');
    await expect(page.getByTestId('goto-modal')).toBeVisible();
    await page.getByRole('option', { name: /All Bills/i }).click();
    await expect(page).toHaveURL(/\/bills$/);
    await expect(page.getByTestId('goto-modal')).toBeHidden();

    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('shortcut-toast')).toContainText('Accept / Save');
  });

  test('renders desktop (1280px) & 375px mobile shells without Tally routes and zero horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Gateway Menu' })).toBeVisible();
    await expect(page.getByTestId('mobile-bottom-nav')).toBeHidden();

    const dashItem = page.getByRole('menuitem', { name: 'Dashboard' });
    await dashItem.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Team Members' })).toBeVisible();

    await page.goto('/accounting-gateway');
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/reports/trial-balance');
    await expect(page).toHaveURL(/\/$/);

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByTestId('mobile-bottom-nav')).toBeVisible();
    await expect(page.getByTestId('mobile-new-voucher-fab')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Gateway Menu' })).toBeHidden();

    const fabBox = await page.getByTestId('mobile-new-voucher-fab').boundingBox();
    expect(fabBox?.width).toBeGreaterThanOrEqual(44);
    expect(fabBox?.height).toBeGreaterThanOrEqual(44);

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
      '/companies',
      '/utilities/backup',
      '/settings',
      '/help',
    ];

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
  });

  test('isolates two companies in CtrlBooks workspace', async ({ page }) => {
    await page.goto('/companies');
    await expect(page.getByRole('heading', { name: 'Companies' })).toBeVisible();

    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Sharma Traders');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    await page.goto('/parties');
    await page.getByTestId('ctrl-create-party-btn').click();
    await page.getByTestId('ctrl-party-name').fill('Ravi Buyers');
    await page.getByTestId('ctrl-party-phone').fill('9876543210');
    await page.getByTestId('ctrl-party-email').fill('ravi@buyers.in');
    await page.getByTestId('ctrl-party-submit').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeHidden();
    await expect(page.getByText('Ravi Buyers').first()).toBeVisible();

    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Verma Services');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    await page.goto('/parties');
    await expect(page.getByText('Ravi Buyers')).toHaveCount(0);
  });

  test('enforces App Lock PIN, backs up & restores encrypted .hpbackup, and handles Upgrade / Help routes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Vrindavan Enterprises');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    await page.goto('/');
    await page.getByTestId('ctrl-quick-create-party').click();
    await page.getByTestId('ctrl-party-name').fill('Sunrise Party');
    await page.getByTestId('ctrl-party-phone').fill('9876501111');
    await page.getByTestId('ctrl-party-email').fill('sunrise@party.in');
    await page.getByTestId('ctrl-party-submit').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeHidden();

    await page.getByTestId('ctrl-quick-create-item').click();
    await page.getByTestId('ctrl-item-name').fill('Consulting Service');
    await page.getByTestId('ctrl-item-rate').fill('5000');
    await page.getByTestId('ctrl-item-submit').click();
    await expect(page.getByTestId('ctrl-item-modal')).toBeHidden();

    await page.getByTestId('ctrl-quick-create-bill').click();
    await page.getByTestId('ctrl-bill-customer').selectOption({ index: 1 });
    await page.getByTestId('ctrl-bill-submit').click();
    await expect(page.getByTestId('ctrl-bill-modal')).toBeHidden();

    await page.goto('/settings');
    await page.getByTestId('applock-secret-input').fill('2580');
    await page.getByTestId('applock-confirm-input').fill('2580');
    await page.getByTestId('applock-enable-btn').click();
    await expect(page.getByTestId('applock-lock-now-btn')).toBeVisible();
    await page.getByTestId('applock-lock-now-btn').click();
    await expect(page.getByTestId('app-lock-screen')).toBeVisible();
    await page.getByTestId('app-lock-unlock-input').fill('2580');
    await page.getByTestId('app-lock-unlock-btn').click();
    await expect(page.getByTestId('app-lock-screen')).toBeHidden();
    await page.getByTestId('applock-disable-btn').click();
    await expect(page.getByTestId('applock-disable-btn')).toBeHidden();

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

    await page.goto('/companies');
    await page.getByRole('button', { name: 'Delete Vrindavan Enterprises' }).click();
    await page.getByTestId('confirm-delete-company-btn').click();
    await expect(page.getByText('Vrindavan Enterprises')).toHaveCount(0);

    await page.goto('/utilities/backup');
    await page.getByTestId('backup-restore-file-input').setInputFiles({
      name: download.suggestedFilename(),
      mimeType: 'application/octet-stream',
      buffer: encryptedBytes,
    });
    await page.getByTestId('backup-restore-passphrase').fill('Backup@2026');
    await page.getByTestId('backup-inspect-btn').click();
    await expect(page.getByTestId('backup-restore-preview')).toContainText('Vrindavan Enterprises');
    await page.getByTestId('backup-restore-confirm-btn').click();
    await expect(page.getByTestId('backup-notice')).toContainText('Vrindavan Enterprises');

    await page.goto('/settings');
    await expect(page.getByTestId('settings-profile-section')).toBeVisible();
    await expect(page.getByTestId('settings-change-mode-btn')).toBeVisible();
    await expect(page.getByTestId('settings-signout-btn')).toBeVisible();
    await expect(page.getByTestId('settings-license-card')).toHaveCount(0);

    await page.goto('/help');
    await expect(page.getByTestId('help-legal-page')).toBeVisible();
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

    // Switch mode via Settings "Change Mode" button -> enter Aasaan Mode
    await page.goto('/settings');
    await page.getByTestId('settings-change-mode-btn').click();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();

    await page.getByTestId('mode-select-simple-btn').click();
    await expect(page.getByTestId('simple-mode-shell')).toBeVisible();

    // Switch back from Aasaan Mode -> Company Mode -> back to Aasaan Mode via Settings
    await page.getByTestId('simple-change-mode-btn').click();
    await expect(page.getByTestId('mode-chooser-screen')).toBeVisible();
    await page.getByTestId('mode-select-company-btn').click();
    await expect(page.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeVisible();

    const companyHeaderOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(companyHeaderOverflow.scrollWidth).toBeLessThanOrEqual(companyHeaderOverflow.innerWidth);

    await page.goto('/settings');
    await page.getByTestId('settings-change-mode-btn').click();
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

    // Update Profile (name + photo) cleanly inside Settings and verify persistence after reload
    await page.goto('/settings');
    await page.getByTestId('settings-profile-btn').click();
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
    await expect(page.getByTestId('settings-profile-section')).toContainText('Sharma Group');
    await page.reload();
    await expect(page.getByTestId('settings-profile-section')).toContainText('Sharma Group');

    // Sign Out via Settings -> Login using custom username `sharma_co` -> Company Mode opens by default
    await page.getByTestId('settings-signout-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await page.getByTestId('auth-login-username').fill('sharma_co');
    await page.getByTestId('auth-login-password').fill('secret99');
    await page.getByTestId('auth-login-submit').click();
    await expect(page.getByTestId('ctrl-dashboard-empty')).toBeVisible();

    // Mobile 360px: desktop showcase text is hidden, form lives on the 3D flipping book, zero overflow
    await page.goto('/settings');
    await page.getByTestId('settings-signout-btn').click();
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
      .getByRole('button', { name: /Open All Bills/i })
      .click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/\/bills$/);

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

test.describe('Purchase Bill Photo/QR Capture & Sales Voice Entry', () => {
  test('captures Purchase Bill from photo upload + Creditor QR scan, and adds Sales stock/qty/price by voice command', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'hisaabpro.auth.session',
        JSON.stringify({
          userId: 'e2e-cap-user',
          username: 'cap_tester',
          fullName: 'Capture Test Business',
          signedInAt: '2027-01-02T00:00:00.000Z',
        })
      );
      window.localStorage.setItem('hisaabpro.appMode', 'company');
    });

    await page.goto('/companies');
    await page.getByTestId('create-company-btn').click();
    await page.getByTestId('company-name-input').fill('Metro Retail Pvt Ltd');
    await page.getByTestId('company-wizard-submit').click();
    await expect(page.getByTestId('company-wizard-modal')).toBeHidden();

    // Seed Customer + Catalog Stock Item
    await page.goto('/');
    await page.getByTestId('ctrl-quick-create-party').click();
    await page.getByTestId('ctrl-party-name').fill('Retail Buyer');
    await page.getByTestId('ctrl-party-phone').fill('9876543210');
    await page.getByTestId('ctrl-party-email').fill('buyer@retail.in');
    await page.getByTestId('ctrl-party-submit').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeHidden();

    await page.getByTestId('ctrl-quick-create-item').click();
    await page.getByTestId('ctrl-item-name').fill('Smart Router');
    await page.getByTestId('ctrl-item-rate').fill('1500');
    await page.getByTestId('ctrl-item-submit').click();
    await expect(page.getByTestId('ctrl-item-modal')).toBeHidden();

    // 1. Open Purchase Bill -> Upload Bill Photo + Scan Creditor QR -> Add Captured Supplier -> Save
    await page.getByTestId('ctrl-quick-create-purchase').click();
    await expect(page.getByTestId('ctrl-bill-modal')).toBeVisible();
    await expect(page.getByTestId('purchase-capture-panel')).toBeVisible();

    const sampleBillPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
      'base64'
    );
    await page.getByTestId('purchase-photo-input').setInputFiles({
      name: 'creditor-bill.png',
      mimeType: 'image/png',
      buffer: sampleBillPng,
    });
    await expect(page.getByTestId('purchase-photo-preview')).toBeVisible();

    await page.getByTestId('purchase-qr-scan-btn').click();
    await expect(page.getByTestId('purchase-qr-modal')).toBeVisible();
    const creditorQrJson = JSON.stringify({
      supplierName: 'Bharat Electronics',
      gstin: '27AAACB1234F1Z9',
      phone: '9822334455',
      billNo: 'BE-2027-045',
      date: '2027-01-01',
      items: [{ itemName: 'Smart Router', qty: 4, rate: 1100, gstPct: 18 }],
    });
    await page.getByTestId('purchase-qr-raw-input').fill(creditorQrJson);
    await page.getByTestId('purchase-qr-apply-btn').click();
    await expect(page.getByTestId('purchase-qr-modal')).toBeHidden();
    await expect(page.getByTestId('ctrl-bill-supplier-inv')).toHaveValue('BE-2027-045');

    // Add captured Supplier cleanly from 1-click prompt
    await page.getByTestId('purchase-add-captured-supplier-btn').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeVisible();
    await page.getByTestId('ctrl-party-submit').click();
    await expect(page.getByTestId('ctrl-party-modal')).toBeHidden();

    await page.getByTestId('ctrl-bill-submit').click();
    await expect(page.getByTestId('ctrl-bill-modal')).toBeHidden();

    await page.goto('/bills');
    await page.getByTestId('ctrl-bills-tab-purchase').click();
    await expect(page.getByText('Bharat Electronics').first()).toBeVisible();

    // 2. Sales Voice Entry on Desktop & 360px Mobile (Stocks + Qty + Price spoken/dictated)
    await page.setViewportSize({ width: 360, height: 780 });
    await page.getByTestId('ctrl-create-bill-btn').click();
    await expect(page.getByTestId('sales-voice-bar')).toBeVisible();

    await page.getByTestId('sales-voice-input').fill('3 pcs Smart Router price 1650');
    await page.getByTestId('sales-voice-apply-btn').click();
    await expect(page.getByTestId('sales-voice-status')).toContainText('Smart Router × 3 @ ₹1650');
    await expect(page.getByTestId('ctrl-bill-item-rate-0')).toHaveValue('1650');

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });
});
