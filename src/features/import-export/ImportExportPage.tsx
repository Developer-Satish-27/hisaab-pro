import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { computeAllLedgerBalances, isBankGroup } from '../../accounting/balances';
import { suggestBankMatches, type BankMatchSuggestion } from '../../accounting/brs';
import {
  autoDetectColumnMapping,
  cellToText,
  IMPORT_FIELD_SPECS,
  validateBankStatementImportRows,
  validateLedgerImportRows,
  validateStockItemImportRows,
  validateVoucherImportRows,
  type BankStatementImportDryRun,
  type LedgerImportDryRun,
  type StockItemImportDryRun,
  type VoucherImportDryRun,
} from '../../accounting/importEngine';
import type {
  FinancialYearRecord,
  GroupRecord,
  ImportBatchKind,
  ImportBatchRecord,
  LedgerRecord,
  StockGroupRecord,
  StockItemRecord,
  UnitRecord,
} from '../../accounting/types';
import { todayIso } from '../../core/dates';
import {
  commitBankStatementReconciliation,
  commitLedgerImport,
  commitStockItemImport,
  commitVoucherImport,
  getLockDate,
  listFinancialYears,
  listGroups,
  listImportBatches,
  listLedgers,
  listStockGroups,
  listStockItems,
  listUnits,
  listVouchersWithEntries,
  listVoucherTypes,
  undoImportBatch,
  undoLastImportBatch,
  type ImportCommitMode,
  type VoucherWithDetails,
} from '../../data/repositories';
import { getLedgerQuotaStatus } from '../../license/limits';
import { useEntitlement } from '../../license/useEntitlement';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from '../company/useCompany';
import {
  buildImportErrorReportWorkbook,
  buildImportTemplateWorkbook,
  buildLedgersWorkbook,
  buildVouchersRegisterWorkbook,
  downloadWorkbook,
  type ExcelMeta,
} from './excelExport';
import { parseSpreadsheetInWorker, type ParsedWorkbookData } from './spreadsheetParser';

type DryRunResult =
  LedgerImportDryRun | StockItemImportDryRun | VoucherImportDryRun | BankStatementImportDryRun;

