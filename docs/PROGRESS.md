# HisaabPro — Progress Log

## Phase 0: Project Scaffold, PWA Shell, i18n, Theme & Shortcuts

Status: **Completed**

## Phase 1: Core Utilities, Accounting Engine (28 Groups & Ledgers), Dexie Multi-DB & Company Wizard

Status: **Completed**

## Phase 2: Vouchers (Contra, Payment, Receipt, Journal), Numbering, Audit Log, Day Book & Ledger Report

Status: **Completed**

## Phase 3: Financial Reports (TB, P&L, Balance Sheet, Group Summary, Cash/Bank Book), Excel/Print & 50k Benchmark

Status: **Completed**

### Done

- **Pure Financial Reports Engine (`src/accounting/reports/`):**
  - `stockHook.ts`: `getClosingStock` hook (Phase 3 uses `Stock-in-Hand` ledgers; ready for Phase 6 inventory valuation override).
  - `trialBalance.ts`: Group-wise expandable Trial Balance with Opening, Period Debit, Period Credit, Closing, and balance check.
  - `profitAndLoss.ts`: Trading Account (`Sales - Purchase ± Stock`, Direct Expenses/Incomes → **Gross Profit**) + Indirect Income/Expenses → **Net Profit**.
  - `balanceSheet.ts`: Liabilities vs Assets (`Capital`, `Loans`, `Current Liabilities`, `Suspense`, `Branch/Divisions`, `Net Profit/Loss`, and `Difference in Opening Balances`).
  - `groupSummary.ts` & `cashBankBook.ts`: Group drill-down summary, Cash Book, and Bank Book registers.
- **UI, Export & Print:**
  - `ReportToolbar` with FY / This Month / Custom date range, dynamic **ExcelJS** export (`excelExport.ts` with company header, period, bilingual headers, and formula-injection escaping), and **Print/PDF** via `print.css` (A4 layout, Noto Sans + Devanagari Hindi shaping, page numbers).
  - Full drill-down chain (`Balance Sheet → Group Summary → Ledger Vouchers → Voucher Edit`) with `Esc` returning step-by-step.
  - Responsive two-column desktop / vertical mobile Balance Sheet & P&L.
- **50k Performance Benchmark (`npm run seed:demo`):**
  - 50,000 vouchers (100,000 entries) seeded in `5051 ms`, Dexie read in `701 ms`, `buildTrialBalance` in `71 ms` (total < 1s), `buildProfitAndLoss` in `28 ms`, `buildBalanceSheet` in `62 ms`.

### Next (Phase 4)

- Completed! See **Phase 4** below.

## Phase 4: Sales/Purchase/Notes (Accounting Invoice Mode), Bill-wise Outstanding, Ageing, Party Statement, BRS & Invoice Print

Status: **Completed**

### Done

- **Sales, Purchase, Credit Note & Debit Note (`src/accounting/vouchers.ts`):**
  - Enabled `SALES` (F8), `PURCHASE` (F9), `CREDIT_NOTE` (Ctrl+F8), and `DEBIT_NOTE` (Ctrl+F9) via shared `validateInvoiceVoucherRules` in `VOUCHER_TYPE_CONFIGS`.
- **Bill-wise Settlement & Ageing Engine (`src/accounting/bills.ts`):**
  - `New Ref` / `Agst Ref` / `Advance` / `On Account` tracking in `billRefs` inside Dexie transactions (`createVoucher` & `updateVoucher`), with automatic `dueDateIso = billDate + creditPeriodDays`.
  - `buildReceivablesPayablesReport`: party-wise, bill-wise, overdue list, and customizable ageing buckets (default `0-30`, `31-60`, `61-90`, `90+` editable per company in Settings) guaranteeing exact reconciliation with `Sundry Debtors` / `Sundry Creditors` ledger totals.
- **Bank Reconciliation (`src/accounting/brs.ts`, Dexie `version(3)` migration):**
  - Added `bankDateIso` on `voucherEntries` (schema v3), inline Bank Date field on bank voucher rows, `BankReconciliationPage` (`Book Balance` vs `Bank Balance` & unreconciled difference check), batch save (`updateBankReconciliationDates`), and `suggestBankMatches` auto-match engine (ready for Phase 5 Excel bank statement import).
