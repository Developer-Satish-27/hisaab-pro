import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  PackagePlus,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatINR } from '../../core/money';
import { useCompany } from '../company/useCompany';
import { useCtrlBooks } from './useCtrlBooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

function getGreeting(lang: string): string {
  if (lang.startsWith('hi')) return 'नमस्ते';
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function getFormattedToday(lang: string): string {
  return new Date().toLocaleDateString(lang.startsWith('hi') ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function CtrlDashboardPage() {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const { activeCompany, openWizard } = useCompany();
  const { snapshot, loading, openBillModal, openPartyModal, openItemModal, openTeamModal } =
    useCtrlBooks();

  if (!activeCompany) {
    const isHi = i18n.language.startsWith('hi');
    return (
      <Card className="border-border shadow-sm" data-testid="ctrl-dashboard-empty">
        <CardContent className="space-y-4 p-8 text-center">
          <h1 className="text-xl font-bold">
            {isHi ? 'कंपनी मोड में आपका स्वागत है' : 'Welcome to Company Mode'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isHi
              ? 'Tax Invoice, Proforma, Parties और Inventory शुरू करने के लिए अपनी पहली कंपनी बनाएँ।'
              : 'Create your first company profile to start creating Tax Invoices, Proforma Quotations, Parties, and Inventory.'}
          </p>
          <Button type="button" className="min-h-[44px]" onClick={openWizard}>
            {isHi ? '+ कंपनी बनाएँ' : '+ Create Company'}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (loading || !snapshot) {
    return (
      <Card className="border-border shadow-sm">
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          Loading dashboard...
        </CardContent>
      </Card>
    );
  }

  const m = snapshot.metrics;

  return (
    <div className="space-y-5" data-testid="ctrl-dashboard-page">
      {/* Greeting + Growth badge matching CtrlBooks video */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {getGreeting(i18n.language)},{' '}
            <span className="text-indigo-600 dark:text-indigo-400">{activeCompany.name}</span>
          </h1>
          <p className="text-sm text-muted-foreground">{getFormattedToday(i18n.language)}</p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
          <TrendingUp className="size-3.5" aria-hidden="true" />
          <span>
            {m.growthPercent >= 0
              ? `+${m.growthPercent.toFixed(2)}%`
              : `${m.growthPercent.toFixed(2)}%`}{' '}
            Growth vs previous month
          </span>
        </div>
      </div>

      {/* Top 3 Revenue Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-border bg-indigo-50/40 shadow-sm dark:bg-indigo-950/20">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Overall Total Revenue</p>
            <p
              className="mt-1 text-2xl font-bold text-foreground"
              data-testid="ctrl-overall-revenue"
            >
              {formatINR(m.overallRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {String(m.overallBillsCount)} Bills
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-emerald-50/40 shadow-sm dark:bg-emerald-950/20">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">
              {m.currentMonthLabel} Revenue
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {formatINR(m.currentMonthRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {String(m.currentMonthBillsCount)} Bills • {m.currentMonthLabel}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-sky-50/40 shadow-sm dark:bg-sky-950/20">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">{m.prevMonthLabel} Revenue</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {formatINR(m.prevMonthRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {String(m.prevMonthBillsCount)} Bills • {m.prevMonthLabel}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 6 Quick Action Tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <button
          type="button"
          onClick={() => {
            openBillModal('tax_invoice');
          }}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-indigo-400 hover:shadow"
          data-testid="ctrl-quick-create-bill"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <FilePlus2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Create Bill</p>
            <p className="text-[11px] text-muted-foreground">New Tax Invoice</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            openBillModal('purchase');
          }}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-teal-400 hover:shadow"
          data-testid="ctrl-quick-create-purchase"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
            <FileSpreadsheet className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Purchase Bill</p>
            <p className="text-[11px] text-muted-foreground">Photo &amp; QR Scan</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            openBillModal('proforma');
          }}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-sky-400 hover:shadow"
          data-testid="ctrl-quick-create-proforma"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
            <FileText className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Create Proforma</p>
            <p className="text-[11px] text-muted-foreground">Create Quotation</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            openPartyModal();
          }}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-emerald-400 hover:shadow"
          data-testid="ctrl-quick-create-party"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <UserPlus className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Create Party</p>
            <p className="text-[11px] text-muted-foreground">Add a customer</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            openItemModal();
          }}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-amber-400 hover:shadow"
          data-testid="ctrl-quick-create-item"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <PackagePlus className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Create Item</p>
            <p className="text-[11px] text-muted-foreground">Add to inventory</p>
          </div>
        </button>

        <button
          type="button"
          onClick={openTeamModal}
          className="flex min-h-[82px] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-purple-400 hover:shadow"
          data-testid="ctrl-quick-create-team"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
            <Users className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-foreground">Create Team</p>
            <p className="text-[11px] text-muted-foreground">Add a team member</p>
          </div>
        </button>
      </div>

      {/* 8 KPI Cards Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => void navigate('/team')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Team Members</p>
            <p className="mt-1 text-2xl font-bold">{String(m.teamCount)}</p>
          </div>
          <Users className="size-6 text-indigo-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/parties')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Total Parties</p>
            <p className="mt-1 text-2xl font-bold">{String(m.totalPartiesCount)}</p>
          </div>
          <UserPlus className="size-6 text-sky-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/parties-without-bills')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Parties Without Bills</p>
            <p className="mt-1 text-2xl font-bold">{String(m.partiesWithoutBillsCount)}</p>
          </div>
          <AlertCircle className="size-6 text-rose-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/bills')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Total Bills</p>
            <p className="mt-1 text-2xl font-bold">{String(m.totalBillsCount)}</p>
          </div>
          <FileSpreadsheet className="size-6 text-indigo-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/proforma')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Proforma Invoice</p>
            <p className="mt-1 text-2xl font-bold">{String(m.proformaCount)}</p>
          </div>
          <FileText className="size-6 text-purple-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/bills')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Approved Bills</p>
            <p className="mt-1 text-2xl font-bold">{String(m.approvedBillsCount)}</p>
          </div>
          <CheckCircle2 className="size-6 text-emerald-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/bills')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Pending Approval</p>
            <p className="mt-1 text-2xl font-bold">{String(m.pendingApprovalCount)}</p>
          </div>
          <Clock className="size-6 text-amber-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void navigate('/bills')}
          className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-left shadow-sm hover:border-primary/50"
        >
          <div>
            <p className="text-xs text-muted-foreground">Correction Bills</p>
            <p className="mt-1 text-2xl font-bold">{String(m.correctionBillsCount)}</p>
          </div>
          <AlertCircle className="size-6 text-orange-500" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
