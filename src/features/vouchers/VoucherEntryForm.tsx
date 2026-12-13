import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calculator, History, Plus, Printer, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { computeAllLedgerBalances, isBankGroup } from '../../accounting/balances';
import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_LEDGER_IDS } from '../../accounting/defaultLedgers';
import { isGroupInSubtree } from '../../accounting/groups';
import {
  calculateInvoiceGst,
  isInterStateSupply,
  resolvePlaceOfSupply,
} from '../../accounting/gst';
import { fromQtyMilli } from '../../accounting/stock/units';
import {
  computePriorFyTdsBaseForParty,
  computeTdsDeduction,
  resolveEffectiveTdsNature,
} from '../../accounting/tds';
import type {
  AuditLogRecord,
  BalanceSide,
  BillRefRecord,
  CompanyRecord,
  FinancialYearRecord,
  GodownRecord,
  GroupRecord,
  GstRateRuleRecord,
  GstRoundingPolicy,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  TaxLedgerRole,
  TdsEntryRecord,
  TdsNatureRecord,
  UnitRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../../accounting/types';
import {
  validateVoucher,
  type BillAllocationDraft,
  type VoucherEntryDraft,
  type VoucherGstLineDraft,
  type VoucherIssue,
  type VoucherTdsDraft,
} from '../../accounting/vouchers';
import { formatDisplayDate, isDateInRange, todayIso, type IsoDate } from '../../core/dates';
import { formatINR, fromPaise, toPaise, type Paise } from '../../core/money';
import { INDIAN_STATES } from '../../core/validation';
import {
  cancelVoucher,
  createStandardTaxLedgers,
  createVoucher,
  listAuditLogs,
  previewNextVoucherNumber,
  softDeleteVoucher,
  updateVoucher,
} from '../../data/repositories';
import { LedgerSelect } from '../../ui/components/LedgerSelect';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useShortcuts } from '../../ui/shortcuts';
import { LedgerFormModal } from '../masters/LedgerFormModal';
import { AmountKeypadModal } from './AmountKeypadModal';
import { AuditLogModal } from './AuditLogModal';
import { BillAllocationEditor, type BillAllocationUiRow } from './BillAllocationEditor';
import { LedgerBottomSheet } from './LedgerBottomSheet';
import { StockLinesSection } from './StockLinesSection';
import { compileStockLineDrafts, type StockLineUiRow } from './stockLineUtils';

interface EntryRowState {
  readonly key: string;
  readonly side: BalanceSide;
  readonly ledgerId: string;
  readonly amountText: string;
  readonly bankDateIso: string;
}

interface VoucherEntryFormProps {
  company: CompanyRecord;
  voucherTypeCode: VoucherTypeCode;
  financialYears: readonly FinancialYearRecord[];
  groups: readonly GroupRecord[];
  ledgers: readonly LedgerRecord[];
  voucherTypes: readonly VoucherTypeRecord[];
  allVouchers: readonly VoucherRecord[];
  allEntries: readonly VoucherEntryRecord[];
  allBillRefs?: readonly BillRefRecord[];
  units?: readonly UnitRecord[];
  godowns?: readonly GodownRecord[];
  stockItems?: readonly StockItemRecord[];
  allStockLines?: readonly StockLineRecord[];
  gstRates?: readonly GstRateRuleRecord[];
  tdsNatures?: readonly TdsNatureRecord[];
  allTdsEntries?: readonly TdsEntryRecord[];
  gstRoundingPolicy?: GstRoundingPolicy;
  gstDefaultRateBps?: number;
  lockDateIso: IsoDate | null;
  editingVoucher?: VoucherRecord | null;
  editingEntries?: readonly VoucherEntryRecord[];
  editingBillRefs?: readonly BillRefRecord[];
  editingStockLines?: readonly StockLineRecord[];
  editingGstLines?: readonly VoucherGstLineRecord[];
  editingTdsEntry?: TdsEntryRecord;
  initialPartyId?: string;
  onRefreshData: () => Promise<void>;
  onSavedSuccess?: (voucherNumber: string) => void;
}

const ALL_VOUCHER_TYPES: readonly VoucherTypeCode[] = [
  'CONTRA',
  'PAYMENT',
  'RECEIPT',
  'JOURNAL',
  'SALES',
  'PURCHASE',
  'CREDIT_NOTE',
  'DEBIT_NOTE',
  'STOCK_JOURNAL',
];

const INVOICE_TYPES = new Set<VoucherTypeCode>(['SALES', 'PURCHASE', 'CREDIT_NOTE', 'DEBIT_NOTE']);

function buildInitialStockRows(
  typeCode: VoucherTypeCode,
  stockItems: readonly StockItemRecord[],
  defaultGodownId: string,
  editingStockLines?: readonly StockLineRecord[]
): StockLineUiRow[] {
  if (editingStockLines && editingStockLines.length > 0) {
    return editingStockLines.map((line, idx) => ({
      key: `sl_edit_${String(idx)}_${line.id}`,
      stockItemId: line.stockItemId,
      godownId: line.godownId,
      direction: line.direction,
      qtyText: fromQtyMilli(line.enteredQtyMilli, 3),
      unitId: line.enteredUnitId,
      rateText: fromPaise(line.ratePaise),
      discountPctText: line.discountBps > 0 ? String(line.discountBps / 100) : '',
    }));
  }

  const firstItem = stockItems[0];
  const baseDir = typeCode === 'PURCHASE' || typeCode === 'CREDIT_NOTE' ? 'in' : 'out';
  if (typeCode === 'STOCK_JOURNAL') {
    return [
      {
        key: 'sl_out_1',
        stockItemId: firstItem?.id ?? '',
        godownId: defaultGodownId,
        direction: 'out',
        qtyText: '1',
        unitId: firstItem?.unitId ?? '',
        rateText:
          firstItem && firstItem.openingRatePaise > 0 ? fromPaise(firstItem.openingRatePaise) : '',
        discountPctText: '',
      },
      {
        key: 'sl_in_1',
        stockItemId: firstItem?.id ?? '',
        godownId: defaultGodownId,
        direction: 'in',
        qtyText: '1',
        unitId: firstItem?.unitId ?? '',
        rateText:
          firstItem && firstItem.openingRatePaise > 0 ? fromPaise(firstItem.openingRatePaise) : '',
        discountPctText: '',
      },
    ];
  }

  if (INVOICE_TYPES.has(typeCode)) {
    return [
      {
        key: 'sl_1',
        stockItemId: firstItem?.id ?? '',
        godownId: defaultGodownId,
        direction: baseDir,
        qtyText: '1',
        unitId: firstItem?.unitId ?? '',
        rateText:
          firstItem && firstItem.openingRatePaise > 0 ? fromPaise(firstItem.openingRatePaise) : '',
        discountPctText: '',
      },
    ];
  }

  return [];
}

function defaultDateForCompany(
  company: CompanyRecord,
  fys: readonly FinancialYearRecord[]
): IsoDate {
  const today = todayIso();
  const activeFy = fys.find((f) => f.isActive) ?? fys[0];
  if (
    activeFy &&
    isDateInRange(today, activeFy.startIso, activeFy.endIso) &&
    today >= company.booksBeginIso
  ) {
    return today;
  }
  return company.booksBeginIso >= (activeFy?.startIso ?? company.fyStartIso)
    ? company.booksBeginIso
    : (activeFy?.startIso ?? company.fyStartIso);
}

function findFirstGroupLedgerId(
  ledgers: readonly LedgerRecord[],
  groups: readonly GroupRecord[],
  groupId: string
): string {
  const match = ledgers.find((l) => !l.isDeleted && isGroupInSubtree(l.groupId, [groupId], groups));
  return match?.id ?? '';
}

