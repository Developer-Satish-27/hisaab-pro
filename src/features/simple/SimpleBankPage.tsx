import { useMemo, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  detectBankHeaderAndMapping,
  parseBankStatementRows,
  type BankColumnMapping,
  type ExistingBankSignature,
} from '../../accounting/bankStatementParser';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import {
  importSimpleBankTransactions,
  type SimpleWorkspaceSnapshot,
} from '../../data/repositories/simpleWorkspaceRepository';
import type { ParsedWorkbookData } from '../import-export/spreadsheetParser';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SimpleQuickPartyModal } from './SimpleQuickPartyModal';

interface SimpleBankPageProps {
  readonly snapshot: SimpleWorkspaceSnapshot;
  readonly onBack: () => void;
  readonly onChanged: (message: string) => Promise<void>;
}

export function SimpleBankPage({ snapshot, onBack, onChanged }: SimpleBankPageProps) {
  const { t } = useTranslation();
  const [selectedBankId, setSelectedBankId] = useState<string>(snapshot.defaults.bank.id);
  const [showAddBank, setShowAddBank] = useState(false);

  // Download Bank Book state
  const monthStartIso = `${snapshot.todayIso.slice(0, 7)}-01`;
  const [fromDateIso, setFromDateIso] = useState(monthStartIso);
  const [toDateIso, setToDateIso] = useState(snapshot.todayIso);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

  // Statement Upload state
  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [parseProgress, setParseProgress] = useState<number | null>(null);
  const [workbookData, setWorkbookData] = useState<ParsedWorkbookData | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState<string>('');
  const [matrixRows, setMatrixRows] = useState<unknown[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataStartRowIndex, setDataStartRowIndex] = useState<number>(1);
  const [mapping, setMapping] = useState<BankColumnMapping | null>(null);
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const [pdfPasswordNeeded, setPdfPasswordNeeded] = useState<'none' | 'prompt' | 'wrong'>('none');
  const [pdfPassword, setPdfPassword] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [rowSelected, setRowSelected] = useState<Record<number, boolean>>({});
  const [rowCategory, setRowCategory] = useState<Record<number, string>>({});
  const [bulkCategoryId, setBulkCategoryId] = useState<string>(snapshot.defaults.expense.id);
  const [importing, setImporting] = useState(false);

  const existingSignatures: ExistingBankSignature[] = useMemo(
    () =>
      snapshot.bankBookEntries
        .filter((e) => e.voucherTypeCode === 'RECEIPT' || e.voucherTypeCode === 'PAYMENT')
        .map((e) => ({
          dateIso: e.dateIso,
          kind: e.voucherTypeCode === 'RECEIPT' ? 'receipt' : 'payment',
          amountPaise: e.amountPaise,
        })),
    [snapshot.bankBookEntries]
  );

  const receiptCategories = useMemo(
    () => [snapshot.defaults.sales, ...snapshot.customers],
    [snapshot.defaults.sales, snapshot.customers]
  );

  const paymentCategories = useMemo(
    () => [
      snapshot.defaults.expense,
      ...snapshot.expenseLedgers.filter((l) => l.id !== snapshot.defaults.expense.id),
      ...snapshot.suppliers,
    ],
    [snapshot.defaults.expense, snapshot.expenseLedgers, snapshot.suppliers]
  );

  const applyDetectedMatrix = (rows: unknown[][]) => {
    const detection = detectBankHeaderAndMapping(rows);
    setMatrixRows(rows);
    setHeaders([...detection.headers]);
    setDataStartRowIndex(detection.dataStartRowIndex);
    setMapping(detection.mapping);
    setShowColumnMapper(detection.confidence !== 'high');
    setRowSelected({});
    setRowCategory({});
  };

  const parsedResult = useMemo(() => {
    if (!mapping || matrixRows.length === 0) return null;
    return parseBankStatementRows(matrixRows, mapping, dataStartRowIndex, existingSignatures);
  }, [matrixRows, mapping, dataStartRowIndex, existingSignatures]);

  const effectiveRowSelected = (rowNumber: number, isDuplicate: boolean): boolean => {
    const explicit = rowSelected[rowNumber];
    if (explicit !== undefined) return explicit;
    return !isDuplicate;
  };

  const effectiveRowCategory = (rowNumber: number, kind: 'receipt' | 'payment'): string => {
    const explicit = rowCategory[rowNumber];
    if (explicit) return explicit;
    return kind === 'receipt' ? snapshot.defaults.sales.id : snapshot.defaults.expense.id;
  };

  const loadSheetByName = (wb: ParsedWorkbookData, name: string) => {
    const sheet = wb.sheets[name];
    if (!sheet) return;
    setSelectedSheetName(name);
    const combined: unknown[][] = [[...sheet.headers], ...sheet.rows.map((r) => [...r])];
    applyDetectedMatrix(combined);
  };

  const processPdfFile = async (file: File, pwd?: string) => {
    setUploadError(null);
    setPdfPasswordNeeded('none');
    setParseProgress(25);
    try {
      const { readBankStatementPdf } = await import('./pdfStatementReader');
      const outcome = await readBankStatementPdf(file, pwd);
      setParseProgress(null);

      if (outcome.status === 'password_required') {
        setPdfPasswordNeeded('prompt');
        return;
      }
      if (outcome.status === 'wrong_password') {
        setPdfPasswordNeeded('wrong');
        return;
      }
      if (outcome.status === 'scanned_pdf') {
        setUploadError(t('simple.bank.scannedPdfError'));
        return;
      }
      if (outcome.status === 'error') {
        setUploadError(outcome.message);
        return;
      }

      setWorkbookData(null);
      setSelectedSheetName('');
      applyDetectedMatrix(outcome.matrixRows);
    } catch (err) {
      setParseProgress(null);
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setActiveFile(file);
    setUploadError(null);
    setPdfPasswordNeeded('none');
    setPdfPassword('');
    setMatrixRows([]);
    setMapping(null);
    setWorkbookData(null);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.pdf')) {
      await processPdfFile(file);
      return;
    }

    setParseProgress(5);
    try {
      const { parseSpreadsheetInWorker } = await import('../import-export/spreadsheetParser');
      const wb = await parseSpreadsheetInWorker(file, (pct) => {
        setParseProgress(pct);
      });
      setParseProgress(null);
      setWorkbookData(wb);
      const firstSheet = wb.sheetNames[0];
      if (firstSheet) {
        loadSheetByName(wb, firstSheet);
      }
    } catch (err) {
      setParseProgress(null);
      setUploadError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUnlockPdf = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!activeFile) return;
    await processPdfFile(activeFile, pdfPassword);
  };

  const updateMapField = (field: keyof BankColumnMapping, colIdx: number) => {
    if (!mapping) return;
    setMapping({
      ...mapping,
      [field]: colIdx,
    });
  };

  const selectedTransactions = useMemo(() => {
    if (!parsedResult) return [];
    return parsedResult.transactions.filter((tx) => {
      const explicit = rowSelected[tx.rowNumber];
      return explicit !== undefined ? explicit : !tx.isDuplicate;
    });
  }, [parsedResult, rowSelected]);

  const handleSelectAll = (onlyNew: boolean) => {
    if (!parsedResult) return;
    const next: Record<number, boolean> = {};
    for (const tx of parsedResult.transactions) {
      next[tx.rowNumber] = onlyNew ? !tx.isDuplicate : true;
    }
    setRowSelected(next);
  };

  const handleBulkCategoryApply = () => {
    if (!parsedResult || !bulkCategoryId) return;
    const next = { ...rowCategory };
    for (const tx of parsedResult.transactions) {
      if (effectiveRowSelected(tx.rowNumber, tx.isDuplicate)) {
        next[tx.rowNumber] = bulkCategoryId;
      }
    }
    setRowCategory(next);
  };

  const handleImportSelected = async () => {
    if (!parsedResult || selectedTransactions.length === 0) return;
    setImporting(true);
    setUploadError(null);
    try {
      const payload = selectedTransactions.map((tx) => ({
        dateIso: tx.dateIso,
        kind: tx.kind,
        amountPaise: tx.amountPaise,
        narration: tx.narration,
        counterpartyLedgerId: effectiveRowCategory(tx.rowNumber, tx.kind),
      }));
      const res = await importSimpleBankTransactions(snapshot.workspace, selectedBankId, payload);
      setMatrixRows([]);
      setMapping(null);
      setActiveFile(null);
      await onChanged(t('simple.bank.importedSuccess', { count: res.importedCount }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const filteredBankEntries = useMemo(() => {
    return snapshot.bankBookEntries
      .filter((e) => e.dateIso >= fromDateIso && e.dateIso <= toDateIso)
      .map((e) => {
        const kind: 'receipt' | 'payment' = e.voucherTypeCode === 'RECEIPT' ? 'receipt' : 'payment';
        return {
          dateIso: e.dateIso,
          particulars: e.partyOrCategoryName,
          narration: e.narration,
          kind,
          amountPaise: e.amountPaise,
        };
      });
  }, [snapshot.bankBookEntries, fromDateIso, toDateIso]);

  const selectedBank =
    snapshot.bankLedgers.find((b) => b.id === selectedBankId) ?? snapshot.defaults.bank;

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    setExporting(format);
    try {
      const { exportSimpleBankBookExcel, exportSimpleBankBookPdf } =
        await import('./bankBookExport');
      const opts = {
        bankName: selectedBank.name,
        fromDateIso,
        toDateIso,
        rows: filteredBankEntries,
        labels: {
          title: t('simple.bank.title'),
          date: t('simple.form.dateLabel'),
          details: t('simple.bank.colNarration'),
          moneyIn: t('simple.actions.receiptShort'),
          moneyOut: t('simple.actions.paymentShort'),
          note: t('simple.form.noteLabel'),
          period: `${t('simple.bank.fromDate')} - ${t('simple.bank.toDate')}`,
        },
      };
      if (format === 'xlsx') {
        await exportSimpleBankBookExcel(opts);
      } else {
        await exportSimpleBankBookPdf(opts);
      }
    } finally {
      setExporting(null);
    }
  };

  const allBulkCategories = useMemo(
    () => [
      snapshot.defaults.expense,
      ...snapshot.expenseLedgers.filter((l) => l.id !== snapshot.defaults.expense.id),
      snapshot.defaults.sales,
      ...snapshot.customers,
      ...snapshot.suppliers,
    ],
    [snapshot]
  );

  return (
    <div className="space-y-4" data-testid="simple-bank-view">
      {/* Bank header + account balance */}
      <Card className="border-border shadow-sm">
        <CardHeader className="flex flex-row items-center gap-2 pb-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-[44px] min-w-[44px]"
            onClick={onBack}
            aria-label={t('simple.backToHome')}
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg">{t('simple.bank.title')}</CardTitle>
            <CardDescription>{t('simple.bank.subtitle')}</CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
            <div className="min-w-0 flex-1 space-y-1">
              <label htmlFor="simple-bank-select" className="block text-xs font-semibold">
                {t('simple.bank.accountsTitle')}
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  id="simple-bank-select"
                  value={selectedBankId}
                  onChange={(e) => {
                    setSelectedBankId(e.target.value);
                  }}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {snapshot.bankLedgers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-[44px]"
                  onClick={() => {
                    setShowAddBank(true);
                  }}
                >
                  <Plus className="mr-1 size-4" aria-hidden="true" />
                  {t('simple.actions.addNew')}
                </Button>
              </div>
            </div>

            <div className="text-right">
              <p className="text-xs text-muted-foreground">{t('simple.metrics.bankBalance')}</p>
              <p className="text-xl font-bold text-foreground">
                {formatINR(
                  snapshot.bankBalanceByLedgerId[selectedBankId] ?? snapshot.bankBalancePaise
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <ShieldCheck className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{t('simple.bank.privacyNote')}</span>
          </div>
        </CardContent>
      </Card>

      {/* Statement Upload Card */}
      <Card className="border-border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Upload className="size-4 text-primary" aria-hidden="true" />
            {t('simple.bank.uploadTitle')}
          </CardTitle>
          <CardDescription>{t('simple.bank.uploadHint')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary hover:bg-primary/10">
            <Upload className="size-4 shrink-0" aria-hidden="true" />
            <span>{activeFile ? activeFile.name : t('simple.bank.chooseFileBtn')}</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.pdf"
              className="sr-only"
              onChange={(e) => {
                void handleFileChange(e);
              }}
              data-testid="simple-bank-file-input"
            />
          </label>

          {parseProgress !== null && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${String(parseProgress)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">{String(parseProgress)}%</p>
            </div>
          )}

          {/* PDF Password Prompt */}
          {pdfPasswordNeeded !== 'none' && (
            <form
              onSubmit={(e) => {
                void handleUnlockPdf(e);
              }}
              className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-50 p-3 dark:bg-amber-950/30"
              data-testid="simple-bank-pdf-password-form"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="size-4 text-amber-700" aria-hidden="true" />
                <span>
                  {pdfPasswordNeeded === 'wrong'
                    ? t('simple.bank.pdfWrongPassword')
                    : t('simple.bank.pdfPasswordTitle')}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  type="password"
                  value={pdfPassword}
                  onChange={(e) => {
                    setPdfPassword(e.target.value);
                  }}
                  placeholder={t('simple.bank.pdfPasswordPlaceholder')}
                  className="h-11 min-w-0 flex-1 bg-background"
                  data-testid="simple-bank-pdf-password-input"
                />
                <Button type="submit" className="min-h-[44px]">
                  {t('simple.bank.unlockPdfBtn')}
                </Button>
              </div>
            </form>
          )}

          {uploadError && (
            <div
              className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
              data-testid="simple-bank-upload-error"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Multi-sheet selector */}
          {workbookData && workbookData.sheetNames.length > 1 && (
            <div className="space-y-1">
              <label htmlFor="simple-sheet-select" className="text-xs font-semibold">
                {t('simple.bank.sheetLabel')}
              </label>
              <select
                id="simple-sheet-select"
                value={selectedSheetName}
                onChange={(e) => {
                  loadSheetByName(workbookData, e.target.value);
                }}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                {workbookData.sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Column Mapper */}
          {mapping && headers.length > 0 && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
              <button
                type="button"
                className="flex min-h-[36px] w-full items-center justify-between text-left text-sm font-semibold text-primary"
                onClick={() => {
                  setShowColumnMapper((prev) => !prev);
                }}
                data-testid="simple-bank-mapper-toggle"
              >
                <span>{t('simple.bank.columnMatchTitle')}</span>
                <span>{showColumnMapper ? '▲' : '▼'}</span>
              </button>

              {showColumnMapper && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      ['dateCol', 'simple.bank.colDate'],
                      ['narrationCol', 'simple.bank.colNarration'],
                      ['creditCol', 'simple.bank.colCredit'],
                      ['debitCol', 'simple.bank.colDebit'],
                      ['amountCol', 'simple.bank.colAmount'],
                      ['balanceCol', 'simple.bank.colBalance'],
                    ] as const
                  ).map(([field, labelKey]) => (
                    <div key={field} className="space-y-1">
                      <label className="block text-xs font-medium text-muted-foreground">
                        {t(labelKey)}
                      </label>
                      <select
                        value={mapping[field]}
                        onChange={(e) => {
                          updateMapField(field, Number(e.target.value));
                        }}
                        className="h-11 w-full rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        <option value={-1}>{t('simple.bank.notUsed')}</option>
                        {headers.map((h, idx) => (
                          <option key={`${h}-${String(idx)}`} value={idx}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Parsed Preview & Balance Verification */}
          {parsedResult && (
            <div className="space-y-3" data-testid="simple-bank-preview">
              {/* Opening/Closing verification */}
              <div className="rounded-xl border border-border bg-muted/25 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>{t('simple.bank.balanceCheckTitle')}</span>
                  {parsedResult.balanceCheck.hasBalanceColumn && (
                    <Badge
                      variant={parsedResult.balanceCheck.matched ? 'default' : 'destructive'}
                      className="gap-1"
                    >
                      {parsedResult.balanceCheck.matched ? (
                        <>
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          {t('simple.bank.balanceMatched')}
                        </>
                      ) : (
                        t('simple.bank.balanceMismatch', {
                          diff: formatINR(Math.abs(parsedResult.balanceCheck.differencePaise ?? 0)),
                        })
                      )}
                    </Badge>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {parsedResult.balanceCheck.openingBalancePaise !== undefined && (
                    <div>
                      <span className="text-muted-foreground">{t('simple.bank.openingBal')}: </span>
                      <strong>{formatINR(parsedResult.balanceCheck.openingBalancePaise)}</strong>
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground">{t('simple.bank.totalIn')}: </span>
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {formatINR(parsedResult.balanceCheck.totalReceiptsPaise)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">{t('simple.bank.totalOut')}: </span>
                    <strong className="text-amber-700 dark:text-amber-300">
                      {formatINR(parsedResult.balanceCheck.totalPaymentsPaise)}
                    </strong>
                  </div>
                  {parsedResult.balanceCheck.statementClosingPaise !== undefined && (
                    <div>
                      <span className="text-muted-foreground">{t('simple.bank.closingBal')}: </span>
                      <strong>{formatINR(parsedResult.balanceCheck.statementClosingPaise)}</strong>
                    </div>
                  )}
                </div>
              </div>

              {parsedResult.transactions.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  {t('simple.bank.previewEmpty')}
                </p>
              ) : (
                <>
                  {/* Bulk select & bulk category bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[40px]"
                      onClick={() => {
                        handleSelectAll(false);
                      }}
                    >
                      {t('simple.bank.selectAll')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[40px]"
                      onClick={() => {
                        handleSelectAll(true);
                      }}
                    >
                      {t('simple.bank.selectNewOnly')}
                    </Button>

                    <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
                      <select
                        aria-label={t('simple.bank.bulkCategoryLabel')}
                        value={bulkCategoryId}
                        onChange={(e) => {
                          setBulkCategoryId(e.target.value);
                        }}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        {allBulkCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-[40px]"
                        onClick={handleBulkCategoryApply}
                      >
                        {t('simple.bank.applyBulkBtn')}
                      </Button>
                    </div>
                  </div>

                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {parsedResult.transactions.map((tx) => {
                      const checked = effectiveRowSelected(tx.rowNumber, tx.isDuplicate);
                      const catId = effectiveRowCategory(tx.rowNumber, tx.kind);
                      const catOptions =
                        tx.kind === 'receipt' ? receiptCategories : paymentCategories;

                      return (
                        <li key={tx.rowNumber} className="space-y-2 p-3 text-sm">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setRowSelected((prev) => ({
                                    ...prev,
                                    [tx.rowNumber]: e.target.checked,
                                  }));
                                }}
                                className="mt-1 size-5 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    variant="outline"
                                    className={
                                      tx.kind === 'receipt'
                                        ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                        : 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                                    }
                                  >
                                    {tx.kind === 'receipt'
                                      ? t('simple.actions.receiptShort')
                                      : t('simple.actions.paymentShort')}
                                  </Badge>
                                  <span className="text-xs text-muted-foreground">
                                    {formatDisplayDate(tx.dateIso)}
                                  </span>
                                  {tx.isDuplicate && (
                                    <Badge
                                      variant="destructive"
                                      data-testid="simple-bank-dup-badge"
                                    >
                                      {t('simple.bank.duplicateTag')}
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-0.5 break-words text-xs text-foreground">
                                  {tx.narration}
                                </p>
                              </div>
                            </label>

                            <span className="shrink-0 font-bold text-foreground">
                              {formatINR(tx.amountPaise)}
                            </span>
                          </div>

                          <div className="pl-7">
                            <select
                              value={catId}
                              onChange={(e) => {
                                setRowCategory((prev) => ({
                                  ...prev,
                                  [tx.rowNumber]: e.target.value,
                                }));
                              }}
                              className="h-10 w-full rounded-lg border border-input bg-background px-2 text-xs"
                            >
                              {catOptions.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <Button
                    type="button"
                    className="min-h-[48px] w-full text-base font-semibold"
                    disabled={importing || selectedTransactions.length === 0}
                    onClick={() => {
                      void handleImportSelected();
                    }}
                    data-testid="simple-bank-import-btn"
                  >
                    {importing
                      ? t('simple.actions.saving')
                      : t('simple.bank.importBtn', { count: selectedTransactions.length })}
                  </Button>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Download Bank Book (.xlsx + Devanagari .pdf) + Period entries */}
      <Card className="border-border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="size-4 text-primary" aria-hidden="true" />
            {t('simple.bank.downloadTitle')}
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="simple-bank-from" className="text-xs font-semibold">
                {t('simple.bank.fromDate')}
              </label>
              <Input
                id="simple-bank-from"
                type="date"
                value={fromDateIso}
                onChange={(e) => {
                  setFromDateIso(e.target.value);
                }}
                className="h-11"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="simple-bank-to" className="text-xs font-semibold">
                {t('simple.bank.toDate')}
              </label>
              <Input
                id="simple-bank-to"
                type="date"
                value={toDateIso}
                onChange={(e) => {
                  setToDateIso(e.target.value);
                }}
                className="h-11"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-[46px]"
              disabled={exporting !== null}
              onClick={() => {
                void handleExport('xlsx');
              }}
              data-testid="simple-bank-export-xlsx"
            >
              <FileSpreadsheet className="mr-1.5 size-4 text-emerald-600" aria-hidden="true" />
              {t('simple.bank.downloadExcel')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[46px]"
              disabled={exporting !== null}
              onClick={() => {
                void handleExport('pdf');
              }}
              data-testid="simple-bank-export-pdf"
            >
              <FileText className="mr-1.5 size-4 text-rose-600" aria-hidden="true" />
              {t('simple.bank.downloadPdf')}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            {t('simple.bank.entriesCount', { count: filteredBankEntries.length })}
          </p>

          {filteredBankEntries.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              {t('simple.bank.noBankEntries')}
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {filteredBankEntries.slice(0, 20).map((entry, idx) => (
                <li
                  key={`${entry.dateIso}-${String(idx)}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {entry.kind === 'receipt' ? (
                      <ArrowDownLeft
                        className="size-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowUpRight className="size-4 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{entry.particulars}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDisplayDate(entry.dateIso)}
                        {entry.narration ? ` • ${entry.narration}` : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-bold ${
                      entry.kind === 'receipt'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {entry.kind === 'receipt' ? '+' : '-'} {formatINR(entry.amountPaise)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {showAddBank && (
        <SimpleQuickPartyModal
          dbName={snapshot.workspace.dbName}
          kind="bank"
          onCreated={(ledger) => {
            setShowAddBank(false);
            setSelectedBankId(ledger.id);
            void onChanged(t('simple.form.partyAdded', { name: ledger.name }));
          }}
          onClose={() => {
            setShowAddBank(false);
          }}
        />
      )}
    </div>
  );
}
