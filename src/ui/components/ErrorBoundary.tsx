import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getRegistryDb } from '../../data/db/dbManager';
import { todayIso } from '../../core/dates';
import i18n from '../../i18n';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: 'global' | 'route';
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  exportStatus: string | null;
  exporting: boolean;
}

/**
 * Crash-safe Error Boundary ensuring shopkeepers can ALWAYS export local
 * IndexedDB accounting data even if a React screen crashes unexpectedly.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      exportStatus: null,
      exporting: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'Unknown UI error',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[HisaabPro ErrorBoundary]', error, info.componentStack);
  }

  private handleEmergencyExport = async () => {
    if (this.state.exporting) return;
    this.setState({ exporting: true, exportStatus: null });
    try {
      const { exportFullCompanyBackup } = await import('../../data/repositories/backupRepository');
      const regDb = getRegistryDb();
      const companies = await regDb.companies.toArray();
      const results = await Promise.allSettled(
        companies.map(async (c) => ({
          company: c,
          snapshot: await exportFullCompanyBackup(c.id),
        }))
      );
      const snapshots = results.map((res, idx) => {
        if (res.status === 'fulfilled') return res.value;
        return {
          company: companies[idx],
          error: res.reason instanceof Error ? res.reason.message : String(res.reason),
        };
      });
      const recoveredCount = results.filter((r) => r.status === 'fulfilled').length;
      const payload = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          emergencyRecovery: true,
          companyCount: companies.length,
          recoveredCount,
          companies: snapshots,
        },
        null,
        2
      );
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `hisaabpro-emergency-recovery-${todayIso()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      this.setState({
        exporting: false,
        exportStatus: i18n.t('errorBoundary.exportSuccess', { count: recoveredCount }),
      });
    } catch (err) {
      this.setState({
        exporting: false,
        exportStatus: i18n.t('errorBoundary.exportFailed', {
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    }
  };

  private handleResetToHome = () => {
    this.setState({ hasError: false, errorMessage: '', exportStatus: null });
    if (this.props.scope === 'global') {
      window.location.assign('/');
    } else {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="page-card"
        role="alert"
        aria-live="assertive"
        style={{ maxWidth: 680, margin: '32px auto' }}
        data-testid="global-error-boundary"
      >
        <h1 className="page-title">{i18n.t('errorBoundary.title')}</h1>
        <p className="page-subtitle" style={{ marginTop: 8 }}>
          {i18n.t('errorBoundary.subtitle')}
        </p>

        <div className="warning-banner" style={{ marginTop: 14 }}>
          {i18n.t('errorBoundary.dataSafeNote')}
        </div>

        {this.state.exportStatus && (
          <div
            className="placeholder-banner"
            style={{ marginTop: 12 }}
            data-testid="error-boundary-export-status"
          >
            {this.state.exportStatus}
          </div>
        )}

        <div className="toolbar-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="icon-btn is-primary"
            disabled={this.state.exporting}
            onClick={() => void this.handleEmergencyExport()}
            data-testid="error-boundary-export-btn"
          >
            {i18n.t('errorBoundary.emergencyExportBtn')}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={this.handleResetToHome}
            data-testid="error-boundary-home-btn"
          >
            {i18n.t('errorBoundary.goHomeBtn')}
          </button>
        </div>

        <details style={{ marginTop: 16 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            {i18n.t('errorBoundary.technicalDetails')}
          </summary>
          <pre
            style={{
              marginTop: 8,
              padding: 12,
              background: 'var(--bg-surface-muted)',
              borderRadius: 'var(--radius-sm)',
              overflowX: 'auto',
              fontSize: '0.85rem',
            }}
          >
            {this.state.errorMessage}
          </pre>
        </details>
      </div>
    );
  }
}
