# HisaabPro — Cross-Device Install, Offline & Release QA Matrix

Har production release se pehle niche diye gaye sabhi browsers aur OS platforms par ye QA matrix verify kiya jata hai.

## 1. Cross-Platform Install & Offline QA Matrix

| Check / Scenario                           | Android Chrome (PWA)                                                                                 | iPhone Safari (A2HS PWA)                                                                      | Windows Edge / Chrome                                                                                                         | macOS Safari / Chrome                                                        |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **1. PWA Install / Add to Home Screen**    | Install prompt ya 3-dot -> _Install app_ se standalone icon bane; status bar `#0f5132` dikhe         | _Share -> Add to Home Screen_ se standalone khule; iOS A2HS warning banner dikhe & dismiss ho | Omnibox Install icon se desktop app khule (`display: standalone`)                                                             | Chrome: Install app; Safari macOS: _File -> Add to Dock_ standalone khule    |
| **2. First-Run Onboarding & Demo Co.**     | Onboarding card 3 steps dikhe; _Try Demo Company_ 1 click me balanced data banaye; _Skip_ persist ho | First launch onboarding & Demo Company load ho; tap targets `>= 44px` bina zoom issue         | Onboarding + _Skip_ + Demo Company + `?` Shortcuts overlay kaam kare                                                          | Same as Windows Edge/Chrome                                                  |
| **3. Offline Reload (Nested Route)**       | Wi-Fi/Data OFF karke `/reports/trial-balance` reload karein -> app bina network khule                | Airplane mode me Home Screen icon se khule; `/vouchers/payment` load ho                       | DevTools _Offline_ par `/masters` reload karein -> Service Worker serve kare                                                  | Network OFF par `/reports/balance-sheet` reload -> 0 console network errors  |
| **4. Backup & Restore Drill**              | `.hpbackup` download/Web Share + pre-restore snapshot -> wipe -> restore = identical TB              | Files app me `.hpbackup` save -> restore preview & AES-GCM decrypt pass                       | Local `.hpbackup` + optional Auto-Save Folder (FS Access API) -> restore identical TB                                         | `.hpbackup` download -> wrong passphrase rejected -> valid restore identical |
| **5. Print / PDF (EN + Hindi Devanagari)** | Android Print Spooler -> Save PDF me Hindi matras (`कि`, `कृ`, `प्रविष्टि`) saaf dikhein                | Share -> Print Preview me A4 invoice aur Balance Sheet 1/N page count sahi dikhe              | _Ctrl+P -> Save as PDF_: A4 tax invoice + Devanagari Noto Sans sharp shape ho                                                 | macOS Preview PDF me column alignment & Devanagari ligatures intact rahein   |
| **6. Language Switch & Persistence**       | `EN` <-> `हिं` turant badle; app close + reopen ke baad chuni bhasha yaad rahe                        | `हिं` select kar app reload -> Hindi active aur fallback strings 0 hon                         | Header + Settings dono se switch ho aur reload ke baad yaad rahe                                                              | Same across Safari & Chrome                                                  |
| **7. Keyboard-Only Voucher & A11y**        | External BT keyboard optional; mobile 3-step wizard + bottom sheet `>= 44px` touch targets           | Touch-friendly 3-step voucher + number keypad modal cleanly close ho                          | Mouse chhue bina: Sidebar (`↑↓ + Enter`) -> `F5` -> Ledger (`Alt+C` / type-ahead) -> Amount -> Narration -> `Ctrl+Enter` save | Same keyboard flow (Ctrl/Cmd shortcuts & `Esc` back)                         |
| **8. App Lock & Persistent Storage**       | PIN + WebAuthn biometric (if device has screen lock) unlock & throttle work                          | 4–6 digit PIN + auto-lock + 7-day backup reminder dikhe                                       | `navigator.storage.persist()` status dikhe; inactivity auto-lock kaam kare                                                    | Same PIN throttling (`15s -> 30s -> ...`) & Forgot-PIN wipe safety           |

## 2. Automated Pre-Release Verification Commands

```powershell
npm run format:check
npm run i18n:check
npm run typecheck
npm run lint
npm run test
npm run build
npm run budget:check
npm run test:e2e
npm run seed:demo
npm audit --omit=dev
```
