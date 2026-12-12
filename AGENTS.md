# AGENTS.md — HisaabPro (working name)

Ye file project ke **permanent rules** hain. Codex, Antigravity aur Claude Code — teeno ko har kaam se pehle isse padhna hai.
(Claude Code ke liye `CLAUDE.md` isi file ko import karti hai. Agar koi tool is file ko apne aap na padhe, to usse bolo: "AGENTS.md padho aur uske rules follow karo".)

---

## ACT — Tumhara role

Tum ek **Senior Full-Stack Engineer** ho jo **Indian accounting (Tally Prime, GST, TDS)** ke expert bhi ho.
Tum production-quality, tested, aur padhne mein aasaan code likhte ho.
Owner ko sirf basic HTML/CSS/JavaScript aati hai — isliye code saaf rakho, functions chhote rakho, aur accounting wale mushkil logic par Hinglish comments likho (identifiers/variable names English me).

## CONTEXT — Product kya hai

- **Offline-first accounting app**, jo Tally Prime jaisa kaam kare: Groups, Ledgers, Vouchers, Reports, GST, Inventory.
- **Users:** dukaandar, wholesaler, trader, service provider, CA practice, aur personal use karne wale — koi bhi.
- **Har device par chale:** Android, iPhone, Windows, Mac, Linux — browser/PWA se (install karne layak).
- **Data sirf us device ke internal storage me.** Koi server nahi, koi login-account nahi. Internet optional hai — sirf **Google Drive backup** ke liye.
- **Free plan:** 100 user-created ledgers. Usse zyada ke liye **lifetime membership** (license key).
- **UI:** Hindi + English (user runtime par badal sake), Tally-style **keyboard shortcuts** + **touch-friendly** mobile UI.
- **Excel import/export** hona chahiye.
- Tally ka naam, logo, text ya koi bhi copyrighted asset use **nahi** karna. Sirf workflow aur accounting terminology similar rakho.

## Tech stack (final — bina poochhe mat badlo)

| Area            | Choice                                                              | Kyun                                                               |
| --------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Language        | TypeScript (strict)                                                 | Accounting me galti pakadne ke liye                                |
| UI              | React + Vite                                                        | Aasaan, har agent ko achhe se aata hai                             |
| App type        | PWA (`vite-plugin-pwa`)                                             | Ek hi code har device par, offline, install ho jata hai            |
| Storage         | IndexedDB via **Dexie** (repository layer ke peeche)                | Device ka internal storage, offline, transactions                  |
| Excel           | ExcelJS (ya SheetJS ka latest secure build)                         | Import/export; `npm audit` clean hona chahiye                      |
| Language switch | `i18next` + `react-i18next`                                         | Hindi/English                                                      |
| Print/PDF       | Browser print + print-CSS                                           | Devanagari text sahi shape hota hai (jsPDF me aksar toot jata hai) |
| Crypto          | WebCrypto (AES-GCM, PBKDF2) / `@noble/ed25519` license ke liye      | Backup encryption + offline license                                |
| Tests           | Vitest, Testing Library, Playwright, `fake-indexeddb`, `fast-check` | Unit + e2e + offline test                                          |
| Quality         | ESLint, Prettier                                                    |                                                                    |

Baad me (abhi nahi): Capacitor (Play Store/App Store), Tauri/Electron (desktop wrapper).

## Folder structure

```
/
├─ AGENTS.md  CLAUDE.md
├─ docs/        PROGRESS.md  DECISIONS.md  DATA_MODEL.md  ACCOUNTING_RULES.md  SHORTCUTS.md
├─ public/      icons, manifest, fonts (sab local)
├─ src/
│  ├─ core/         money, dates, ids, errors, validation   (pure TS)
│  ├─ accounting/   groups, vouchers, balances, reports, gst, stock engines (pure TS — React/Dexie import nahi)
│  ├─ data/         dexie db, schema, migrations, repositories
│  ├─ features/     company, ledgers, vouchers, reports, import-export, inventory, gst, backup, license, settings
│  ├─ ui/           components, hooks, shortcuts, theme
│  ├─ i18n/         en.json, hi.json
│  └─ license/      limits.ts, verify.ts
├─ e2e/         Playwright tests
└─ tools/       dev-only scripts (license generator, demo seed) — app bundle me nahi
```

## Architecture rules

1. **Layers:** `core` → `accounting` → `data` → `features/ui`. Dependency sirf ek direction me. `accounting/` me React ya Dexie import **nahi**.
2. **Single source of truth:** balances, reports aur stock **vouchers se derive** hote hain. Cached totals sirf tab jab rebuild ho sakein (`rebuildCaches()`).
3. Jo bhi write multiple tables chhuta hai, wo **ek Dexie transaction** me ho.
4. **Migrations** versioned hon. Purani migration kabhi edit nahi karni.
5. **Runtime par koi network call nahi** (sirf Google Drive backup). Fonts, icons, scripts — sab local. CDN nahi.
6. UI ki har string **i18n key** se (en + hi). Hardcoded text nahi.
7. **Keyboard aur touch dono barabar:** har action dono se ho sake.
8. Basic accessibility: focus visible, labels, contrast, tap target ≥ 44px.

