import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowLeft, Briefcase, Package, Pencil } from 'lucide-react';
import { fromQtyMilli, toQtyMilli } from '../../accounting/stock/units';
import { formatINR, toPaise } from '../../core/money';
import {
  saveSimpleItemOrService,
  type SimpleCatalogItem,
  type SimpleWorkspaceSnapshot,
} from '../../data/repositories/simpleWorkspaceRepository';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface SimpleItemsViewProps {
  readonly snapshot: SimpleWorkspaceSnapshot;
  readonly onBack: () => void;
  readonly onChanged: (message: string) => Promise<void>;
}

export function SimpleItemsView({ snapshot, onBack, onChanged }: SimpleItemsViewProps) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isService, setIsService] = useState(false);
  const [name, setName] = useState('');
  const [rateText, setRateText] = useState('');
  const [openingQtyText, setOpeningQtyText] = useState('');
  const [lowAlertText, setLowAlertText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRateText('');
    setOpeningQtyText('');
    setLowAlertText('');
    setError(null);
  };

  const startEdit = (entry: SimpleCatalogItem) => {
    setEditingId(entry.item.id);
    setIsService(entry.isService);
    setName(entry.item.name);
    setRateText(entry.defaultRatePaise > 0 ? String(entry.defaultRatePaise / 100) : '');
    setOpeningQtyText(
      entry.item.openingQtyMilli > 0 ? fromQtyMilli(entry.item.openingQtyMilli) : ''
    );
    setLowAlertText(
      entry.item.reorderLevelMilli && entry.item.reorderLevelMilli > 0
        ? fromQtyMilli(entry.item.reorderLevelMilli)
        : ''
    );
    setError(null);
  };

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t('simple.errors.nameRequired'));
      return;
    }

    let ratePaise = 0;
    if (rateText.trim()) {
      try {
        ratePaise = toPaise(rateText);
        if (ratePaise < 0) {
          setError(t('simple.errors.amountInvalid'));
          return;
        }
      } catch {
        setError(t('simple.errors.amountInvalid'));
        return;
      }
    }

    let openingQtyMilli = 0;
    let lowStockAlertMilli: number | undefined;
    if (!isService) {
      if (openingQtyText.trim()) {
        try {
          openingQtyMilli = toQtyMilli(openingQtyText);
        } catch {
          setError(t('simple.errors.amountInvalid'));
          return;
        }
      }
      if (lowAlertText.trim()) {
        try {
          lowStockAlertMilli = toQtyMilli(lowAlertText);
        } catch {
          lowStockAlertMilli = undefined;
        }
      }
    }

    setSaving(true);
    try {
      await saveSimpleItemOrService(snapshot.workspace.dbName, {
        id: editingId ?? undefined,
        isService,
        name: name.trim(),
        ratePaise,
        openingQtyMilli,
        lowStockAlertMilli,
      });
      resetForm();
      await onChanged(t('simple.items.saved'));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(t('simple.errors.saveFailed', { reason }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="simple-items-view">
      <Card className="border-border shadow-sm">
        <CardHeader className="flex flex-row items-center gap-2 pb-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-[44px] min-w-[44px]"
            onClick={onBack}
            aria-label={t('simple.backToHome')}
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Button>
          <div>
            <CardTitle className="text-lg">{t('simple.items.title')}</CardTitle>
            <CardDescription>{t('simple.items.subtitle')}</CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={!isService ? 'default' : 'outline'}
                className="min-h-[44px]"
                onClick={() => {
                  setIsService(false);
                }}
                data-testid="simple-item-type-goods"
              >
                <Package className="mr-1.5 size-4" aria-hidden="true" />
                {t('simple.items.typeGoods')}
              </Button>
              <Button
                type="button"
                variant={isService ? 'default' : 'outline'}
                className="min-h-[44px]"
                onClick={() => {
                  setIsService(true);
                }}
                data-testid="simple-item-type-service"
              >
                <Briefcase className="mr-1.5 size-4" aria-hidden="true" />
                {t('simple.items.typeService')}
              </Button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="simple-item-name" className="block text-sm font-semibold">
                {t('simple.items.nameLabel')} *
              </label>
              <Input
                id="simple-item-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                placeholder={
                  isService
                    ? t('simple.items.namePlaceholderService')
                    : t('simple.items.namePlaceholderGoods')
                }
                className="h-11"
                data-testid="simple-item-name"
              />
              {!isService && (
                <p className="text-xs text-muted-foreground">{t('simple.items.nameHelpGoods')}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="simple-item-rate" className="block text-sm font-semibold">
                  {t('simple.items.rateLabel')}
                </label>
                <Input
                  id="simple-item-rate"
                  type="text"
                  inputMode="decimal"
                  value={rateText}
                  onChange={(e) => {
                    setRateText(e.target.value);
                  }}
                  placeholder={t('simple.items.ratePlaceholder')}
                  className="h-11"
                  data-testid="simple-item-rate"
                />
                <p className="text-xs text-muted-foreground">{t('simple.items.rateHelp')}</p>
              </div>

              {!isService && (
                <div className="space-y-1.5">
                  <label htmlFor="simple-item-opening" className="block text-sm font-semibold">
                    {t('simple.items.openingQtyLabel')}
                  </label>
                  <Input
                    id="simple-item-opening"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={openingQtyText}
                    onChange={(e) => {
                      setOpeningQtyText(e.target.value);
                    }}
                    placeholder={t('simple.items.openingQtyPlaceholder')}
                    className="h-11"
                    data-testid="simple-item-opening"
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('simple.items.openingQtyHelp')}
                  </p>
                </div>
              )}
            </div>

            {!isService && (
              <div className="space-y-1.5">
                <label htmlFor="simple-item-alert" className="block text-sm font-semibold">
                  {t('simple.items.lowAlertLabel')}
                </label>
                <Input
                  id="simple-item-alert"
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={lowAlertText}
                  onChange={(e) => {
                    setLowAlertText(e.target.value);
                  }}
                  placeholder={t('simple.items.lowAlertPlaceholder')}
                  className="h-11"
                  data-testid="simple-item-alert"
                />
                <p className="text-xs text-muted-foreground">{t('simple.items.lowAlertHelp')}</p>
              </div>
            )}

            {error && (
              <p
                className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className="min-h-[46px] flex-1 font-semibold"
                disabled={saving}
                data-testid="simple-item-submit"
              >
                {editingId ? t('simple.items.updateBtn') : t('simple.items.addBtn')}
              </Button>
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[46px]"
                  onClick={resetForm}
                >
                  {t('simple.form.cancelBtn')}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-border shadow-sm">
        <CardContent className="p-4">
          {snapshot.items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {t('simple.items.empty')}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {snapshot.items.map((entry) => (
                <li
                  key={entry.item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{entry.item.name}</span>
                      {entry.isService && (
                        <Badge variant="secondary">{t('simple.items.serviceTag')}</Badge>
                      )}
                      {entry.isLowStock && (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          {t('simple.items.lowStockBadge')}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatINR(entry.defaultRatePaise)}
                      {!entry.isService && (
                        <>
                          {' '}
                          • {t('simple.items.currentStock')}:{' '}
                          <strong className="text-foreground">
                            {fromQtyMilli(entry.currentQtyMilli)} {entry.unitSymbol}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => {
                      startEdit(entry);
                    }}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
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
