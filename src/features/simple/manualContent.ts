export interface ManualChapter {
  readonly id: string;
  readonly startSec: number;
  readonly timeLabel: string;
  readonly titleHi: string;
  readonly titleEn: string;
}

export interface ManualGuideSection {
  readonly id: string;
  readonly screenshotPath?: string;
  readonly titleHi: string;
  readonly titleEn: string;
  readonly summaryHi: string;
  readonly summaryEn: string;
  readonly stepsHi: readonly string[];
  readonly stepsEn: readonly string[];
}

export const VIDEO_CHAPTERS: readonly ManualChapter[] = [
  {
    id: 'intro',
    startSec: 0,
    timeLabel: '0:00',
    titleHi: '1. शुरुआत और मोड चुनना',
    titleEn: '1. Intro & Choosing Mode',
  },
  {
    id: 'sale',
    startSec: 45,
    timeLabel: '0:45',
    titleHi: '2. पहली बिक्री (Bikri)',
    titleEn: '2. First Sale',
  },
  {
    id: 'purchase',
    startSec: 95,
    timeLabel: '1:35',
    titleHi: '3. खरीद लिखना (Kharid)',
    titleEn: '3. Recording Purchase',
  },
  {
    id: 'money',
    startSec: 140,
    timeLabel: '2:20',
    titleHi: '4. पैसा मिला और पैसा दिया',
    titleEn: '4. Money Received & Paid',
  },
  {
    id: 'stock',
    startSec: 185,
    timeLabel: '3:05',
    titleHi: '5. माल या सेवा जोड़ना',
    titleEn: '5. Goods & Services',
  },
  {
    id: 'bank',
    startSec: 235,
    timeLabel: '3:55',
    titleHi: '6. बैंक स्टेटमेंट अपलोड',
    titleEn: '6. Bank Statement Upload',
  },
  {
    id: 'backup',
    startSec: 285,
    timeLabel: '4:45',
    titleHi: '7. सुरक्षित बैकअप लेना',
    titleEn: '7. Offline Backup',
  },
];