- **Party Statement & Invoice Print (`PartyStatementPage.tsx`, `InvoicePrintPage.tsx`, `amountToIndianWords`):**
  - Party ledger statement with pending bills, `@media print` CSS, and `Web Share API` (with offline clipboard copy fallback).
  - Printable A4 invoice template for Sales / Purchase / Credit Note / Debit Note with bilingual Hindi/English Indian lakh/crore amount in words.

### Next (Phase 5)

- Completed! See **Phase 5** below.

## Phase 5: Excel/CSV Import Wizard (Templates, Web Worker, Column Mapping, Atomic Commit, Undo) & Exports

Status: **Completed**

### Done

- **Formats & Web Worker Parser (`src/features/import-export/spreadsheetParser.ts`, `importWorker.ts`):**
  - Supports `.xlsx`, `.xls`, and `.csv` via lazy-loaded SheetJS `0.20.3`; rejects `.xlsm`, `.xlsb`, and workbooks containing `vbaraw` macro payloads.
  - Offloads large file parsing (tested up to 50k rows) to a Vite module Web Worker with incremental progress bar updates.
- **Validation, Templates & Error Reporting (`src/accounting/importEngine.ts`, `excelExport.ts`):**
  - Downloadable `.xlsx` templates for Ledgers, Parties, Vouchers (flat multi-row grouping by Voucher No + Date + Type), and Bank Statement.
  - Bilingual English + Hindi header aliases and group/voucher-type auto-detection.
  - Parses Excel serial numbers (`1900` leap bug safe), `dd-mm-yyyy`, ISO dates, comma/`₹`/negative amounts, double-entry `ΣDr = ΣCr`, case-insensitive duplicate ledger checks, and 100-ledger free quota enforcement.
  - Generates downloadable `.xlsx` Error Reports and formula-safe Ledgers / Vouchers Register `.xlsx` exports.
- **Atomic Commit & Undo (`src/data/repositories/importRepository.ts`, Dexie `version(4)`):**
  - Supports strict all-or-nothing or skip-errors commit in a single Dexie transaction tagging every record with `importBatchId`.
  - "Undo Last Import" reverts batches safely and warns explicitly if subsequent vouchers reference ledgers from that batch.

### Next (Phase 6)

- Completed! See **Phase 6** below.

## Phase 6: Inventory Masters, Item-Invoice Mode, FIFO/Weighted Average Valuation & Closing Stock P&L Automation

Status: **Completed**

### Done

- **Inventory Schema & Masters (`src/data/db/companyDb.ts` v5, `inventoryRepository.ts`, `InventoryMastersPanel.tsx`):**
  - Added Dexie `version(5)` tables (`units`, `stockGroups`, `godowns`, `stockItems`, `stockLines`) plus backfill of `Main Location` godown (`god_main`) and `Stock Journal` (`STOCK_JOURNAL`, prefix `SJ/`, shortcut `Alt+F7`).
  - Simple & compound Units (e.g. `1 Box = 12 Pcs` with cycle protection and 3-decimal integer milli-unit precision `QTY_SCALE = 1000`), nested Stock Groups, Godowns (`enableGodowns` toggle), and Stock Items (opening qty/rate/value, HSN, GST rate bps, reorder level, optional per-item valuation override).
- **Pure Valuation Engine & P&L/Balance Sheet Hook (`src/accounting/stock/`):**
  - Pure integer milli-unit & BigInt half-up valuation supporting **Weighted Average** (default) and **FIFO** lot depletion across chronological vouchers.
  - Supports Credit Note sales returns at cost, Debit Note purchase returns, value-preserving Stock Journal godown transfers, non-blocking negative-stock warnings (`WARN_NEGATIVE_STOCK`), and Low-Stock alerts.
  - Integrated `computeInventoryStockOverrides` with `getClosingStock` in `ProfitLossPage` and `BalanceSheetPage` (`openingDifference` invariant ensures `Liabilities === Assets` automatically).
- **Item Invoice Mode, Stock Journal & Reports (`VoucherEntryForm.tsx`, `InvoicePrintPage.tsx`, `StockSummaryPage.tsx`, `StockItemLedgerPage.tsx`, `GodownStockPage.tsx`):**
  - Added Item Invoice toggle on Sales/Purchase/Credit Note/Debit Note auto-posting Party & Sales/Purchase double entries alongside bill-wise references, plus itemized A4 Invoice Print rows and Stock Journal godown transfer UI.
