import { useCallback, useEffect, useMemo, useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileSpreadsheet, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  computeStockLineAmountPaise,
  convertToBaseQtyMilli,
  fromQtyMilli,
  resolveUnitChain,
  toQtyMilli,
} from '../../accounting/stock/units';
import type {
  GodownRecord,
  StockGroupRecord,
  StockItemRecord,
  StockValuationMethod,
  UnitRecord,
} from '../../accounting/types';
import { formatINR, fromPaise, toPaise } from '../../core/money';
import {
  createGodown,
  createStockGroup,
  createStockItem,
  createUnit,
  listGodowns,
  listStockGroups,
  listStockItems,
  listUnits,
  softDeleteStockGroup,
  softDeleteStockItem,
  softDeleteUnit,
  updateStockItem,
} from '../../data/repositories';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';

interface InventoryMastersPanelProps {
  dbName: string;
  enableGodowns: boolean;
}

type InventorySubTab = 'items' | 'units' | 'groups' | 'godowns';

export function InventoryMastersPanel({ dbName, enableGodowns }: InventoryMastersPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const formatError = useDomainErrorMessage();

  const [subTab, setSubTab] = useState<InventorySubTab>('items');
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [stockGroups, setStockGroups] = useState<StockGroupRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [godowns, setGodowns] = useState<GodownRecord[]>([]);
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Unit form modal
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [unitSymbol, setUnitSymbol] = useState('');
  const [unitCompound, setUnitCompound] = useState(false);
  const [unitBaseId, setUnitBaseId] = useState('');
  const [unitFactor, setUnitFactor] = useState('10');
  const [unitDecimals, setUnitDecimals] = useState('2');
  const [unitError, setUnitError] = useState<string | null>(null);

  // Stock group form modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupParentId, setGroupParentId] = useState('');
  const [groupError, setGroupError] = useState<string | null>(null);

  // Godown form modal
  const [godownModalOpen, setGodownModalOpen] = useState(false);
  const [godownName, setGodownName] = useState('');
  const [godownLocation, setGodownLocation] = useState('');
  const [godownError, setGodownError] = useState<string | null>(null);

  // Stock item form modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItemRecord | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemAlias, setItemAlias] = useState('');
  const [itemGroupId, setItemGroupId] = useState('');
  const [itemUnitId, setItemUnitId] = useState('');
  const [itemHsn, setItemHsn] = useState('');
  const [itemGstPct, setItemGstPct] = useState('');
  const [itemReorderQty, setItemReorderQty] = useState('');
  const [itemMethod, setItemMethod] = useState<'' | StockValuationMethod>('');
  const [itemOpQty, setItemOpQty] = useState('');
  const [itemOpRate, setItemOpRate] = useState('');
  const [itemOpGodownId, setItemOpGodownId] = useState('');
  const [itemError, setItemError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [uList, sgList, siList, gList] = await Promise.all([
      listUnits(dbName),
      listStockGroups(dbName),
      listStockItems(dbName),
      listGodowns(dbName),
    ]);
    setUnits(uList);
    setStockGroups(sgList);
    setStockItems(siList);
    setGodowns(gList);
  }, [dbName]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const groupsById = useMemo(() => new Map(stockGroups.map((g) => [g.id, g])), [stockGroups]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.alias?.toLowerCase().includes(q) ?? false) ||
        (i.hsnCode?.toLowerCase().includes(q) ?? false)
    );
  }, [search, stockItems]);

  const previewOpeningValuePaise = useMemo(() => {
    try {
      const qtyMilli = itemOpQty.trim() ? toQtyMilli(itemOpQty.trim()) : 0;
      const ratePaise = itemOpRate.trim() ? toPaise(itemOpRate.trim()) : 0;
      if (qtyMilli <= 0 || ratePaise <= 0) return 0;
      return computeStockLineAmountPaise(qtyMilli, ratePaise, 0);
    } catch {
      return 0;
    }
  }, [itemOpQty, itemOpRate]);

  const openUnitCreate = () => {
    setUnitName('');
    setUnitSymbol('');
    setUnitCompound(false);
    setUnitBaseId(units[0]?.id ?? '');
    setUnitFactor('12');
    setUnitDecimals('2');
    setUnitError(null);
    setUnitModalOpen(true);
  };

  const handleSaveUnit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setUnitError(null);
    try {
      await createUnit(dbName, {
        name: unitName,
        symbol: unitSymbol,
        isCompound: unitCompound,
        baseUnitId: unitCompound ? unitBaseId : undefined,
        conversionFactor: unitCompound ? Number(unitFactor) : undefined,
        decimalPlaces: Number(unitDecimals),
      });
      setUnitModalOpen(false);
      await loadAll();
    } catch (err) {
      setUnitError(formatError(err));
    }
  };

  const handleSaveStockGroup = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGroupError(null);
    try {
      await createStockGroup(dbName, {
        name: groupName,
        parentId: groupParentId || null,
      });
      setGroupModalOpen(false);
      await loadAll();
    } catch (err) {
      setGroupError(formatError(err));
    }
  };

  const handleSaveGodown = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGodownError(null);
    try {
      await createGodown(dbName, {
        name: godownName,
        location: godownLocation,
      });
      setGodownModalOpen(false);
      await loadAll();
    } catch (err) {
      setGodownError(formatError(err));
    }
  };

  const openCreateItem = () => {
    setEditingItem(null);
    setItemName('');
    setItemAlias('');
    setItemGroupId('');
    setItemUnitId(units[0]?.id ?? '');
    setItemHsn('');
    setItemGstPct('');
    setItemReorderQty('');
    setItemMethod('');
    setItemOpQty('');
    setItemOpRate('');
    setItemOpGodownId(godowns.find((g) => g.isDefault)?.id ?? godowns[0]?.id ?? '');
    setItemError(null);
    setItemModalOpen(true);
  };

  const openEditItem = (item: StockItemRecord) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemAlias(item.alias ?? '');
    setItemGroupId(item.stockGroupId ?? '');
    setItemUnitId(item.unitId);
    setItemHsn(item.hsnCode ?? '');
    setItemGstPct(item.gstRateBps !== undefined ? String(item.gstRateBps / 100) : '');
    setItemReorderQty(
      item.reorderLevelMilli !== undefined ? fromQtyMilli(item.reorderLevelMilli, 3) : ''
    );
    setItemMethod(item.valuationMethod ?? '');
    setItemOpQty(item.openingQtyMilli > 0 ? fromQtyMilli(item.openingQtyMilli, 3) : '');
    setItemOpRate(item.openingRatePaise > 0 ? fromPaise(item.openingRatePaise) : '');
    setItemOpGodownId(item.openingGodownId ?? godowns[0]?.id ?? '');
    setItemError(null);
    setItemModalOpen(true);
  };

  const handleSaveStockItem = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setItemError(null);
    try {
      const selectedUnit = unitsById.get(itemUnitId);
      if (!selectedUnit) {
        setItemError(t('inventory.errors.unitRequired'));
        return;
      }

      const enteredOpQtyMilli = itemOpQty.trim() ? toQtyMilli(itemOpQty.trim()) : 0;
      const baseOpQtyMilli = convertToBaseQtyMilli(enteredOpQtyMilli, selectedUnit.id, unitsById);
      const enteredRatePaise = itemOpRate.trim() ? toPaise(itemOpRate.trim()) : 0;
      const openingValuePaise = computeStockLineAmountPaise(enteredOpQtyMilli, enteredRatePaise, 0);
      const ratePerBaseUnit =
        baseOpQtyMilli > 0
          ? Math.round((openingValuePaise * 1000) / baseOpQtyMilli)
          : enteredRatePaise;

      const gstRateBps = itemGstPct.trim()
        ? Math.round(Number(itemGstPct.trim()) * 100)
        : undefined;
      const reorderLevelMilli = itemReorderQty.trim()
        ? convertToBaseQtyMilli(toQtyMilli(itemReorderQty.trim()), selectedUnit.id, unitsById)
        : undefined;

      const payload = {
        name: itemName,
        alias: itemAlias || undefined,
        stockGroupId: itemGroupId || null,
        unitId: resolveUnitChain(selectedUnit.id, unitsById).baseUnitId,
        hsnCode: itemHsn || undefined,
        gstRateBps,
        reorderLevelMilli,
        valuationMethod: itemMethod || undefined,
        openingQtyMilli: baseOpQtyMilli,
        openingRatePaise: ratePerBaseUnit,
        openingValuePaise,
        openingGodownId: itemOpGodownId || undefined,
      };

      if (editingItem) {
        await updateStockItem(dbName, editingItem.id, payload);
      } else {
        await createStockItem(dbName, payload);
      }
      setItemModalOpen(false);
      await loadAll();
    } catch (err) {
      setItemError(formatError(err));
    }
  };

  const handleDeleteUnit = async (id: string) => {
    setActionError(null);
    try {
      await softDeleteUnit(dbName, id);
      await loadAll();
    } catch (err) {
      setActionError(formatError(err));
    }
  };

  const handleDeleteGroup = async (id: string) => {
    setActionError(null);
    try {
      await softDeleteStockGroup(dbName, id);
      await loadAll();
    } catch (err) {
      setActionError(formatError(err));
    }
  };

  const handleDeleteItem = async (id: string) => {
    setActionError(null);
    try {
      await softDeleteStockItem(dbName, id);
      await loadAll();
    } catch (err) {
      setActionError(formatError(err));
    }
  };

  return (
    <div className="form-stack">
      <div className="toolbar-row">
        <div className="segmented-group" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'items'}
            className={`segment-btn${subTab === 'items' ? ' is-active' : ''}`}
            onClick={() => {
              setSubTab('items');
            }}
            data-testid="inv-subtab-items"
          >
            {t('inventory.tabs.items')} ({stockItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'units'}
            className={`segment-btn${subTab === 'units' ? ' is-active' : ''}`}
            onClick={() => {
              setSubTab('units');
            }}
            data-testid="inv-subtab-units"
          >
            {t('inventory.tabs.units')} ({units.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'groups'}
            className={`segment-btn${subTab === 'groups' ? ' is-active' : ''}`}
            onClick={() => {
              setSubTab('groups');
            }}
            data-testid="inv-subtab-groups"
          >
            {t('inventory.tabs.stockGroups')} ({stockGroups.length})
          </button>
          {enableGodowns && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'godowns'}
              className={`segment-btn${subTab === 'godowns' ? ' is-active' : ''}`}
              onClick={() => {
                setSubTab('godowns');
              }}
              data-testid="inv-subtab-godowns"
            >
              {t('inventory.tabs.godowns')} ({godowns.length})
            </button>
          )}
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void navigate('/utilities/import-export?kind=stock_items')}
          >
            <FileSpreadsheet size={16} aria-hidden="true" />
            <span>{t('inventory.importItemsBtn')}</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="error-banner" role="alert">
          {actionError}
        </div>
      )}

      {subTab === 'items' && (
        <div className="form-stack">
          <div className="toolbar-row">
            <input
              type="search"
              className="search-input"
              placeholder={t('inventory.searchItemsPlaceholder')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
              }}
              style={{ maxWidth: 320 }}
            />
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={openCreateItem}
              disabled={units.length === 0}
              data-testid="create-stock-item-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('inventory.createItemBtn')}</span>
            </button>
          </div>

          {units.length === 0 && (
            <div className="warning-banner" data-testid="inventory-need-unit-banner">
              {t('inventory.createUnitFirst')}
            </div>
          )}

          {filteredItems.length === 0 ? (
            <div className="empty-state-box">
              <p>{t('inventory.emptyItems')}</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('inventory.fields.itemName')}</th>
                    <th>{t('inventory.fields.stockGroup')}</th>
                    <th>{t('inventory.fields.unit')}</th>
                    <th style={{ textAlign: 'right' }}>{t('inventory.fields.openingQty')}</th>
                    <th style={{ textAlign: 'right' }}>{t('inventory.fields.openingValue')}</th>
                    <th>{t('inventory.fields.valuationMethod')}</th>
                    <th style={{ width: 96 }} />
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const unit = unitsById.get(item.unitId);
                    const grp = item.stockGroupId ? groupsById.get(item.stockGroupId) : undefined;
                    return (
                      <tr key={item.id} data-testid={`stock-item-row-${item.name}`}>
                        <td>
                          <strong>{item.name}</strong>
                          {item.hsnCode && (
                            <span className="ledger-alias" style={{ marginLeft: 8 }}>
                              HSN: {item.hsnCode}
                            </span>
                          )}
                        </td>
                        <td>{grp?.name ?? '—'}</td>
                        <td>{unit?.symbol ?? '—'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {fromQtyMilli(item.openingQtyMilli, unit?.decimalPlaces ?? 2)}
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatINR(item.openingValuePaise)}</td>
                        <td>
                          {item.valuationMethod
                            ? t(`inventory.methods.${item.valuationMethod}`)
                            : t('inventory.methods.companyDefault')}
                        </td>
                        <td>
                          <div className="toolbar-actions" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={t('common.edit')}
                              onClick={() => {
                                openEditItem(item);
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-btn is-danger"
                              aria-label={t('common.delete')}
                              onClick={() => void handleDeleteItem(item.id)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'units' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={openUnitCreate}
              data-testid="create-unit-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('inventory.createUnitBtn')}</span>
            </button>
          </div>

          {units.length === 0 ? (
            <div className="empty-state-box">
              <p>{t('inventory.emptyUnits')}</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('inventory.fields.unitName')}</th>
                    <th>{t('inventory.fields.unitSymbol')}</th>
                    <th>{t('inventory.fields.conversion')}</th>
                    <th style={{ width: 64 }} />
                  </tr>
                </thead>
                <tbody>
                  {units.map((u) => {
                    const base = u.baseUnitId ? unitsById.get(u.baseUnitId) : undefined;
                    return (
                      <tr key={u.id} data-testid={`unit-row-${u.symbol}`}>
                        <td>{u.name}</td>
                        <td>
                          <strong>{u.symbol}</strong>
                        </td>
                        <td>
                          {u.isCompound && base && u.conversionFactor
                            ? `1 ${u.symbol} = ${String(u.conversionFactor)} ${base.symbol}`
                            : t('inventory.simpleUnit')}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="icon-btn is-danger"
                            aria-label={t('common.delete')}
                            onClick={() => void handleDeleteUnit(u.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'groups' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setGroupName('');
                setGroupParentId('');
                setGroupError(null);
                setGroupModalOpen(true);
              }}
              data-testid="create-stock-group-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('inventory.createStockGroupBtn')}</span>
            </button>
          </div>
          {stockGroups.length === 0 ? (
            <div className="empty-state-box">
              <p>{t('inventory.emptyStockGroups')}</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('inventory.fields.stockGroup')}</th>
                    <th>{t('groups.form.parentLabel')}</th>
                    <th style={{ width: 64 }} />
                  </tr>
                </thead>
                <tbody>
                  {stockGroups.map((sg) => (
                    <tr key={sg.id}>
                      <td>{sg.name}</td>
                      <td>
                        {sg.parentId ? (groupsById.get(sg.parentId)?.name ?? '—') : 'Primary'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="icon-btn is-danger"
                          aria-label={t('common.delete')}
                          onClick={() => void handleDeleteGroup(sg.id)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'godowns' && (
        <div className="form-stack">
          <div className="toolbar-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="icon-btn is-primary"
              onClick={() => {
                setGodownName('');
                setGodownLocation('');
                setGodownError(null);
                setGodownModalOpen(true);
              }}
              data-testid="create-godown-btn"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{t('inventory.createGodownBtn')}</span>
            </button>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('inventory.fields.godownName')}</th>
                  <th>{t('inventory.fields.godownLocation')}</th>
                  <th>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {godowns.map((g) => (
                  <tr key={g.id} data-testid={`godown-row-${g.name}`}>
                    <td>
                      <strong>{g.name}</strong>
                    </td>
                    <td>{g.location ?? '—'}</td>
                    <td>{g.isDefault ? t('inventory.defaultGodown') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Unit Modal */}
      {unitModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true" data-testid="unit-modal">
            <div className="modal-header">
              <h2 className="modal-title">{t('inventory.createUnitBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setUnitModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveUnit(e)} className="form-stack">
              {unitError && (
                <div className="error-banner" role="alert">
                  {unitError}
                </div>
              )}
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('inventory.fields.unitName')}</span>
                  <input
                    type="text"
                    required
                    value={unitName}
                    onChange={(e) => {
                      setUnitName(e.target.value);
                    }}
                    placeholder="Pieces / Box"
                    data-testid="unit-name-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.unitSymbol')}</span>
                  <input
                    type="text"
                    required
                    value={unitSymbol}
                    onChange={(e) => {
                      setUnitSymbol(e.target.value);
                    }}
                    placeholder="Pcs / Box"
                    data-testid="unit-symbol-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.decimalPlaces')}</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={unitDecimals}
                    onChange={(e) => {
                      setUnitDecimals(e.target.value);
                    }}
                  />
                </label>
              </div>
              {units.length > 0 && (
                <div className="form-stack">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={unitCompound}
                      onChange={(e) => {
                        setUnitCompound(e.target.checked);
                        if (e.target.checked && !unitBaseId && units[0]) {
                          setUnitBaseId(units[0].id);
                        }
                      }}
                      data-testid="unit-compound-checkbox"
                    />
                    <span>{t('inventory.fields.isCompound')}</span>
                  </label>
                  {unitCompound && (
                    <div className="form-grid">
                      <label className="form-field">
                        <span>{t('inventory.fields.baseUnit')}</span>
                        <select
                          value={unitBaseId}
                          onChange={(e) => {
                            setUnitBaseId(e.target.value);
                          }}
                          data-testid="unit-base-select"
                        >
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.symbol})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="form-field">
                        <span>{t('inventory.fields.conversionFactor')}</span>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          value={unitFactor}
                          onChange={(e) => {
                            setUnitFactor(e.target.value);
                          }}
                          data-testid="unit-factor-input"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setUnitModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button type="submit" className="icon-btn is-primary" data-testid="unit-save-btn">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Group Modal */}
      {groupModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">{t('inventory.createStockGroupBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setGroupModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveStockGroup(e)} className="form-stack">
              {groupError && (
                <div className="error-banner" role="alert">
                  {groupError}
                </div>
              )}
              <label className="form-field">
                <span>{t('inventory.fields.stockGroup')}</span>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => {
                    setGroupName(e.target.value);
                  }}
                  data-testid="stock-group-name-input"
                />
              </label>
              <label className="form-field">
                <span>{t('groups.form.parentLabel')}</span>
                <select
                  value={groupParentId}
                  onChange={(e) => {
                    setGroupParentId(e.target.value);
                  }}
                >
                  <option value="">Primary</option>
                  {stockGroups.map((sg) => (
                    <option key={sg.id} value={sg.id}>
                      {sg.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setGroupModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button
                  type="submit"
                  className="icon-btn is-primary"
                  data-testid="stock-group-save-btn"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Godown Modal */}
      {godownModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-panel" role="dialog" aria-modal="true" data-testid="godown-modal">
            <div className="modal-header">
              <h2 className="modal-title">{t('inventory.createGodownBtn')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setGodownModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveGodown(e)} className="form-stack">
              {godownError && (
                <div className="error-banner" role="alert">
                  {godownError}
                </div>
              )}
              <label className="form-field">
                <span>{t('inventory.fields.godownName')}</span>
                <input
                  type="text"
                  required
                  value={godownName}
                  onChange={(e) => {
                    setGodownName(e.target.value);
                  }}
                  placeholder="Shop Floor / Warehouse B"
                  data-testid="godown-name-input"
                />
              </label>
              <label className="form-field">
                <span>{t('inventory.fields.godownLocation')}</span>
                <input
                  type="text"
                  value={godownLocation}
                  onChange={(e) => {
                    setGodownLocation(e.target.value);
                  }}
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setGodownModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button type="submit" className="icon-btn is-primary" data-testid="godown-save-btn">
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Item Modal */}
      {itemModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            data-testid="stock-item-modal"
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {editingItem ? t('inventory.editItemBtn') : t('inventory.createItemBtn')}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setItemModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveStockItem(e)} className="form-stack">
              {itemError && (
                <div className="error-banner" role="alert">
                  {itemError}
                </div>
              )}
              <div className="form-grid">
                <label className="form-field">
                  <span>{t('inventory.fields.itemName')}</span>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => {
                      setItemName(e.target.value);
                    }}
                    data-testid="stock-item-name-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('ledgers.form.aliasLabel')}</span>
                  <input
                    type="text"
                    value={itemAlias}
                    onChange={(e) => {
                      setItemAlias(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.stockGroup')}</span>
                  <select
                    value={itemGroupId}
                    onChange={(e) => {
                      setItemGroupId(e.target.value);
                    }}
                  >
                    <option value="">Primary</option>
                    {stockGroups.map((sg) => (
                      <option key={sg.id} value={sg.id}>
                        {sg.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.unit')}</span>
                  <select
                    value={itemUnitId}
                    onChange={(e) => {
                      setItemUnitId(e.target.value);
                    }}
                    data-testid="stock-item-unit-select"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.symbol})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.hsn')}</span>
                  <input
                    type="text"
                    value={itemHsn}
                    onChange={(e) => {
                      setItemHsn(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.gstRate')}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={itemGstPct}
                    onChange={(e) => {
                      setItemGstPct(e.target.value);
                    }}
                    placeholder="18"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.reorderLevel')}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={itemReorderQty}
                    onChange={(e) => {
                      setItemReorderQty(e.target.value);
                    }}
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.valuationMethod')}</span>
                  <select
                    value={itemMethod}
                    onChange={(e) => {
                      setItemMethod(e.target.value as '' | StockValuationMethod);
                    }}
                    data-testid="stock-item-method-select"
                  >
                    <option value="">{t('inventory.methods.companyDefault')}</option>
                    <option value="weighted_average">
                      {t('inventory.methods.weighted_average')}
                    </option>
                    <option value="fifo">{t('inventory.methods.fifo')}</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.openingQty')}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={itemOpQty}
                    onChange={(e) => {
                      setItemOpQty(e.target.value);
                    }}
                    data-testid="stock-item-opqty-input"
                  />
                </label>
                <label className="form-field">
                  <span>{t('inventory.fields.openingRate')}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={itemOpRate}
                    onChange={(e) => {
                      setItemOpRate(e.target.value);
                    }}
                    data-testid="stock-item-oprate-input"
                  />
                </label>
                {enableGodowns && (
                  <label className="form-field">
                    <span>{t('inventory.fields.openingGodown')}</span>
                    <select
                      value={itemOpGodownId}
                      onChange={(e) => {
                        setItemOpGodownId(e.target.value);
                      }}
                    >
                      {godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="form-field">
                  <span>{t('inventory.fields.openingValue')}</span>
                  <div className="status-chip">{formatINR(previewOpeningValuePaise)}</div>
                </div>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setItemModalOpen(false);
                  }}
                >
                  {t('routes.companies.cancelAction')}
                </button>
                <button
                  type="submit"
                  className="icon-btn is-primary"
                  data-testid="stock-item-save-btn"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
