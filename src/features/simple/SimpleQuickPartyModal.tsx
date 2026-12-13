import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { LedgerRecord } from '../../accounting/types';
import { createSimpleParty } from '../../data/repositories/simpleWorkspaceRepository';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface SimpleQuickPartyModalProps {
  readonly dbName: string;
  readonly kind: 'customer' | 'supplier' | 'expense' | 'bank';
  readonly onCreated: (ledger: LedgerRecord) => void;
  readonly onClose: () => void;
}

export function SimpleQuickPartyModal({
  dbName,
  kind,
  onCreated,
  onClose,
}: SimpleQuickPartyModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const titleKey =
    kind === 'customer'
      ? 'simple.form.quickPartyTitleCustomer'
      : kind === 'supplier'
        ? 'simple.form.quickPartyTitleSupplier'
        : kind === 'bank'
          ? 'simple.form.quickPartyTitleBank'
          : 'simple.form.quickPartyTitleExpense';

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError(t('simple.errors.nameRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const ledger = await createSimpleParty(dbName, {
        kind,
        name: clean,
        phone: phone.trim() || undefined,
      });
      onCreated(ledger);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('limit')) {
        setError(t('simple.errors.ledgerLimit'));
      } else {
        setError(t('simple.errors.saveFailed', { reason: msg }));
      }
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-party-title"
      data-testid="simple-quick-party-modal"
    >
      <Card className="w-full max-w-md border-border shadow-xl">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle id="quick-party-title" className="text-base">
            {t(titleKey)}
          </CardTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-[44px] min-w-[44px]"
            onClick={onClose}
            aria-label={t('simple.form.cancelBtn')}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="simple-party-name" className="text-sm font-semibold">
                {t('simple.form.partyNameLabel')} *
              </label>
              <Input
                id="simple-party-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                placeholder={t('simple.form.partyNamePlaceholder')}
                className="h-11"
                autoFocus
                data-testid="simple-quick-party-name"
              />
            </div>

            {(kind === 'customer' || kind === 'supplier') && (
              <div className="space-y-1.5">
                <label htmlFor="simple-party-phone" className="text-sm font-semibold">
                  {t('simple.form.partyPhoneLabel')}
                </label>
                <Input
                  id="simple-party-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                  }}
                  placeholder={t('simple.form.partyPhonePlaceholder')}
                  className="h-11"
                  data-testid="simple-quick-party-phone"
                />
              </div>
            )}

            {error && (
              <p
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                {t('simple.form.cancelBtn')}
              </Button>
              <Button
                type="submit"
                className="min-h-[44px]"
                disabled={saving}
                data-testid="simple-quick-party-save"
              >
                {saving ? t('simple.actions.saving') : t('simple.form.savePartyBtn')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
