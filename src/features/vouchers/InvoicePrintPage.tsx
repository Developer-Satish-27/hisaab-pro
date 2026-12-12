import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Printer } from 'lucide-react';
import { isBankGroup, isPartyGroup } from '../../accounting/balances';
import { fromQtyMilli } from '../../accounting/stock/units';
import type {
  BillRefRecord,
  GroupRecord,
  LedgerRecord,
  StockItemRecord,
  StockLineRecord,
  UnitRecord,
  VoucherEntryRecord,
  VoucherGstLineRecord,
  VoucherRecord,
  VoucherTypeCode,
  VoucherTypeRecord,
} from '../../accounting/types';
import { formatDisplayDate } from '../../core/dates';
import { amountToIndianWords, formatINR } from '../../core/money';
import {
  getCompanyTaxSettings,
  getVoucherWithEntries,
  listGroups,
  listLedgers,
  listStockItems,
  listUnits,
} from '../../data/repositories';
import { useCompany } from '../company/useCompany';

function companyMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'HP';
  if (words.length === 1) return (words[0] ?? 'HP').slice(0, 2).toUpperCase();
  return `${(words[0] ?? '')[0] ?? ''}${(words[1] ?? '')[0] ?? ''}`.toUpperCase();
}

const DOC_TITLE_KEY: Record<VoucherTypeCode, string> = {
  SALES: 'invoicePrint.docTypes.SALES',
  PURCHASE: 'invoicePrint.docTypes.PURCHASE',
  CREDIT_NOTE: 'invoicePrint.docTypes.CREDIT_NOTE',
  DEBIT_NOTE: 'invoicePrint.docTypes.DEBIT_NOTE',
  CONTRA: 'routes.vouchers.types.contra',
  PAYMENT: 'routes.vouchers.types.payment',
  RECEIPT: 'routes.vouchers.types.receipt',
  JOURNAL: 'routes.vouchers.types.journal',
  STOCK_JOURNAL: 'routes.vouchers.types.stockJournal',
};