function buildInitialRows(
  typeCode: VoucherTypeCode,
  ledgers: readonly LedgerRecord[],
  groups: readonly GroupRecord[],
  editingEntries?: readonly VoucherEntryRecord[],
  initialPartyId?: string
): EntryRowState[] {
  if (editingEntries && editingEntries.length >= 2) {
    const ledgerById = new Map(ledgers.map((l) => [l.id, l]));
    const nonTaxEntries = editingEntries.filter((e) => !ledgerById.get(e.ledgerId)?.taxLedgerRole);
    const chosen = nonTaxEntries.length >= 2 ? nonTaxEntries : editingEntries;
    return chosen.map((e, idx) => ({
      key: `row_${String(idx)}_${e.id}`,
      side: e.side,
      ledgerId: e.ledgerId,
      amountText: fromPaise(e.amountPaise),
      bankDateIso: e.bankDateIso ?? '',
    }));
  }

  const cashId = ledgers.some((l) => l.id === DEFAULT_LEDGER_IDS.CASH && !l.isDeleted)
    ? DEFAULT_LEDGER_IDS.CASH
    : '';
  const salesId = findFirstGroupLedgerId(ledgers, groups, DEFAULT_GROUP_IDS.SALES_ACCOUNTS);
  const purchaseId = findFirstGroupLedgerId(ledgers, groups, DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS);

  if (typeCode === 'PAYMENT') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: cashId, amountText: '', bankDateIso: '' },
    ];
  }
  if (typeCode === 'RECEIPT') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: cashId, amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
    ];
  }
  if (typeCode === 'SALES') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: salesId, amountText: '', bankDateIso: '' },
    ];
  }
  if (typeCode === 'PURCHASE') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: purchaseId, amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
    ];
  }
  if (typeCode === 'CREDIT_NOTE') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: salesId, amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
    ];
  }
  if (typeCode === 'DEBIT_NOTE') {
    return [
      { key: 'r1', side: 'Dr', ledgerId: initialPartyId ?? '', amountText: '', bankDateIso: '' },
      { key: 'r2', side: 'Cr', ledgerId: purchaseId, amountText: '', bankDateIso: '' },
    ];
  }
  return [
    { key: 'r1', side: 'Dr', ledgerId: '', amountText: '', bankDateIso: '' },
    { key: 'r2', side: 'Cr', ledgerId: '', amountText: '', bankDateIso: '' },
  ];
}

function buildInitialBillMap(
  rows: readonly EntryRowState[],
  editingBillRefs?: readonly BillRefRecord[]
): Record<string, BillAllocationUiRow[]> {
  if (!editingBillRefs || editingBillRefs.length === 0) return {};
  const map: Record<string, BillAllocationUiRow[]> = {};
  for (const row of rows) {
    const matched = editingBillRefs.filter(
      (b) => b.ledgerId === row.ledgerId && b.side === row.side
    );
    if (matched.length > 0) {
      map[row.key] = matched.map((b) => ({
        id: b.id,
        type: b.type,
        refName: b.refName,
        amountText: fromPaise(b.amountPaise),
        dueDateIso: b.dueDateIso,
      }));
    }
  }
  return map;
}