export const MANUAL_SECTIONS: readonly ManualGuideSection[] = [
  {
    id: 'getting-started',
    screenshotPath: 'manual/step-mode.png',
    titleHi: '1. मोड चुनना और शुरुआत',
    titleEn: '1. Choosing Mode & Getting Started',
    summaryHi:
      'ऐप खोलते ही चुनें: दुकान/स्वयं के लिए आसान भाषा में "आसान मोड" या GST/CA कार्य के लिए "कंपनी मोड"। दोनों का डेटा अलग रहता है।',
    summaryEn:
      'Pick "Aasaan Mode" for plain shopkeeping without accounting jargon, or "Company Mode" for GST/CA books. Each has its own separate workspace.',
    stepsHi: [
      'ऐप खुलने पर "अपने लिए / दुकान / सर्विस के लिए" कार्ड दबाएं।',
      'ऊपर दाईं ओर से कभी भी हिन्दी या English चुन सकते हैं।',
      'पहली बार सीखने के लिए होम पर सबसे नीचे "डेमो डेटा के साथ देखें" दबाएं और सीखने के बाद 1 टैप में हटा दें।',
      'जरूरत पड़ने पर ऊपर "मोड बदलें" बटन से मोड बदल सकते हैं।',
    ],
    stepsEn: [
      'Tap "For Personal / Shop / Service" on the welcome screen.',
      'Switch between हिन्दी and EN anytime from the top bar.',
      'Tap "Try with Demo Data" at the bottom of Home to explore safely, then remove it in 1 tap.',
      'Switch back to Company Mode anytime via "Change Mode" at the top.',
    ],
  },
  {
    id: 'first-sale',
    screenshotPath: 'manual/step-sale.png',
    titleHi: '2. पहली बिक्री कैसे लिखें (Bikri)',
    titleEn: '2. How to Record Your First Sale',
    summaryHi: 'माल या सेवा बेचते समय नकद, बैंक/UPI या उधार बिक्री — तीनों यहीं से 10 सेकंड में लिखें।',
    summaryEn:
      'Record Cash, Bank/UPI, or Credit Sales in seconds — customer "To Receive" balance updates automatically.',
    stepsHi: [
      'होम स्क्रीन पर हरे रंग का "बिक्री (माल या सेवा बेची)" बटन दबाएं।',
      'चुनें कि पैसा कैसे मिला: "नकद", "बैंक / UPI", या "उधार बिक्री (पैसा बाद में मिलेगा)"।',
      'उधार होने पर ग्राहक चुनें — नाम लिस्ट में न हो तो "+ नया जोड़ें" दबाकर तुरंत जोड़ लें।',
      'वैकल्पिक रूप से माल/सेवा चुनकर मात्रा लिखें (रकम अपने-आप बन जाएगी) या सीधे कुल रकम (₹) लिखें।',
      '"एंट्री सेव करें" दबाते ही आज की बिक्री और लेना है (Receivable) अपडेट हो जाएगा।',
    ],
    stepsEn: [
      'Tap the green "Sales (Goods/Service)" button on Home.',
      'Select settlement: Cash, Bank / UPI, or Credit Sale (Pay Later).',
      'For Credit Sale, select a customer or tap "+ Add New" right inside the form.',
      'Optionally select an item & quantity (amount auto-calculates) or directly type the total ₹ amount.',
      'Tap "Save Entry" — Today’s Sales and To Receive totals update instantly.',
    ],
  },
  {
    id: 'money-in-out',
    screenshotPath: 'manual/step-home.png',
    titleHi: '3. पैसा मिला / पैसा दिया (उधार वसूली व खर्च)',
    titleEn: '3. Money Received & Money Paid',
    summaryHi:
      'ग्राहक से उधार का पैसा आए तो "पैसा मिला" और दुकान किराया, बिजली या सप्लायर को दें तो "पैसा दिया" चुनें।',
    summaryEn:
      'Use "Money Received" when collecting customer dues, and "Money Paid" for shop rent, bills, or supplier dues.',
    stepsHi: [
      'ग्राहक से पैसे मिलने पर "पैसा मिला" दबाएं, नकद या बैंक/UPI चुनें, ग्राहक का नाम व रकम लिखकर सेव करें।',
      'दुकान खर्च या सप्लायर को देने पर "पैसा दिया" दबाएं, खर्च श्रेणी (या सप्लायर) चुनें और रकम लिखें।',
      'तारीख या रसीद नंबर बदलने के लिए "और विकल्प" खोलें।',
    ],
    stepsEn: [
      'For customer collection, tap "Money Received", pick Cash or Bank, pick the customer, and enter amount.',
      'For expenses or supplier payments, tap "Money Paid", pick the expense/supplier, and save.',
      'Expand "More options" whenever you need to change the date, bill no, or note.',
    ],
  },
  {
    id: 'goods-services',
    screenshotPath: 'manual/step-items.png',
    titleHi: '4. माल या सेवा जोड़ना (स्टॉक व कम माल चेतावनी)',
    titleEn: '4. Adding Goods & Services',
    summaryHi:
      'सामान (माल) में शुरू में कितना था, कीमत और कम माल की चेतावनी सेट करें। सेवा (सर्विस) में सिर्फ नाम व चार्ज लिखें।',
    summaryEn:
      'Add physical shop goods with opening stock & low-stock alerts, or quick services with only name and rate.',
    stepsHi: [
      'होम पर "माल या सेवा" बटन दबाएं।',
      'सामान जोड़ने के लिए "माल" चुनकर नाम, रेट (₹), शुरू में कितना था और "कम होने पर चेतावनी" संख्या लिखें।',
      'सिलाई, रिपेयर, ट्यूशन जैसी सेवा के लिए "सेवा" बटन दबाएं — सिर्फ नाम और रेट काफी है।',
      'बिक्री और खरीद के साथ बचा हुआ स्टॉक अपने-आप घटता-बढ़ता है।',
    ],
    stepsEn: [
      'Open "Goods or Service" from Home.',
      'For physical stock, enter name, unit price (₹), opening quantity, and low-stock warning threshold.',
      'For services like repair or tuition, switch to "Service" — only name and charge are needed.',
      'Every sale and purchase automatically updates "Left in Shop".',
    ],
  },
  {
    id: 'bank-statement',
    screenshotPath: 'manual/step-bank.png',
    titleHi: '5. बैंक स्टेटमेंट डालना (.xlsx / .csv / .pdf) और डाउनलोड',
    titleEn: '5. Uploading Bank Statements & Downloading Bank Book',
    summaryHi:
      'नेट बैंकिंग की Excel, CSV या टेक्स्ट PDF सीधे अपने फोन/लैपटॉप पर खोलें — कोई फाइल इंटरनेट पर अपलोड नहीं होती।',
    summaryEn:
      'Open Excel, CSV, or text-based PDF bank statements 100% inside your browser — nothing leaves your device.',
    stepsHi: [
      'होम पर "बैंक और स्टेटमेंट" खोलें और "स्टेटमेंट फाइल चुनें" दबाएं।',
      'पासवर्ड वाली PDF पर पासवर्ड डालें। फोटो वाली PDF होने पर नेट बैंकिंग से Excel/CSV डाउनलोड करें।',
      'ऐप अपने-आप तारीख, विवरण, जमा (पैसा मिला) और निकाला (पैसा दिया) पहचान लेगा।',
      'पहले से दर्ज एंट्री लाल निशान में दिखेंगी ताकि दोहरी एंट्री न हो। चुनी हुई एंट्री एक साथ सेव करें।',
      'नीचे तारीख चुनकर अपनी बैंक बुक Excel (.xlsx) या हिन्दी PDF में डाउनलोड करें।',
    ],
    stepsEn: [
      'Open "Bank & Statement" and tap "Choose Statement File".',
      'Enter password if your PDF is locked (scanned image PDFs need Excel/CSV from net banking).',
      'Columns are auto-matched; adjust dropdowns anytime if needed.',
      'Duplicates are flagged automatically so nothing is double-counted; tap "Add Selected Entries" to save.',
      'Export your filtered Bank Book anytime as Excel (.xlsx) or Hindi-ready PDF.',
    ],
  },
  {
    id: 'backup',
    titleHi: '6. सुरक्षित बैकअप लेना (डेटा सेफ्टी)',
    titleEn: '6. Taking Safe Offline Backups',
    summaryHi:
      'आपका पूरा हिसाब केवल आपके डिवाइस में सेव रहता है। फोन बदलने या ब्राउज़र साफ करने से पहले नियमित बैकअप लें।',
    summaryEn:
      'All data stays privately inside your device storage. Take periodic encrypted backups before changing phones or clearing browser data.',
    stepsHi: [
      'ऊपर "मोड बदलें" दबाकर कंपनी मोड की सेटिंग्स / बैकअप स्क्रीन से पूरा एन्क्रिप्टेड बैकअप (.hpbackup) डाउनलोड कर सकते हैं।',
      'बैंक स्क्रीन से भी आप Excel और PDF कॉपी हर महीने सुरक्षित रख सकते हैं।',
      'डेटा सेव रहने के लिए ब्राउज़र में HisaabPro को होम स्क्रीन पर "Install App / Add to Home Screen" ज़रूर करें।',
    ],
    stepsEn: [
      'You can download a password-encrypted backup (.hpbackup) anytime from Company Mode -> Backup & Restore.',
      'Also export monthly Bank Book Excel / PDF copies directly from the Bank screen.',
      'Install HisaabPro to your phone Home Screen so browser storage persistence stays protected.',
    ],
  },
];