- **Stock Items Excel Import (`importEngine.ts`, `importRepository.ts`, `ImportExportPage.tsx`):**
  - Added downloadable `stock_items` template, bilingual EN/HI aliases, validation, atomic commit, and dependent-voucher-safe Undo.

### Next (Phase 7)

- Completed! See **Phase 7** below.

## Phase 7: GST Compliance, Auto-Tax, Effective-Dated Rates, HSN/SAC & Basic TDS

Status: **Completed**

### Done

- **GST & TDS Master Data & Schema (`src/data/db/companyDb.ts` v6, `defaultTaxMasters.ts`, `taxRepository.ts`, `TaxMastersPanel.tsx`):**
  - Added Dexie `version(6)` tables (`hsnSac`, `gstRates`, `voucherGstLines`, `tdsNatures`, `tdsEntries`) plus backfill of editable CBIC GST 2.0 rate slabs (`0%`, `3%`, `5%`, `18%`, `40%`), common HSN/SAC codes, and Income Tax TDS sections (`194C`, `194J`, `194H`, `194I`, Sec 206AA 20% no-PAN) verified as of `2026-12-12`.
  - Consent-driven creation of Output/Input `CGST`, `SGST`, `IGST`, `Cess`, `TDS Payable` (under `Duties & Taxes`) and `Round-Off` (under `Indirect Expenses`) from Company Wizard, Settings, Tax Masters, or Voucher entry prompt.
- **Company/Party GST Profile & Validation (`src/core/validation.ts`, `CompanyWizardModal.tsx`, `LedgerFormModal.tsx`, `SettingsPage.tsx`):**
  - Enforces official GSTN Mod-36 GSTIN checksum validation, registration types (`Regular`, `Composition`, `Unregistered`, party `+ Consumer`), Place of Supply state selection, configurable `invoice` vs `line` rounding policy, and default Tax Invoice Bank ledger.
- **Pure GST & TDS Engines (`src/accounting/gst/`, `src/accounting/tds/`):**
  - Intra-state (`CGST + SGST`) vs Inter-state (`IGST`) computation based on Company state vs Place of Supply, priority resolution (`Stock Item -> Ledger -> HSN/SAC -> Company Default`) resolved on `voucher.dateIso` via `effectiveFromIso`, Reverse Charge (`isReverseCharge`), Composition zero outward tax, and optional ₹1 `Round-Off`.
  - Payment/Journal TDS computation (`computeTdsDeduction`) with `Ind/HUF` vs `Others` rates, single & annual FY threshold checks, Sec 206AA 20% missing/invalid PAN override, and CA disclaimer.
- **Voucher Integration, GST Tax Invoice Print & Reports (`VoucherEntryForm.tsx`, `InvoicePrintPage.tsx`, `GstSummaryPage.tsx`, `Gstr1SummaryPage.tsx`, `Gstr3bSummaryPage.tsx`, `TdsReportsPage.tsx`, `excelExport.ts`):**
  - Auto-GST & Auto-TDS calculation + ledger line generation in Voucher Entry, GST Tax Invoice print layout (supplier/recipient GSTIN, Place of Supply, RCM, Composition banner, HSN breakup, tax columns, Bank details, EN/HI Indian words), GST Summary reconciled with `Duties & Taxes` ledgers, GSTR-1 (B2B/B2C/CDNR/HSN + GSTIN warnings), GSTR-3B (3.1a/3.1c/3.1d/4A/6.1), TDS Section & Party reports, and Excel + formula-safe CSV exports.

### Next (Phase 8)

- Completed! See **Phase 8** below.

## Phase 8: App Lock, Encrypted `.hpbackup`, Google Drive AppData, Storage Safeguards & Year-End Close

Status: **Completed**

### Done

- **App Lock (`src/security/appLock.ts`, `AppLockContext.tsx`, `AppLockOverlay.tsx`, `AppLockSettingsCard.tsx`):**
  - 4–6 digit PIN or Password hashed with WebCrypto PBKDF2-SHA256 (`600,000` iterations + random 16B salt + constant-time verification), persisted exponential failed-attempt throttling (`15s -> 30s -> 60s -> 5m`), inactivity + tab-visibility auto-lock timer, optional WebAuthn biometrics enrollment/unlock, and explicit Forgot-PIN wipe + restore path.