export function InvoicePrintPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { voucherId } = useParams<{ voucherId: string }>();
  const { activeCompany } = useCompany();

  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [ledgers, setLedgers] = useState<LedgerRecord[]>([]);
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [stockItems, setStockItems] = useState<StockItemRecord[]>([]);
  const [voucher, setVoucher] = useState<VoucherRecord | null>(null);
  const [voucherType, setVoucherType] = useState<VoucherTypeRecord | null>(null);
  const [entries, setEntries] = useState<VoucherEntryRecord[]>([]);
  const [billRefs, setBillRefs] = useState<BillRefRecord[]>([]);
  const [stockLines, setStockLines] = useState<StockLineRecord[]>([]);
  const [gstLines, setGstLines] = useState<VoucherGstLineRecord[]>([]);
  const [defaultBankLedgerId, setDefaultBankLedgerId] = useState<string | undefined>(undefined);

  const loadInvoice = useCallback(async () => {
    if (!activeCompany || !voucherId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [gList, lList, uList, siList, taxCfg, detail] = await Promise.all([
        listGroups(activeCompany.dbName),
        listLedgers(activeCompany.dbName),
        listUnits(activeCompany.dbName),
        listStockItems(activeCompany.dbName),
        getCompanyTaxSettings(activeCompany.dbName),
        getVoucherWithEntries(activeCompany.dbName, voucherId),
      ]);
      setGroups(gList);
      setLedgers(lList);
      setUnits(uList);
      setStockItems(siList);
      setDefaultBankLedgerId(taxCfg.defaultBankLedgerId);
      if (detail) {
        setVoucher(detail.voucher);
        setVoucherType(detail.voucherType);
        setEntries([...detail.entries]);
        setBillRefs(detail.billRefs ? [...detail.billRefs] : []);
        setStockLines(detail.stockLines ? [...detail.stockLines] : []);
        setGstLines(detail.gstLines ? [...detail.gstLines] : []);
      } else {
        setVoucher(null);
      }
    } finally {
      setLoading(false);
    }
  }, [activeCompany, voucherId]);

  useEffect(() => {
    void loadInvoice();
  }, [loadInvoice]);

  const ledgersById = useMemo(() => new Map(ledgers.map((l) => [l.id, l])), [ledgers]);
  const unitsById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const stockItemsById = useMemo(() => new Map(stockItems.map((i) => [i.id, i])), [stockItems]);
  const companyBankLedger = useMemo(() => {
    if (defaultBankLedgerId) {
      const explicit = ledgers.find((l) => !l.isDeleted && l.id === defaultBankLedgerId);
      if (explicit) return explicit;
    }
    return ledgers.find((l) => !l.isDeleted && isBankGroup(l.groupId, groups));
  }, [defaultBankLedgerId, groups, ledgers]);

  const gstTotals = useMemo(() => {
    if (gstLines.length === 0) return null;
    const taxablePaise = gstLines.reduce((acc, g) => acc + g.taxablePaise, 0);
    const cgstPaise = gstLines.reduce((acc, g) => acc + g.cgstPaise, 0);
    const sgstPaise = gstLines.reduce((acc, g) => acc + g.sgstPaise, 0);
    const igstPaise = gstLines.reduce((acc, g) => acc + g.igstPaise, 0);
    const cessPaise = gstLines.reduce((acc, g) => acc + g.cessPaise, 0);
    const roundOffPaise = gstLines.reduce((acc, g) => acc + g.roundOffPaise, 0);
    return { taxablePaise, cgstPaise, sgstPaise, igstPaise, cessPaise, roundOffPaise };
  }, [gstLines]);

  const { partyLedger, lineItems, totalPaise } = useMemo(() => {
    if (!voucherType) {
      return { partyLedger: null, lineItems: [] as VoucherEntryRecord[], totalPaise: 0 };
    }
    const partySide =
      voucherType.code === 'SALES' || voucherType.code === 'DEBIT_NOTE' ? 'Dr' : 'Cr';
    const partyEntry =
      entries.find((e) => {
        if (e.side !== partySide) return false;
        const l = ledgersById.get(e.ledgerId);
        return Boolean(l && isPartyGroup(l.groupId, groups));
      }) ?? entries.find((e) => e.side === partySide);

    const pLedger = partyEntry ? (ledgersById.get(partyEntry.ledgerId) ?? null) : null;
    const itemLines = entries.filter((e) => e.id !== partyEntry?.id);
    const total = partyEntry
      ? partyEntry.amountPaise
      : entries.filter((e) => e.side === 'Dr').reduce((acc, e) => acc + e.amountPaise, 0);

    return {
      partyLedger: pLedger,
      lineItems: itemLines.length > 0 ? itemLines : entries,
      totalPaise: total,
    };
  }, [entries, groups, ledgersById, voucherType]);

  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const amountWords = useMemo(() => amountToIndianWords(totalPaise, lang), [lang, totalPaise]);

  if (!activeCompany || loading) {
    return (
      <div className="page-card">
        <p className="page-subtitle">{t('invoicePrint.loading')}</p>
      </div>
    );
  }

  if (!voucher || !voucherType) {
    return (
      <div className="page-card">
        <p className="error-banner">{t('invoicePrint.notFound')}</p>
        <button type="button" className="icon-btn" onClick={() => void navigate(-1)}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>
      </div>
    );
  }

  const monogram = companyMonogram(activeCompany.name);

  return (
    <div className="page-card">
      <div className="toolbar-row no-print" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void navigate(-1)}
          data-testid="invoice-back-btn"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{t('common.back')}</span>
        </button>
        <button
          type="button"
          className="icon-btn is-primary"
          onClick={() => {
            window.print();
          }}
          data-testid="invoice-print-btn"
        >
          <Printer size={16} aria-hidden="true" />
          <span>{t('financialReports.printPdf')}</span>
        </button>
      </div>

      <article className="invoice-sheet" data-testid="invoice-sheet">
        <header className="invoice-header">
          <div className="invoice-company-block">
            <div className="invoice-logo-badge" aria-hidden="true">
              {monogram}
            </div>
            <div>
              <h1 className="invoice-company-name" data-testid="invoice-company-name">
                {activeCompany.name}
              </h1>
              {activeCompany.address && (
                <p className="invoice-meta-line">{activeCompany.address}</p>
              )}
              <p className="invoice-meta-line">
                {t('ledgers.form.stateLabel')}: {activeCompany.state}
                {activeCompany.gstin ? ` | GSTIN: ${activeCompany.gstin}` : ''}
                {activeCompany.gstRegistrationType ? ` (${activeCompany.gstRegistrationType})` : ''}
              </p>
              {activeCompany.gstRegistrationType === 'Composition' && (
                <p className="invoice-meta-line">
                  <strong>{t('tax.compositionInvoiceNotice')}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="invoice-doc-badge">
            <div className="invoice-doc-title" data-testid="invoice-doc-title">
              {gstLines.length > 0 && voucherType.code === 'SALES'
                ? t('tax.taxInvoiceHeading')
                : t(DOC_TITLE_KEY[voucherType.code])}
            </div>
            <div className="invoice-meta-line">
              {t('invoicePrint.invoiceNo')}: <strong>{voucher.voucherNumber}</strong>
            </div>
            <div className="invoice-meta-line">
              {t('invoicePrint.date')}: <strong>{formatDisplayDate(voucher.dateIso)}</strong>
            </div>
            {voucher.placeOfSupply && (
              <div className="invoice-meta-line" data-testid="invoice-place-of-supply">
                {t('tax.placeOfSupplyLabel')}: <strong>{voucher.placeOfSupply}</strong>
              </div>
            )}
            <div className="invoice-meta-line" data-testid="invoice-rcm-status">
              {t('tax.reverseChargeLabel')}:{' '}
              <strong>{voucher.isReverseCharge ? t('common.yes') : t('common.no')}</strong>
            </div>
            {voucher.referenceNo && (
              <div className="invoice-meta-line">
                {t('vouchers.referenceNoLabel')}: <strong>{voucher.referenceNo}</strong>
              </div>
            )}
          </div>
        </header>

        <section className="invoice-party-box">
          <div className="invoice-section-label">{t('invoicePrint.partyDetails')}</div>
          {partyLedger ? (
            <div>
              <strong data-testid="invoice-party-name">{partyLedger.name}</strong>
              {partyLedger.party?.address && (
                <div className="invoice-meta-line">{partyLedger.party.address}</div>
              )}
              <div className="invoice-meta-line">
                {partyLedger.party?.state ?? ''}
                {partyLedger.party?.gstin ? ` | GSTIN: ${partyLedger.party.gstin}` : ''}
                {partyLedger.party?.phone
                  ? ` | ${t('ledgers.form.phoneLabel')}: ${partyLedger.party.phone}`
                  : ''}
              </div>
            </div>
          ) : (
            <span>—</span>
          )}
        </section>

        <table className="data-table invoice-lines-table" data-testid="invoice-lines-table">
          <thead>
            {stockLines.length > 0 ? (
              <tr>
                <th>#</th>
                <th>{t('inventory.fields.itemName')}</th>
                <th className="num-col">{t('inventory.fields.qty')}</th>
                <th className="num-col">{t('inventory.fields.rate')}</th>
                <th className="num-col">{t('inventory.fields.discountPct')}</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            ) : (
              <tr>
                <th>#</th>
                <th>{t('invoicePrint.colParticulars')}</th>
                <th className="num-col">{t('invoicePrint.colSide')}</th>
                <th className="num-col">{t('financialReports.colAmount')}</th>
              </tr>
            )}
          </thead>
          <tbody>
            {stockLines.length > 0
              ? stockLines.map((line, index) => {
                  const item = stockItemsById.get(line.stockItemId);
                  const unit = unitsById.get(line.enteredUnitId);
                  const gstRow = gstLines[index];
                  return (
                    <tr key={line.id}>
                      <td>{index + 1}</td>
                      <td>
                        {item?.name ?? line.stockItemId}
                        {(gstRow?.hsnCode ?? item?.hsnCode)
                          ? ` (HSN ${gstRow?.hsnCode ?? item?.hsnCode ?? ''})`
                          : ''}
                        {gstRow && gstRow.gstRateBps > 0
                          ? ` — GST ${String(gstRow.gstRateBps / 100)}%`
                          : ''}
                      </td>
                      <td className="num-col">
                        {fromQtyMilli(line.enteredQtyMilli, unit?.decimalPlaces ?? 2)}{' '}
                        {unit?.symbol ?? ''}
                      </td>
                      <td className="num-col">{formatINR(line.ratePaise)}</td>
                      <td className="num-col">
                        {line.discountBps > 0 ? `${String(line.discountBps / 100)}%` : '—'}
                      </td>
                      <td className="num-col">{formatINR(line.amountPaise)}</td>
                    </tr>
                  );
                })
              : lineItems.map((line, index) => {
                  const ledger = ledgersById.get(line.ledgerId);
                  return (
                    <tr key={line.id}>
                      <td>{index + 1}</td>
                      <td>
                        {ledger?.name ?? line.ledgerId}
                        {ledger?.hsnCode ? ` (HSN/SAC ${ledger.hsnCode})` : ''}
                      </td>
                      <td className="num-col">{line.side}</td>
                      <td className="num-col">{formatINR(line.amountPaise)}</td>
                    </tr>
                  );
                })}
          </tbody>
          <tfoot>
            {gstTotals && (
              <>
                <tr>
                  <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.taxableLabel')}</td>
                  <td className="num-col">{formatINR(gstTotals.taxablePaise)}</td>
                </tr>
                {gstTotals.cgstPaise > 0 && (
                  <tr>
                    <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.cgst')}</td>
                    <td className="num-col">{formatINR(gstTotals.cgstPaise)}</td>
                  </tr>
                )}
                {gstTotals.sgstPaise > 0 && (
                  <tr>
                    <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.sgst')}</td>
                    <td className="num-col">{formatINR(gstTotals.sgstPaise)}</td>
                  </tr>
                )}
                {gstTotals.igstPaise > 0 && (
                  <tr>
                    <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.igst')}</td>
                    <td className="num-col">{formatINR(gstTotals.igstPaise)}</td>
                  </tr>
                )}
                {gstTotals.cessPaise > 0 && (
                  <tr>
                    <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.cess')}</td>
                    <td className="num-col">{formatINR(gstTotals.cessPaise)}</td>
                  </tr>
                )}
                {gstTotals.roundOffPaise !== 0 && (
                  <tr>
                    <td colSpan={stockLines.length > 0 ? 5 : 3}>{t('tax.roundOffLabel')}</td>
                    <td className="num-col">{formatINR(gstTotals.roundOffPaise)}</td>
                  </tr>
                )}
              </>
            )}
            <tr className="report-total-row">
              <td colSpan={stockLines.length > 0 ? 5 : 3}>
                <strong>{t('invoicePrint.grandTotal')}</strong>
              </td>
              <td className="num-col">
                <strong data-testid="invoice-grand-total">{formatINR(totalPaise)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>

        {companyBankLedger?.bank && (
          <section className="invoice-bills-box" data-testid="invoice-bank-details">
            <span className="invoice-section-label">{t('tax.bankDetailsLabel')}: </span>
            <span>
              {companyBankLedger.bank.bankName ?? companyBankLedger.name}
              {companyBankLedger.bank.accountNumber
                ? ` • A/c: ${companyBankLedger.bank.accountNumber}`
                : ''}
              {companyBankLedger.bank.ifsc ? ` • IFSC: ${companyBankLedger.bank.ifsc}` : ''}
            </span>
          </section>
        )}

        <section className="invoice-words-box" data-testid="invoice-amount-words">
          <span className="invoice-section-label">{t('invoicePrint.amountInWords')}: </span>
          <strong>{amountWords}</strong>
        </section>

        {billRefs.length > 0 && (
          <section className="invoice-bills-box">
            <span className="invoice-section-label">{t('invoicePrint.billRefs')}: </span>
            <span>
              {billRefs
                .map(
                  (b) =>
                    `${b.type}: ${b.refName} (${formatINR(b.amountPaise, { side: b.side })}${b.dueDateIso ? `, ${t('billWise.dueShort', { date: formatDisplayDate(b.dueDateIso) })}` : ''})`
                )
                .join(' • ')}
            </span>
          </section>
        )}

        <footer className="invoice-footer">
          <div className="invoice-terms">
            {voucher.narration && (
              <p className="invoice-meta-line">
                <strong>{t('vouchers.narrationLabel')}:</strong> {voucher.narration}
              </p>
            )}
            <p className="invoice-meta-line">
              <strong>{t('invoicePrint.termsTitle')}:</strong> {t('invoicePrint.termsDefault')}
            </p>
          </div>
          <div className="invoice-signatory">
            <div>{t('invoicePrint.forCompany', { company: activeCompany.name })}</div>
            <div className="invoice-sign-line">{t('invoicePrint.authorizedSignatory')}</div>
          </div>
        </footer>
      </article>
    </div>
  );
}
