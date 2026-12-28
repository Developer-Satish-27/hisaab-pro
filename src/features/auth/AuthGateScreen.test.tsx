import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { clearStoredAppMode } from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';
import { clearStoredAuthSession } from './localAuth';

describe('Pre-App AuthGateScreen (Sliding Login / Sign Up with Animated Book)', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    clearStoredAuthSession();
    clearStoredAppMode();
    await changeAppLanguage('en');
    window.history.pushState({}, '', '/');
  });

  it('opens before ModeChooser/App, swaps sides smoothly between Login and Sign Up, animates book, and persists sign up / sign in', async () => {
    const user = userEvent.setup();
    render(<App />);

    const authScreen = await screen.findByTestId('auth-gate-screen', {}, { timeout: 4000 });
    expect(authScreen).toBeInTheDocument();
    expect(screen.queryByTestId('mode-chooser-screen')).not.toBeInTheDocument();

    // Starts on Login panel with animated floating Bahi-Khata book
    const splitCard = screen.getByTestId('auth-split-card');
    expect(splitCard).toHaveAttribute('data-auth-view', 'login');
    expect(splitCard).not.toHaveClass('is-signup');
    expect(screen.getAllByTestId('auth-animated-book').length).toBeGreaterThanOrEqual(1);

    // Clicking Sign Up slides into Sign Up panel
    await user.click(screen.getByTestId('auth-switch-to-signup'));
    expect(splitCard).toHaveAttribute('data-auth-view', 'signup');
    expect(splitCard).toHaveClass('is-signup');

    // Clicking Login slides back cleanly
    await user.click(screen.getByTestId('auth-switch-to-login'));
    expect(splitCard).toHaveAttribute('data-auth-view', 'login');
    expect(splitCard).not.toHaveClass('is-signup');

    // Invalid login shows clear error without entering app
    await user.type(screen.getByTestId('auth-login-username'), 'unknown_user');
    await user.type(screen.getByTestId('auth-login-password'), 'wrong');
    await user.click(screen.getByTestId('auth-login-submit'));
    expect(await screen.findByTestId('auth-error-alert')).toBeInTheDocument();
    expect(screen.queryByTestId('mode-chooser-screen')).not.toBeInTheDocument();

    // Sign Up creates account and unlocks ModeChooser
    await user.click(screen.getByTestId('auth-switch-to-signup'));
    await user.type(screen.getByTestId('auth-signup-fullname'), 'Satish Enterprises');
    await user.type(screen.getByTestId('auth-signup-username'), 'satish27');
    await user.type(screen.getByTestId('auth-signup-password'), 'pass1234');
    await user.click(screen.getByTestId('auth-signup-submit'));

    expect(
      await screen.findByTestId('mode-chooser-screen', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    // Sign Out returns cleanly to Login view, then logging back in restores ModeChooser
    await user.click(screen.getByTestId('mode-signout-btn'));
    expect(await screen.findByTestId('auth-gate-screen')).toBeInTheDocument();

    await user.type(screen.getByTestId('auth-login-username'), 'satish27');
    await user.type(screen.getByTestId('auth-login-password'), 'pass1234');
    await user.click(screen.getByTestId('auth-login-submit'));

    await waitFor(
      () => {
        expect(screen.getByTestId('mode-chooser-screen')).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });
});