- **AES-GCM-256 Encrypted Backups & Atomic Restore (`src/security/backupCrypto.ts`, `backupRepository.ts`, `BackupRestorePage.tsx`):**
  - Self-describing `.hpbackup` format (`HISAABPRO_BACKUP` v1, AES-256-GCM + PBKDF2-SHA256 `600,000` iterations + random salt & IV + AAD + SHA-256 inner checksum).
  - Validates format/version/tag/checksum, migrates historical schema v1–v7 JSON or `.hpbackup` backups cleanly, previews counts before overwrite, automatically saves an emergency pre-restore snapshot into `hisaabpro_registry.preRestoreSnapshots` (Dexie v2), and supports Web Share + Desktop File System Access auto-save folder.
- **Google Drive Backup (`src/security/googleDrive.ts`, `docs/GOOGLE_DRIVE_SETUP.md`, `.env.example`):**
  - Lazy-loaded GIS Token Client using minimum `https://www.googleapis.com/auth/drive.appdata` scope, RAM-only access token, encrypted `.hpbackup` upload/list/restore/delete in `appDataFolder` with last-`N` (default 10) pruning, auto-backup toggle, and zero offline blocking.
- **Storage Safeguards & Financial Year-End (`src/security/storageSafety.ts`, `StorageSafetyBanners.tsx`, `src/accounting/yearEnd.ts`, `yearEndRepository.ts`, `YearEndSection.tsx`):**
  - Persistent storage request (`navigator.storage.persist()`), usage/quota meter, iOS Safari "Add to Home Screen" advisory banner, and 7-day backup reminder banner.
  - Dexie `version(7)` FY carry-forward closing (`closeFinancialYear`): transfers Balance Sheet closings, closes P&L nominal ledgers into `Profit & Loss A/c` (or chosen Capital account), carries Closing Inventory into `Stock-in-Hand` + FY2 stock item openings, resets per-FY voucher sequences, auto-locks the closed FY, and scopes historical vs active FY reports cleanly.

### Next (Phase 9)

- Completed! See **Phase 9** below.

## Phase 9: Offline Ed25519 Lifetime License Keys, Real Entitlements & Upgrade Flow

Status: **Completed**

### Done

- **Ed25519 Signed License Codec & Offline Verifier (`src/license/codec.ts`, `verify.ts`, `publicKey.ts`):**
  - Verifies `{ v: 1, licenseId, plan: 'lifetime', issuedTo, issuedAt, deviceId? }` using `@noble/ed25519` v3 + canonical grouped RFC-4648 Base32 (`HP1-XXXXX-...`) + 4-byte SHA-256 checksum. Only the 32-byte public key lives in `src/`; zero private keys exist anywhere in the repo or build bundle.
- **Dev-Only CLI Key Generator (`tools/generate-license.ts`, `npm run license:generate`):**
  - Issues signed Base32 keys from `HISAABPRO_LICENSE_PRIVATE_KEY` or `--key-file` (`.privkey`/`.pem` ignored in `.gitignore`), plus `--generate-keypair` helper. Not imported by `src/`.
- **Real Entitlements & Quota Wiring (`src/license/limits.ts`, `licenseService.ts`, `useEntitlement.ts`, `ledgerRepository.ts`, `importRepository.ts`):**
  - Replaces the Phase 1 stub with verified persistent activation in `hisaabpro_registry.settings` (`activeLicenseKey`) and reactive `isPremium()` / `canCreateLedger()` checks across ledger creation, starter templates, and Excel/CSV ledger/party import.
  - Existing data never locks when hitting 100 ledgers on Free; activating a valid key immediately unlocks unlimited ledgers and persists across reloads.
- **Upgrade Screen & Config-Driven Purchase Info (`src/license/purchaseConfig.ts`, `UpgradePage.tsx`, `Header.tsx`, `LedgersPanel.tsx`, `LedgerFormModal.tsx`, `SettingsPage.tsx`):**
  - Usage meter (`used / 100` vs `Unlimited`), membership benefits, UPI/WhatsApp/Website purchase options from `purchaseConfig.ts`, offline license activation + deactivation, and deep links from quota walls (`/upgrade`).

