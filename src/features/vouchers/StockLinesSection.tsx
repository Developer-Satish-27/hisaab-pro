import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Plus, Trash2 } from 'lucide-react';
import { areUnitsCompatible } from '../../accounting/stock/units';
import type {
  GodownRecord,
  StockDirection,
  StockItemRecord,
  UnitRecord,
  VoucherTypeCode,
} from '../../accounting/types';
import { formatINR, fromPaise } from '../../core/money';
import { compileStockLineDrafts, type StockLineUiRow } from './stockLineUtils';

interface StockLinesSectionProps {
  voucherTypeCode: VoucherTypeCode;
  rows: readonly StockLineUiRow[];
  stockItems: readonly StockItemRecord[];
  units: readonly UnitRecord[];
  godowns: readonly GodownRecord[];
  enableGodowns: boolean;
  disabled?: boolean;
  onChange: (next: StockLineUiRow[]) => void;
}

export function StockLinesSection({
  voucherTypeCode,
  rows,
  stockItems,
  units,
  godowns,
  enableGodowns,
  disabled,
  onChange,
}: StockLinesSectionProps) {
  const { t } = useTranslation();
  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const itemsById = useMemo(() => new Map(stockItems.map((i) => [i.id, i])), [stockItems]);
  const defaultGodownId = godowns.find((g) => g.isDefault)?.id ?? godowns[0]?.id ?? '';
  const isJournal = voucherTypeCode === 'STOCK_JOURNAL';
  const defaultDirection: StockDirection =
    voucherTypeCode === 'PURCHASE' || voucherTypeCode === 'CREDIT_NOTE' ? 'in' : 'out';

  const { drafts, totalInPaise, totalOutPaise } = useMemo(
    () => compileStockLineDrafts(rows, itemsById, unitsById, defaultGodownId),
    [defaultGodownId, itemsById, rows, unitsById]
  );

  const handleAddRow = (dir: StockDirection = defaultDirection) => {
    const firstItem = stockItems[0];
    onChange([
      ...rows,
      {
        key: `sl_${String(Date.now())}_${String(rows.length)}`,
        stockItemId: firstItem?.id ?? '',
        godownId: defaultGodownId,
        direction: dir,
        qtyText: '1',
        unitId: firstItem?.unitId ?? '',
        rateText:
          firstItem && firstItem.openingRatePaise > 0 ? fromPaise(firstItem.openingRatePaise) : '',
        discountPctText: '',
      },
    ]);
  };

  const handleDuplicateOutAsTransfer = () => {
    const outRows = rows.filter((r) => r.direction === 'out' && r.stockItemId);
    if (outRows.length === 0) return;
    const altGodown = godowns.find((g) => g.id !== outRows[0]?.godownId)?.id ?? defaultGodownId;
    const cloned: StockLineUiRow[] = outRows.map((r, idx) => ({
      ...r,
      key: `sl_in_${String(Date.now())}_${String(idx)}`,
      direction: 'in',
      godownId: altGodown,
    }));
    onChange([...outRows, ...cloned]);
  };

  const updateRow = (key: string, patch: Partial<StockLineUiRow>) => {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  return (
    <div className="form-stack" data-testid="stock-lines-section">
      <div className="toolbar-row">
        <h2 className="section-title">
          {isJournal ? t('inventory.stockJournalLinesTitle') : t('inventory.itemLinesTitle')}
        </h2>
        {!disabled && (
          <div className="toolbar-actions">
            {isJournal && (
              <button
                type="button"
                className="icon-btn"
                onClick={handleDuplicateOutAsTransfer}
                data-testid="stock-journal-copy-transfer-btn"
              >
                <ArrowRightLeft size={15} aria-hidden="true" />
                <span>{t('inventory.copyTransferBtn')}</span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                handleAddRow(isJournal ? 'out' : defaultDirection);
              }}
              data-testid="voucher-add-stock-row-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('inventory.addItemRow')}</span>
            </button>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="empty-state-box">
          <p>{t('inventory.noItemRowsYet')}</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {isJournal && <th>{t('inventory.fields.direction')}</th>}
                <th>{t('inventory.fields.itemName')}</th>
                {enableGodowns && <th>{t('inventory.fields.godown')}</th>}
                <th>{t('inventory.fields.qty')}</th>
                <th>{t('inventory.fields.unit')}</th>
                <th>{t('inventory.fields.rate')}</th>
                {!isJournal && <th>{t('inventory.fields.discountPct')}</th>}
                <th style={{ textAlign: 'right' }}>{t('financialReports.colAmount')}</th>
                <th style={{ width: 48 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const selectedItem = itemsById.get(row.stockItemId);
                const compatibleUnits = selectedItem
                  ? units.filter((u) => areUnitsCompatible(u.id, selectedItem.unitId, unitsById))
                  : units;
                const draft = drafts.find((_, dIdx) => dIdx === idx);
                const amountPaise = draft?.amountPaise ?? 0;

                return (
                  <tr key={row.key} data-testid={`stock-row-${String(idx)}`}>
                    {isJournal && (
                      <td>
                        <select
                          disabled={disabled}
                          value={row.direction}
                          onChange={(e) => {
                            updateRow(row.key, { direction: e.target.value as StockDirection });
                          }}
                          data-testid={`stock-row-${String(idx)}-direction`}
                        >
                          <option value="out">{t('inventory.directions.out')}</option>
                          <option value="in">{t('inventory.directions.in')}</option>
                        </select>
                      </td>
                    )}
                    <td>
                      <select
                        disabled={disabled}
                        value={row.stockItemId}
                        onChange={(e) => {
                          const nextItem = itemsById.get(e.target.value);
                          updateRow(row.key, {
                            stockItemId: e.target.value,
                            unitId: nextItem?.unitId ?? row.unitId,
                            rateText:
                              nextItem && nextItem.openingRatePaise > 0
                                ? fromPaise(nextItem.openingRatePaise)
                                : row.rateText,
                          });
                        }}
                        data-testid={`stock-row-${String(idx)}-item`}
                      >
                        <option value="">{t('inventory.selectItem')}</option>
                        {stockItems.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    {enableGodowns && (
                      <td>
                        <select
                          disabled={disabled}
                          value={row.godownId || defaultGodownId}
                          onChange={(e) => {
                            updateRow(row.key, { godownId: e.target.value });
                          }}
                          data-testid={`stock-row-${String(idx)}-godown`}
                        >
                          {godowns.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    <td>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={disabled}
                        value={row.qtyText}
                        onChange={(e) => {
                          updateRow(row.key, { qtyText: e.target.value });
                        }}
                        style={{ width: 88 }}
                        data-testid={`stock-row-${String(idx)}-qty`}
                      />
                    </td>
                    <td>
                      <select
                        disabled={disabled}
                        value={row.unitId || selectedItem?.unitId || ''}
                        onChange={(e) => {
                          updateRow(row.key, { unitId: e.target.value });
                        }}
                        data-testid={`stock-row-${String(idx)}-unit`}
                      >
                        {compatibleUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.symbol}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={disabled}
                        value={row.rateText}
                        onChange={(e) => {
                          updateRow(row.key, { rateText: e.target.value });
                        }}
                        style={{ width: 96 }}
                        data-testid={`stock-row-${String(idx)}-rate`}
                      />
                    </td>
                    {!isJournal && (
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={disabled}
                          value={row.discountPctText}
                          onChange={(e) => {
                            updateRow(row.key, { discountPctText: e.target.value });
                          }}
                          placeholder="0"
                          style={{ width: 70 }}
                          data-testid={`stock-row-${String(idx)}-disc`}
                        />
                      </td>
                    )}
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <strong data-testid={`stock-row-${String(idx)}-amount`}>
                        {formatINR(amountPaise)}
                      </strong>
                    </td>
                    <td>
                      {!disabled && rows.length > 1 && (
                        <button
                          type="button"
                          className="icon-btn is-danger"
                          onClick={() => {
                            onChange(rows.filter((r) => r.key !== row.key));
                          }}
                          aria-label={t('vouchers.removeRow')}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isJournal ? (
        <div className="opening-summary-banner is-balanced" data-testid="stock-journal-totals">
          <div className="opening-summary-row">
            <span>
              {t('inventory.totalOut')}: <strong>{formatINR(totalOutPaise)}</strong>
            </span>
            <span>
              {t('inventory.totalIn')}: <strong>{formatINR(totalInPaise)}</strong>
            </span>
          </div>
        </div>
      ) : (
        <div className="opening-summary-banner is-balanced" data-testid="item-invoice-total">
          <div className="opening-summary-row">
            <span>{t('inventory.itemsSubtotal')}</span>
            <strong>{formatINR(totalOutPaise + totalInPaise)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}
