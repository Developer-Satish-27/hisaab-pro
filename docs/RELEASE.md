# HisaabPro — Production Release Checklist

Release version publish karne se pehle neeche diye sabhi gates **in order** pass hone zaroori hain:

## 1. Version, Docs & Changelog

- [ ] Bump `version` in `package.json` (SemVer: `MAJOR.MINOR.PATCH`).
- [ ] Update `docs/PROGRESS.md` with release status and known limitations.
- [ ] Verify `src/license/purchaseConfig.ts` & `.env.example` have correct production UPI / support contact details (zero private keys!).
- [ ] Verify `Tax/Legal CA disclaimer` appears in app footer & `/help` screen.

## 2. Security & Secret Hygiene

- [ ] Run `npm audit --omit=dev` -> **0 high / 0 critical** vulnerabilities.
- [ ] Grep check across `src/`, `tools/`, `e2e/`, `docs/`, and `dist/` -> confirm **zero Ed25519 private keys** (`.privkey`, `.pem`, `HISAABPRO_LICENSE_PRIVATE_KEY` values, or `signAsync` in `dist/`).
- [ ] Confirm `Excel` exports escape leading `=`, `+`, `-`, `@`, `\t`, `\r` characters cleanly (`excelExport.test.ts`).

## 3. Code Quality, i18n & Bundle Budget

- [ ] `npm run format:check` -> 100% Prettier clean.
- [ ] `npm run i18n:check` -> 100% EN/HI key + placeholder parity (`0` missing keys, `0` stale English-only labels in Hindi).
- [ ] `npm run typecheck` -> `tsc -b --noEmit` exits `0`.
- [ ] `npm run lint` -> `eslint .` 0 errors, 0 warnings.
- [ ] `npm run build && npm run budget:check` -> production bundle + PWA manifest/SW generated within gzip/raw budgets (`exceljs` & `xlsx` stay lazy).

## 4. Automated Test & Performance Suite

- [ ] `npm run test` (or `npx vitest run --coverage --pool=threads`) -> 100% pass; `src/accounting/` and `src/core/` line/statement coverage **>= 90%**.
- [ ] `npm run test:e2e` -> All Chromium Playwright tests pass (including `setOffline(true)` reload, keyboard-only Payment flow, Hindi UI, and Free 100-ledger limit).
- [ ] `npm run seed:demo` -> Verify 50,000 vouchers build balanced Trial Balance `< 1s` (`tbMs`), P&L & BS balanced.

## 5. Manual Backup / Restore & Cross-Device Drill

- [ ] Run cross-device checklist in [`docs/QA_CHECKLIST.md`](./QA_CHECKLIST.md) (Android Chrome, iPhone Safari A2HS, Windows Chrome/Edge, macOS Safari/Chrome).
- [ ] Drill: Create/import sample data -> download `.hpbackup` -> wipe site data -> restore `.hpbackup` -> verify Trial Balance, P&L, Balance Sheet, GST Summary, and Stock values are identical.
- [ ] Verify Global `ErrorBoundary` fallback allows emergency JSON download cleanly.