### Next (Phase 10)

- Completed! See **Phase 10** below.

## Phase 10: Hindi Audit, Accessibility, Performance Split, Data Safety, Onboarding & Release Polish

Status: **Completed**

### Done

- **Hindi & Copyright Audit (`src/i18n/en.json`, `src/i18n/hi.json`, `InvoicePrintPage.tsx`, `print.css`):**
  - Replaced stale prototype/phase wording and removed third-party product references from user-facing strings.
  - Polished Devanagari accounting labels with simple Hindi + English bracket clarification (e.g. `तलपट / ट्रायल बैलेंस (Trial Balance)`, `रोकड़ बही / कैश बुक (Cash Book)`, `देनदार (Sundry Debtors)`, `पक्ष (Dr / Cr)`, `CGST (केंद्रीय कर)`), localized remaining invoice tax rows, and added `letter-spacing: normal` + `font-variant-ligatures: normal` in `@media print`.
- **Accessibility & Touch Targets (`LedgerSelect.tsx`, `global.css`):**
  - Added full ARIA combobox semantics (`role="combobox"`, `aria-autocomplete="list"`, `aria-controls`, `aria-activedescendant`) and `44px` (`--tap-target-min`) minimum heights on `.tree-toggle-btn`, `.reserved-lock`, `.link-btn`, and `.btn-link`.
- **Bundle Splitting, Indexes & Benchmark (`App.tsx`, `vite.config.ts`, `companyDb.ts`, `tools/check-bundle-budget.mjs`):**
  - Converted 26 route pages to `React.lazy` + `Suspense` with vendor manualChunks, cutting initial app JS from `1,180 kB` to `~463 kB` raw (`~215 kB` total gzipped boot JS) while keeping `exceljs` and `xlsx` lazy-loaded.
  - Added Dexie `version(8)` compound indexes (`[financialYearId+dateIso]`, `[ledgerId+bankDateIso]`, `[ledgerId+type]`); 50k benchmark (`npm run seed:demo`): `tbMs = 108 ms`, `plMs = 36 ms`, `bsMs = 105 ms`, balanced.
- **Crash-Safe ErrorBoundary & Migration Tests (`ErrorBoundary.tsx`, `migrations.test.ts`):**
  - Wrapped global and route trees in `ErrorBoundary` offering direct emergency multi-company JSON IndexedDB backup even on UI crashes.
  - Verified full Dexie schema upgrades (`CompanyDatabase v1 -> v8` and `RegistryDatabase v1 -> v2`) with zero data loss.
- **Onboarding, Sample Demo Company & Help/Docs (`GatewayPage.tsx`, `CompaniesPage.tsx`, `sampleCompanySeeder.ts`, `HelpPage.tsx`):**
  - Added non-blocking dismissible First-Run Onboarding guide, 1-click **"Try Demo Company (Sample Data)"** (`Bharat Hardware & Electricals (Demo)`), `/help` page with Privacy/Terms & CA disclaimer, plus `docs/QA_CHECKLIST.md`, `docs/USER_GUIDE.md`, `docs/HOSTING_AND_LEGAL.md`, `docs/DISTRIBUTION.md`, and `docs/RELEASE.md`.

### Ideas / Deferred Backlog

- Opt-in IndexedDB non-indexed payload encryption (keeping B-tree index keys plaintext per `DECISIONS.md`).
- Official GSTN portal GSTR-1 / GSTR-3B JSON utility export once target portal schema version is pinned.
- User-facing shortcut remapping UI inside Settings.
- Optional keyboard focus-trap utility inside modals.
- Native mobile/desktop packaging via Capacitor / Tauri when wrapper distribution begins (see `docs/DISTRIBUTION.md`).

---

## Simple Mode Upgrade — Phase 0: Audit, Branch `simple-mode` & Feature Flag

Status: **Completed**

### Audit Summary

