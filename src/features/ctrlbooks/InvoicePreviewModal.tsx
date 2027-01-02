import { useState } from 'react';
import { Download, MessageCircle, Printer, X } from 'lucide-react';
import type {
  CompanyRecord,
  CtrlBillRecord,
  CtrlInvoiceTemplate,
  LedgerRecord,
} from '../../accounting/types';
import { fromQtyMilli } from '../../accounting/stock/units';
import { formatDisplayDate } from '../../core/dates';
import { amountToIndianWords, formatINR } from '../../core/money';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface InvoicePreviewModalProps {
  readonly bill: CtrlBillRecord;
  readonly company: CompanyRecord;
  readonly customer?: LedgerRecord;
  readonly bank?: LedgerRecord;
  readonly initialKindOverride?: 'tax_invoice' | 'proforma';
  readonly onClose: () => void;
}

const TEMPLATE_OPTIONS: readonly { readonly id: CtrlInvoiceTemplate; readonly label: string }[] = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'tally', label: 'Tally' },
  { id: 'modern', label: 'Modern' },
  { id: 'classic', label: 'Classic' },
  { id: 'wholesale', label: 'Wholesale' },
];

export function InvoicePreviewModal({
  bill,
  company,
  customer,
  bank,
  initialKindOverride,
  onClose,
}: InvoicePreviewModalProps) {
  const [template, setTemplate] = useState<CtrlInvoiceTemplate>(bill.invoiceTemplate);
  const [copies, setCopies] = useState<readonly ('Original' | 'Duplicate' | 'Challan')[]>([
    'Original',
  ]);
  const [downloading, setDownloading] = useState(false);

  const docType = initialKindOverride ?? bill.kind;
  const docTitle =
    docType === 'proforma'
      ? 'PROFORMA INVOICE'
      : docType === 'purchase'
        ? 'PURCHASE BILL'
        : 'TAX INVOICE';
  const isIntra = bill.taxType === 'intra';
  const halfTax = Math.floor(bill.taxPaise / 2);
  const sgstTax = bill.taxPaise - halfTax;

  const toggleCopy = (copyName: 'Original' | 'Duplicate' | 'Challan') => {
    setCopies((prev) => {
      if (prev.includes(copyName)) {
        return prev.length > 1 ? prev.filter((c) => c !== copyName) : prev;
      }
      return [...prev, copyName];
    });
  };

  const selectAllCopies = () => {
    setCopies(['Original', 'Duplicate', 'Challan']);
  };

  const handleWhatsAppShare = () => {
    const text = [
      `*${docTitle}: ${bill.billNumber}*`,
      `From: ${company.name}`,
      `To: ${bill.customerName}`,
      `Date: ${formatDisplayDate(bill.billingDateIso)}`,
      `Total: ${formatINR(bill.totalPaise)}`,
    ].join('\n');
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const { generateDevanagariPdfBytes, triggerBlobDownload } =
        await import('../simple/pdfExport');
      const bytes = await generateDevanagariPdfBytes({
        title: `${company.name} — ${docTitle} (${bill.billNumber})`,
        subtitle: `Date: ${formatDisplayDate(bill.billingDateIso)} | Bill To: ${bill.customerName} | Copies: ${copies.join(', ')}`,
        sections: [
          {
            heading: `Invoice Summary (${template.toUpperCase()} Format)`,
            tableHeaders: ['Item', 'HSN', 'Qty', 'Rate', 'Taxable', 'Total'],
            tableRows: bill.lines.map((l) => [
              l.itemName,
              l.hsnCode || '-',
              `${fromQtyMilli(l.qtyMilli)} ${l.unitSymbol}`,
              formatINR(l.ratePaise),
              formatINR(l.taxablePaise),
              formatINR(l.totalPaise),
            ]),
          },
          {
            heading: 'Totals & Bank Details',
            paragraphs: [
              `Taxable Amount: ${formatINR(bill.taxablePaise)}`,
              isIntra
                ? `CGST: ${formatINR(halfTax)} | SGST: ${formatINR(sgstTax)}`
                : `IGST: ${formatINR(bill.taxPaise)}`,
              `Grand Total: ${formatINR(bill.totalPaise)} (${amountToIndianWords(bill.totalPaise, 'en')})`,
              bank?.bank
                ? `Bank: ${bank.bank.bankName ?? bank.name} | A/C: ${bank.bank.accountNumber ?? '-'} | IFSC: ${bank.bank.ifsc ?? '-'}`
                : 'Bank: Not specified',
            ],
          },
        ],
      });
      triggerBlobDownload(bytes, `${bill.billNumber}-${docType}.pdf`, 'application/pdf');
    } finally {
      setDownloading(false);
    }
  };

  const headerClasses =
    template === 'modern'
      ? 'rounded-t-lg bg-gradient-to-r from-indigo-600 to-purple-600 p-5 text-white'
      : template === 'wholesale'
        ? 'border-b-2 border-slate-800 bg-slate-50 p-4 text-slate-900'
        : template === 'classic'
          ? 'border-b-2 border-double border-slate-800 p-5 font-serif text-slate-900'
          : 'border-b border-slate-300 p-5 text-slate-900';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="ctrl-invoice-preview-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
        {/* Top Modal Controls matching video */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold">{bill.billNumber}</span>
            <Badge variant={bill.status === 'approved' ? 'default' : 'secondary'}>
              {bill.status === 'approved' ? 'PAID / APPROVED' : bill.status.toUpperCase()}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[38px] border-emerald-500/40 text-emerald-700"
              onClick={handleWhatsAppShare}
            >
              <MessageCircle className="mr-1.5 size-4" aria-hidden="true" />
              WhatsApp
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[38px]"
              onClick={() => {
                window.print();
              }}
            >
              <Printer className="mr-1.5 size-4" aria-hidden="true" />
              Print
            </Button>
            <Button
              type="button"
              size="sm"
              className="min-h-[38px]"
              disabled={downloading}
              onClick={() => {
                void handleDownloadPdf();
              }}
              data-testid="ctrl-preview-download-btn"
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              Download ({String(copies.length)})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-h-[38px] min-w-[38px]"
              onClick={onClose}
              aria-label="Close Preview"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Copies & 5-Template Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-muted-foreground">Copies to download:</span>
            <button
              type="button"
              className="font-semibold text-primary underline"
              onClick={selectAllCopies}
            >
              Select all
            </button>
            {(['Original', 'Duplicate', 'Challan'] as const).map((cp) => (
              <label key={cp} className="flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={copies.includes(cp)}
                  onChange={() => {
                    toggleCopy(cp);
                  }}
                />
                <span>{cp}</span>
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="ctrl-template-select" className="font-medium text-muted-foreground">
              Template:
            </label>
            <select
              id="ctrl-template-select"
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value as CtrlInvoiceTemplate);
              }}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs font-medium"
              data-testid="ctrl-template-switcher"
            >
              {TEMPLATE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Printable A4 Sheet Canvas */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 dark:bg-slate-900">
          {copies.map((copyLabel) => (
            <div
              key={copyLabel}
              className={`mx-auto mb-6 max-w-3xl bg-white text-xs text-slate-900 shadow-md ${
                template === 'classic'
                  ? 'border-4 border-double border-slate-800'
                  : 'border border-slate-300'
              }`}
            >
              {/* Header */}
              <div className={headerClasses}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {company.logoDataUrl && (
                      <img
                        src={company.logoDataUrl}
                        alt={company.name}
                        className="size-14 rounded object-contain bg-white/90 p-1"
                      />
                    )}
                    <div>
                      <h2 className="text-base font-bold">{company.name}</h2>
                      {company.address && <p className="max-w-sm opacity-90">{company.address}</p>}
                      <p className="opacity-90">
                        {company.gstin ? `GSTIN: ${company.gstin} • ` : ''}
                        State: {company.state}
                      </p>
                      {(company.pan || company.cin) && (
                        <p className="opacity-90">
                          {company.pan ? `PAN: ${company.pan} ` : ''}
                          {company.cin ? `• CIN: ${company.cin}` : ''}
                        </p>
                      )}
                      {(company.mobile || company.email) && (
                        <p className="opacity-90">
                          {company.mobile ? `Ph: ${company.mobile} ` : ''}
                          {company.email ? `• ${company.email}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-base font-bold tracking-wide">{docTitle}</p>
                    <p className="text-[11px] uppercase opacity-80">{copyLabel} FOR RECIPIENT</p>
                    <p className="mt-1 font-mono font-semibold">{bill.billNumber}</p>
                    <p>Date: {formatDisplayDate(bill.billingDateIso)}</p>
                    {bill.renewalDateIso && (
                      <p>Renewal: {formatDisplayDate(bill.renewalDateIso)}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Bill To & Ship To */}
              <div className="grid grid-cols-1 gap-3 border-b border-slate-300 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Bill To</p>
                  <p className="text-sm font-bold">{bill.customerName}</p>
                  {customer?.party?.address && <p>{customer.party.address}</p>}
                  {customer?.party?.phone && <p>Phone: {customer.party.phone}</p>}
                  {customer?.party?.gstin && <p>GSTIN: {customer.party.gstin}</p>}
                </div>
                {(bill.consigneeName || bill.orderNo) && (
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      Ship To / Dispatch
                    </p>
                    {bill.consigneeName && <p className="font-semibold">{bill.consigneeName}</p>}
                    {bill.consigneeAddress && <p>{bill.consigneeAddress}</p>}
                    {bill.orderNo && <p>Order Ref: {bill.orderNo}</p>}
                    {bill.dispatchDetails && <p>Dispatch: {bill.dispatchDetails}</p>}
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 text-[11px]">
                      <th className="p-2">#</th>
                      <th className="p-2">Description</th>
                      <th className="p-2">HSN/SAC</th>
                      <th className="p-2">GST %</th>
                      <th className="p-2 text-right">Qty</th>
                      <th className="p-2 text-right">Rate</th>
                      <th className="p-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.lines.map((line, idx) => (
                      <tr key={line.id} className="border-b border-slate-200">
                        <td className="p-2">{String(idx + 1)}</td>
                        <td className="p-2 font-medium">
                          <div>{line.itemName}</div>
                          {line.batchNo && (
                            <div className="text-[10px] text-slate-500">Batch: {line.batchNo}</div>
                          )}
                        </td>
                        <td className="p-2">{line.hsnCode || '-'}</td>
                        <td className="p-2">{String(line.gstRateBps / 100)}%</td>
                        <td className="p-2 text-right">
                          {fromQtyMilli(line.qtyMilli)} {line.unitSymbol}
                        </td>
                        <td className="p-2 text-right">{formatINR(line.ratePaise)}</td>
                        <td className="p-2 text-right font-semibold">
                          {formatINR(line.taxablePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Tax Breakup & Totals */}
              <div className="grid grid-cols-1 gap-4 border-b border-slate-300 p-4 sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-slate-600">Amount Chargeable (in words)</p>
                  <p className="mt-1 font-bold">{amountToIndianWords(bill.totalPaise, 'en')}</p>
                  {bill.remark && (
                    <p className="mt-2 text-slate-600">
                      <strong>Remark:</strong> {bill.remark}
                    </p>
                  )}
                </div>

                <div className="space-y-1 text-right">
                  <div className="flex justify-between">
                    <span>Taxable Value</span>
                    <span>{formatINR(bill.taxablePaise)}</span>
                  </div>
                  {isIntra ? (
                    <>
                      <div className="flex justify-between">
                        <span>CGST</span>
                        <span>{formatINR(halfTax)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST</span>
                        <span>{formatINR(sgstTax)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>IGST</span>
                      <span>{formatINR(bill.taxPaise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold">
                    <span>Grand Total</span>
                    <span>{formatINR(bill.totalPaise)}</span>
                  </div>
                </div>
              </div>

              {/* Footer: Bank Details & Authorised Signatory */}
              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                <div>
                  <p className="font-bold uppercase text-slate-600">Company Bank Details</p>
                  {bank?.bank ? (
                    <div className="mt-1 space-y-0.5 text-[11px]">
                      <p>Bank Name: {bank.bank.bankName ?? bank.name}</p>
                      <p>A/C Holder: {bank.bank.accountHolderName ?? company.name}</p>
                      <p>Account No: {bank.bank.accountNumber ?? '-'}</p>
                      <p>IFSC: {bank.bank.ifsc ?? '-'}</p>
                      {bank.bank.branchName && <p>Branch: {bank.bank.branchName}</p>}
                    </div>
                  ) : (
                    <p className="mt-1 text-slate-500">Add a bank account under Company & Bank</p>
                  )}
                </div>

                <div className="flex flex-col items-end justify-between text-right">
                  <p className="font-semibold">For {company.name}</p>
                  {company.signatureDataUrl ? (
                    <img
                      src={company.signatureDataUrl}
                      alt="Authorised Signatory"
                      className="my-2 max-h-14 max-w-[160px] object-contain"
                    />
                  ) : (
                    <div className="my-4 h-6" />
                  )}
                  <p className="border-t border-slate-400 pt-1 text-[11px]">Authorised Signatory</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
