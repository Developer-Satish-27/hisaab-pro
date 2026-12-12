import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { computeDueDateIso, listOpenBillsForLedger } from '../../accounting/bills';
import type {
  BalanceSide,
  BillRefRecord,
  BillRefType,
  CompanyRecord,
  GroupRecord,
  LedgerRecord,
  VoucherEntryRecord,
  VoucherRecord,
  VoucherTypeCode,
} from '../../accounting/types';
import { formatDisplayDate, type IsoDate } from '../../core/dates';
import { formatINR, fromPaise, toPaise, type Paise } from '../../core/money';

export interface BillAllocationUiRow {
  readonly id: string;
  readonly type: BillRefType;
  readonly refName: string;
  readonly amountText: string;
  readonly dueDateIso?: IsoDate;
}

interface BillAllocationEditorProps {
  readonly rowIndex: number;
  readonly company: CompanyRecord;
  readonly voucherTypeCode: VoucherTypeCode;
  readonly dateIso: IsoDate;
  readonly voucherNumber: string;
  readonly side: BalanceSide;
  readonly entryAmountPaise: Paise;
  readonly ledger: LedgerRecord;
  readonly groups: readonly GroupRecord[];
  readonly allVouchers: readonly VoucherRecord[];
  readonly allEntries: readonly VoucherEntryRecord[];
  readonly allBillRefs: readonly BillRefRecord[];
  readonly allocations: readonly BillAllocationUiRow[] | undefined;
  readonly disabled: boolean;
  readonly onChange: (next: BillAllocationUiRow[] | undefined) => void;
}