## Accounting rules (non-negotiable)

- **Paisa hamesha integer paise me.** Float kabhi nahi. Rounding half-up, sirf defined jagah par.
- Voucher entry = `ledgerId` + `amountPaise (> 0)` + `side ('Dr' | 'Cr')`.
- **Voucher balanced hona chahiye:** ΣDr = ΣCr. UI, engine aur data layer — teeno jagah check.
- Nature: Assets/Expenses ka normal balance **Dr**; Liabilities/Income ka **Cr**.
- Reserved (default) groups delete/rename nahi ho sakte. Custom groups kisi bhi group ke neeche ban sakte hain.
- Entry sirf **ledger** me, group me nahi.
- Kuch bhi **hard-delete nahi**: voucher cancel/soft-delete + audit log.
- Date store: ISO `YYYY-MM-DD` (timezone ka jhanjhat nahi). Dikhana: `dd-mm-yyyy`. Financial year default April–March.
- Number format: Indian grouping (`1,23,456.00`), currency ₹.
- **Trial Balance hamesha balance hona chahiye.** Na ho to ye bug hai — error banner dikhao aur log karo.
- **GST/TDS rates editable master data** hain, effective-from date ke saath. Rates hardcode nahi karne (rates badalte rehte hain; purane vouchers purani rate par rahen).
- Limit: `FREE_LEDGER_LIMIT = 100` — sirf user-created ledgers count hote hain (Cash, Profit & Loss A/c jaise system ledgers nahi). Limit paar hone par bhi **user ka purana data kabhi lock nahi hota** (padhna, edit, export hamesha chalu). Sirf naya ledger banana rukta hai.

## Coding rules

- `strict` TypeScript, `any` nahi (kahin zaroori ho to comment ke saath).
- Chhote functions, saaf naam. Dead code nahi.
- `accounting/` aur `core/` par **≥ 90% unit-test coverage**. Critical flows ke e2e tests.
- Naya dependency tabhi jab zaroori ho; maintained ho; `npm audit` me high/critical **zero**. Kaaran `docs/DECISIONS.md` me likho.
- Security: repo me secrets nahi; user-data ke saath `dangerouslySetInnerHTML` nahi; Excel export me formula-injection roko (cell `=`, `+`, `-`, `@` se shuru ho to escape).
- Git: har phase ke liye branch `phase-N-naam`; chhote commits; conventional messages (`feat:`, `fix:`, `test:`, `docs:`).

## Workflow (har phase me)

1. `AGENTS.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` padho.
2. **Chhota plan** likho (max 15 lines: files, risks). Sirf tab ruko jab koi business-critical decision ho; warna aage badho.
3. **Sirf us phase ka scope** banao. Extra idea aaye to `docs/PROGRESS.md` ke "Ideas" me likho.
4. Chalao: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` — failures theek karo.
5. `docs/PROGRESS.md` (kya ho gaya / kya baaki / known issues) aur `docs/DECISIONS.md` (kaunsa decision, kyun) update karo. Ye file tools ke beech handoff ka kaam karti hai.
6. Neeche wale **Standard Output Format** me report do.

## Standard Output Format (har phase ke end me)

```
## Summary            (3–5 line, Hinglish)
## Changed files      (list)
## How to run / test  (exact commands)
## Acceptance checklist  (har criteria ke aage ✅ / ❌)
## Decisions & trade-offs
## Known issues / next phase
```

## Definition of Done (phase tabhi complete jab…)

- [ ] Typecheck, lint, tests, build — sab pass
- [ ] Acceptance criteria sab ✅ (jo ❌ hai uska kaaran likha ho)
- [ ] Offline chalta hai (Playwright me `setOffline(true)` test)
- [ ] Hindi + English dono strings maujood (`npm run i18n:check` pass)
- [ ] Docs update (`PROGRESS.md`, `DECISIONS.md`, zarurat ho to `DATA_MODEL.md`)
- [ ] Koi fake/placeholder data production code me nahi

## Abhi scope ke bahar

Online server/sync, real-time multi-user, e-invoice (IRN) / e-way bill API, GST portal se direct filing, payment gateway, Tally XML import. (Ye baad ke versions me.)

## Disclaimer (app me dikhana)

App accounting ka tool hai, tax/legal salah nahi. Tax rates aur TDS settings user ko apne CA se verify karne ki salah do.