export function VoucherEntryForm({
  company,
  voucherTypeCode,
  financialYears,
  groups,
  ledgers,
  voucherTypes,
  allVouchers,
  allEntries,
  allBillRefs = [],
  units = [],
  godowns = [],
  stockItems = [],
  allStockLines = [],
  gstRates = [],
  tdsNatures = [],
  allTdsEntries = [],
  gstRoundingPolicy = 'invoice',
  gstDefaultRateBps = 1800,
  lockDateIso,
  editingVoucher,
  editingEntries,
  editingBillRefs,
  editingStockLines,
  editingGstLines = [],
  editingTdsEntry,
  initialPartyId,
  onRefreshData,
  onSavedSuccess,
}: VoucherEntryFormProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();
  const { registerHandlers } = useShortcuts();

  const formRef = useRef<HTMLFormElement | null>(null);
  const nextRowCounter = useRef(3);

  const [activeTypeCode, setActiveTypeCode] = useState<VoucherTypeCode>(voucherTypeCode);
  const [dateIso, setDateIso] = useState<IsoDate>(
    () => editingVoucher?.dateIso ?? defaultDateForCompany(company, financialYears)
  );
  const [voucherNumber, setVoucherNumber] = useState<string>(editingVoucher?.voucherNumber ?? '');
  const [referenceNo, setReferenceNo] = useState<string>(editingVoucher?.referenceNo ?? '');
  const [narration, setNarration] = useState<string>(editingVoucher?.narration ?? '');
  const [rows, setRows] = useState<EntryRowState[]>(() =>
    buildInitialRows(voucherTypeCode, ledgers, groups, editingEntries, initialPartyId)
  );
  const defaultGodownId = useMemo(
    () => godowns.find((g) => g.isDefault)?.id ?? godowns[0]?.id ?? '',
    [godowns]
  );
  const [invoiceMode, setInvoiceMode] = useState<'accounting' | 'item'>(() =>
    editingStockLines && editingStockLines.length > 0 && INVOICE_TYPES.has(voucherTypeCode)
      ? 'item'
      : 'accounting'
  );
  const [stockRows, setStockRows] = useState<StockLineUiRow[]>(() =>
    buildInitialStockRows(voucherTypeCode, stockItems, defaultGodownId, editingStockLines)
  );
  const hasGstTaxLedgers = useMemo(
    () => ledgers.some((l) => !l.isDeleted && l.taxLedgerRole && l.taxLedgerRole !== 'tds_payable'),
    [ledgers]
  );
  const [autoGstEnabled, setAutoGstEnabled] = useState<boolean>(() =>
    editingVoucher ? editingGstLines.length > 0 : company.features.enableGst && hasGstTaxLedgers
  );
  const [placeOfSupplyOverride, setPlaceOfSupplyOverride] = useState<string>(
    () => editingVoucher?.placeOfSupply ?? ''
  );
  const [isReverseCharge, setIsReverseCharge] = useState<boolean>(() =>
    Boolean(editingVoucher?.isReverseCharge)
  );
  const [applyRoundOff, setApplyRoundOff] = useState<boolean>(true);
  const [applyTds, setApplyTds] = useState<boolean>(() => Boolean(editingTdsEntry));
  const [selectedTdsNatureId, setSelectedTdsNatureId] = useState<string>(
    () => editingTdsEntry?.tdsNatureId ?? tdsNatures[0]?.id ?? ''
  );
  const [forceTdsDeduct, setForceTdsDeduct] = useState<boolean>(false);
  const [billAllocationsByRow, setBillAllocationsByRow] = useState<
    Record<string, BillAllocationUiRow[]>
  >(() =>
    buildInitialBillMap(
      buildInitialRows(voucherTypeCode, ledgers, groups, editingEntries),
      editingBillRefs
    )
  );
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3>(1);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastSavedVoucherId, setLastSavedVoucherId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Mobile pickers & modals
  const [sheetRowKey, setSheetRowKey] = useState<string | null>(null);
  const [keypadRowKey, setKeypadRowKey] = useState<string | null>(null);
  const [quickCreateRowKey, setQuickCreateRowKey] = useState<string | null>(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const isCancelled = editingVoucher?.status === 'cancelled';

  useEffect(() => {
    if (editingVoucher) {
      const vt = voucherTypes.find((item) => item.id === editingVoucher.voucherTypeId);
      if (vt) setActiveTypeCode(vt.code);
      setDateIso(editingVoucher.dateIso);
      setVoucherNumber(editingVoucher.voucherNumber);
      setReferenceNo(editingVoucher.referenceNo ?? '');
      setNarration(editingVoucher.narration);
      const nextRows = buildInitialRows(
        vt?.code ?? voucherTypeCode,
        ledgers,
        groups,
        editingEntries
      );
      setRows(nextRows);
      setBillAllocationsByRow(buildInitialBillMap(nextRows, editingBillRefs));
      const resolved = vt?.code ?? voucherTypeCode;
      setInvoiceMode(
        editingStockLines && editingStockLines.length > 0 && INVOICE_TYPES.has(resolved)
          ? 'item'
          : 'accounting'
      );
      setStockRows(buildInitialStockRows(resolved, stockItems, defaultGodownId, editingStockLines));
      setAutoGstEnabled(editingGstLines.length > 0);
      setPlaceOfSupplyOverride(editingVoucher.placeOfSupply ?? '');
      setIsReverseCharge(Boolean(editingVoucher.isReverseCharge));
      setApplyTds(Boolean(editingTdsEntry));
      if (editingTdsEntry) {
        setSelectedTdsNatureId(editingTdsEntry.tdsNatureId);
      }
      return;
    }
    setActiveTypeCode(voucherTypeCode);
    setRows(buildInitialRows(voucherTypeCode, ledgers, groups, undefined, initialPartyId));
    setBillAllocationsByRow({});
    setInvoiceMode('accounting');
    setStockRows(buildInitialStockRows(voucherTypeCode, stockItems, defaultGodownId));
    setAutoGstEnabled(company.features.enableGst && hasGstTaxLedgers);
    setPlaceOfSupplyOverride('');
    setIsReverseCharge(false);
    setApplyTds(false);
    setForceTdsDeduct(false);
    setReferenceNo('');
    setNarration('');
    setSubmitError(null);
  }, [
    company.features.enableGst,
    defaultGodownId,
    editingBillRefs,
    editingEntries,
    editingGstLines.length,
    editingStockLines,
    editingTdsEntry,
    editingVoucher,
    groups,
    hasGstTaxLedgers,
    initialPartyId,
    ledgers,
    stockItems,
    voucherTypeCode,
    voucherTypes,
  ]);

  useEffect(() => {
    if (editingVoucher) return;
    let active = true;
    void previewNextVoucherNumber(company.dbName, activeTypeCode, dateIso).then((preview) => {
      if (active) setVoucherNumber(preview);
    });
    return () => {
      active = false;
    };
  }, [activeTypeCode, company.dbName, dateIso, editingVoucher]);

  const balancesMap = useMemo(() => {
    const relevantVouchers = editingVoucher
      ? allVouchers.filter((v) => v.id !== editingVoucher.id)
      : allVouchers;
    const relevantEntries = editingVoucher
      ? allEntries.filter((e) => e.voucherId !== editingVoucher.id)
      : allEntries;
    return computeAllLedgerBalances(ledgers, relevantEntries, relevantVouchers, groups);
  }, [allEntries, allVouchers, editingVoucher, groups, ledgers]);

  const isStockJournal = activeTypeCode === 'STOCK_JOURNAL';
  const showItemInvoiceMode = INVOICE_TYPES.has(activeTypeCode) && invoiceMode === 'item';
  const useStockLines = isStockJournal || showItemInvoiceMode;

  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const itemsById = useMemo(() => new Map(stockItems.map((i) => [i.id, i])), [stockItems]);

  const compiledStock = useMemo(() => {
    if (!useStockLines) {
      return { drafts: [], totalInPaise: 0, totalOutPaise: 0 };
    }
    return compileStockLineDrafts(stockRows, itemsById, unitsById, defaultGodownId);
  }, [defaultGodownId, itemsById, stockRows, unitsById, useStockLines]);

  const itemInvoiceTotalPaise = compiledStock.totalInPaise + compiledStock.totalOutPaise;

  const existingStockQtyByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of stockItems) {
      if (!item.isDeleted) {
        map.set(item.id, item.openingQtyMilli);
      }
    }
    const activePostedIds = new Set(
      allVouchers
        .filter((v) => !v.isDeleted && v.status === 'posted' && v.id !== editingVoucher?.id)
        .map((v) => v.id)
    );
    for (const line of allStockLines) {
      if (!activePostedIds.has(line.voucherId)) continue;
      const prev = map.get(line.stockItemId) ?? 0;
      map.set(
        line.stockItemId,
        prev + (line.direction === 'in' ? line.baseQtyMilli : -line.baseQtyMilli)
      );
    }
    return map;
  }, [allStockLines, allVouchers, editingVoucher?.id, stockItems]);

  const isInvoiceVoucher = INVOICE_TYPES.has(activeTypeCode);
  const partyRowIndex = activeTypeCode === 'SALES' || activeTypeCode === 'DEBIT_NOTE' ? 0 : 1;
  const tradeRowIndex = partyRowIndex === 0 ? 1 : 0;
  const partyLedger = ledgers.find((l) => l.id === rows[partyRowIndex]?.ledgerId);
  const tradeLedger = ledgers.find((l) => l.id === rows[tradeRowIndex]?.ledgerId);

  const resolvedPlaceOfSupply = useMemo(
    () =>
      resolvePlaceOfSupply({
        explicitPlaceOfSupply: placeOfSupplyOverride || undefined,
        partyLedger,
        companyState: company.state,
      }),
    [company.state, partyLedger, placeOfSupplyOverride]
  );

  const taxLedgerByRole = useMemo(() => {
    const map = new Map<TaxLedgerRole, LedgerRecord>();
    for (const l of ledgers) {
      if (!l.isDeleted && l.taxLedgerRole) {
        map.set(l.taxLedgerRole, l);
      }
    }
    return map;
  }, [ledgers]);

  const invoiceGstCalc = useMemo(() => {
    if (!isInvoiceVoucher || !company.features.enableGst || !autoGstEnabled) {
      return null;
    }
    if (showItemInvoiceMode) {
      return calculateInvoiceGst({
        company,
        voucherTypeCode: activeTypeCode,
        voucherDateIso: dateIso,
        partyLedger,
        explicitPlaceOfSupply: resolvedPlaceOfSupply,
        isReverseCharge,
        roundingPolicy: gstRoundingPolicy,
        applyRoundOff,
        rateRules: gstRates,
        companyDefaultRateBps: gstDefaultRateBps,
        lines: compiledStock.drafts.map((d) => {
          const item = itemsById.get(d.stockItemId);
          return {
            taxablePaise: d.amountPaise,
            hsnCode: item?.hsnCode ?? tradeLedger?.hsnCode,
            stockItem: item,
            ledger: tradeLedger,
          };
        }),
      });
    }

    const rawTradeText =
      rows[tradeRowIndex]?.amountText.trim() || rows[partyRowIndex]?.amountText.trim() || '0';
    let baseTaxablePaise = 0;
    try {
      baseTaxablePaise = toPaise(rawTradeText);
    } catch {
      baseTaxablePaise = 0;
    }
    return calculateInvoiceGst({
      company,
      voucherTypeCode: activeTypeCode,
      voucherDateIso: dateIso,
      partyLedger,
      explicitPlaceOfSupply: resolvedPlaceOfSupply,
      isReverseCharge,
      roundingPolicy: gstRoundingPolicy,
      applyRoundOff,
      rateRules: gstRates,
      companyDefaultRateBps: gstDefaultRateBps,
      lines: [
        {
          taxablePaise: baseTaxablePaise,
          hsnCode: tradeLedger?.hsnCode,
          ledger: tradeLedger,
        },
      ],
    });
  }, [
    activeTypeCode,
    applyRoundOff,
    autoGstEnabled,
    company,
    compiledStock.drafts,
    dateIso,
    gstDefaultRateBps,
    gstRates,
    gstRoundingPolicy,
    isInvoiceVoucher,
    isReverseCharge,
    itemsById,
    partyLedger,
    partyRowIndex,
    resolvedPlaceOfSupply,
    rows,
    showItemInvoiceMode,
    tradeLedger,
    tradeRowIndex,
  ]);

  const missingTaxRolesForCalc = useMemo(() => {
    if (!invoiceGstCalc) return [] as TaxLedgerRole[];
    const needed: TaxLedgerRole[] = [];
    const isOutput = invoiceGstCalc.supplyDirection === 'output';
    const isRcmPurchase = !isOutput && invoiceGstCalc.isReverseCharge;
    if (invoiceGstCalc.totalCgstPaise > 0) {
      if (isOutput || isRcmPurchase) needed.push('cgst_output');
      if (!isOutput) needed.push('cgst_input');
    }
    if (invoiceGstCalc.totalSgstPaise > 0) {
      if (isOutput || isRcmPurchase) needed.push('sgst_output');
      if (!isOutput) needed.push('sgst_input');
    }
    if (invoiceGstCalc.totalIgstPaise > 0) {
      if (isOutput || isRcmPurchase) needed.push('igst_output');
      if (!isOutput) needed.push('igst_input');
    }
    if (invoiceGstCalc.totalCessPaise > 0) {
      if (isOutput || isRcmPurchase) needed.push('cess_output');
      if (!isOutput) needed.push('cess_input');
    }
    if (invoiceGstCalc.roundOffPaise !== 0) {
      needed.push('round_off');
    }
    return needed.filter((r) => !taxLedgerByRole.has(r));
  }, [invoiceGstCalc, taxLedgerByRole]);

  const tdsEligibleVoucher = activeTypeCode === 'PAYMENT' || activeTypeCode === 'JOURNAL';
  const tdsPartyRowIndex = activeTypeCode === 'PAYMENT' ? 0 : 1;
  const tdsPartyLedger = ledgers.find((l) => l.id === rows[tdsPartyRowIndex]?.ledgerId);
  const effectiveTdsNature = useMemo(() => {
    const targetId = selectedTdsNatureId || tdsPartyLedger?.defaultTdsNatureId || tdsNatures[0]?.id;
    if (!targetId) return undefined;
    return resolveEffectiveTdsNature({
      natureId: targetId,
      voucherDateIso: dateIso,
      natures: tdsNatures,
    });
  }, [dateIso, selectedTdsNatureId, tdsNatures, tdsPartyLedger?.defaultTdsNatureId]);

  const tdsCalculation = useMemo(() => {
    if (!tdsEligibleVoucher || !applyTds || !effectiveTdsNature) return null;
    const activeFy =
      financialYears.find((f) => isDateInRange(dateIso, f.startIso, f.endIso)) ?? financialYears[0];
    const priorFyGross =
      tdsPartyLedger && activeFy
        ? computePriorFyTdsBaseForParty({
            partyLedgerId: tdsPartyLedger.id,
            tdsNatureSection: effectiveTdsNature.section,
            fyStartIso: activeFy.startIso,
            fyEndIso: activeFy.endIso,
            existingEntries: allTdsEntries,
            activeVouchers: allVouchers,
            excludeVoucherId: editingVoucher?.id,
          })
        : 0;
    let grossPaise = 0;
    try {
      if (rows[0]?.amountText.trim()) grossPaise = toPaise(rows[0].amountText.trim());
    } catch {
      grossPaise = 0;
    }
    return computeTdsDeduction({
      nature: effectiveTdsNature,
      partyLedger: tdsPartyLedger,
      grossAmountPaise: grossPaise,
      priorFyGrossForPartyPaise: priorFyGross,
      forceDeduct: forceTdsDeduct,
    });
  }, [
    allTdsEntries,
    allVouchers,
    applyTds,
    dateIso,
    editingVoucher?.id,
    effectiveTdsNature,
    financialYears,
    forceTdsDeduct,
    rows,
    tdsEligibleVoucher,
    tdsPartyLedger,
  ]);

  const tdsPayableLedger = taxLedgerByRole.get('tds_payable');

  const compiledGstLinesPayload = useMemo<VoucherGstLineDraft[]>(() => {
    if (!invoiceGstCalc) return [];
    return invoiceGstCalc.lines.map((l, idx) => ({
      supplyDirection: invoiceGstCalc.supplyDirection,
      supplyType: invoiceGstCalc.supplyType,
      partyLedgerId: partyLedger?.id,
      partyGstin: partyLedger?.party?.gstin,
      partyRegistrationType: invoiceGstCalc.partyRegistrationType,
      placeOfSupply: invoiceGstCalc.placeOfSupply,
      isReverseCharge: invoiceGstCalc.isReverseCharge,
      hsnCode: l.hsnCode,
      taxablePaise: l.taxablePaise,
      gstRateBps: l.gstRateBps,
      cessRateBps: l.cessRateBps,
      cgstPaise: l.cgstPaise,
      sgstPaise: l.sgstPaise,
      igstPaise: l.igstPaise,
      cessPaise: l.cessPaise,
      roundOffPaise: idx === 0 ? invoiceGstCalc.roundOffPaise : 0,
    }));
  }, [invoiceGstCalc, partyLedger?.id, partyLedger?.party?.gstin]);

  const compiledTdsPayload = useMemo<VoucherTdsDraft | undefined>(() => {
    if (!tdsCalculation || !tdsPartyLedger || tdsCalculation.tdsAmountPaise <= 0) return undefined;
    return {
      tdsNatureId: tdsCalculation.tdsNatureId,
      section: tdsCalculation.section,
      partyLedgerId: tdsPartyLedger.id,
      expenseOrSourceLedgerId: activeTypeCode === 'JOURNAL' ? rows[0]?.ledgerId : undefined,
      grossAmountPaise: tdsCalculation.grossAmountPaise,
      tdsRateBps: tdsCalculation.appliedRateBps,
      tdsAmountPaise: tdsCalculation.tdsAmountPaise,
      withoutPan: tdsCalculation.withoutPan,
    };
  }, [activeTypeCode, rows, tdsCalculation, tdsPartyLedger]);

  const parsedDraftEntries = useMemo<VoucherEntryDraft[]>(() => {
    if (isStockJournal) return [];

    if (invoiceGstCalc && isInvoiceVoucher) {
      const partySide: BalanceSide =
        activeTypeCode === 'SALES' || activeTypeCode === 'DEBIT_NOTE' ? 'Dr' : 'Cr';
      const tradeSide: BalanceSide = partySide === 'Dr' ? 'Cr' : 'Dr';
      const isRcmPurchase =
        invoiceGstCalc.supplyDirection === 'input' && invoiceGstCalc.isReverseCharge;
      const partyAmountPaise: Paise = isRcmPurchase
        ? invoiceGstCalc.totalTaxablePaise
        : invoiceGstCalc.grandTotalPaise;

      const out: VoucherEntryDraft[] = [];
      const pRow = rows[partyRowIndex];
      const tRow = rows[tradeRowIndex];
      if (partySide === 'Dr') {
        if (pRow) {
          out.push({
            ledgerId: pRow.ledgerId,
            amountPaise: partyAmountPaise,
            side: 'Dr',
            bankDateIso: pRow.bankDateIso.trim() || undefined,
          });
        }
        if (tRow) {
          out.push({
            ledgerId: tRow.ledgerId,
            amountPaise: invoiceGstCalc.totalTaxablePaise,
            side: 'Cr',
          });
        }
      } else {
        if (tRow) {
          out.push({
            ledgerId: tRow.ledgerId,
            amountPaise: invoiceGstCalc.totalTaxablePaise,
            side: 'Dr',
          });
        }
        if (pRow) {
          out.push({
            ledgerId: pRow.ledgerId,
            amountPaise: partyAmountPaise,
            side: 'Cr',
            bankDateIso: pRow.bankDateIso.trim() || undefined,
          });
        }
      }

      const pushTaxRole = (role: TaxLedgerRole, amountPaise: Paise, side: BalanceSide) => {
        if (amountPaise <= 0) return;
        const ledger = taxLedgerByRole.get(role);
        if (ledger) {
          out.push({ ledgerId: ledger.id, amountPaise, side });
        }
      };

      if (invoiceGstCalc.supplyDirection === 'output') {
        pushTaxRole('cgst_output', invoiceGstCalc.totalCgstPaise, tradeSide);
        pushTaxRole('sgst_output', invoiceGstCalc.totalSgstPaise, tradeSide);
        pushTaxRole('igst_output', invoiceGstCalc.totalIgstPaise, tradeSide);
        pushTaxRole('cess_output', invoiceGstCalc.totalCessPaise, tradeSide);
      } else if (isRcmPurchase) {
        pushTaxRole('cgst_input', invoiceGstCalc.totalCgstPaise, 'Dr');
        pushTaxRole('sgst_input', invoiceGstCalc.totalSgstPaise, 'Dr');
        pushTaxRole('igst_input', invoiceGstCalc.totalIgstPaise, 'Dr');
        pushTaxRole('cess_input', invoiceGstCalc.totalCessPaise, 'Dr');
        pushTaxRole('cgst_output', invoiceGstCalc.totalCgstPaise, 'Cr');
        pushTaxRole('sgst_output', invoiceGstCalc.totalSgstPaise, 'Cr');
        pushTaxRole('igst_output', invoiceGstCalc.totalIgstPaise, 'Cr');
        pushTaxRole('cess_output', invoiceGstCalc.totalCessPaise, 'Cr');
      } else {
        pushTaxRole('cgst_input', invoiceGstCalc.totalCgstPaise, tradeSide);
        pushTaxRole('sgst_input', invoiceGstCalc.totalSgstPaise, tradeSide);
        pushTaxRole('igst_input', invoiceGstCalc.totalIgstPaise, tradeSide);
        pushTaxRole('cess_input', invoiceGstCalc.totalCessPaise, tradeSide);
      }

      if (!isRcmPurchase && invoiceGstCalc.roundOffPaise !== 0) {
        const roLedger = taxLedgerByRole.get('round_off');
        if (roLedger) {
          const roSide: BalanceSide = invoiceGstCalc.roundOffPaise > 0 ? tradeSide : partySide;
          out.push({
            ledgerId: roLedger.id,
            amountPaise: Math.abs(invoiceGstCalc.roundOffPaise),
            side: roSide,
          });
        }
      }
      return out;
    }

    if (showItemInvoiceMode) {
      return rows.slice(0, 2).map((row) => ({
        ledgerId: row.ledgerId,
        amountPaise: itemInvoiceTotalPaise,
        side: row.side,
        bankDateIso: row.bankDateIso.trim() || undefined,
      }));
    }

    if (
      tdsEligibleVoucher &&
      tdsCalculation &&
      tdsCalculation.tdsAmountPaise > 0 &&
      tdsPayableLedger &&
      rows.length >= 2
    ) {
      const r0 = rows[0];
      const r1 = rows[1];
      if (r0 && r1) {
        return [
          {
            ledgerId: r0.ledgerId,
            amountPaise: tdsCalculation.grossAmountPaise,
            side: 'Dr',
            bankDateIso: r0.bankDateIso.trim() || undefined,
          },
          {
            ledgerId: r1.ledgerId,
            amountPaise: tdsCalculation.netPayablePaise,
            side: 'Cr',
            bankDateIso: r1.bankDateIso.trim() || undefined,
          },
          {
            ledgerId: tdsPayableLedger.id,
            amountPaise: tdsCalculation.tdsAmountPaise,
            side: 'Cr',
          },
        ];
      }
    }

    return rows.map((row) => {
      let amountPaise = 0;
      try {
        if (row.amountText.trim() !== '') {
          amountPaise = toPaise(row.amountText);
        }
      } catch {
        amountPaise = 0;
      }
      return {
        ledgerId: row.ledgerId,
        amountPaise,
        side: row.side,
        bankDateIso: row.bankDateIso.trim() || undefined,
      };
    });
  }, [
    activeTypeCode,
    invoiceGstCalc,
    isInvoiceVoucher,
    isStockJournal,
    itemInvoiceTotalPaise,
    partyRowIndex,
    rows,
    showItemInvoiceMode,
    taxLedgerByRole,
    tdsCalculation,
    tdsEligibleVoucher,
    tdsPayableLedger,
    tradeRowIndex,
  ]);

  const compiledBillAllocations = useMemo<BillAllocationDraft[]>(() => {
    const out: BillAllocationDraft[] = [];
    for (const row of rows) {
      const uiRows = billAllocationsByRow[row.key];
      if (!uiRows || uiRows.length === 0 || !row.ledgerId) continue;
      for (const item of uiRows) {
        let amt = 0;
        try {
          if (item.amountText.trim() !== '') amt = toPaise(item.amountText);
        } catch {
          amt = 0;
        }
        out.push({
          ledgerId: row.ledgerId,
          side: row.side,
          type: item.type,
          refName: item.refName,
          amountPaise: amt,
          dueDateIso: item.dueDateIso,
        });
      }
    }
    return out;
  }, [billAllocationsByRow, rows]);

  const validation = useMemo(() => {
    return validateVoucher(
      {
        voucherTypeCode: activeTypeCode,
        dateIso,
        voucherNumber,
        referenceNo,
        narration,
        entries: parsedDraftEntries,
        billAllocations: compiledBillAllocations.length > 0 ? compiledBillAllocations : undefined,
        stockLines: useStockLines ? compiledStock.drafts : undefined,
      },
      {
        company,
        financialYears,
        groups,
        ledgers,
        existingBalances: balancesMap,
        stockItems,
        godowns,
        existingStockQtyByItem,
        lockDateIso,
      }
    );
  }, [
    activeTypeCode,
    balancesMap,
    company,
    compiledBillAllocations,
    compiledStock.drafts,
    dateIso,
    existingStockQtyByItem,
    financialYears,
    godowns,
    groups,
    ledgers,
    lockDateIso,
    narration,
    parsedDraftEntries,
    referenceNo,
    stockItems,
    useStockLines,
    voucherNumber,
  ]);

  const formatIssue = useCallback(
    (issue: VoucherIssue): string => {
      return t(`vouchers.issues.${issue.code}`, {
        ledger: issue.ledgerName ?? '',
      });
    },
    [t]
  );

  const handleSave = useCallback(async () => {
    if (isCancelled || saving) return;
    setSubmitError(null);
    setStatusMessage(null);

    if (!validation.valid) {
      const firstErr = validation.errors[0];
      setSubmitError(firstErr ? formatIssue(firstErr) : t('vouchers.issues.UNBALANCED_VOUCHER'));
      return;
    }

    setSaving(true);
    try {
      const draft = {
        voucherTypeCode: activeTypeCode,
        dateIso,
        voucherNumber: voucherNumber.trim() || undefined,
        referenceNo,
        narration,
        entries: parsedDraftEntries,
        billAllocations: compiledBillAllocations.length > 0 ? compiledBillAllocations : undefined,
        stockLines: useStockLines ? compiledStock.drafts : undefined,
        placeOfSupply: isInvoiceVoucher ? resolvedPlaceOfSupply : undefined,
        isReverseCharge: isInvoiceVoucher ? isReverseCharge : undefined,
        companyGstTypeSnapshot: isInvoiceVoucher ? company.gstRegistrationType : undefined,
        gstLines: compiledGstLinesPayload.length > 0 ? compiledGstLinesPayload : undefined,
        tdsEntry: compiledTdsPayload,
      };

      const result = editingVoucher
        ? await updateVoucher(company.dbName, editingVoucher.id, draft)
        : await createVoucher(company.dbName, draft);

      await onRefreshData();
      const savedMsg = t('vouchers.savedToast', { number: result.voucher.voucherNumber });
      setStatusMessage(savedMsg);
      setLastSavedVoucherId(result.voucher.id);
      onSavedSuccess?.(result.voucher.voucherNumber);

      if (!editingVoucher) {
        setNarration('');
        setReferenceNo('');
        setRows(buildInitialRows(activeTypeCode, ledgers, groups));
        setStockRows(buildInitialStockRows(activeTypeCode, stockItems, defaultGodownId));
        setBillAllocationsByRow({});
        setMobileStep(1);
        const nextPreview = await previewNextVoucherNumber(company.dbName, activeTypeCode, dateIso);
        setVoucherNumber(nextPreview);
      }
    } catch (err) {
      setSubmitError(formatError(err));
    } finally {
      setSaving(false);
    }
  }, [
    activeTypeCode,
    company.dbName,
    company.gstRegistrationType,
    compiledBillAllocations,
    compiledGstLinesPayload,
    compiledStock.drafts,
    compiledTdsPayload,
    dateIso,
    defaultGodownId,
    editingVoucher,
    formatError,
    formatIssue,
    groups,
    isCancelled,
    isInvoiceVoucher,
    isReverseCharge,
    ledgers,
    narration,
    onRefreshData,
    onSavedSuccess,
    parsedDraftEntries,
    referenceNo,
    resolvedPlaceOfSupply,
    saving,
    stockItems,
    t,
    useStockLines,
    validation.errors,
    validation.valid,
    voucherNumber,
  ]);

  const handleCancelVoucher = useCallback(async () => {
    if (!editingVoucher || isCancelled) return;
    setSubmitError(null);
    try {
      await cancelVoucher(company.dbName, editingVoucher.id);
      await onRefreshData();
      void navigate('/reports/day-book');
    } catch (err) {
      setSubmitError(formatError(err));
    }
  }, [company.dbName, editingVoucher, formatError, isCancelled, navigate, onRefreshData]);

  const handleDeleteVoucher = useCallback(async () => {
    if (!editingVoucher) return;
    setSubmitError(null);
    try {
      await softDeleteVoucher(company.dbName, editingVoucher.id);
      await onRefreshData();
      void navigate('/reports/day-book');
    } catch (err) {
      setSubmitError(formatError(err));
    }
  }, [company.dbName, editingVoucher, formatError, navigate, onRefreshData]);

  useEffect(() => {
    return registerHandlers({
      'action.accept': () => {
        void handleSave();
      },
      'action.cancel': () => {
        void handleCancelVoucher();
      },
      'action.delete': () => {
        void handleDeleteVoucher();
      },
    });
  }, [handleCancelVoucher, handleDeleteVoucher, handleSave, registerHandlers]);

  const handleFormSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void handleSave();
  };

  /**
   * Keyboard-first navigation: Enter agle focusable field par le jata hai.
   */
  const handleFormKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.tagName === 'BUTTON' || target.tagName === 'TEXTAREA') return;

    const container = formRef.current;
    if (!container) return;
    e.preventDefault();

    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), select:not([disabled]), button[data-voucher-focus="true"]:not([disabled])'
      )
    ).filter((el) => el.offsetParent !== null);

    const idx = focusables.indexOf(target);
    if (idx >= 0 && idx + 1 < focusables.length) {
      focusables[idx + 1]?.focus();
    }
  };

  const addEntryRow = () => {
    const id = nextRowCounter.current++;
    const diff = validation.totalDrPaise - validation.totalCrPaise;
    const nextSide: BalanceSide = diff > 0 ? 'Cr' : 'Dr';
    const nextAmount = diff !== 0 ? fromPaise(Math.abs(diff)) : '';
    setRows((prev) => [
      ...prev,
      {
        key: `r_${String(id)}`,
        side: nextSide,
        ledgerId: '',
        amountText: nextAmount,
        bankDateIso: '',
      },
    ]);
  };

  const removeEntryRow = (key: string) => {
    if (rows.length <= 2) return;
    setRows((prev) => prev.filter((r) => r.key !== key));
  };

  const updateRow = (key: string, patch: Partial<EntryRowState>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const openAuditHistory = async () => {
    if (!editingVoucher) return;
    const logs = await listAuditLogs(company.dbName, editingVoucher.id);
    setAuditLogs(logs);
    setAuditModalOpen(true);
  };

  const typeLabelMap: Record<VoucherTypeCode, string> = {
    CONTRA: t('routes.vouchers.types.contra'),
    PAYMENT: t('routes.vouchers.types.payment'),
    RECEIPT: t('routes.vouchers.types.receipt'),
    JOURNAL: t('routes.vouchers.types.journal'),
    SALES: t('routes.vouchers.types.sales'),
    PURCHASE: t('routes.vouchers.types.purchase'),
    CREDIT_NOTE: t('routes.vouchers.types.creditNote'),
    DEBIT_NOTE: t('routes.vouchers.types.debitNote'),
    STOCK_JOURNAL: t('routes.vouchers.types.stockJournal'),
  };

  const sheetRow = rows.find((r) => r.key === sheetRowKey) ?? null;
  const keypadRow = rows.find((r) => r.key === keypadRowKey) ?? null;
  const difference = Math.abs(validation.totalDrPaise - validation.totalCrPaise);

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {editingVoucher
              ? t('vouchers.editTitle', { type: typeLabelMap[activeTypeCode] })
              : t('vouchers.createTitle', { type: typeLabelMap[activeTypeCode] })}
          </h1>
          <p className="page-subtitle">{t('vouchers.keyboardTip')}</p>
        </div>

        <div className="toolbar-actions">
          {isCancelled && (
            <Badge variant="secondary" className="status-chip is-gold">
              {t('vouchers.cancelledBadge')}
            </Badge>
          )}
          {editingVoucher && (
            <>
              {INVOICE_TYPES.has(activeTypeCode) && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={() => void navigate(`/vouchers/print/${editingVoucher.id}`)}
                  data-testid="voucher-print-invoice-btn"
                >
                  <Printer size={16} aria-hidden="true" />
                  <span>{t('invoicePrint.printInvoiceBtn')}</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => void openAuditHistory()}
                data-testid="voucher-audit-btn"
              >
                <History size={16} aria-hidden="true" />
                <span>{t('vouchers.viewAuditBtn')}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {isCancelled && (
        <div className="warning-banner" style={{ marginBottom: 12 }}>
          {t('vouchers.cancelledReadonly')}
        </div>
      )}

      {/* Mobile Step Indicator */}
      <div className="mobile-step-bar" role="tablist" aria-label={t('vouchers.typeLabel')}>
        {([1, 2, 3] as const).map((step) => {
          const labelKey =
            step === 1
              ? 'vouchers.mobile.stepType'
              : step === 2
                ? 'vouchers.mobile.stepEntries'
                : 'vouchers.mobile.stepReview';
          return (
            <button
              key={step}
              type="button"
              role="tab"
              aria-selected={mobileStep === step}
              className={`segment-btn${mobileStep === step ? ' is-active' : ''}`}
              onClick={() => {
                setMobileStep(step);
              }}
            >
              {t(labelKey)}
            </button>
          );
        })}
      </div>

      <form
        ref={formRef}
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
        className="form-stack"
        data-testid="voucher-entry-form"
      >
        {submitError && (
          <div className="error-banner" role="alert" data-testid="voucher-submit-error">
            {submitError}
          </div>
        )}
        {statusMessage && (
          <div className="placeholder-banner" role="status" data-testid="voucher-saved-banner">
            <div className="toolbar-row">
              <span>{statusMessage}</span>
              {lastSavedVoucherId && INVOICE_TYPES.has(activeTypeCode) && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={() => void navigate(`/vouchers/print/${lastSavedVoucherId}`)}
                  data-testid="voucher-saved-print-btn"
                >
                  <Printer size={15} aria-hidden="true" />
                  <span>{t('invoicePrint.printInvoiceBtn')}</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Step 1: Type, Date, Voucher No, Ref No */}
        <section className={`voucher-step-section${mobileStep === 1 ? ' is-mobile-active' : ''}`}>
          <div className="form-grid voucher-meta-grid">
            <label className="form-field">
              <span>{t('vouchers.typeLabel')}</span>
              <select
                disabled={isCancelled || Boolean(editingVoucher)}
                value={activeTypeCode}
                onChange={(e) => {
                  const next = e.target.value as VoucherTypeCode;
                  setActiveTypeCode(next);
                  if (!editingVoucher) {
                    const slug = next.toLowerCase().replace('_', '-');
                    void navigate(`/vouchers/${slug}`);
                  }
                }}
                data-testid="voucher-type-select"
              >
                {ALL_VOUCHER_TYPES.map((code) => (
                  <option key={code} value={code}>
                    {typeLabelMap[code]}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>
                {t('vouchers.dateLabel')} (
                {t('vouchers.displayDate', { date: formatDisplayDate(dateIso) })})
              </span>
              <input
                type="date"
                required
                disabled={isCancelled}
                value={dateIso}
                onChange={(e) => {
                  setDateIso(e.target.value);
                }}
                data-testid="voucher-date-input"
              />
            </label>

            <label className="form-field">
              <span>{t('vouchers.numberLabel')}</span>
              <input
                type="text"
                disabled={isCancelled}
                value={voucherNumber}
                onChange={(e) => {
                  setVoucherNumber(e.target.value);
                }}
                data-testid="voucher-number-input"
              />
            </label>

            <label className="form-field">
              <span>{t('vouchers.referenceNoLabel')}</span>
              <input
                type="text"
                disabled={isCancelled}
                value={referenceNo}
                onChange={(e) => {
                  setReferenceNo(e.target.value);
                }}
                placeholder={t('vouchers.referencePlaceholder')}
                data-testid="voucher-ref-input"
              />
            </label>
          </div>

          <div className="mobile-step-nav">
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setMobileStep(2);
              }}
            >
              {t('vouchers.mobile.nextStep')}
            </button>
          </div>
        </section>

        {/* Step 2: Double-entry lines & Item Invoice / Stock Journal lines */}
        <section className={`voucher-step-section${mobileStep === 2 ? ' is-mobile-active' : ''}`}>
          {INVOICE_TYPES.has(activeTypeCode) && company.features.enableInventory && (
            <div className="toolbar-row" style={{ marginBottom: 12 }}>
              <span className="ledger-alias">{t('inventory.invoiceModeLabel')}</span>
              <div className="segmented-group" role="group">
                <button
                  type="button"
                  className={`segment-btn${invoiceMode === 'accounting' ? ' is-active' : ''}`}
                  disabled={isCancelled}
                  onClick={() => {
                    setInvoiceMode('accounting');
                  }}
                  data-testid="voucher-mode-accounting"
                >
                  {t('inventory.modes.accounting')}
                </button>
                <button
                  type="button"
                  className={`segment-btn${invoiceMode === 'item' ? ' is-active' : ''}`}
                  disabled={isCancelled}
                  onClick={() => {
                    setInvoiceMode('item');
                    if (stockRows.length === 0) {
                      setStockRows(
                        buildInitialStockRows(activeTypeCode, stockItems, defaultGodownId)
                      );
                    }
                  }}
                  data-testid="voucher-mode-item"
                >
                  {t('inventory.modes.item')}
                </button>
              </div>
            </div>
          )}

          {!isStockJournal && (
            <>
              <div className="toolbar-row" style={{ marginBottom: 8 }}>
                <h2 className="section-title">{t('vouchers.entriesHeading')}</h2>
                {!isCancelled && !showItemInvoiceMode && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] px-3"
                    onClick={addEntryRow}
                    data-testid="voucher-add-row-btn"
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>{t('vouchers.addRow')}</span>
                  </Button>
                )}
              </div>

              <div className="voucher-entries-list">
                {(showItemInvoiceMode ? rows.slice(0, 2) : rows).map((row, idx) => {
                  const selectedLedger = ledgers.find((l) => l.id === row.ledgerId);
                  const bal = row.ledgerId ? balancesMap.get(row.ledgerId) : undefined;
                  const isBank = Boolean(
                    selectedLedger && isBankGroup(selectedLedger.groupId, groups)
                  );
                  const isBillWise = Boolean(
                    company.features.enableBillWise && selectedLedger?.isBillWise
                  );
                  const parsedRowAmount =
                    invoiceGstCalc && idx === partyRowIndex
                      ? invoiceGstCalc.supplyDirection === 'input' && invoiceGstCalc.isReverseCharge
                        ? invoiceGstCalc.totalTaxablePaise
                        : invoiceGstCalc.grandTotalPaise
                      : showItemInvoiceMode
                        ? itemInvoiceTotalPaise
                        : (parsedDraftEntries[idx]?.amountPaise ?? 0);

                  return (
                    <div key={row.key} className="voucher-entry-block">
                      <div className="voucher-entry-row" data-testid={`voucher-row-${String(idx)}`}>
                        <label className="form-field voucher-side-col">
                          <span>{t('vouchers.sideLabel')}</span>
                          <select
                            disabled={isCancelled || showItemInvoiceMode}
                            value={row.side}
                            onChange={(e) => {
                              updateRow(row.key, { side: e.target.value as BalanceSide });
                            }}
                            data-testid={`voucher-row-${String(idx)}-side`}
                          >
                            <option value="Dr">{t('vouchers.sides.dr')}</option>
                            <option value="Cr">{t('vouchers.sides.cr')}</option>
                          </select>
                        </label>

                        <div className="voucher-ledger-col">
                          <div className="desktop-ledger-picker">
                            <LedgerSelect
                              dbName={company.dbName}
                              ledgers={ledgers}
                              groups={groups}
                              value={row.ledgerId}
                              balancesByLedgerId={balancesMap}
                              compact
                              disabled={isCancelled}
                              label={`${t('vouchers.ledgerLabel')} #${String(idx + 1)}`}
                              testIdPrefix={`voucher-row-${String(idx)}-ledger`}
                              onChange={(ledgerId) => {
                                updateRow(row.key, { ledgerId, bankDateIso: '' });
                                setBillAllocationsByRow((prev) =>
                                  Object.fromEntries(
                                    Object.entries(prev).filter(([k]) => k !== row.key)
                                  )
                                );
                              }}
                              onLedgerCreated={(created) => {
                                updateRow(row.key, { ledgerId: created.id, bankDateIso: '' });
                                void onRefreshData();
                              }}
                            />
                          </div>

                          <button
                            type="button"
                            className="icon-btn mobile-ledger-trigger"
                            disabled={isCancelled}
                            onClick={() => {
                              setSheetRowKey(row.key);
                            }}
                            data-testid={`voucher-row-${String(idx)}-mobile-ledger`}
                          >
                            <span>
                              {selectedLedger
                                ? selectedLedger.name
                                : t('vouchers.mobile.pickLedger')}
                            </span>
                          </button>

                          {bal && (
                            <div
                              className="ledger-live-bal"
                              data-testid={`voucher-row-${String(idx)}-balance`}
                            >
                              {t('vouchers.currentBalance', {
                                balance: formatINR(bal.closing.amountPaise, {
                                  side: bal.closing.side,
                                }),
                              })}
                            </div>
                          )}
                        </div>

                        <div className="voucher-amount-col">
                          <label className="form-field" style={{ flex: 1 }}>
                            <span>{t('vouchers.amountLabel')}</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              disabled={
                                isCancelled ||
                                showItemInvoiceMode ||
                                (Boolean(invoiceGstCalc) && idx === partyRowIndex)
                              }
                              value={
                                invoiceGstCalc && idx === partyRowIndex
                                  ? fromPaise(
                                      invoiceGstCalc.supplyDirection === 'input' &&
                                        invoiceGstCalc.isReverseCharge
                                        ? invoiceGstCalc.totalTaxablePaise
                                        : invoiceGstCalc.grandTotalPaise
                                    )
                                  : showItemInvoiceMode
                                    ? fromPaise(itemInvoiceTotalPaise)
                                    : row.amountText
                              }
                              onChange={(e) => {
                                updateRow(row.key, { amountText: e.target.value });
                              }}
                              placeholder="0.00"
                              data-testid={`voucher-row-${String(idx)}-amount`}
                            />
                          </label>
                          {!showItemInvoiceMode && (
                            <button
                              type="button"
                              className="icon-btn mobile-keypad-trigger"
                              disabled={isCancelled}
                              onClick={() => {
                                setKeypadRowKey(row.key);
                              }}
                              aria-label={t('vouchers.mobile.keypadTitle')}
                            >
                              <Calculator size={16} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        {isBank && (
                          <label className="form-field voucher-bankdate-col">
                            <span>{t('brs.bankDateLabel')}</span>
                            <input
                              type="date"
                              disabled={isCancelled}
                              value={row.bankDateIso}
                              onChange={(e) => {
                                updateRow(row.key, { bankDateIso: e.target.value });
                              }}
                              data-testid={`voucher-row-${String(idx)}-bank-date`}
                            />
                          </label>
                        )}

                        {rows.length > 2 && !isCancelled && !showItemInvoiceMode && (
                          <button
                            type="button"
                            className="icon-btn is-danger"
                            onClick={() => {
                              removeEntryRow(row.key);
                            }}
                            aria-label={t('vouchers.removeRow')}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {isBillWise && selectedLedger && (
                        <BillAllocationEditor
                          rowIndex={idx}
                          company={company}
                          voucherTypeCode={activeTypeCode}
                          dateIso={dateIso}
                          voucherNumber={voucherNumber}
                          side={row.side}
                          entryAmountPaise={parsedRowAmount}
                          ledger={selectedLedger}
                          groups={groups}
                          allVouchers={allVouchers}
                          allEntries={allEntries}
                          allBillRefs={allBillRefs}
                          allocations={billAllocationsByRow[row.key]}
                          disabled={isCancelled}
                          onChange={(nextAlloc) => {
                            setBillAllocationsByRow((prev) => {
                              if (nextAlloc && nextAlloc.length > 0) {
                                return { ...prev, [row.key]: nextAlloc };
                              }
                              return Object.fromEntries(
                                Object.entries(prev).filter(([k]) => k !== row.key)
                              );
                            });
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {useStockLines && (
            <div style={{ marginTop: isStockJournal ? 0 : 16 }}>
              <StockLinesSection
                voucherTypeCode={activeTypeCode}
                rows={stockRows}
                stockItems={stockItems}
                units={units}
                godowns={godowns}
                enableGodowns={Boolean(company.features.enableGodowns)}
                disabled={isCancelled}
                onChange={setStockRows}
              />
            </div>
          )}

          {isInvoiceVoucher && company.features.enableGst && (
            <div
              className="form-fieldset"
              style={{ marginTop: 14 }}
              data-testid="voucher-gst-panel"
            >
              <div className="toolbar-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={autoGstEnabled}
                    disabled={isCancelled}
                    onChange={(e) => {
                      setAutoGstEnabled(e.target.checked);
                    }}
                    data-testid="voucher-auto-gst-checkbox"
                  />
                  <strong>{t('tax.autoGstToggle')}</strong>
                </label>
                <span className="status-chip" data-testid="voucher-gst-supply-chip">
                  {company.gstRegistrationType === 'Composition'
                    ? t('tax.compositionNoTaxChip')
                    : isInterStateSupply(company.state, resolvedPlaceOfSupply)
                      ? t('tax.interStateChip')
                      : t('tax.intraStateChip')}
                </span>
              </div>

              <div className="form-grid" style={{ marginTop: 10 }}>
                <label className="form-field">
                  <span>{t('tax.placeOfSupplyLabel')}</span>
                  <select
                    disabled={isCancelled}
                    value={resolvedPlaceOfSupply}
                    onChange={(e) => {
                      setPlaceOfSupplyOverride(e.target.value);
                    }}
                    data-testid="voucher-pos-select"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      disabled={isCancelled}
                      checked={isReverseCharge}
                      onChange={(e) => {
                        setIsReverseCharge(e.target.checked);
                      }}
                      data-testid="voucher-rcm-checkbox"
                    />
                    <span>{t('tax.reverseChargeLabel')}</span>
                  </label>
                </div>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      disabled={isCancelled || !autoGstEnabled}
                      checked={applyRoundOff}
                      onChange={(e) => {
                        setApplyRoundOff(e.target.checked);
                      }}
                      data-testid="voucher-roundoff-checkbox"
                    />
                    <span>{t('tax.applyRoundOffLabel')}</span>
                  </label>
                </div>
              </div>

              {invoiceGstCalc && (
                <div style={{ marginTop: 10 }} data-testid="voucher-gst-breakup">
                  <div className="opening-summary-banner is-balanced">
                    <div className="opening-summary-row">
                      <span>
                        {t('tax.taxableLabel')}:{' '}
                        <strong>{formatINR(invoiceGstCalc.totalTaxablePaise)}</strong>
                      </span>
                      {invoiceGstCalc.supplyType === 'intra' ? (
                        <>
                          <span>
                            CGST:{' '}
                            <strong data-testid="voucher-gst-cgst">
                              {formatINR(invoiceGstCalc.totalCgstPaise)}
                            </strong>
                          </span>
                          <span>
                            SGST:{' '}
                            <strong data-testid="voucher-gst-sgst">
                              {formatINR(invoiceGstCalc.totalSgstPaise)}
                            </strong>
                          </span>
                        </>
                      ) : (
                        <span>
                          IGST:{' '}
                          <strong data-testid="voucher-gst-igst">
                            {formatINR(invoiceGstCalc.totalIgstPaise)}
                          </strong>
                        </span>
                      )}
                      {invoiceGstCalc.totalCessPaise > 0 && (
                        <span>
                          Cess: <strong>{formatINR(invoiceGstCalc.totalCessPaise)}</strong>
                        </span>
                      )}
                      <span>
                        {t('tax.roundOffLabel')}:{' '}
                        <strong data-testid="voucher-gst-roundoff">
                          {formatINR(invoiceGstCalc.roundOffPaise)}
                        </strong>
                      </span>
                      <span>
                        {t('invoicePrint.grandTotal')}:{' '}
                        <strong data-testid="voucher-gst-grand-total">
                          {formatINR(invoiceGstCalc.grandTotalPaise)}
                        </strong>
                      </span>
                    </div>
                  </div>
                  {missingTaxRolesForCalc.length > 0 && (
                    <div className="warning-banner" style={{ marginTop: 8 }}>
                      <div className="toolbar-row">
                        <span>{t('tax.missingTaxLedgersWarning')}</span>
                        <button
                          type="button"
                          className="icon-btn is-primary"
                          onClick={() =>
                            void createStandardTaxLedgers(company.dbName, {
                              includeTds: Boolean(company.features.enableTds),
                            }).then(() => onRefreshData())
                          }
                          data-testid="voucher-autocreate-tax-btn"
                        >
                          {t('tax.autoCreateTaxLedgersBtn')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tdsEligibleVoucher && (company.features.enableTds || Boolean(editingTdsEntry)) && (
            <div
              className="form-fieldset"
              style={{ marginTop: 14 }}
              data-testid="voucher-tds-panel"
            >
              <div className="toolbar-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    disabled={isCancelled}
                    checked={applyTds}
                    onChange={(e) => {
                      setApplyTds(e.target.checked);
                    }}
                    data-testid="voucher-apply-tds-checkbox"
                  />
                  <strong>{t('tax.applyTdsToggle')}</strong>
                </label>
                {applyTds && !tdsPayableLedger && (
                  <button
                    type="button"
                    className="icon-btn is-primary"
                    onClick={() =>
                      void createStandardTaxLedgers(company.dbName, { includeTds: true }).then(() =>
                        onRefreshData()
                      )
                    }
                    data-testid="voucher-create-tds-ledger-btn"
                  >
                    {t('tax.createTdsLedgerBtn')}
                  </button>
                )}
              </div>

              {applyTds && (
                <div className="form-grid" style={{ marginTop: 10 }}>
                  <label className="form-field">
                    <span>{t('tax.fields.natureName')}</span>
                    <select
                      disabled={isCancelled}
                      value={
                        selectedTdsNatureId ||
                        tdsPartyLedger?.defaultTdsNatureId ||
                        tdsNatures[0]?.id ||
                        ''
                      }
                      onChange={(e) => {
                        setSelectedTdsNatureId(e.target.value);
                      }}
                      data-testid="voucher-tds-nature-select"
                    >
                      {tdsNatures.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.section} — {n.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        disabled={isCancelled}
                        checked={forceTdsDeduct}
                        onChange={(e) => {
                          setForceTdsDeduct(e.target.checked);
                        }}
                      />
                      <span>{t('tax.forceTdsBelowThreshold')}</span>
                    </label>
                  </div>
                  {tdsCalculation && (
                    <div className="form-field form-field-wide" data-testid="voucher-tds-preview">
                      <span>
                        {tdsCalculation.withoutPan
                          ? t('tax.tdsNoPanBadge', {
                              rate: String(tdsCalculation.appliedRateBps / 100),
                            })
                          : t('tax.tdsWithPanBadge', {
                              rate: String(tdsCalculation.appliedRateBps / 100),
                            })}{' '}
                        • {t('tax.tdsAmountLabel')}:{' '}
                        <strong data-testid="voucher-tds-amount">
                          {formatINR(tdsCalculation.tdsAmountPaise)}
                        </strong>{' '}
                        • {t('tax.netPayableLabel')}:{' '}
                        <strong>{formatINR(tdsCalculation.netPayablePaise)}</strong>
                        {!tdsCalculation.thresholdCrossed && ` (${t('tax.belowThreshold')})`}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mobile-step-nav">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setMobileStep(1);
              }}
            >
              {t('vouchers.mobile.prevStep')}
            </button>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setMobileStep(3);
              }}
            >
              {t('vouchers.mobile.nextStep')}
            </button>
          </div>
        </section>

        {/* Step 3: Narration, Totals, Validation Errors/Warnings & Actions */}
        <section className={`voucher-step-section${mobileStep === 3 ? ' is-mobile-active' : ''}`}>
          <label className="form-field">
            <span>{t('vouchers.narrationLabel')}</span>
            <input
              type="text"
              disabled={isCancelled}
              value={narration}
              onChange={(e) => {
                setNarration(e.target.value);
              }}
              placeholder={t('vouchers.narrationPlaceholder')}
              data-testid="voucher-narration-input"
            />
          </label>

          <div
            className={`opening-summary-banner ${difference === 0 ? 'is-balanced' : 'is-warning'}`}
            style={{ marginTop: 12 }}
            data-testid="voucher-totals-bar"
          >
            <div className="opening-summary-row">
              <span>
                {t('vouchers.totalDr')}: <strong>{formatINR(validation.totalDrPaise)}</strong>
              </span>
              <span>
                {t('vouchers.totalCr')}: <strong>{formatINR(validation.totalCrPaise)}</strong>
              </span>
              <span>
                {difference === 0 ? (
                  <strong>{t('vouchers.balanced')}</strong>
                ) : (
                  <>
                    {t('vouchers.difference')}: <strong>{formatINR(difference)}</strong>
                  </>
                )}
              </span>
            </div>
          </div>

          {validation.errors.length > 0 && (
            <div
              className="error-banner"
              style={{ marginTop: 10 }}
              data-testid="voucher-errors-box"
            >
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {validation.errors.map((err, i) => (
                  <li key={`${err.code}_${String(i)}`}>{formatIssue(err)}</li>
                ))}
              </ul>
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div
              className="warning-banner"
              style={{ marginTop: 10 }}
              data-testid="voucher-warnings-box"
            >
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {validation.warnings.map((w, i) => (
                  <li key={`${w.code}_${String(i)}`}>{formatIssue(w)}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="modal-actions" style={{ marginTop: 14 }}>
            {mobileStep === 3 && (
              <button
                type="button"
                className="icon-btn mobile-step-back"
                onClick={() => {
                  setMobileStep(2);
                }}
              >
                {t('vouchers.mobile.prevStep')}
              </button>
            )}
            {editingVoucher && !isCancelled && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={() => void handleCancelVoucher()}
                  data-testid="voucher-cancel-btn"
                >
                  {t('vouchers.cancelVoucherBtn')}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-[44px] px-3"
                  onClick={() => void handleDeleteVoucher()}
                  data-testid="voucher-delete-btn"
                >
                  {t('vouchers.deleteVoucherBtn')}
                </Button>
              </>
            )}
            {!isCancelled && (
              <Button
                type="submit"
                variant="default"
                className="min-h-[44px] px-4"
                disabled={saving || !validation.valid}
                data-voucher-focus="true"
                data-testid="voucher-save-btn"
              >
                {t('vouchers.saveBtn')}
              </Button>
            )}
          </div>
        </section>
      </form>

      {sheetRow && (
        <LedgerBottomSheet
          open={Boolean(sheetRow)}
          ledgers={ledgers}
          groups={groups}
          balancesByLedgerId={balancesMap}
          selectedLedgerId={sheetRow.ledgerId}
          onSelect={(ledgerId) => {
            updateRow(sheetRow.key, { ledgerId });
          }}
          onQuickCreate={() => {
            setQuickCreateRowKey(sheetRow.key);
          }}
          onClose={() => {
            setSheetRowKey(null);
          }}
        />
      )}

      {keypadRow && (
        <AmountKeypadModal
          open={Boolean(keypadRow)}
          initialValue={keypadRow.amountText}
          onApply={(amountText) => {
            updateRow(keypadRow.key, { amountText });
          }}
          onClose={() => {
            setKeypadRowKey(null);
          }}
        />
      )}

      {quickCreateRowKey && (
        <LedgerFormModal
          open={Boolean(quickCreateRowKey)}
          dbName={company.dbName}
          groups={groups}
          onClose={() => {
            setQuickCreateRowKey(null);
          }}
          onSaved={(created) => {
            const targetKey = quickCreateRowKey;
            setQuickCreateRowKey(null);
            updateRow(targetKey, { ledgerId: created.id });
            void onRefreshData();
          }}
        />
      )}

      <AuditLogModal
        open={auditModalOpen}
        title={t('dayBook.auditTitle', { number: editingVoucher?.voucherNumber ?? '' })}
        logs={auditLogs}
        onClose={() => {
          setAuditModalOpen(false);
        }}
      />
    </div>
  );
}