export function BillAllocationEditor({
  rowIndex,
  company,
  voucherTypeCode,
  dateIso,
  voucherNumber,
  side,
  entryAmountPaise,
  ledger,
  groups,
  allVouchers,
  allEntries,
  allBillRefs,
  allocations,
  disabled,
  onChange,
}: BillAllocationEditorProps) {
  const { t } = useTranslation();

  const openBills = useMemo(
    () =>
      listOpenBillsForLedger({
        ledger,
        vouchers: allVouchers,
        entries: allEntries,
        billRefs: allBillRefs,
        asOfDateIso: dateIso,
        booksBeginIso: company.booksBeginIso,
        groups,
      }),
    [allBillRefs, allEntries, allVouchers, company.booksBeginIso, dateIso, groups, ledger]
  );

  const isOpen = Boolean(allocations && allocations.length > 0);
  const creditDays = ledger.party?.creditPeriodDays ?? 0;

  const initAllocations = () => {
    const defaultAmt = entryAmountPaise > 0 ? fromPaise(entryAmountPaise) : '';
    if (voucherTypeCode === 'SALES' || voucherTypeCode === 'PURCHASE') {
      onChange([
        {
          id: `b_${String(Date.now())}`,
          type: 'New Ref',
          refName: voucherNumber || 'BILL-001',
          amountText: defaultAmt,
          dueDateIso: computeDueDateIso(dateIso, creditDays),
        },
      ]);
      return;
    }

    const firstOpposite = openBills.find((b) => b.pendingSide !== side);
    if (firstOpposite) {
      const allocAmt =
        entryAmountPaise > 0
          ? Math.min(entryAmountPaise, firstOpposite.pendingPaise)
          : firstOpposite.pendingPaise;
      onChange([
        {
          id: `b_${String(Date.now())}`,
          type: 'Agst Ref',
          refName: firstOpposite.refName,
          amountText: fromPaise(allocAmt),
        },
      ]);
      return;
    }

    onChange([
      {
        id: `b_${String(Date.now())}`,
        type: 'Advance',
        refName: voucherNumber || 'ADV-001',
        amountText: defaultAmt,
      },
    ]);
  };

  const allocatedSum = useMemo(() => {
    if (!allocations) return 0;
    let sum = 0;
    for (const a of allocations) {
      try {
        if (a.amountText.trim() !== '') sum += toPaise(a.amountText);
      } catch {
        // Ignore transient input text
      }
    }
    return sum;
  }, [allocations]);

  const remainingPaise = Math.max(0, entryAmountPaise - allocatedSum);

  const addLine = () => {
    const current = allocations ?? [];
    const usedNames = new Set(current.map((a) => a.refName));
    const nextOpen = openBills.find((b) => b.pendingSide !== side && !usedNames.has(b.refName));
    const amt =
      nextOpen && remainingPaise > 0
        ? Math.min(remainingPaise, nextOpen.pendingPaise)
        : remainingPaise;

    onChange([
      ...current,
      {
        id: `b_${String(Date.now())}_${String(current.length)}`,
        type: nextOpen ? 'Agst Ref' : 'On Account',
        refName: nextOpen ? nextOpen.refName : 'On Account',
        amountText: amt > 0 ? fromPaise(amt) : '',
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<BillAllocationUiRow>) => {
    if (!allocations) return;
    onChange(allocations.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const removeLine = (id: string) => {
    if (!allocations) return;
    const next = allocations.filter((a) => a.id !== id);
    onChange(next.length > 0 ? next : undefined);
  };

  if (!isOpen) {
    return (
      <div className="bill-alloc-collapsed">
        <span className="ledger-alias">
          {voucherTypeCode === 'SALES' || voucherTypeCode === 'PURCHASE'
            ? t('billWise.autoNewRefNote', {
                due: formatDisplayDate(computeDueDateIso(dateIso, creditDays)),
              })
            : t('billWise.openBillsHint', { count: openBills.length })}
        </span>
        {!disabled && (
          <button
            type="button"
            className="btn-link"
            onClick={initAllocations}
            data-testid={`voucher-row-${String(rowIndex)}-bills-btn`}
          >
            {t('billWise.allocateBtn', { count: openBills.length })}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bill-alloc-panel" data-testid={`voucher-row-${String(rowIndex)}-bills-panel`}>
      <div className="bill-alloc-header">
        <strong>{t('billWise.panelTitle', { ledger: ledger.name })}</strong>
        <div className="toolbar-actions">
          <span
            className={allocatedSum === entryAmountPaise ? 'status-chip' : 'status-chip is-gold'}
          >
            {t('billWise.allocatedSummary', {
              allocated: formatINR(allocatedSum),
              total: formatINR(entryAmountPaise),
            })}
          </span>
          {!disabled && (
            <>
              <button
                type="button"
                className="icon-btn"
                onClick={addLine}
                data-testid={`voucher-row-${String(rowIndex)}-add-bill-btn`}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{t('billWise.addSplitBtn')}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  onChange(undefined);
                }}
              >
                {t('billWise.useAutoBtn')}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="bill-alloc-rows">
        {allocations?.map((item, bIdx) => (
          <div
            key={item.id}
            className="bill-alloc-line"
            data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}`}
          >
            <select
              disabled={disabled}
              value={item.type}
              aria-label={t('billWise.typeLabel')}
              onChange={(e) => {
                const nextType = e.target.value as BillRefType;
                const firstBill =
                  nextType === 'Agst Ref'
                    ? openBills.find((b) => b.pendingSide !== side)
                    : undefined;
                updateLine(item.id, {
                  type: nextType,
                  refName:
                    nextType === 'On Account'
                      ? 'On Account'
                      : firstBill
                        ? firstBill.refName
                        : voucherNumber || item.refName,
                  dueDateIso:
                    nextType === 'New Ref' ? computeDueDateIso(dateIso, creditDays) : undefined,
                });
              }}
              data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}-type`}
            >
              <option value="New Ref">{t('billWise.types.newRef')}</option>
              <option value="Agst Ref">{t('billWise.types.agstRef')}</option>
              <option value="Advance">{t('billWise.types.advance')}</option>
              <option value="On Account">{t('billWise.types.onAccount')}</option>
            </select>

            {item.type === 'Agst Ref' && openBills.length > 0 ? (
              <select
                disabled={disabled}
                value={item.refName}
                aria-label={t('billWise.refNameLabel')}
                onChange={(e) => {
                  const chosen = openBills.find((b) => b.refName === e.target.value);
                  const suggestedPaise = chosen
                    ? Math.min(chosen.pendingPaise, remainingPaise || chosen.pendingPaise)
                    : 0;
                  updateLine(item.id, {
                    refName: e.target.value,
                    amountText:
                      item.amountText === '' && suggestedPaise > 0
                        ? fromPaise(suggestedPaise)
                        : item.amountText,
                  });
                }}
                data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}-ref`}
              >
                <option value="">{t('billWise.pickPendingBill')}</option>
                {openBills.map((b) => (
                  <option key={b.refName} value={b.refName}>
                    {b.refName} — {formatINR(b.pendingPaise, { side: b.pendingSide })} (
                    {t('billWise.dueShort', { date: formatDisplayDate(b.dueDateIso) })})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                disabled={disabled || item.type === 'On Account'}
                value={item.refName}
                aria-label={t('billWise.refNameLabel')}
                placeholder={t('billWise.refPlaceholder')}
                onChange={(e) => {
                  updateLine(item.id, { refName: e.target.value });
                }}
                data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}-ref`}
              />
            )}

            <input
              type="text"
              inputMode="decimal"
              disabled={disabled}
              value={item.amountText}
              aria-label={t('vouchers.amountLabel')}
              placeholder="0.00"
              onChange={(e) => {
                updateLine(item.id, { amountText: e.target.value });
              }}
              data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}-amount`}
            />

            {item.type === 'New Ref' && (
              <input
                type="date"
                disabled={disabled}
                value={item.dueDateIso ?? computeDueDateIso(dateIso, creditDays)}
                aria-label={t('billWise.dueDateLabel')}
                onChange={(e) => {
                  updateLine(item.id, { dueDateIso: e.target.value });
                }}
                data-testid={`voucher-row-${String(rowIndex)}-bill-${String(bIdx)}-due`}
              />
            )}

            {!disabled && (
              <button
                type="button"
                className="icon-btn is-danger"
                aria-label={t('vouchers.removeRow')}
                onClick={() => {
                  removeLine(item.id);
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
