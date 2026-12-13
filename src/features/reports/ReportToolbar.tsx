import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileSpreadsheet, Printer } from 'lucide-react';
import type { FinancialYearRecord } from '../../accounting/types';
import { formatDisplayDate, todayIso, type IsoDate } from '../../core/dates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface ReportToolbarProps {
  companyName: string;
  reportTitle: string;
  fromDateIso: IsoDate;
  toDateIso: IsoDate;
  activeFy: FinancialYearRecord | null;
  onChangeRange: (fromIso: IsoDate, toIso: IsoDate) => void;
  onExportExcel?: () => Promise<void>;
  computeMs?: number;
}

function getCurrentMonthRange(): { from: IsoDate; to: IsoDate } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    from: `${String(y)}-${mm}-01`,
    to: `${String(y)}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function ReportToolbar({
  companyName,
  reportTitle,
  fromDateIso,
  toDateIso,
  activeFy,
  onChangeRange,
  onExportExcel,
  computeMs,
}: ReportToolbarProps) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!onExportExcel) return;
    setExporting(true);
    try {
      await onExportExcel();
    } finally {
      setExporting(false);
    }
  };

  const monthRange = getCurrentMonthRange();

  return (
    <>
      <div className="print-only-header">
        <h1>{companyName}</h1>
        <p>
          <strong>{reportTitle}</strong> — {t('financialReports.periodLabel')}:{' '}
          {formatDisplayDate(fromDateIso || todayIso())} —{' '}
          {formatDisplayDate(toDateIso || todayIso())}
        </p>
      </div>

      <div className="filter-bar no-print" style={{ marginBottom: 14, alignItems: 'flex-end' }}>
        <div
          className="segmented-group"
          role="group"
          aria-label={t('financialReports.periodLabel')}
        >
          {activeFy && (
            <button
              type="button"
              className={`segment-btn${
                fromDateIso === activeFy.startIso && toDateIso === activeFy.endIso
                  ? ' is-active'
                  : ''
              }`}
              onClick={() => {
                onChangeRange(activeFy.startIso, activeFy.endIso);
              }}
            >
              {t('financialReports.presetFy')} ({activeFy.label})
            </button>
          )}
          <button
            type="button"
            className={`segment-btn${
              fromDateIso === monthRange.from && toDateIso === monthRange.to ? ' is-active' : ''
            }`}
            onClick={() => {
              onChangeRange(monthRange.from, monthRange.to);
            }}
          >
            {t('financialReports.presetMonth')}
          </button>
        </div>

        <label className="form-field">
          <span>{t('financialReports.fromDate')}</span>
          <input
            type="date"
            value={fromDateIso}
            onChange={(e) => {
              onChangeRange(e.target.value, toDateIso);
            }}
            data-testid="report-from-date"
          />
        </label>

        <label className="form-field">
          <span>{t('financialReports.toDate')}</span>
          <input
            type="date"
            value={toDateIso}
            onChange={(e) => {
              onChangeRange(fromDateIso, e.target.value);
            }}
            data-testid="report-to-date"
          />
        </label>

        <div className="toolbar-actions" style={{ marginLeft: 'auto' }}>
          {computeMs !== undefined && (
            <Badge variant="secondary" className="status-chip">
              {t('financialReports.computeTime', { ms: computeMs })}
            </Badge>
          )}
          {onExportExcel && (
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] px-3"
              disabled={exporting}
              onClick={() => void handleExport()}
              data-testid="report-export-excel-btn"
            >
              <FileSpreadsheet size={16} aria-hidden="true" />
              <span>{t('financialReports.exportExcel')}</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-3"
            onClick={() => {
              window.print();
            }}
            data-testid="report-print-btn"
          >
            <Printer size={16} aria-hidden="true" />
            <span>{t('financialReports.printPdf')}</span>
          </Button>
        </div>
      </div>
    </>
  );
}
