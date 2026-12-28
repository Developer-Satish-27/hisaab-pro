import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { setStoredAuthSession } from '../../features/auth/localAuth';
import { setStoredAppMode } from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';

describe('AppShell, i18n, Theme & Shortcuts integration', () => {
  beforeEach(async () => {
    setStoredAuthSession({
      userId: 'test-user',
      username: 'tester',
      fullName: 'Test Account',
      signedInAt: '2026-12-28T00:00:00.000Z',
    });
    setStoredAppMode('company');
    window.history.pushState({}, '', '/');
    await changeAppLanguage('en');
  });

  it('renders CtrlBooks & Gateway sidebar items and navigates with ArrowDown and Enter', async () => {
    const user = userEvent.setup();
    render(<App />);

    const dashboardBtn = screen.getByRole('menuitem', { name: 'Dashboard' });
    dashboardBtn.focus();
    expect(dashboardBtn).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    const teamBtn = screen.getByRole('menuitem', { name: 'Team Members' });
    expect(teamBtn).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Team Members' }, { timeout: 4000 })
    ).toBeInTheDocument();

    // Expand Accounting & Reports (Tally) group and navigate via ArrowDown + Enter
    await user.click(screen.getByTestId('sidebar-tally-toggle'));
    const gatewayBtn = screen.getByRole('menuitem', { name: 'Accounting Gateway' });
    gatewayBtn.focus();
    await user.keyboard('{ArrowDown}');
    const mastersBtn = screen.getByRole('menuitem', { name: 'Masters' });
    expect(mastersBtn).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Masters' }, { timeout: 4000 })
    ).toBeInTheDocument();
  });

  it('switches language between English and Hindi and persists preference', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeInTheDocument();

    await user.click(screen.getByTestId('lang-btn-hi'));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'कंपनी मोड में आपका स्वागत है' })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem('hisaabpro.language')).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');

    await user.click(screen.getByTestId('lang-btn-en'));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome to Company Mode' })).toBeInTheDocument();
    });
  });

  it('toggles theme and font size in Settings and persists them', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    expect(
      await screen.findByRole('heading', { name: 'Settings' }, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('hisaabpro.theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Large' }));
    expect(document.documentElement.getAttribute('data-font-size')).toBe('large');
    expect(window.localStorage.getItem('hisaabpro.fontSize')).toBe('large');
  });

  it('opens shortcuts overlay with ? and navigates vouchers with F4-F9 and Esc', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('?');
    expect(screen.getByTestId('shortcuts-help-modal')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('shortcuts-help-modal')).not.toBeInTheDocument();

    await user.keyboard('{F5}');
    expect(
      await screen.findByRole('heading', { name: 'Payment Voucher' }, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.keyboard('{F8}');
    expect(
      await screen.findByRole('heading', { name: 'Sales Voucher' }, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Payment Voucher' })).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });

  it('has fake-indexeddb available in test runtime', async () => {
    const dbOpenReq = window.indexedDB.open('hisaabpro-phase0-smoke', 1);
    const dbName = await new Promise<string>((resolve, reject) => {
      dbOpenReq.onsuccess = () => {
        const db = dbOpenReq.result;
        const name = db.name;
        db.close();
        resolve(name);
      };
      dbOpenReq.onerror = () => {
        reject(dbOpenReq.error ?? new Error('IndexedDB open failed'));
      };
    });
    expect(dbName).toBe('hisaabpro-phase0-smoke');
  });
});
