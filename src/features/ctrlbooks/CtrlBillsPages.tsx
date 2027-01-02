import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CtrlBillRecord, CtrlBillStatus } from '../../accounting/types';
import { addDaysIso, formatDisplayDate, todayIso } from '../../core/dates';
import { formatINR, fromPaise } from '../../core/money';
import {
  convertProformaToTaxInvoice,
  deleteCtrlBill,
  updateCtrlBillStatus,
} from '../../data/repositories/ctrlbooksRepository';
import { sanitizeExcelText } from '../import-export/excelExport';
import { triggerBlobDownload } from '../simple/pdfExport';
import { useCtrlBooks } from './useCtrlBooks';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function CtrlAllBillsPage() {
  const { snapshot, openBillModal, openPreviewModal, refresh } = useCtrlBooks();
  const [billTab, setBillTab] = useState<'sales' | 'purchase'>('sales');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CtrlBillStatus>('all');
  const [repFilter, setRepFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'last30'>('all');
  const [downloadChoiceBill, setDownloadChoiceBill] = useState<CtrlBillRecord | null>(null);
  const [forcedPreviewKind, setForcedPreviewKind] = useState<'tax_invoice' | 'proforma' | null>(
    null
  );

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    const today = todayIso();
    const min30 = addDaysIso(today, -30);
    const sourceList = billTab === 'purchase' ? snapshot.purchaseBills : snapshot.bills;

    return sourceList.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (repFilter !== 'all' && b.salesRepName !== repFilter) return false;
      if (dateFilter === 'today' && b.billingDateIso !== today) return false;
      if (dateFilter === 'last30' && b.billingDateIso < min30) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        (b.supplierInvoiceNo?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [snapshot, billTab, search, statusFilter, repFilter, dateFilter]);

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-all-bills-page">
        <h1 className="text-xl font-bold">All Bills</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const handleExportExcel = async () => {
    const ExcelJs = await import('exceljs');
    const wb = new ExcelJs.Workbook();
    const sheet = wb.addWorksheet('All Bills');
    sheet.addRow([`${snapshot.company.name} — All Bills`]);
    sheet.addRow([]);
    const hdr = sheet.addRow([
      '#',
      'Bill No',
      'Party',
      'Amount',
      'Status',
      'Sales Person',
      'Billing Date',
    ]);
    hdr.font = { bold: true };
    filtered.forEach((b, idx) => {
      sheet.addRow([
        idx + 1,
        sanitizeExcelText(b.billNumber),
        sanitizeExcelText(b.customerName),
        Number(fromPaise(b.totalPaise)),
        b.status,
        sanitizeExcelText(b.salesRepName ?? ''),
        formatDisplayDate(b.billingDateIso),
      ]);
    });
    const buf = await wb.xlsx.writeBuffer();
    triggerBlobDownload(
      new Uint8Array(buf),
      `${snapshot.company.name.replace(/\s+/g, '_')}_Bills.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const handleWhatsApp = (bill: CtrlBillRecord) => {
    const msg = `Invoice ${bill.billNumber}\nParty: ${bill.customerName}\nDate: ${formatDisplayDate(bill.billingDateIso)}\nTotal: ${formatINR(bill.totalPaise)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const statusBadgeVariant = (status: CtrlBillStatus) => {
    if (status === 'approved') return 'default';
    if (status === 'pending_approval') return 'secondary';
    return 'destructive';
  };

  const statusLabel = (status: CtrlBillStatus) => {
    if (status === 'approved') return 'Approved';
    if (status === 'pending_approval') return 'Pending Approval';
    return 'Correction';
  };

  return (
    <div className="space-y-4" data-testid="ctrl-all-bills-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-xl font-bold">All Bills</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              void handleExportExcel();
            }}
            data-testid="ctrl-export-bills-excel"
          >
            <Download className="mr-1.5 size-4 text-emerald-600" aria-hidden="true" />
            Export Excel
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              setBillTab('purchase');
              openBillModal('purchase');
            }}
            data-testid="ctrl-create-purchase-btn"
          >
            <Plus className="mr-1.5 size-4 text-emerald-700" aria-hidden="true" />
            Purchase Bill
          </Button>
          <Button
            type="button"
            className="min-h-[44px]"
            onClick={() => {
              openBillModal('tax_invoice');
            }}
            data-testid="ctrl-create-bill-btn"
          >
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Create Bill
          </Button>
        </div>
      </div>

      {/* Sales Invoices vs Purchase Bills tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={billTab === 'sales' ? 'default' : 'outline'}
          className="min-h-[40px]"
          onClick={() => {
            setBillTab('sales');
          }}
          data-testid="ctrl-bills-tab-sales"
        >
          Sales Invoices ({String(snapshot.bills.length)})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={billTab === 'purchase' ? 'default' : 'outline'}
          className="min-h-[40px]"
          onClick={() => {
            setBillTab('purchase');
          }}
          data-testid="ctrl-bills-tab-purchase"
        >
          Purchase Bills ({String(snapshot.purchaseBills.length)})
        </Button>
      </div>

      {/* Filters matching video */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search bill no, client or specifics..."
          className="h-11"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | CtrlBillStatus);
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="approved">Approved</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="correction">Correction</option>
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
        <select
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value as 'all' | 'today' | 'last30');
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">Billing Date: All Dates</option>
          <option value="today">Today</option>
          <option value="last30">Last 30 Days</option>
        </select>
      </div>

      <Card className="border-border shadow-sm">
        <CardContent className="p-3">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No bills created yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Bill No</th>
                    <th className="py-2 pr-3">Party</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Created By</th>
                    <th className="py-2 pr-3">Billing Date</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((bill, idx) => (
                    <tr key={bill.id}>
                      <td className="py-2.5 pr-3 text-xs">{String(idx + 1)}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">
                        {bill.billNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{bill.customerName}</td>
                      <td className="py-2.5 pr-3 font-bold">{formatINR(bill.totalPaise)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={statusBadgeVariant(bill.status)}>
                          {statusLabel(bill.status)}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div>{bill.salesRepName ?? bill.createdByName}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        {formatDisplayDate(bill.billingDateIso)}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Preview"
                            onClick={() => {
                              openPreviewModal(bill);
                            }}
                            data-testid={`ctrl-view-bill-${bill.billNumber}`}
                          >
                            <Eye className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Edit"
                            onClick={() => {
                              openBillModal(bill.kind, bill);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Download Invoice"
                            onClick={() => {
                              setDownloadChoiceBill(bill);
                            }}
                          >
                            <Download className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="WhatsApp Share"
                            onClick={() => {
                              handleWhatsApp(bill);
                            }}
                          >
                            <MessageCircle className="size-4 text-emerald-600" aria-hidden="true" />
                          </Button>
                          {bill.status !== 'approved' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              title="Approve"
                              onClick={() => {
                                void updateCtrlBillStatus(
                                  snapshot.company.dbName,
                                  bill.id,
                                  'approved'
                                ).then(refresh);
                              }}
                            >
                              <Check className="size-4 text-emerald-600" aria-hidden="true" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            title="Delete"
                            onClick={() => {
                              void deleteCtrlBill(snapshot.company.dbName, bill.id).then(refresh);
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

      {/* Download Format Picker Modal (Proforma Invoice vs Tax Invoice as shown in video) */}
      {downloadChoiceBill && !forcedPreviewKind && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Download Invoice</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setDownloadChoiceBill(null);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <button
              type="button"
              className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-border p-3 text-left text-sm font-medium hover:bg-muted"
              onClick={() => {
                setForcedPreviewKind('proforma');
              }}
            >
              <span>Proforma Invoice</span>
              <span className="font-mono text-xs text-muted-foreground">
                PI-{downloadChoiceBill.billNumber}
              </span>
            </button>
            <button
              type="button"
              className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-border p-3 text-left text-sm font-medium hover:bg-muted"
              onClick={() => {
                setForcedPreviewKind('tax_invoice');
              }}
            >
              <span>Tax Invoice</span>
              <span className="font-mono text-xs text-muted-foreground">
                {downloadChoiceBill.billNumber}
              </span>
            </button>
          </div>
        </div>
      )}

      {downloadChoiceBill && forcedPreviewKind && (
        <InvoicePreviewModal
          bill={downloadChoiceBill}
          company={snapshot.company}
          customer={
            snapshot.parties.find((p) => p.ledger.id === downloadChoiceBill.customerLedgerId)
              ?.ledger
          }
          bank={
            snapshot.banks.find((b) => b.id === downloadChoiceBill.bankLedgerId) ??
            snapshot.banks.find((b) => b.id === snapshot.defaultBankId)
          }
          initialKindOverride={forcedPreviewKind}
          onClose={() => {
            setForcedPreviewKind(null);
            setDownloadChoiceBill(null);
          }}
        />
      )}
    </div>
  );
}

export function CtrlProformaPage() {
  const { snapshot, openBillModal, openPreviewModal, refresh } = useCtrlBooks();
  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-proforma-page">
        <h1 className="text-xl font-bold">Proforma Invoice</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = snapshot.proformas.filter((b) => {
    if (repFilter !== 'all' && b.salesRepName !== repFilter) return false;
    if (!q) return true;
    return b.billNumber.toLowerCase().includes(q) || b.customerName.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4" data-testid="ctrl-proforma-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-xl font-bold">Proforma Invoice</h1>
        </div>
        <Button
          type="button"
          className="min-h-[44px]"
          onClick={() => {
            openBillModal('proforma');
          }}
          data-testid="ctrl-create-proforma-btn"
        >
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          Create Proforma
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search bills..."
          className="h-11 max-w-xs"
        />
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
            <p className="py-8 text-center text-sm text-muted-foreground">No data found</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Proforma No</th>
                    <th className="py-2 pr-3">Party</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((p, idx) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 text-xs">{String(idx + 1)}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold">
                        {p.billNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-medium">{p.customerName}</td>
                      <td className="py-2.5 pr-3 font-bold">{formatINR(p.totalPaise)}</td>
                      <td className="py-2.5 pr-3 text-xs">{formatDisplayDate(p.billingDateIso)}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              void convertProformaToTaxInvoice(snapshot.company, p.id).then(
                                refresh
                              );
                            }}
                          >
                            <ArrowRightLeft className="mr-1 size-3.5" aria-hidden="true" />
                            Convert to Bill
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              openPreviewModal(p);
                            }}
                          >
                            <Eye className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              openBillModal('proforma', p);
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
                              void deleteCtrlBill(snapshot.company.dbName, p.id).then(refresh);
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
    </div>
  );
}
