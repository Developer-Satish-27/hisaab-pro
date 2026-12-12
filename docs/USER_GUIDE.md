# HisaabPro User Guide (English & सरल हिंदी)

> **Important / महत्वपूर्ण:** HisaabPro stores 100% of your accounting data privately inside your device's browser storage (IndexedDB). There is no cloud login or central server. Always keep regular `.hpbackup` backups.
> HisaabPro एक ऑफ़लाइन अकाउंटिंग टूल है, टैक्स या कानूनी सलाह नहीं। वैधानिक रिटर्न भरने से पहले GST व TDS दरें अपने चार्टर्ड अकाउंटेंट (CA) से सत्यापित करें।

---

## 1. Getting Started / शुरुआत कैसे करें

- **English:**
  1. On first launch, choose **Try Demo Company (Sample Data)** on the Gateway screen to explore ready-made GST invoices, ledgers, stock items, and reports — or click **Create Company** to set up your business.
  2. When creating a company, select your **State** (needed for CGST+SGST vs IGST), **Financial Year Start** (default April 1), optional **GSTIN**, and feature toggles (**GST**, **Inventory**, **Godowns**, **Bill-wise**).
  3. Every new company starts with **28 standard accounting groups**, **Cash**, and **Profit & Loss A/c**.
- **सरल हिंदी:**
  1. पहली बार ऐप खोलने पर आप **डेमो कंपनी (नमूना डेटा) आज़माएँ** पर क्लिक करके तैयार GST बिल, स्टॉक और रिपोर्ट्स देख सकते हैं, या **नई कंपनी बनाएँ** चुनकर अपना व्यापार शुरू कर सकते हैं।
  2. कंपनी बनाते समय अपना **राज्य (State)**, **वित्तीय वर्ष प्रारंभ तिथि (1 अप्रैल)**, वैकल्पिक **GSTIN** और **GST / इन्वेंटरी / गोदाम / बिल-वाइज़** सुविधाएँ चुनें।
  3. हर नई कंपनी में **28 मानक ग्रुप्स**, **Cash** और **Profit & Loss A/c** अपने आप बनते हैं।

---

## 2. Masters: Groups, Ledgers & Stock / मास्टर्स (खाते व माल)

- Open **Masters** (`Alt+G` → Masters or click sidebar):
  - **Ledgers (लेजर):** Add customers (**देनदार / Sundry Debtors**), suppliers (**लेनदार / Sundry Creditors**), bank accounts, expenses, sales/purchase accounts with opening balances (`नाम Dr` / `जमा Cr`).
  - **Quick Create (`Alt+C`):** From inside any voucher ledger dropdown, press `Alt+C` to create a ledger without leaving your voucher!
  - **Free Limit (100 Ledgers):** Free plan allows 100 user-created ledgers per company (`Cash` and `Profit & Loss A/c` are excluded). Reaching 100 **never locks** your old data, editing, reports, Excel exports, or backups.
  - **Inventory & Tax Masters:** Define **Units** (`Box = 12 Pcs`), **Stock Items** (HSN, GST %, opening stock, reorder level), **HSN/SAC**, and effective-dated **GST & TDS rates**.

---

## 3. Daily Vouchers / रोज़ाना के वाउचर (Keyboard & Mobile)

| Voucher / वाउचर         | Shortcut              | Use / उपयोग                                                     |
| ----------------------- | --------------------- | --------------------------------------------------------------- |
| **Contra (कॉन्ट्रा)**     | `F4`                  | Cash ↔ Bank deposits/withdrawals (`नकद व बैंक के बीच लेन-देन`)       |
| **Payment (पेमेंट)**       | `F5`                  | Supplier payments, rent, expenses (`भुगतान व खर्च`)               |
| **Receipt (रसीद)**      | `F6`                  | Customer receipts, capital (`प्राप्ति व उगाही`)                   |
| **Journal (जर्नल)**      | `F7`                  | Adjustments & TDS entries without Cash/Bank (`समायोजन प्रविष्टि`) |
| **Sales (बिक्री)**       | `F8`                  | Customer sales / B2B & B2C GST Tax Invoice (`बिक्री चालान`)      |
| **Purchase (खरीद)**     | `F9`                  | Supplier purchases + Input Tax Credit (`खरीद बिल`)              |
| **Credit / Debit Note** | `Ctrl+F8` / `Ctrl+F9` | Sales Return / Purchase Return (`माल वापसी`)                    |
| **Stock Journal**       | `Alt+F7`              | Transfer stock between Godowns (`गोदाम ट्रांसफ़र`)                 |

- **Keyboard-only flow:** Press `F5` → type ledger name & `Enter` → enter amount & `Enter` → next row / `Enter` → Narration → **`Ctrl+A`** or **`Ctrl+Enter`** to save. Press `Esc` to go back cleanly. Press **`?`** or **`Ctrl+/`** anytime for the full shortcuts overlay.
- **Mobile:** Tap the floating **`+`** button and follow the 3 easy steps (**Type & Date → Pick Ledgers & Keypad Amount → Narration & Save**).

---

## 4. Reports, GST/TDS, Import & Year-End / रिपोर्ट्स, एक्सपोर्ट व सुरक्षा

- **Financial Statements:** **Trial Balance (तलपट)**, **Profit & Loss (लाभ-हानि)**, **Balance Sheet (तुलन पत्र)**, **Cash/Bank Book**, **Receivables/Payables Ageing**, **Party Statement (WhatsApp Share)**, and **Bank Reconciliation (BRS)**. Drill down from Balance Sheet → Group → Ledger → Edit Voucher (`Esc` returns back).
- **Excel Import & Export:** In **Utilities → Import / Export**, download templates, upload `.xlsx`/`.xls`/`.csv`, verify dry-run errors, commit atomically, or click **Undo Last Import**.
- **Backups & Security:** In **Utilities → Backup & Restore**, create passphrase-encrypted **`.hpbackup`** files (`AES-256-GCM`), optionally connect **Google Drive AppData**, enable **App Lock PIN/Biometric**, and close your Financial Year cleanly in **Settings → Financial Year-End**.
