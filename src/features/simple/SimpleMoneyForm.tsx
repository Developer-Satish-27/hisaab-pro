import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { toPaise } from '../../core/money';
import {
  recordSimpleMoney,
  type SimpleWorkspaceSnapshot,
} from '../../data/repositories/simpleWorkspaceRepository';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SimpleQuickPartyModal } from './SimpleQuickPartyModal';

interface SimpleMoneyFormProps {
  readonly kind: 'receipt' | 'payment';
  readonly snapshot: SimpleWorkspaceSnapshot;
  readonly onSaved: (message: string) => void;
  readonly onCancel: () => void;
  readonly onPartiesUpdated: () => Promise<void>;
}

export function SimpleMoneyForm({
  kind,
  snapshot,
  onSaved,
  onCancel,
  onPartiesUpdated,
}: SimpleMoneyFormProps) {
  const { t } = useTranslation();
  const [cashOrBank, setCashOrBank] = useState<'cash' | 'bank'>('cash');
  const [bankLedgerId, setBankLedgerId] = useState<string>(snapshot.defaults.bank.id);
  const [counterpartyId, setCounterpartyId] = useState<string>(() => {
    if (kind === 'receipt') {
      return snapshot.customers[0]?.id ?? snapshot.defaults.sales.id;
    }
    return snapshot.expenseLedgers[0]?.id ?? snapshot.defaults.expense.id;
  });
  const [amountText, setAmountText] = useState('');
  const [dateIso, setDateIso] = useState(snapshot.todayIso);
  const [referenceNo, setReferenceNo] = useState('');
  const [narration, setNarration] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const options =
    kind === 'receipt'
      ? [...snapshot.customers, snapshot.defaults.sales]
      : [...snapshot.expenseLedgers, ...snapshot.suppliers];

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

    if (!counterpartyId) {
      setError(t('simple.errors.partyRequired'));
      return;
    }

    setSaving(true);
    try {
      await recordSimpleMoney({
        workspace: snapshot.workspace,
        kind,
        dateIso,
        cashOrBank,
        bankLedgerId: cashOrBank === 'bank' ? bankLedgerId : undefined,
        counterpartyLedgerId: counterpartyId,
        amountPaise,
        referenceNo: referenceNo.trim() || undefined,
        narration: narration.trim(),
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
          {kind === 'receipt' ? t('simple.form.receiptTitle') : t('simple.form.paymentTitle')}
        </CardTitle>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {/* Cash or Bank toggle */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold">{t('simple.form.howPaidLabel')}</span>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={cashOrBank === 'cash' ? 'default' : 'outline'}
                className="min-h-[44px]"
                onClick={() => {
                  setCashOrBank('cash');
                }}
              >
                {t('simple.form.modeCash')}
              </Button>
              <Button
                type="button"
                variant={cashOrBank === 'bank' ? 'default' : 'outline'}
                className="min-h-[44px]"
                onClick={() => {
                  setCashOrBank('bank');
                }}
              >
                {t('simple.form.modeBank')}
              </Button>
            </div>
            {cashOrBank === 'bank' && snapshot.bankLedgers.length > 1 && (
              <select
                value={bankLedgerId}
                onChange={(e) => {
                  setBankLedgerId(e.target.value);
                }}
                className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 text-base"
              >
                {snapshot.bankLedgers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Counterparty */}
          <div className="space-y-1.5">
            <label htmlFor="simple-money-party" className="block text-sm font-semibold">
              {kind === 'receipt' ? t('simple.form.fromWhomLabel') : t('simple.form.toWhomLabel')} *
            </label>
            <div className="flex flex-wrap gap-2">
              <select
                id="simple-money-party"
                value={counterpartyId}
                onChange={(e) => {
                  setCounterpartyId(e.target.value);
                }}
                className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base"
                data-testid="simple-money-party-select"
              >
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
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
                data-testid="simple-money-add-party"
              >
                <Plus className="mr-1 size-4" aria-hidden="true" />
                {t('simple.actions.addNew')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {kind === 'receipt' ? t('simple.form.fromWhomHelp') : t('simple.form.toWhomHelp')}
            </p>
          </div>

          {/* Amount */}
          <div className="space-y-1.5">
            <label htmlFor="simple-money-amount" className="block text-sm font-semibold">
              {t('simple.form.amountLabel')} *
            </label>
            <Input
              id="simple-money-amount"
              type="text"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value);
              }}
              placeholder={t('simple.form.amountPlaceholder')}
              className="h-12 text-lg font-semibold"
              data-testid="simple-money-amount"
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
                  <label htmlFor="simple-money-date" className="block text-sm font-medium">
                    {t('simple.form.dateLabel')}
                  </label>
                  <Input
                    id="simple-money-date"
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
                  <label htmlFor="simple-money-ref" className="block text-sm font-medium">
                    {t('simple.form.refLabel')}
                  </label>
                  <Input
                    id="simple-money-ref"
                    value={referenceNo}
                    onChange={(e) => {
                      setReferenceNo(e.target.value);
                    }}
                    placeholder={t('simple.form.refPlaceholder')}
                    className="h-11"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="simple-money-note" className="block text-sm font-medium">
                    {t('simple.form.noteLabel')}
                  </label>
                  <Input
                    id="simple-money-note"
                    value={narration}
                    onChange={(e) => {
                      setNarration(e.target.value);
                    }}
                    placeholder={t('simple.form.notePlaceholder')}
                    className="h-11"
                  />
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

          <Button
            type="submit"
            className="min-h-[48px] w-full text-base font-semibold"
            disabled={saving}
            data-testid="simple-money-submit"
          >
            {saving ? t('simple.actions.saving') : t('simple.actions.saveEntry')}
          </Button>
        </form>
      </CardContent>

      {showQuickAdd && (
        <SimpleQuickPartyModal
          dbName={snapshot.workspace.dbName}
          kind={kind === 'receipt' ? 'customer' : 'expense'}
          onCreated={(ledger) => {
            setShowQuickAdd(false);
            setCounterpartyId(ledger.id);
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