export function ImportExportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isPremium } = useEntitlement();
  const [searchParams] = useSearchParams();
  const formatError = useDomainErrorMessage();
  const { activeCompany, loading: companyLoading, openWizard } = useCompany();

  const initialKind = ((): ImportBatchKind => {
    const k = searchParams.get('kind');
    if (k === 'parties' || k === 'vouchers' || k === 'bank_statement' || k === 'stock_items') {
      return k;
    }
    return 'ledgers';
  })();

  const [kind, setKind] = useState<ImportBatchKind>(initialKind);
  const [step, setStep] = useState<'upload' | 'sheet' | 'map' | 'dryrun' | 'done'>('upload');

  const [fys, setFys] = useState<FinancialYearRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [stockGroups, setStockGroups] = useState<StockGroupRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [bundles, setBundles] = useState<VoucherWithDetails[]>([]);
  const [batches, setBatches] = useState<ImportBatchRecord[]>([]);
  const [lockDateIso, setLockDateIso] = useState<string | null>(null);

  const [selectedBankId, setSelectedBankId] = useState('');
  const [parsing, setParsing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [rowsParsedCount, setRowsParsedCount] = useState(0);
  const [parsedWorkbook, setParsedWorkbook] = useState<ParsedWorkbookData | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [dryRun, setDryRun] = useState<DryRunResult | null>(null);
  const [brsSuggestions, setBrsSuggestions] = useState<BankMatchSuggestion[]>([]);
  const [commitMode, setCommitMode] = useState<ImportCommitMode>('atomic_strict');
  const [committing, setCommitting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [undoWarning, setUndoWarning] = useState<{
    readonly batchId: string;
    readonly voucherNumbers: readonly string[];
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!activeCompany) return;
    const [fyList, gList, lList, uList, sgList, siList, vBundles, batchList, lock] =
      await Promise.all([
        listFinancialYears(activeCompany.dbName),
        listGroups(activeCompany.dbName),
        listLedgers(activeCompany.dbName),
        listUnits(activeCompany.dbName),
        listStockGroups(activeCompany.dbName),
        listStockItems(activeCompany.dbName),
        listVouchersWithEntries(activeCompany.dbName),
        listImportBatches(activeCompany.dbName),
        getLockDate(activeCompany.dbName),
      ]);
    setFys(fyList);
    setGroups(gList);
    setLedgers(lList);
    setUnits(uList);
    setStockGroups(sgList);
    setStockItems(siList);
    setBundles(vBundles);
    setBatches(batchList);
    setLockDateIso(lock);

    const banks = lList.filter((l) => !l.isDeleted && isBankGroup(l.groupId, gList));
    setSelectedBankId((prev) => (banks.some((b) => b.id === prev) ? prev : (banks[0]?.id ?? '')));
  }, [activeCompany]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const bankLedgers = useMemo(
    () => ledgers.filter((l) => !l.isDeleted && isBankGroup(l.groupId, groups)),
    [groups, ledgers]
  );

  const currentSheet = useMemo(() => {
    if (!parsedWorkbook || !selectedSheetName) return null;
    return parsedWorkbook.sheets[selectedSheetName] ?? null;
  }, [parsedWorkbook, selectedSheetName]);

  const buildMeta = (reportTitle: string): ExcelMeta => {
    const activeFy = fys.find((f) => f.isActive) ?? fys[0];
    return {
      companyName: activeCompany?.name ?? 'HisaabPro',
      reportTitle,
      fromDateIso: activeFy?.startIso ?? activeCompany?.fyStartIso ?? todayIso(),
      toDateIso: activeFy?.endIso ?? todayIso(),
      labels: {
        period: t('financialReports.periodLabel'),
        particulars: t('financialReports.colParticulars'),
        opening: t('financialReports.colOpening'),
        debit: t('financialReports.colDebit'),
        credit: t('financialReports.colCredit'),
        closing: t('financialReports.colClosing'),
        liabilities: t('financialReports.balanceSheet.liabilities'),
        assets: t('financialReports.balanceSheet.assets'),
        amount: t('financialReports.colAmount'),
        grossProfit: t('financialReports.profitLoss.grossProfit'),
        grossLoss: t('financialReports.profitLoss.grossLoss'),
        netProfit: t('financialReports.profitLoss.netProfit'),
        netLoss: t('financialReports.profitLoss.netLoss'),
        total: t('financialReports.total'),
        date: t('ledgerVouchers.colDate'),
        voucherType: t('ledgerVouchers.colType'),
        voucherNo: t('ledgerVouchers.colVoucherNo'),
        runningBalance: t('ledgerVouchers.colRunning'),
      },
    };
  };

  const handleDownloadTemplate = async (targetKind: ImportBatchKind) => {
    const wb = await buildImportTemplateWorkbook(targetKind);
    await downloadWorkbook(wb, `hisaabpro-template-${targetKind}.xlsx`);
  };

  const handleExportLedgers = async () => {
    if (!activeCompany) return;
    const allVouchers = bundles.map((b) => b.voucher);
    const allEntries = bundles.flatMap((b) => [...b.entries]);
    const balMap = computeAllLedgerBalances(ledgers, allEntries, allVouchers, groups);
    const wb = await buildLedgersWorkbook(
      ledgers,
      groups,
      balMap,
      buildMeta(t('importExport.exportLedgersTitle'))
    );
    await downloadWorkbook(wb, 'hisaabpro-ledgers.xlsx');
  };

  const handleExportVouchers = async () => {
    if (!activeCompany) return;
    const ledgersById = new Map(ledgers.map((l) => [l.id, l]));
    const wb = await buildVouchersRegisterWorkbook(
      bundles,
      ledgersById,
      buildMeta(t('importExport.exportVouchersTitle'))
    );
    await downloadWorkbook(wb, 'hisaabpro-vouchers.xlsx');
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setDryRun(null);
    setParsing(true);
    setProgressPct(0);
    setRowsParsedCount(0);

    try {
      const parsed = await parseSpreadsheetInWorker(file, (pct, rowsParsed) => {
        setProgressPct(pct);
        setRowsParsedCount(rowsParsed);
      });
      setParsedWorkbook(parsed);
      const firstSheet = parsed.sheetNames[0] ?? '';
      setSelectedSheetName(firstSheet);
      const sheetObj = firstSheet ? parsed.sheets[firstSheet] : undefined;
      if (sheetObj) {
        setMapping(autoDetectColumnMapping(kind, sheetObj.headers));
      }
      setStep(parsed.sheetNames.length > 1 ? 'sheet' : 'map');
    } catch (err) {
      setErrorMsg(formatError(err));
      setParsedWorkbook(null);
    } finally {
      setParsing(false);
    }
  };

  const handleSelectSheet = (sheetName: string) => {
    setSelectedSheetName(sheetName);
    const sheetObj = parsedWorkbook?.sheets[sheetName];
    if (sheetObj) {
      setMapping(autoDetectColumnMapping(kind, sheetObj.headers));
    }
  };

  const handleRunValidation = () => {
    if (!activeCompany || !currentSheet) return;
    setErrorMsg(null);

    if (kind === 'ledgers' || kind === 'parties') {
      const quota = getLedgerQuotaStatus(ledgers, 1, isPremium);
      const slots = quota.isPremium ? null : quota.remaining;
      const result = validateLedgerImportRows({
        kind,
        rows: currentSheet.rows,
        mapping,
        groups,
        existingLedgers: ledgers,
        remainingFreeSlots: slots,
      });
      setDryRun(result);
      setCommitMode(result.errors.length > 0 ? 'skip_errors' : 'atomic_strict');
      setStep('dryrun');
      return;
    }

    if (kind === 'vouchers') {
      const existingVoucherKeys = new Set(
        bundles
          .filter((b) => !b.voucher.isDeleted)
          .map((b) => `${b.voucherType.code}__${b.voucher.voucherNumber.toLowerCase()}`)
      );
      const result = validateVoucherImportRows({
        rows: currentSheet.rows,
        mapping,
        company: activeCompany,
        financialYears: fys,
        groups,
        ledgers,
        existingVoucherNumbersByType: existingVoucherKeys,
        lockDateIso,
      });
      setDryRun(result);
      setCommitMode(result.errors.length > 0 ? 'skip_errors' : 'atomic_strict');
      setStep('dryrun');
      return;
    }

    if (kind === 'stock_items') {
      const result = validateStockItemImportRows({
        rows: currentSheet.rows,
        mapping,
        units,
        stockGroups,
        existingItems: stockItems,
      });
      setDryRun(result);
      setCommitMode(result.errors.length > 0 ? 'skip_errors' : 'atomic_strict');
      setStep('dryrun');
      return;
    }

    // bank_statement
    const result = validateBankStatementImportRows({
      rows: currentSheet.rows,
      mapping,
    });
    const unreconciledBankRows = bundles
      .filter((b) => !b.voucher.isDeleted && b.voucher.status === 'posted')
      .flatMap((b) =>
        b.entries
          .filter((entry) => entry.ledgerId === selectedBankId && !entry.bankDateIso)
          .map((entry) => ({
            entryId: entry.id,
            voucherId: b.voucher.id,
            voucherDateIso: b.voucher.dateIso,
            voucherNumber: b.voucher.voucherNumber,
            voucherTypeName: b.voucherType.name,
            referenceNo: b.voucher.referenceNo,
            particulars: '',
            narration: b.voucher.narration,
            side: entry.side,
            amountPaise: entry.amountPaise,
            bankDateIso: entry.bankDateIso,
            isReconciledAsOf: false,
          }))
      );
    const matches = suggestBankMatches({
      unreconciledEntries: unreconciledBankRows,
      statementLines: result.lines,
      dateWindowDays: 5,
    });
    setBrsSuggestions(matches);
    setDryRun(result);
    setCommitMode(result.errors.length > 0 ? 'skip_errors' : 'atomic_strict');
    setStep('dryrun');
  };

  const handleDownloadErrors = async () => {
    if (!activeCompany || !dryRun || dryRun.errors.length === 0) return;
    const wb = await buildImportErrorReportWorkbook(
      dryRun.errors,
      activeCompany.name,
      parsedWorkbook?.fileName ?? 'import'
    );
    await downloadWorkbook(wb, 'hisaabpro-import-errors.xlsx');
  };

  const handleCommit = async () => {
    if (!activeCompany || !dryRun || !parsedWorkbook || committing) return;
    setCommitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (dryRun.kind === 'bank_statement') {
        const res = await commitBankStatementReconciliation(activeCompany.dbName, {
          fileName: parsedWorkbook.fileName,
          totalRows: dryRun.totalRows,
          bankLedgerId: selectedBankId,
          statementLines: dryRun.lines,
          suggestions: brsSuggestions,
          dryRunErrorsCount: dryRun.errors.length,
        });
        setStatusMsg(
          t('importExport.commitSuccess', {
            imported: res.importedCount,
            skipped: res.skippedCount,
          })
        );
      } else if (dryRun.kind === 'vouchers') {
        await listVoucherTypes(activeCompany.dbName);
        const res = await commitVoucherImport(activeCompany.dbName, {
          fileName: parsedWorkbook.fileName,
          totalRows: dryRun.totalRows,
          duplicateSkippedVouchers: dryRun.duplicateSkippedVouchers,
          dryRunErrorsCount: dryRun.errors.length,
          mode: commitMode,
          vouchers: dryRun.validVouchers,
        });
        setStatusMsg(
          t('importExport.commitSuccess', {
            imported: res.importedCount,
            skipped: res.skippedCount,
          })
        );
      } else if (dryRun.kind === 'stock_items') {
        const res = await commitStockItemImport(activeCompany.dbName, {
          fileName: parsedWorkbook.fileName,
          totalRows: dryRun.totalRows,
          duplicateSkippedRows: dryRun.duplicateSkippedRows,
          dryRunErrorsCount: dryRun.errors.length,
          mode: commitMode,
          items: dryRun.validItems,
        });
        setStatusMsg(
          t('importExport.commitSuccess', {
            imported: res.importedCount,
            skipped: res.skippedCount,
          })
        );
      } else {
        const res = await commitLedgerImport(activeCompany.dbName, {
          kind: dryRun.kind,
          fileName: parsedWorkbook.fileName,
          totalRows: dryRun.totalRows,
          duplicateSkippedRows: dryRun.duplicateSkippedRows,
          limitSkippedRows: dryRun.limitSkippedRows,
          dryRunErrorsCount: dryRun.errors.length,
          mode: commitMode,
          items: dryRun.validItems,
        });
        setStatusMsg(
          t('importExport.commitSuccess', {
            imported: res.importedCount,
            skipped: res.skippedCount,
          })
        );
      }

      await loadData();
      setStep('done');
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setCommitting(false);
    }
  };

  const handleUndo = async (batchId?: string, forceCascade = false) => {
    if (!activeCompany) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setUndoWarning(null);
    try {
      const res = batchId
        ? await undoImportBatch(activeCompany.dbName, batchId, { forceCascade })
        : await undoLastImportBatch(activeCompany.dbName, { forceCascade });

      if (!res) {
        setStatusMsg(t('importExport.nothingToUndo'));
        return;
      }

      if (!res.undone && res.warningCode === 'DEPENDENT_VOUCHERS_EXIST') {
        setUndoWarning({
          batchId: res.batchId,
          voucherNumbers: res.dependentVoucherNumbers ?? [],
        });
        return;
      }

      if (res.undone) {
        setStatusMsg(t('importExport.undoSuccess', { count: res.affectedRecords }));
        await loadData();
      }
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  if (!companyLoading && !activeCompany) {
    return (
      <div className="page-card">
        <h1 className="page-title">{t('importExport.title')}</h1>
        <p className="page-subtitle">{t('vouchers.needCompany')}</p>
        <button type="button" className="icon-btn is-primary" onClick={openWizard}>
          {t('routes.companies.createBtn')}
        </button>
      </div>
    );
  }

  const hasCommittedBatch = batches.some((b) => b.status !== 'undone');
  const specs = IMPORT_FIELD_SPECS[kind];

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('importExport.title')}</h1>
          <p className="page-subtitle">{t('importExport.subtitle')}</p>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="icon-btn" onClick={() => void navigate('/utilities')}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{t('common.back')}</span>
          </button>
          {hasCommittedBatch && (
            <button
              type="button"
              className="icon-btn is-danger"
              onClick={() => void handleUndo()}
              data-testid="import-undo-last-btn"
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>{t('importExport.undoLastBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Export Bar */}
      <section className="settings-row" style={{ marginBottom: 16 }}>
        <div className="settings-row-info">
          <h2>{t('importExport.exportSectionTitle')}</h2>
          <p>{t('importExport.exportSectionDesc')}</p>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleExportLedgers()}
            data-testid="export-ledgers-xlsx-btn"
          >
            <FileSpreadsheet size={16} aria-hidden="true" />
            <span>{t('importExport.exportLedgersBtn')}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void handleExportVouchers()}
            data-testid="export-vouchers-xlsx-btn"
          >
            <FileSpreadsheet size={16} aria-hidden="true" />
            <span>{t('importExport.exportVouchersBtn')}</span>
          </button>
          <button type="button" className="icon-btn" onClick={() => void navigate('/reports')}>
            <span>{t('nav.reports')}</span>
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          className="error-banner"
          role="alert"
          style={{ marginBottom: 12 }}
          data-testid="import-error-banner"
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          className="placeholder-banner"
          role="status"
          style={{ marginBottom: 12 }}
          data-testid="import-status-banner"
        >
          <CheckCircle2
            size={16}
            aria-hidden="true"
            style={{ verticalAlign: 'middle', marginRight: 6 }}
          />
          {statusMsg}
        </div>
      )}
      {undoWarning && (
        <div
          className="warning-banner"
          role="alert"
          style={{ marginBottom: 12 }}
          data-testid="import-undo-warning"
        >
          <div style={{ marginBottom: 8 }}>
            <AlertTriangle
              size={16}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 6 }}
            />
            <strong>
              {t('importExport.undoDependentWarning', {
                vouchers: undoWarning.voucherNumbers.join(', '),
              })}
            </strong>
          </div>
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn is-danger"
              onClick={() => void handleUndo(undoWarning.batchId, true)}
              data-testid="import-undo-force-btn"
            >
              {t('importExport.undoForceBtn')}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setUndoWarning(null);
              }}
            >
              {t('routes.companies.cancelAction')}
            </button>
          </div>
        </div>
      )}

      {/* Wizard Steps Indicator */}
      <div className="segmented-group" style={{ marginBottom: 16 }}>
        {(['upload', 'sheet', 'map', 'dryrun', 'done'] as const).map((s, idx) => (
          <button
            key={s}
            type="button"
            className={`segment-btn${step === s ? ' is-active' : ''}`}
            disabled={s !== 'upload' && !parsedWorkbook}
            onClick={() => {
              if (s === 'upload' || parsedWorkbook) setStep(s);
            }}
          >
            {String(idx + 1)}. {t(`importExport.steps.${s}`)}
          </button>
        ))}
      </div>

      {/* Step 1: Upload & Template */}
      {step === 'upload' && (
        <div className="form-stack" data-testid="import-step-upload">
          <div className="form-grid">
            <label className="form-field">
              <span>{t('importExport.kindLabel')}</span>
              <select
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as ImportBatchKind;
                  setKind(next);
                  setParsedWorkbook(null);
                  setDryRun(null);
                }}
                data-testid="import-kind-select"
              >
                <option value="ledgers">{t('importExport.kinds.ledgers')}</option>
                <option value="parties">{t('importExport.kinds.parties')}</option>
                <option value="vouchers">{t('importExport.kinds.vouchers')}</option>
                <option value="stock_items">{t('importExport.kinds.stock_items')}</option>
                <option value="bank_statement">{t('importExport.kinds.bank_statement')}</option>
              </select>
            </label>

            {kind === 'bank_statement' && (
              <label className="form-field">
                <span>{t('financialReports.bankBook.selectAccount')}</span>
                <select
                  value={selectedBankId}
                  onChange={(e) => {
                    setSelectedBankId(e.target.value);
                  }}
                  data-testid="import-bank-select"
                >
                  {bankLedgers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <span>{t('importExport.templateHelp')}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void handleDownloadTemplate(kind)}
                data-testid="import-download-template-btn"
              >
                <Download size={16} aria-hidden="true" />
                <span>{t('importExport.downloadTemplateBtn')}</span>
              </button>
            </div>
          </div>

          <label className="form-field">
            <span>{t('importExport.chooseFileLabel')}</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={parsing}
              onChange={(e) => void handleFileChange(e)}
              data-testid="import-file-input"
            />
          </label>

          {parsing && (
            <div className="placeholder-banner" data-testid="import-progress-box">
              <div style={{ marginBottom: 6 }}>
                <Upload
                  size={15}
                  aria-hidden="true"
                  style={{ marginRight: 6, verticalAlign: 'middle' }}
                />
                {t('importExport.parsingProgress', { pct: progressPct, rows: rowsParsedCount })}
              </div>
              <progress value={progressPct} max={100} style={{ width: '100%' }} />
            </div>
          )}
        </div>
      )}

      {/* Step 2: Sheet Selection */}
      {step === 'sheet' && parsedWorkbook && (
        <div className="form-stack" data-testid="import-step-sheet">
          <label className="form-field">
            <span>{t('importExport.selectSheetLabel')}</span>
            <select
              value={selectedSheetName}
              onChange={(e) => {
                handleSelectSheet(e.target.value);
              }}
              data-testid="import-sheet-select"
            >
              {parsedWorkbook.sheetNames.map((name) => (
                <option key={name} value={name}>
                  {name} ({parsedWorkbook.sheets[name]?.rows.length ?? 0} rows)
                </option>
              ))}
            </select>
          </label>
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setStep('map');
              }}
              data-testid="import-sheet-next-btn"
            >
              {t('importExport.nextToMapBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Column Mapping */}
      {step === 'map' && currentSheet && (
        <div className="form-stack" data-testid="import-step-map">
          <p className="page-subtitle">
            {t('importExport.mappingHelp', {
              file: parsedWorkbook?.fileName ?? '',
              rows: currentSheet.rows.length,
            })}
          </p>

          <div className="form-grid">
            {specs.map((spec) => (
              <label key={spec.key} className="form-field">
                <span>
                  {t(`importExport.fields.${spec.key}`)}
                  {spec.required ? ' *' : ''}
                </span>
                <select
                  value={mapping[spec.key] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value === '' ? null : Number(e.target.value);
                    setMapping((prev) => ({ ...prev, [spec.key]: val }));
                  }}
                  data-testid={`import-map-${spec.key}`}
                >
                  <option value="">{t('importExport.unmappedOption')}</option>
                  {currentSheet.headers.map((h, idx) => (
                    <option key={`${h}_${String(idx)}`} value={idx}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {currentSheet.rows.length > 0 && (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {currentSheet.headers.map((h, idx) => (
                      <th key={`${h}_${String(idx)}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {currentSheet.rows.slice(0, 3).map((r, rIdx) => (
                    <tr key={rIdx}>
                      {currentSheet.headers.map((_, cIdx) => (
                        <td key={cIdx}>{cellToText(r[cIdx])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setStep('upload');
              }}
            >
              {t('common.back')}
            </button>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={handleRunValidation}
              data-testid="import-validate-btn"
            >
              {t('importExport.runValidationBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Step 4 & 5: Dry-Run Summary & Error Report */}
      {step === 'dryrun' && dryRun && (
        <div className="form-stack" data-testid="import-step-dryrun">
          <div
            className={`opening-summary-banner ${dryRun.errors.length === 0 ? 'is-balanced' : 'is-warning'}`}
            data-testid="import-dryrun-summary"
          >
            <div className="opening-summary-row">
              {dryRun.kind === 'bank_statement' ? (
                <>
                  <span>
                    {t('importExport.dryRunBankMatches')}:{' '}
                    <strong data-testid="dryrun-valid-count">{brsSuggestions.length}</strong> /{' '}
                    {dryRun.lines.length}
                  </span>
                  <span>
                    {t('importExport.dryRunErrors')}:{' '}
                    <strong data-testid="dryrun-err-count">{dryRun.errors.length}</strong>
                  </span>
                </>
              ) : dryRun.kind === 'vouchers' ? (
                <>
                  <span>
                    {t('importExport.dryRunNewVouchers')}:{' '}
                    <strong data-testid="dryrun-valid-count">{dryRun.validVouchers.length}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunDuplicate')}:{' '}
                    <strong data-testid="dryrun-dup-count">
                      {dryRun.duplicateSkippedVouchers}
                    </strong>
                  </span>
                  <span>
                    {t('importExport.dryRunErrors')}:{' '}
                    <strong data-testid="dryrun-err-count">{dryRun.errors.length}</strong>
                  </span>
                </>
              ) : dryRun.kind === 'stock_items' ? (
                <>
                  <span>
                    {t('importExport.dryRunNew')}:{' '}
                    <strong data-testid="dryrun-valid-count">{dryRun.validItems.length}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunDuplicate')}:{' '}
                    <strong data-testid="dryrun-dup-count">{dryRun.duplicateSkippedRows}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunErrors')}:{' '}
                    <strong data-testid="dryrun-err-count">{dryRun.errors.length}</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {t('importExport.dryRunNew')}:{' '}
                    <strong data-testid="dryrun-valid-count">{dryRun.validItems.length}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunDuplicate')}:{' '}
                    <strong data-testid="dryrun-dup-count">{dryRun.duplicateSkippedRows}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunLimit')}:{' '}
                    <strong data-testid="dryrun-limit-count">{dryRun.limitSkippedRows}</strong>
                  </span>
                  <span>
                    {t('importExport.dryRunErrors')}:{' '}
                    <strong data-testid="dryrun-err-count">{dryRun.errors.length}</strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {dryRun.kind !== 'bank_statement' && (
            <div className="segmented-group" role="radiogroup">
              <button
                type="button"
                className={`segment-btn${commitMode === 'atomic_strict' ? ' is-active' : ''}`}
                disabled={dryRun.errors.length > 0}
                onClick={() => {
                  setCommitMode('atomic_strict');
                }}
                data-testid="commit-mode-strict"
              >
                {t('importExport.modeStrict')}
              </button>
              <button
                type="button"
                className={`segment-btn${commitMode === 'skip_errors' ? ' is-active' : ''}`}
                onClick={() => {
                  setCommitMode('skip_errors');
                }}
                data-testid="commit-mode-skip"
              >
                {t('importExport.modeSkipErrors')}
              </button>
            </div>
          )}

          {dryRun.errors.length > 0 && (
            <div>
              <div className="toolbar-row" style={{ marginBottom: 8 }}>
                <strong>
                  {t('importExport.errorsTableTitle', { count: dryRun.errors.length })}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleDownloadErrors()}
                  data-testid="import-download-errors-btn"
                >
                  <Download size={15} aria-hidden="true" />
                  <span>{t('importExport.downloadErrorsBtn')}</span>
                </button>
              </div>
              <div className="table-scroll">
                <table className="data-table" data-testid="import-errors-table">
                  <thead>
                    <tr>
                      <th>{t('importExport.colRow')}</th>
                      <th>{t('importExport.colKey')}</th>
                      <th>{t('importExport.colReason')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dryRun.errors.slice(0, 20).map((err, i) => (
                      <tr key={`${String(err.rowNumber)}_${String(i)}`}>
                        <td>{err.rowNumber}</td>
                        <td>{err.keyLabel}</td>
                        <td>{err.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setStep('map');
              }}
            >
              {t('common.back')}
            </button>
            <button
              type="button"
              className="icon-btn is-primary"
              disabled={
                committing ||
                (commitMode === 'atomic_strict' && dryRun.errors.length > 0) ||
                (dryRun.kind === 'ledgers' && dryRun.validItems.length === 0) ||
                (dryRun.kind === 'parties' && dryRun.validItems.length === 0) ||
                (dryRun.kind === 'stock_items' && dryRun.validItems.length === 0) ||
                (dryRun.kind === 'vouchers' && dryRun.validVouchers.length === 0) ||
                (dryRun.kind === 'bank_statement' && brsSuggestions.length === 0)
              }
              onClick={() => void handleCommit()}
              data-testid="import-commit-btn"
            >
              {t('importExport.confirmImportBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Step 6: Committed Result */}
      {step === 'done' && (
        <div className="form-stack" data-testid="import-step-done">
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setStep('upload');
                setParsedWorkbook(null);
                setDryRun(null);
              }}
              data-testid="import-another-btn"
            >
              {t('importExport.importAnotherBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Import History */}
      {batches.length > 0 && (
        <section style={{ marginTop: 22 }}>
          <h2 className="section-title" style={{ marginBottom: 8 }}>
            {t('importExport.historyTitle')}
          </h2>
          <div className="table-scroll">
            <table className="data-table" data-testid="import-history-table">
              <thead>
                <tr>
                  <th>{t('importExport.colFile')}</th>
                  <th>{t('vouchers.typeLabel')}</th>
                  <th className="num-col">{t('importExport.colImported')}</th>
                  <th>{t('importExport.colStatus')}</th>
                  <th>{t('outstanding.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} data-testid={`import-batch-row-${b.id}`}>
                    <td>{b.fileName ?? b.id.slice(0, 8)}</td>
                    <td>{b.kind}</td>
                    <td className="num-col">{b.importedCount ?? b.totalRows}</td>
                    <td>
                      <span className={`status-chip${b.status === 'undone' ? ' is-gold' : ''}`}>
                        {b.status === 'undone'
                          ? t('importExport.statusUndone')
                          : t('importExport.statusCommitted')}
                      </span>
                    </td>
                    <td>
                      {b.status !== 'undone' && (
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => void handleUndo(b.id)}
                          data-testid={`undo-batch-btn-${b.kind}`}
                        >
                          {t('importExport.undoBtn')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
