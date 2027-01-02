import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Plus, ArrowLeft } from 'lucide-react';
import type { LedgerRecord } from '../../accounting/types';
import { QTY_SCALE, toQtyMilli } from '../../accounting/stock/units';
import { formatINR, toPaise } from '../../core/money';
import {
  recordSimpleTrade,
  type SimpleWorkspaceSnapshot,
} from '../../data/repositories/simpleWorkspaceRepository';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PurchaseCapturePanel } from '../capture/PurchaseCapturePanel';
import { VoiceSalesBar } from '../capture/VoiceSalesBar';
import type { CapturedPurchaseBill } from '../capture/purchaseCapture';
import type { ParsedVoiceSalesItem } from '../capture/voiceSalesParser';
import { SimpleQuickPartyModal } from './SimpleQuickPartyModal';

interface SimpleTradeFormProps {
  readonly kind: 'sale' | 'purchase';
  readonly snapshot: SimpleWorkspaceSnapshot;
  readonly onSaved: (message: string) => void;
  readonly onCancel: () => void;
  readonly onPartiesUpdated: () => Promise<void>;
}

export function SimpleTradeForm({
  kind,
  snapshot,
  onSaved,
  onCancel,
  onPartiesUpdated,
}: SimpleTradeFormProps) {
  const { t } = useTranslation();
  const [paymentMode, setPaymentMode] = useState<'cash' | 'bank' | 'credit'>('cash');
  const [partyLedgerId, setPartyLedgerId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [qtyText, setQtyText] = useState<string>('1');
  const [amountText, setAmountText] = useState<string>('');
  const [dateIso, setDateIso] = useState<string>(snapshot.todayIso);
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [narration, setNarration] = useState<string>('');
  const [showMore, setShowMore] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [billPhotoDataUrl, setBillPhotoDataUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSimplePurchaseCaptured = (captured: CapturedPurchaseBill, nextPhoto?: string) => {
    if (nextPhoto) setBillPhotoDataUrl(nextPhoto);
    if (captured.billingDateIso) setDateIso(captured.billingDateIso);
    if (captured.billNo) setReferenceNo(captured.billNo);
    const totalFromItems = captured.items.reduce((s, it) => s + it.qty * it.rate, 0);
    const finalTotal = captured.totalAmount ?? totalFromItems;
    if (finalTotal > 0) {
      setAmountText(finalTotal.toFixed(finalTotal % 1 === 0 ? 0 : 2));
    }
    if (captured.supplierName) {
      const targetName = captured.supplierName.toLowerCase();
      const matchedParty = snapshot.suppliers.find(
        (s) =>
          s.name.toLowerCase().includes(targetName) || targetName.includes(s.name.toLowerCase())
      );
      if (matchedParty) {
        setPaymentMode('credit');
        setPartyLedgerId(matchedParty.id);
      }
      if (!narration.trim()) {
        setNarration(`${captured.supplierName}${captured.billNo ? ` (${captured.billNo})` : ''}`);
      }
    }
    const firstCaptured = captured.items[0];
    if (firstCaptured && snapshot.items.length > 0) {
      const matchedItem = snapshot.items.find(
        (it) =>
          it.item.name.toLowerCase().includes(firstCaptured.itemName.toLowerCase()) ||
          firstCaptured.itemName.toLowerCase().includes(it.item.name.toLowerCase())
      );
      if (matchedItem) {
        setSelectedItemId(matchedItem.item.id);
        setQtyText(String(firstCaptured.qty));
      }
    }
  };

  const handleSimpleVoiceAdd = (items: readonly ParsedVoiceSalesItem[], rawTranscript: string) => {
    const first = items[0];
    if (!first) return;
    if (first.stockItemId) {
      setSelectedItemId(first.stockItemId);
    }
    setQtyText(String(first.qty));
    const unitRate =
      first.rate ??
      (first.stockItemId
        ? (snapshot.items.find((it) => it.item.id === first.stockItemId)?.defaultRatePaise ?? 0) /
          100
        : 0);
    const total = items.reduce((sum, it) => sum + it.qty * (it.rate ?? unitRate), 0);
    if (total > 0) {
      setAmountText(total.toFixed(total % 1 === 0 ? 0 : 2));
    }
    if (!narration.trim()) {
      setNarration(
        items.map((it) => `${it.itemName} x ${String(it.qty)}`).join(', ') || rawTranscript
      );
    }
  };

  const parties: readonly LedgerRecord[] =
    kind === 'sale' ? snapshot.customers : snapshot.suppliers;

  const selectedItem = snapshot.items.find((i) => i.item.id === selectedItemId);

  const recomputeAmountFromItem = (itemId: string, nextQtyStr: string) => {
    const found = snapshot.items.find((i) => i.item.id === itemId);
    if (!found || found.defaultRatePaise <= 0) return;
    try {
      const qtyMilli = toQtyMilli(nextQtyStr || '1');
      if (qtyMilli > 0) {
        const calcPaise = Math.round((qtyMilli * found.defaultRatePaise) / QTY_SCALE);
        setAmountText((calcPaise / 100).toFixed(calcPaise % 100 === 0 ? 0 : 2));
      }
    } catch {
      // ignore typing errors while user enters decimal
    }
  };

  const handleItemChange = (nextItemId: string) => {
    setSelectedItemId(nextItemId);
    if (nextItemId) {
      recomputeAmountFromItem(nextItemId, qtyText || '1');
    }
  };

  const handleQtyChange = (nextQty: string) => {
    setQtyText(nextQty);
    if (selectedItemId) {
      recomputeAmountFromItem(selectedItemId, nextQty);
    }
  };

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    setError(null);

    if (!amountText.trim()) {
      setError(t('simple.errors.amountEmpty'));
      return;
    }

    let amountPaise = 0;
    try {
      amountPaise = toPaise(amountText);
      if (amountPaise <= 0) {
        setError(t('simple.errors.amountInvalid'));
        return;
      }
    } catch {
      setError(t('simple.errors.amountInvalid'));
      return;
    }

    if (paymentMode === 'credit' && !partyLedgerId) {
      setError(t('simple.errors.partyRequired'));
      return;
    }

    let qtyMilli: number | undefined;
    if (selectedItemId && !selectedItem?.isService) {
      try {
        qtyMilli = toQtyMilli(qtyText || '1');
      } catch {
        qtyMilli = QTY_SCALE;
      }
    }

    setSaving(true);
    try {
      await recordSimpleTrade({
        workspace: snapshot.workspace,
        kind,
        dateIso,
        paymentMode,
        partyLedgerId: paymentMode === 'credit' ? partyLedgerId : undefined,
        amountPaise,
        itemId: selectedItemId || undefined,
        qtyMilli,
        referenceNo: referenceNo.trim() || undefined,
        narration:
          narration.trim() ||
          (selectedItem ? `${selectedItem.item.name}${qtyText ? ` x ${qtyText}` : ''}` : ''),
      });
      onSaved(t('simple.form.savedSuccess'));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(t('simple.errors.saveFailed', { reason }));
      setSaving(false);
    }
  };

  return (
    <Card className="border-border shadow-sm" data-testid={`simple-form-${kind}`}>
      <CardHeader className="flex flex-row items-center gap-2 pb-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="min-h-[44px] min-w-[44px]"
          onClick={onCancel}
          aria-label={t('simple.backToHome')}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Button>
        <CardTitle className="text-lg">
          {kind === 'sale' ? t('simple.form.saleTitle') : t('simple.form.purchaseTitle')}
        </CardTitle>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {kind === 'purchase' && (
            <PurchaseCapturePanel
              photoDataUrl={billPhotoDataUrl}
              onPhotoChanged={setBillPhotoDataUrl}
              onCaptured={handleSimplePurchaseCaptured}
            />
          )}

          {kind === 'sale' && (
            <VoiceSalesBar
              catalogItems={snapshot.items.map((it) => ({
                id: it.item.id,
                name: it.item.name,
                unitSymbol: it.unitSymbol,
                openingRatePaise: it.defaultRatePaise,
              }))}
              onAddVoiceItems={handleSimpleVoiceAdd}
            />
          )}

          {/* Settlement toggle */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold">{t('simple.form.howPaidLabel')}</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button
                type="button"
                variant={paymentMode === 'cash' ? 'default' : 'outline'}
                className="min-h-[44px] justify-center"
                onClick={() => {
                  setPaymentMode('cash');
                }}
                data-testid="simple-mode-cash"
              >
                {t('simple.form.modeCash')}
              </Button>
              <Button
                type="button"
                variant={paymentMode === 'bank' ? 'default' : 'outline'}
                className="min-h-[44px] justify-center"
                onClick={() => {
                  setPaymentMode('bank');
                }}
                data-testid="simple-mode-bank"
              >
                {t('simple.form.modeBank')}
              </Button>
              <Button
                type="button"
                variant={paymentMode === 'credit' ? 'default' : 'outline'}
                className="min-h-[44px] justify-center text-wrap"
                onClick={() => {
                  setPaymentMode('credit');
                }}
                data-testid="simple-mode-credit"
              >
                {kind === 'sale'
                  ? t('simple.form.modeCreditSale')
                  : t('simple.form.modeCreditPurchase')}
              </Button>
            </div>
          </div>

          {/* Credit party picker + inline Add New */}
          {paymentMode === 'credit' && (
            <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-3">
              <label htmlFor="simple-trade-party" className="block text-sm font-semibold">
                {kind === 'sale' ? t('simple.form.customerLabel') : t('simple.form.supplierLabel')}{' '}
                *
              </label>
              <div className="flex flex-wrap gap-2">
                <select
                  id="simple-trade-party"
                  value={partyLedgerId}
                  onChange={(e) => {
                    setPartyLedgerId(e.target.value);
                  }}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base"
                  data-testid="simple-trade-party-select"
                >
                  <option value="">
                    {kind === 'sale'
                      ? t('simple.form.customerPlaceholder')
                      : t('simple.form.supplierPlaceholder')}
                  </option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-[44px] shrink-0"
                  onClick={() => {
                    setShowQuickAdd(true);
                  }}
                  data-testid="simple-trade-add-party"
                >
                  <Plus className="mr-1 size-4" aria-hidden="true" />
                  {t('simple.actions.addNew')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {kind === 'sale' ? t('simple.form.customerHelp') : t('simple.form.supplierHelp')}
              </p>
            </div>
          )}

          {/* Optional Goods / Service selector */}
          {snapshot.items.length > 0 && (
            <div className="space-y-2 rounded-xl border border-border/70 p-3">
              <label htmlFor="simple-trade-item" className="block text-sm font-semibold">
                {t('simple.form.itemOptionalLabel')}
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  id="simple-trade-item"
                  value={selectedItemId}
                  onChange={(e) => {
                    handleItemChange(e.target.value);
                  }}
                  className="h-11 min-w-0 rounded-lg border border-input bg-background px-3 text-base sm:col-span-2"
                  data-testid="simple-trade-item-select"
                >
                  <option value="">{t('simple.form.noItemSelected')}</option>
                  {snapshot.items.map((it) => (
                    <option key={it.item.id} value={it.item.id}>
                      {it.item.name} ({formatINR(it.defaultRatePaise)})
                    </option>
                  ))}
                </select>
                {selectedItemId && (
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    value={qtyText}
                    onChange={(e) => {
                      handleQtyChange(e.target.value);
                    }}
                    placeholder={t('simple.form.qtyPlaceholder')}
                    aria-label={t('simple.form.qtyLabel')}
                    className="h-11"
                    data-testid="simple-trade-qty"
                  />
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t('simple.form.itemOptionalHelp')}</p>
            </div>
          )}

          {/* Amount */}
          <div className="space-y-1.5">
            <label htmlFor="simple-trade-amount" className="block text-sm font-semibold">
              {t('simple.form.amountLabel')} *
            </label>
            <Input
              id="simple-trade-amount"
              type="text"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value);
              }}
              placeholder={t('simple.form.amountPlaceholder')}
              className="h-12 text-lg font-semibold"
              data-testid="simple-trade-amount"
            />
            <p className="text-xs text-muted-foreground">{t('simple.form.amountHelp')}</p>
          </div>

          {/* Collapsible More Options */}
          <div>
            <Button
              type="button"
              variant="ghost"
              className="min-h-[44px] px-2 text-sm text-primary"
              onClick={() => {
                setShowMore((prev) => !prev);
              }}
              data-testid="simple-trade-more-toggle"
            >
              {showMore ? (
                <ChevronUp className="mr-1.5 size-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="mr-1.5 size-4" aria-hidden="true" />
              )}
              {showMore ? t('simple.actions.lessOptions') : t('simple.actions.moreOptions')}
            </Button>

            {showMore && (
              <div className="mt-2 space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                <div className="space-y-1">
                  <label htmlFor="simple-trade-date" className="block text-sm font-medium">
                    {t('simple.form.dateLabel')}
                  </label>
                  <Input
                    id="simple-trade-date"
                    type="date"
                    value={dateIso}
                    onChange={(e) => {
                      setDateIso(e.target.value);
                    }}
                    className="h-11"
                  />
                  <p className="text-xs text-muted-foreground">{t('simple.form.dateHelp')}</p>
                </div>

                <div className="space-y-1">
                  <label htmlFor="simple-trade-ref" className="block text-sm font-medium">
                    {t('simple.form.refLabel')}
                  </label>
                  <Input
                    id="simple-trade-ref"
                    value={referenceNo}
                    onChange={(e) => {
                      setReferenceNo(e.target.value);
                    }}
                    placeholder={t('simple.form.refPlaceholder')}
                    className="h-11"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="simple-trade-note" className="block text-sm font-medium">
                    {t('simple.form.noteLabel')}
                  </label>
                  <Input
                    id="simple-trade-note"
                    value={narration}
                    onChange={(e) => {
                      setNarration(e.target.value);
                    }}
                    placeholder={t('simple.form.notePlaceholder')}
                    className="h-11"
                  />
                  <p className="text-xs text-muted-foreground">{t('simple.form.noteHelp')}</p>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p
              className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="submit"
              className="min-h-[48px] flex-1 text-base font-semibold"
              disabled={saving}
              data-testid="simple-trade-submit"
            >
              {saving ? t('simple.actions.saving') : t('simple.actions.saveEntry')}
            </Button>
          </div>
        </form>
      </CardContent>

      {showQuickAdd && (
        <SimpleQuickPartyModal
          dbName={snapshot.workspace.dbName}
          kind={kind === 'sale' ? 'customer' : 'supplier'}
          onCreated={(ledger) => {
            setShowQuickAdd(false);
            setPartyLedgerId(ledger.id);
            void onPartiesUpdated();
          }}
          onClose={() => {
            setShowQuickAdd(false);
          }}
        />
      )}
    </Card>
  );
}
