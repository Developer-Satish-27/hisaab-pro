# HisaabPro — Native Distribution Notes (Future Wrapper Packaging)

> **Scope note:** Yeh document sirf planning/packaging notes hai (`AGENTS.md` ke anusaar abhi PWA primary deliverable hai; native builds tabhi chalayein jab explicit instruction mile).

## 1. Mobile Wrapper via Capacitor (Android Play Store & iOS App Store)

HisaabPro ek zero-server Vite SPA hai, isliye Capacitor `dist/` folder ko directly bundle kar sakta hai:

- **Setup steps (when ready):**
  1. `npm run build` se fresh `dist/` generate karein.
  2. Capacitor CLI add karein (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`) aur `webDir: "dist"` set karein (`npx cap init HisaabPro com.hisaabpro.app`).
  3. **Storage & File Export:** Android WebView aur iOS WKWebView me `IndexedDB` chalta hai, lekin OS low-storage eviction se bachane ke liye `@capacitor/filesystem` (Documents/Backups folder) aur `@capacitor/share` plugins use karke `.hpbackup` / `.xlsx` exports ko Web Blob fallback ke saath bridge karein.
  4. **Printing:** `window.print()` kuch Android WebViews me limited hota hai; Capacitor Print plugin (`capacitor-printer` ya native PDF bridge) jodna zaroori hoga taaki A4 Devanagari invoice print seamless rahe.
  5. **Google Drive OAuth:** Native mobile WebView me Google OAuth inline iframe/popup block karta hai; iOS/Android native OAuth client IDs + App Links (`ASWebAuthenticationSession` / Chrome Custom Tabs) use karein.
  6. **Store compliance:** Both Google Play Data Safety & Apple Privacy Manifest me clear karein: _"No accounting data collected off-device; optional Google Drive `drive.appdata` user-initiated encrypted backup only."_

## 2. Desktop Wrapper via Tauri or Electron (Windows, macOS, Linux)

- **Tauri (Recommended — smaller binary ~5–12 MB):**
  - Frontend: `frontendDist: "../dist"`, `beforeBuildCommand: "npm run build"`.
  - Benefits: Built-in native file dialogs (auto-save `.hpbackup` folder bina browser permission prompt reset ke), crisp OS Print dialog (`window.print()` via WebView2 / WebKit), and automatic offline operation (`tauri://localhost`).
  - Attention points:
    - Windows WebView2 IndexedDB data path `%LOCALAPPDATA%\<AppIdentifier>` me rehta hai; uninstall ke waqt user ko `.hpbackup` alert dikhayein.
    - Code signing: Windows Authenticode (EV/OV cert ya Azure Trusted Signing) & macOS Developer ID Notarization (`codesign` + `notarytool`) SmartScreen / Gatekeeper warnings hatane ke liye chahiye.
- **Electron (Alternative — ~90+ MB Chromium bundled):**
  - Advantage: Exact uniform Chromium PDF generator (`webContents.printToPDF()`) aur consistent Noto Sans Devanagari font shaping har OS par bina OS WebView variation ke.
  - Trade-off: Large installer size aur Chrome security updates ko track karna padta hai.
