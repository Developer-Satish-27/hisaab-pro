import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { setStoredAuthSession } from '../auth/localAuth';
import { clearStoredAppMode, getStoredAppMode } from '../../data/preferences';
import { createCompany, getOrCreateSimpleWorkspace, listCompanies } from '../../data/repositories';
import { changeAppLanguage } from '../../i18n';

describe('Phase 1: Mode Chooser & Workspace Isolation', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    window.localStorage.clear();
    setStoredAuthSession({
      userId: 'test-user',
      username: 'tester',
      fullName: 'Test Account',
      signedInAt: '2026-12-28T00:00:00.000Z',
    });
    clearStoredAppMode();
    window.history.pushState({}, '', '/');
  });

  it('shows two large mode cards on initial load, persists choice, and launches Company mode unchanged', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByTestId('mode-chooser-screen', {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getByTestId('mode-card-company')).toBeInTheDocument();
    expect(screen.getByTestId('mode-card-simple')).toBeInTheDocument();

    await user.click(screen.getByTestId('mode-select-company-btn'));
    expect(
      await screen.findByTestId('ctrl-dashboard-empty', {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'All Bills' })).toBeInTheDocument();
    expect(getStoredAppMode()).toBe('company');
  });

  it('isolates Aasaan Mode workspace from Company Mode listCompanies() and keeps existing company data safe', async () => {
    const existing = await createCompany({
      name: 'Alpha Existing Corp',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      currencySymbol: '₹',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    const simpleWs = await getOrCreateSimpleWorkspace();
    expect(simpleWs.profileMode).toBe('simple');
    expect(simpleWs.dbName).not.toBe(existing.dbName);

    const companyList = await listCompanies();
    expect(companyList.map((c) => c.id)).toContain(existing.id);
    expect(companyList.map((c) => c.id)).not.toContain(simpleWs.id);

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByTestId('mode-existing-data-banner', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.click(screen.getByTestId('mode-select-simple-btn'));
    await waitFor(
      () => {
        expect(screen.getByTestId('simple-mode-shell')).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
    expect(getStoredAppMode()).toBe('simple');
    expect(document.documentElement.lang).toBe('hi');
  });
});
