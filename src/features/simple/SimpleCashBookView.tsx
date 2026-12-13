import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import type { SimpleWorkspaceSnapshot } from '../../data/repositories/simpleWorkspaceRepository';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface SimpleCashBookViewProps {
  readonly snapshot: SimpleWorkspaceSnapshot;
  readonly onBack: () => void;
  readonly onNavigate: (screen: 'sale' | 'receipt' | 'payment') => void;
}

export function SimpleCashBookView({ snapshot, onBack, onNavigate }: SimpleCashBookViewProps) {
  const { t } = useTranslation();

  return (
    <Card className="border-border shadow-sm" data-testid="simple-cashbook-view">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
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
            <CardTitle className="text-lg">{t('simple.cashbook.title')}</CardTitle>
            <CardDescription>{t('simple.cashbook.subtitle')}</CardDescription>
          </div>
        </div>
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right dark:bg-emerald-950/40">
          <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
            <Wallet className="size-3.5 text-emerald-600" aria-hidden="true" />
            <span>{t('simple.metrics.cashBalance')}</span>
          </div>
          <div className="text-lg font-bold text-foreground">
            {formatINR(snapshot.cashBalancePaise)}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              onNavigate('sale');
            }}
          >
            + {t('simple.actions.saleShort')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              onNavigate('receipt');
            }}
          >
            + {t('simple.actions.receiptShort')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              onNavigate('payment');
            }}
          >
            - {t('simple.actions.paymentShort')}
          </Button>
        </div>

        {snapshot.cashBookEntries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            {t('simple.cashbook.empty')}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {snapshot.cashBookEntries.map((entry) => {
              const isIncoming =
                entry.voucherTypeCode === 'SALES' || entry.voucherTypeCode === 'RECEIPT';
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
                        isIncoming
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                      }`}
                    >
                      {isIncoming ? (
                        <ArrowDownLeft className="size-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {entry.partyOrCategoryName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDisplayDate(entry.dateIso)}
                        {entry.narration ? ` • ${entry.narration}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-bold ${
                        isIncoming
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {isIncoming ? '+' : '-'} {formatINR(entry.amountPaise)}
                    </div>
                    <Badge variant="outline" className="mt-0.5 text-[11px]">
                      {isIncoming ? t('simple.cashbook.inLabel') : t('simple.cashbook.outLabel')}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
