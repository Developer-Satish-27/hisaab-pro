import { useMemo, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { fromQtyMilli, QTY_SCALE, toQtyMilli } from '../../accounting/stock/units';
import { addDaysIso, formatDisplayDate, todayIso } from '../../core/dates';
import { formatINR, toPaise } from '../../core/money';
import {
  deleteCtrlItem,
  deleteCtrlLedgerSafe,
  saveCtrlCustomItemFields,
  setCtrlPartyLost,
  upsertCtrlItem,
  upsertCtrlParty,
} from '../../data/repositories/ctrlbooksRepository';
import { useCtrlBooks } from './useCtrlBooks';

function cellToStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim() || fallback;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim() || fallback;
  return fallback;
}
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function CtrlAllPartiesPage() {
  const { snapshot, openPartyModal, refresh } = useCtrlBooks();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Customer' | 'Supplier'>('all');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.parties.filter((p) => {
      if (typeFilter !== 'all' && p.partyType !== typeFilter) return false;
      if (repFilter !== 'all' && p.salesRepName !== repFilter) return false;
      if (!q) return true;
      return (
        p.companyName.toLowerCase().includes(q) ||
        p.representativeName.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    });
  }, [snapshot, search, typeFilter, repFilter]);

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-parties-page">
        <h1 className="text-xl font-bold">All Parties</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const handleBulkPartyTemplate = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([
      ['Party Name', 'Company Name', 'Type', 'Phone', 'Email', 'Country', 'GSTIN', 'Sales Rep'],
      [
        'Ramesh Traders',
        'Ramesh Traders',
        'Customer',
        '9876500001',
        'ramesh@example.com',
        'India',
        '',
        snapshot.company.name,
      ],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Parties');
    XLSX.writeFile(wb, 'CtrlBooks_Parties_Template.xlsx');
  };

  const handleBulkPartyUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkStatus('Uploading...');
    try {
      const { parseSpreadsheetInWorker } = await import('../import-export/spreadsheetParser');
      const wb = await parseSpreadsheetInWorker(file);
      const firstSheet = wb.sheetNames[0];
      const sheet = firstSheet ? wb.sheets[firstSheet] : undefined;
      if (!sheet) throw new Error('Empty spreadsheet');

      let count = 0;
      for (const row of sheet.rows.slice(0, 100)) {
        const pName = cellToStr(row[0]);
        if (!pName) continue;
        await upsertCtrlParty(snapshot.company.dbName, {
          partyType: cellToStr(row[2]).toLowerCase().includes('supp') ? 'Supplier' : 'Customer',
          name: pName,
          companyName: cellToStr(row[1], pName),
          phone: cellToStr(row[3], '0000000000'),
          email: cellToStr(row[4], 'party@example.com'),
          country: cellToStr(row[5], 'India'),
          gstin: cellToStr(row[6]) || undefined,
          salesRepName: cellToStr(row[7], snapshot.company.name),
          openingBalancePaise: 0,
          balanceMode: 'collect',
        });
        count += 1;
      }
      setBulkStatus(`Imported ${String(count)} parties successfully.`);
      await refresh();
    } catch (err) {
      setBulkStatus(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4" data-testid="ctrl-parties-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-xl font-bold">All Parties</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              setBulkOpen(true);
            }}
          >
            <Upload className="mr-1.5 size-4" aria-hidden="true" />
            Bulk Upload
          </Button>
          <Button
            type="button"
            className="min-h-[44px]"
            onClick={() => {
              openPartyModal();
            }}
            data-testid="ctrl-create-party-btn"
          >
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Create Party
          </Button>
        </div>
      </div>

      {/* 3 Top Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="border-border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">All Parties</p>
            <p className="mt-1 text-2xl font-bold">{String(snapshot.metrics.totalPartiesCount)}</p>
            <p className="text-xs text-muted-foreground">Collect + Pay</p>
          </CardContent>
        </Card>
        <Card className="border-border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">To Collect</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {formatINR(snapshot.metrics.toCollectPaise)}
            </p>
            <p className="text-xs text-muted-foreground">Receivable</p>
          </CardContent>
        </Card>
        <Card className="border-border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">To Pay</p>
            <p className="mt-1 text-2xl font-bold text-rose-600">
              {formatINR(snapshot.metrics.toPayPaise)}
            </p>
            <p className="text-xs text-muted-foreground">Payable</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search clients..."
          className="h-11 min-w-[180px] flex-1"
        />
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as 'all' | 'Customer' | 'Supplier');
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">All Parties</option>
          <option value="Customer">Customers</option>
          <option value="Supplier">Suppliers</option>
        </select>
        <select
          value={repFilter}
          onChange={(e) => {
            setRepFilter(e.target.value);
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">All Sales Persons</option>
          {snapshot.salesReps.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <Card className="border-border shadow-sm">
        <CardContent className="p-3">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No parties found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Company Name</th>
                    <th className="py-2 pr-3">Representative</th>
                    <th className="py-2 pr-3">Phone</th>
                    <th className="py-2 pr-3">No. of Invoices</th>
                    <th className="py-2 pr-3">Sales Rep</th>
                    <th className="py-2 pr-3">Balance</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((p, idx) => (
                    <tr key={p.ledger.id}>
                      <td className="py-2.5 pr-3 text-xs">{String(idx + 1)}</td>
                      <td className="py-2.5 pr-3 font-medium">
                        <div>{p.companyName}</div>
                        <Badge variant="outline" className="text-[10px]">
                          {p.partyType}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3">{p.representativeName}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{p.phone}</td>
                      <td className="py-2.5 pr-3">{String(p.invoiceCount)}</td>
                      <td className="py-2.5 pr-3 text-xs">{p.salesRepName}</td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {formatINR(Math.abs(p.closingSignedPaise))}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              openPartyModal(p.ledger);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title={p.isLost ? 'Restore Party' : 'Mark Lost'}
                            onClick={() => {
                              void setCtrlPartyLost(
                                snapshot.company.dbName,
                                p.ledger,
                                !p.isLost
                              ).then(refresh);
                            }}
                          >
                            <UserMinus className="size-4 text-amber-600" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            onClick={() => {
                              void deleteCtrlLedgerSafe(snapshot.company.dbName, p.ledger.id).then(
                                refresh
                              );
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Bulk Upload Parties</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setBulkOpen(false);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full min-h-[44px]"
              onClick={() => {
                void handleBulkPartyTemplate();
              }}
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              Download Template (.xlsx)
            </Button>
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-3 text-sm font-semibold text-primary">
              <Upload className="size-4" aria-hidden="true" />
              <span>Choose Excel/CSV File</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={(e) => {
                  void handleBulkPartyUpload(e);
                }}
              />
            </label>
            {bulkStatus && <p className="text-xs text-muted-foreground">{bulkStatus}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function CtrlItemsInventoryPage() {
  const { snapshot, openItemModal, refresh } = useCtrlBooks();
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const [fieldsModalOpen, setFieldsModalOpen] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.items.filter(
      (i) =>
        !q ||
        i.item.name.toLowerCase().includes(q) ||
        (i.item.hsnCode?.toLowerCase().includes(q) ?? false)
    );
  }, [snapshot, search]);

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-items-page">
        <h1 className="text-xl font-bold">Items & Inventory</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const handleBulkTemplate = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([
      ['Item Name', 'HSN Code', 'Quantity', 'Rate', 'Units', 'Godown', 'GST %', 'Supply Type'],
      ['Sample Product', '8471', 10, 100, 'PCS', 'Main', 18, 'Goods'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Items');
    XLSX.writeFile(wb, 'Items_Bulk_Upload_Template.xlsx');
  };

  const handleBulkUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkStatus('Uploading...');
    try {
      const { parseSpreadsheetInWorker } = await import('../import-export/spreadsheetParser');
      const wb = await parseSpreadsheetInWorker(file);
      const firstSheet = wb.sheetNames[0];
      const sheet = firstSheet ? wb.sheets[firstSheet] : undefined;
      if (!sheet) throw new Error('Empty workbook');

      let count = 0;
      for (const row of sheet.rows.slice(0, 100)) {
        const itemName = cellToStr(row[0]);
        if (!itemName) continue;
        const qtyStr = cellToStr(row[2]);
        const rateStr = cellToStr(row[3]);
        const qtyMilli = qtyStr ? toQtyMilli(qtyStr) : QTY_SCALE;
        const ratePaise = rateStr ? toPaise(rateStr) : 0;
        const gstBps = Math.round((Number(cellToStr(row[6], '5')) || 0) * 100);
        await upsertCtrlItem(snapshot.company.dbName, {
          name: itemName,
          hsnCode: cellToStr(row[1]),
          qtyMilli,
          ratePaise,
          unitSymbol: cellToStr(row[4], 'NOS'),
          godownName: cellToStr(row[5], 'Main'),
          taxKind: 'GST',
          gstRateBps: gstBps,
          supplyType: cellToStr(row[7]).toLowerCase().includes('serv') ? 'Services' : 'Goods',
        });
        count += 1;
      }
      setBulkStatus(`Uploaded ${String(count)} items cleanly.`);
      await refresh();
    } catch (err) {
      setBulkStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddField = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!newFieldName.trim()) return;
    await saveCtrlCustomItemFields(snapshot.company.dbName, [
      ...snapshot.customItemFields,
      newFieldName.trim(),
    ]);
    setNewFieldName('');
    await refresh();
  };

  return (
    <div className="space-y-4" data-testid="ctrl-items-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-xl font-bold">Items & Inventory</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              setBulkOpen(true);
            }}
          >
            <Upload className="mr-1.5 size-4" aria-hidden="true" />
            Bulk Upload
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              setFieldsModalOpen(true);
            }}
          >
            <SlidersHorizontal className="mr-1.5 size-4" aria-hidden="true" />
            Manage Fields
          </Button>
          <Button
            type="button"
            className="min-h-[44px]"
            onClick={() => {
              openItemModal();
            }}
            data-testid="ctrl-add-item-btn"
          >
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Add Item
          </Button>
        </div>
      </div>

      <Input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
        placeholder="Search items..."
        className="h-11 max-w-sm"
      />

      <Card className="border-border shadow-sm">
        <CardContent className="p-3">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No items added yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Item Name</th>
                    <th className="py-2 pr-3">HSN Code</th>
                    <th className="py-2 pr-3">Quantity</th>
                    <th className="py-2 pr-3">Rate</th>
                    <th className="py-2 pr-3">Value</th>
                    <th className="py-2 pr-3">Units</th>
                    <th className="py-2 pr-3">Godown</th>
                    <th className="py-2 pr-3">Tax Rate</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((row, idx) => (
                    <tr key={row.item.id}>
                      <td className="py-2.5 pr-3 text-xs">{String(idx + 1)}</td>
                      <td className="py-2.5 pr-3 font-medium">
                        <div>{row.item.name}</div>
                        <span className="text-[10px] text-muted-foreground">{row.supplyType}</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{row.item.hsnCode || '-'}</td>
                      <td className="py-2.5 pr-3">{fromQtyMilli(row.currentQtyMilli)}</td>
                      <td className="py-2.5 pr-3">{formatINR(row.item.openingRatePaise)}</td>
                      <td className="py-2.5 pr-3">{formatINR(row.currentValuePaise)}</td>
                      <td className="py-2.5 pr-3">{row.unitSymbol}</td>
                      <td className="py-2.5 pr-3">{row.godownName}</td>
                      <td className="py-2.5 pr-3">
                        {row.taxKind} {String((row.item.gstRateBps ?? 0) / 100)}%
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              openItemModal(row.item);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            onClick={() => {
                              void deleteCtrlItem(snapshot.company.dbName, row.item.id).then(
                                refresh
                              );
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Bulk Upload Items (max 100 rows per upload)</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setBulkOpen(false);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] w-full"
              onClick={() => {
                void handleBulkTemplate();
              }}
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              Download Template
            </Button>
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-3 text-sm font-semibold text-primary">
              <Upload className="size-4" aria-hidden="true" />
              <span>Click to choose .xlsx, .xls, or .csv</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={(e) => {
                  void handleBulkUpload(e);
                }}
              />
            </label>
            {bulkStatus && <p className="text-xs text-muted-foreground">{bulkStatus}</p>}
          </div>
        </div>
      )}

      {fieldsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Manage Custom Item Fields</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setFieldsModalOpen(false);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <ul className="divide-y divide-border text-sm">
              {snapshot.customItemFields.map((f) => (
                <li key={f} className="flex items-center justify-between py-2">
                  <span>{f}</span>
                  {f !== 'Batch No.' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => {
                        void saveCtrlCustomItemFields(
                          snapshot.company.dbName,
                          snapshot.customItemFields.filter((x) => x !== f)
                        ).then(refresh);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <form
              onSubmit={(e) => {
                void handleAddField(e);
              }}
              className="flex gap-2"
            >
              <Input
                value={newFieldName}
                onChange={(e) => {
                  setNewFieldName(e.target.value);
                }}
                placeholder="e.g. Expiry Date, Serial No."
                className="h-11 flex-1"
              />
              <Button type="submit" className="min-h-[44px]">
                Add Field
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function CtrlPartiesWithoutBillsPage() {
  const { snapshot, openBillModal } = useCtrlBooks();
  const [search, setSearch] = useState('');

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-parties-without-bills-page">
        <h1 className="text-xl font-bold">Parties Without Bills</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const total = snapshot.parties.length;
  const withoutCount = snapshot.partiesWithoutBills.length;
  const withCount = Math.max(0, total - withoutCount);
  const pct = total > 0 ? ((withoutCount / total) * 100).toFixed(2) : '0.00';

  const q = search.trim().toLowerCase();
  const filtered = snapshot.partiesWithoutBills.filter(
    (p) =>
      !q ||
      p.companyName.toLowerCase().includes(q) ||
      p.representativeName.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4" data-testid="ctrl-parties-without-bills-page">
      <div className="flex items-center gap-2">
        <AlertCircle className="size-6 text-primary" aria-hidden="true" />
        <h1 className="text-xl font-bold">Parties Without Bills</h1>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Parties</p>
            <p className="mt-1 text-2xl font-bold">{String(total)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">With Bills</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{String(withCount)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Without Bills</p>
            <p className="mt-1 text-2xl font-bold text-rose-600">{String(withoutCount)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Percentage</p>
            <p className="mt-1 text-2xl font-bold">{pct}%</p>
          </CardContent>
        </Card>
      </div>

      <Input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
        placeholder="Search clients by name, email, phone..."
        className="h-11 max-w-md"
      />

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 p-8 text-center">
            <CheckCircle2 className="mx-auto size-10 text-emerald-500" aria-hidden="true" />
            <h2 className="text-base font-bold">All Parties Have Bills!</h2>
            <p className="text-xs text-muted-foreground">
              Great job! Every client has at least one bill created.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-3">
            <ul className="divide-y divide-border text-sm">
              {filtered.map((p) => (
                <li
                  key={p.ledger.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-semibold">{p.companyName}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.phone} • {p.salesRepName}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      openBillModal('tax_invoice');
                    }}
                  >
                    + Create Bill
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function CtrlUpcomingRenewalPage() {
  const { snapshot, openPreviewModal } = useCtrlBooks();
  const [daysRange, setDaysRange] = useState(90);
  const [repFilter, setRepFilter] = useState('all');
  const [search, setSearch] = useState('');

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-renewals-page">
        <h1 className="text-xl font-bold">Upcoming Renewal</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const today = todayIso();
  const maxIso = addDaysIso(today, daysRange);
  const q = search.trim().toLowerCase();

  const renewals = snapshot.upcomingRenewals.filter((b) => {
    if (!b.renewalDateIso) return false;
    if (b.renewalDateIso < today || b.renewalDateIso > maxIso) return false;
    if (repFilter !== 'all' && b.salesRepName !== repFilter) return false;
    if (!q) return true;
    return b.billNumber.toLowerCase().includes(q) || b.customerName.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4" data-testid="ctrl-renewals-page">
      <div className="flex items-center gap-2">
        <RefreshCw className="size-6 text-primary" aria-hidden="true" />
        <h1 className="text-xl font-bold">All Upcoming Renewals</h1>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={daysRange}
          onChange={(e) => {
            setDaysRange(Number(e.target.value));
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value={30}>Next 30 days</option>
          <option value={90}>Next 90 days</option>
          <option value={180}>Next 180 days</option>
        </select>

        <select
          value={repFilter}
          onChange={(e) => {
            setRepFilter(e.target.value);
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">All Sales Persons</option>
          {snapshot.salesReps.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search clients or bills..."
          className="h-11 min-w-[180px] flex-1"
        />
      </div>

      <Card>
        <CardContent className="p-4">
          {renewals.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No renewals matching your filters in the selected time period.
            </p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {renewals.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">
                      {b.customerName} • <span className="font-mono text-xs">{b.billNumber}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Renewal Date: {formatDisplayDate(b.renewalDateIso ?? today)} •{' '}
                      {formatINR(b.totalPaise)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      openPreviewModal(b);
                    }}
                  >
                    View / Share
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function CtrlLostPartiesPage() {
  const { snapshot, refresh } = useCtrlBooks();
  const [search, setSearch] = useState('');

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-lost-parties-page">
        <h1 className="text-xl font-bold">Lost Party</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = snapshot.lostParties.filter(
    (p) =>
      !q ||
      p.companyName.toLowerCase().includes(q) ||
      p.representativeName.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4" data-testid="ctrl-lost-parties-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">Lost Parties</h1>
          <p className="text-xs text-muted-foreground">
            Total {String(snapshot.lostParties.length)} lost clients
          </p>
        </div>
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search by company name or bill number..."
          className="h-11 max-w-xs"
        />
      </div>

      <Card>
        <CardContent className="p-4">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No lost clients found.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {filtered.map((p) => (
                <li
                  key={p.ledger.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-semibold">{p.companyName}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.phone} • {p.email}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void setCtrlPartyLost(snapshot.company.dbName, p.ledger, false).then(refresh);
                    }}
                  >
                    <UserCheck className="mr-1.5 size-4" aria-hidden="true" />
                    Restore Client
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
