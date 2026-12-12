# HisaabPro — Static Hosting, HTTPS & Legal Templates

## 1. Static Hosting & HTTPS Deployment Steps

Service Workers (`sw.js`), WebCrypto (`PBKDF2` / `AES-GCM`), WebAuthn, and persistent IndexedDB require a **secure HTTPS origin** in production (`localhost` works automatically during local testing).

### Build Output

```powershell
npm ci
npm run build
npm run budget:check
```

Deploy the generated **`dist/`** directory to any static host with SPA fallback routing configured:

1. **SPA Fallback Rule (Required for nested routes like `/reports/trial-balance`):**
   - Route unknown non-file paths (`/*`) to `/index.html` with HTTP status `200` (so React Router handles the path directly and offline Service Worker precache remains valid).
   - **Cloudflare Pages / Netlify (`_redirects` in `public/` if hosting there):**
     ```text
     /*  /index.html  200
     ```
   - **Vercel (`vercel.json`):**
     ```json
     {
       "rewrites": [
         {
           "source": "/((?!assets/|icons/|sw\\.js|manifest\\.webmanifest).*)",
           "destination": "/index.html"
         }
       ]
     }
     ```
2. **Cache-Control Headers (Critical for PWA Updates):**
   - `/sw.js` and `/manifest.webmanifest`: `Cache-Control: no-cache, no-store, must-revalidate`
   - `/assets/*` (hashed Vite bundles & fonts): `Cache-Control: public, max-age=31536000, immutable`
3. **Environment Variables (Optional):**
   - `VITE_GOOGLE_CLIENT_ID`: OAuth 2.0 Web Client ID for optional Google Drive `drive.appdata` backup.
   - `VITE_LICENSE_PUBLIC_KEY_HEX` & `VITE_LIFETIME_PRICE_INR` / `VITE_PURCHASE_UPI_ID` / `VITE_PURCHASE_WHATSAPP`: custom purchase/license config (never put private signing keys in `VITE_*`!).

---

## 2. Privacy Policy Template (Edit Before Publishing)

> **Effective Date:** [YYYY-MM-DD]
> **Product:** HisaabPro Offline Accounting App

1. **Zero Server Collection (Local-First Storage):**
   HisaabPro operates entirely inside your web browser or installed device storage (`IndexedDB` and `localStorage`). Company profiles, ledgers, vouchers, invoices, inventory records, GST/TDS settings, App Lock hashes, and license keys stay strictly on your device. We do not operate a backend database for your books and cannot view, recover, or reset your data or PIN.
2. **No Analytics, Tracking Cookies, or External Fonts/CDNs:**
   All fonts, icons, and scripts are bundled locally. HisaabPro does not load third-party ad networks or telemetry scripts.
3. **Optional Google Drive Backup (`drive.appdata` Minimum Scope):**
   If you explicitly choose to connect Google Drive for cloud backup, HisaabPro loads Google Identity Services only when you trigger connection/backup online and requests **only** the restricted `https://www.googleapis.com/auth/drive.appdata` scope. This allows HisaabPro to read/write its own hidden app backup files (`.hpbackup`) encrypted with your passphrase (`AES-256-GCM`) and cannot access your other Google Drive documents. OAuth access tokens remain solely in temporary session memory (RAM) and are never written to browser storage.
4. **Your Responsibilities:**
   Because all books reside on your device, clearing browser site data, uninstalling Safari/Chrome data without an `.hpbackup` file, or forgetting your App Lock PIN will permanently erase local data unless you hold an external backup.

---

## 3. Terms of Use & Tax Disclaimer Template

1. **Accounting Tool Only — No Tax or Legal Advice:**
   HisaabPro is a bookkeeping and record-keeping software tool. It does **not** provide tax, GST, income-tax, TDS, or legal advice.
2. **User Verification with Chartered Accountant (CA):**
   GST slabs, HSN/SAC codes, composition thresholds, and Income Tax TDS sections/thresholds change periodically via government notifications. All rate masters in HisaabPro are editable; users must verify statutory tax calculations and returns with a qualified Chartered Accountant before filing.
3. **Data Safety & Limitation of Liability:**
   The software is provided "as is" without warranty of any kind. Users are solely responsible for maintaining verified offline `.hpbackup` copies before OS updates, device resets, or browser storage cleanup.
4. **Free Plan & Lifetime License:**
   The Free tier supports up to 100 user-created ledgers per company (`Cash` and `Profit & Loss A/c` excluded). Existing ledgers, vouchers, reports, Excel exports, and backups remain accessible even when the 100-ledger limit is reached.
