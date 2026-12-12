# Google Drive Backup Setup Guide (`drive.appdata`)

HisaabPro stores backups strictly inside your personal Google Drive **Application Data folder (`appDataFolder`)** using encrypted `.hpbackup` files (`AES-256-GCM`). Access tokens are kept only in RAM during your active session and are never saved to `localStorage` or disk.

## 1. Create a Google Cloud Project & Enable Drive API

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g. `HisaabPro Backups`) or select an existing one.
3. Go to **APIs & Services -> Library**, search for **Google Drive API**, and click **Enable**.

## 2. Configure OAuth Consent Screen (Minimum Scope)

1. Go to **Google Auth Platform / OAuth consent screen**.
2. Choose **External** (for personal/shopkeeper Google accounts) and enter App Name (`HisaabPro`) + support email.
3. Under **Scopes**, add ONLY the minimum non-sensitive scope:
   ```text
   https://www.googleapis.com/auth/drive.appdata
   ```
   > **Why `drive.appdata`?** It restricts HisaabPro strictly to its own hidden app data folder so HisaabPro can **never** see, read, or delete your personal Drive documents or spreadsheets.
4. While in Testing mode, add your Gmail address(es) under **Test users** (or publish the app if distributing publicly).

## 3. Create OAuth 2.0 Web Client ID

1. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**.
2. Application type: **Web application**.
3. Under **Authorized JavaScript origins**, add every URL where you run HisaabPro:
   - `http://localhost:5173` (local `npm run dev`)
   - `http://localhost:4173` (local `npm run preview`)
   - Your deployed HTTPS origin (e.g. `https://hisaab.example.com`)
4. Copy the generated Client ID (`...apps.googleusercontent.com`).

## 4. Configure HisaabPro

Either:

- Set it in `.env.local` (never commit secrets — Client ID is public browser config):
  ```env
  VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
  ```
- **Or** paste the Client ID directly in **Utilities -> Encrypted Backup & Drive -> Google OAuth Client ID** inside the app.

## 5. Offline & Privacy Guarantee

- HisaabPro **never** loads Google scripts at boot or while offline; offline accounting continues 100% uninterrupted.
- Files uploaded to Drive are already encrypted with your backup passphrase (`PBKDF2-SHA256` 600,000 iterations + `AES-256-GCM`). Without your passphrase, neither Google nor anyone else can read your accounting data.
- By default, only the latest **10** `.hpbackup` files are retained in `appDataFolder` to avoid quota bloat.