- **Framework & PWA:** React `19.0.0` + Vite `6.2.0` + strict TypeScript (`5.7.3`) + Tailwind CSS v4 + `vite-plugin-pwa` (Workbox `generateSW`, precaching local `woff2`, `js`, `css`, `html`, `png`, `svg` with base path `/hisaab-pro/` for GitHub Pages).
- **Storage Layer:** `localStorage` (`src/data/preferences.ts`) holds language, theme, font size, and shortcut overrides; Dexie IndexedDB (`hisaabpro_registry` v2 + isolated `company_<uuid>` v8 databases with 22 tables) holds all companies, groups, ledgers, vouchers, stock, GST/TDS, and backups behind `src/data/repositories/`.
- **Engines & Entitlements:** Pure TS engines under `src/accounting/` (`vouchers.ts`, `balances.ts`, `bills.ts`, `brs.ts`, `stock/`, `gst/`, `tds/`, `reports/`) enforce integer-paise double-entry (`ΣDr = ΣCr`); `FREE_LEDGER_LIMIT = 100` (`src/license/limits.ts`) counts only non-system ledgers.
- **i18n & Export/PDF:** `i18next` + `react-i18next` (`en.json` + `hi.json`, `1047` keys); Excel via lazy `exceljs` + `xlsx`; PDF printing currently uses `print.css` + `@fontsource/noto-sans-devanagari` (no `pdfjs-dist` or `pdf-lib` yet).
- **Safety:** Created branch `simple-mode`, added `isSimpleModeEnabled()` flag (`src/core/featureFlags.ts`), and planned isolated `profileMode: 'simple'` Dexie workspace so existing Company Mode data/routes remain untouched.

---

## Simple Mode Upgrade — Phase 1: Mode Chooser & Isolated Workspace

Status: **Completed**

### Done

- Added persistent mode preference (`getStoredAppMode`, `setStoredAppMode`, `hasExplicitStoredLanguage`) in `src/data/preferences.ts` and `profileMode?: 'company' | 'simple'` on `CompanyRecord`.
- Added `getOrCreateSimpleWorkspace()` in `src/data/repositories/companyRepository.ts` and excluded `simple` workspaces from Company Mode `listCompanies()` / `getActiveCompany()` / `deleteCompany()`.
- Created `AppModeProvider` (`src/features/mode/AppModeContext.tsx`), responsive mobile-first `ModeChooserScreen.tsx` (with top HI/EN switcher, existing-company safety notice & Company pre-selection), `"Change Mode / मोड बदलें"` section in `SettingsPage.tsx`, and initial `SimpleModeShell.tsx` entry.

## Simple Mode — Phases 2–5 (Aasaan Mode, Bank Statements, Manual & Video Pipeline) — Completed

- **Phase 2 & 3 (Aasaan Mode & Plain Hindi UI):** Added `simpleWorkspaceRepository.ts` managing auto-created Cash/Bank/Sales/Purchase/Expense accounts, `Pcs` unit, inline Customer/Supplier quick-add, Stock Goods vs Service items (with low-stock alerts), 4-step guided tour, 1-tap Demo Data toggle, and jargon-free `SimpleModeShell.tsx` / `SimpleTradeForm.tsx` / `SimpleMoneyForm.tsx` / `SimpleCashBookView.tsx` / `SimpleItemsView.tsx` defaulting to plain Devanagari Hindi (`en.json`/`hi.json` 1:1).
- **Phase 4 (Bank Statement Upload & Export):** Added pure Indian bank statement parser (`src/accounting/bankStatementParser.ts`) handling Excel/CSV/PDF (`pdfjs-dist` with local `?url` worker, password prompt, scanned-PDF detection), duplicate checks, opening/closing balance verification, bulk category assignment, and Excel/Devanagari-safe PDF Bank Book exports (`pdf-lib` + canvas HarfBuzz shaping via bundled `@fontsource/noto-sans-devanagari`).
- **Phase 5 (User Manual & Hindi Video Pipeline):** Added lazy `SimpleManualPage.tsx` (`"कैसे उपयोग करें"`) with 6 illustrated step-by-step guides, downloadable Devanagari PDF manual, video chapter buttons, and offline fallback (`workbox.globIgnores` excludes video media); created `/tools/video/` storyboard (`script.hi.json`), aligned `subtitles.hi.vtt`, Playwright `record-demo.mjs` capturing `public/manual/step-*.png`, poster PNG, & walkthrough `.webm`, plus `build-video.mjs`.
