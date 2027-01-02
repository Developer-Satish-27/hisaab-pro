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

  it('renders CtrlBooks sidebar items without Tally, plan, or mode buttons and navigates with ArrowDown and Enter', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.queryByTestId('sidebar-tally-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-change-mode-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-plan-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-shortcuts-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-change-mode-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-profile-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-signout-btn')).not.toBeInTheDocument();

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

  it('supports Alt+G navigation and puts Profile, Change Mode & Sign Out in Settings without shortcuts modal', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('?');
    expect(screen.queryByTestId('shortcuts-help-modal')).not.toBeInTheDocument();

    await user.keyboard('{Alt>}g{/Alt}');
    expect(screen.getByTestId('goto-modal')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Settings/i }));
    expect(
      await screen.findByRole('heading', { name: 'Settings' }, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getByTestId('settings-profile-btn')).toBeInTheDocument();
    expect(screen.getByTestId('settings-change-mode-btn')).toBeInTheDocument();
    expect(screen.getByTestId('settings-signout-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-license-card')).not.toBeInTheDocument();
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
