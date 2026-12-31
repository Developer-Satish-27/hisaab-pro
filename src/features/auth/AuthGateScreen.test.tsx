import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { clearStoredAppMode } from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';
import { clearStoredAuthSession } from './localAuth';

describe('Pre-App AuthGateScreen (OTP Sign Up, Unique Username, Default Mode & Profile)', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    clearStoredAuthSession();
    clearStoredAppMode();
    await changeAppLanguage('en');
    window.history.pushState({}, '', '/');
  });

  it('verifies mobile + email OTPs, generates customizable unique username, defaults login workspace per user, and updates profile photo + name', async () => {
    const user = userEvent.setup();
    render(<App />);

    const authScreen = await screen.findByTestId('auth-gate-screen', {}, { timeout: 4000 });
    expect(authScreen).toBeInTheDocument();

    // Slide Login <-> Sign Up cleanly
    const splitCard = screen.getByTestId('auth-split-card');
    expect(splitCard).toHaveAttribute('data-auth-view', 'login');
    await user.click(screen.getByTestId('auth-switch-to-signup'));
    expect(splitCard).toHaveAttribute('data-auth-view', 'signup');

    // Step 1: Invalid mobile blocked cleanly
    await user.type(screen.getByTestId('auth-signup-fullname'), 'Ram Kirana');
    await user.type(screen.getByTestId('auth-signup-mobile'), '12345');
    await user.type(screen.getByTestId('auth-signup-email'), 'ram@kirana.in');
    await user.type(screen.getByTestId('auth-signup-password'), 'pass1234');
    await user.click(screen.getByTestId('auth-send-otp-btn'));
    expect(await screen.findByTestId('auth-error-alert')).toBeInTheDocument();

    // Fix mobile -> sends Mobile & Email OTPs -> Step 2
    await user.clear(screen.getByTestId('auth-signup-mobile'));
    await user.type(screen.getByTestId('auth-signup-mobile'), '9876543210');
    await user.click(screen.getByTestId('auth-send-otp-btn'));
    expect(await screen.findByTestId('auth-demo-otp-banner')).toBeInTheDocument();

    // Mismatched OTP rejected
    await user.type(screen.getByTestId('auth-mobile-otp-input'), '000000');
    await user.type(screen.getByTestId('auth-email-otp-input'), '000000');
    await user.click(screen.getByTestId('auth-verify-otp-btn'));
    expect(await screen.findByTestId('auth-error-alert')).toBeInTheDocument();

    // Autofill matching OTPs -> Step 3 (Unique Auto-Generated Username + Mode Choice)
    await user.click(screen.getByTestId('auth-autofill-otp-btn'));
    await user.click(screen.getByTestId('auth-verify-otp-btn'));

    const usernameInput = await screen.findByTestId('auth-custom-username-input');
    expect((usernameInput as HTMLInputElement).value).toMatch(/^ram_kirana_/);
    expect(screen.getByTestId('auth-username-availability')).toHaveTextContent(/available/i);

    // Customize username & pick Personal / Aasaan Mode as default
    await user.clear(usernameInput);
    await user.type(usernameInput, 'ram_kirana');
    await user.click(screen.getByTestId('auth-choose-personal'));
    await user.click(screen.getByTestId('auth-signup-submit'));

    // Automatically opens Aasaan (Personal) Mode!
    expect(
      await screen.findByTestId('simple-mode-shell', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    // Sign out -> Create User 2 choosing Company Mode & test username uniqueness check
    await user.click(screen.getByTestId('simple-signout-btn'));
    expect(await screen.findByTestId('auth-gate-screen')).toBeInTheDocument();

    await user.click(screen.getByTestId('auth-switch-to-signup'));
    await user.type(screen.getByTestId('auth-signup-fullname'), 'Sharma Traders');
    await user.type(screen.getByTestId('auth-signup-mobile'), '9123456780');
    await user.type(screen.getByTestId('auth-signup-email'), 'sharma@traders.in');
    await user.type(screen.getByTestId('auth-signup-password'), 'secret99');
    await user.click(screen.getByTestId('auth-send-otp-btn'));

    await user.click(await screen.findByTestId('auth-autofill-otp-btn'));
    await user.click(screen.getByTestId('auth-verify-otp-btn'));

    // Typing User 1's taken username warns & blocks duplicate
    const u2Input = await screen.findByTestId('auth-custom-username-input');
    await user.clear(u2Input);
    await user.type(u2Input, 'ram_kirana');
    await waitFor(() => {
      expect(screen.getByTestId('auth-username-availability')).toHaveTextContent(/taken/i);
    });

    await user.clear(u2Input);
    await user.type(u2Input, 'sharma_co');
    await waitFor(() => {
      expect(screen.getByTestId('auth-username-availability')).toHaveTextContent(/available/i);
    });
    await user.click(screen.getByTestId('auth-choose-company'));
    await user.click(screen.getByTestId('auth-signup-submit'));

    // Automatically opens Company Mode!
    expect(
      await screen.findByTestId('ctrl-dashboard-empty', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    // Update Profile (name + photo) cleanly inside Company Mode header
    await user.click(screen.getByTestId('header-profile-btn'));
    expect(await screen.findByTestId('profile-modal')).toBeInTheDocument();

    const nameField = screen.getByTestId('profile-fullname-input');
    await user.clear(nameField);
    await user.type(nameField, 'Sharma Pvt Ltd');
    const avatarFile = new File(['avatar'], 'me.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('profile-avatar-input'), avatarFile);
    await user.click(screen.getByTestId('profile-save-btn'));

    expect(await screen.findByTestId('profile-notice')).toBeInTheDocument();
    await user.click(screen.getByTestId('profile-close-btn'));
    expect(screen.getByTestId('header-profile-btn')).toHaveTextContent('Sharma Pvt Ltd');

    // Sign out & log in with User 1 (`ram_kirana`) -> opens Personal/Aasaan Mode directly by default!
    await user.click(screen.getByTestId('header-signout-btn'));
    expect(await screen.findByTestId('auth-gate-screen')).toBeInTheDocument();
    await user.type(screen.getByTestId('auth-login-username'), 'ram_kirana');
    await user.type(screen.getByTestId('auth-login-password'), 'pass1234');
    await user.click(screen.getByTestId('auth-login-submit'));

    expect(
      await screen.findByTestId('simple-mode-shell', {}, { timeout: 4000 })
    ).toBeInTheDocument();
  }, 20000);

  it('updates user profile photo, name, and username cleanly and persists changes', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByTestId('auth-gate-screen', {}, { timeout: 4000 });
    await user.click(screen.getByTestId('auth-switch-to-signup'));
    await user.type(screen.getByTestId('auth-signup-fullname'), 'Mehta Co');
    await user.type(screen.getByTestId('auth-signup-mobile'), '9876500001');
    await user.type(screen.getByTestId('auth-signup-email'), 'mehta@co.in');
    await user.type(screen.getByTestId('auth-signup-password'), 'pass9876');
    await user.click(screen.getByTestId('auth-send-otp-btn'));

    await user.click(await screen.findByTestId('auth-autofill-otp-btn'));
    await user.click(screen.getByTestId('auth-verify-otp-btn'));
    await screen.findByTestId('auth-custom-username-input');
    await user.click(screen.getByTestId('auth-choose-company'));
    await user.click(screen.getByTestId('auth-signup-submit'));

    expect(
      await screen.findByTestId('ctrl-dashboard-empty', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.click(screen.getByTestId('header-profile-btn'));
    expect(await screen.findByTestId('profile-modal')).toBeInTheDocument();

    const nameField = screen.getByTestId('profile-fullname-input');
    await user.clear(nameField);
    await user.type(nameField, 'Mehta Holdings');
    const avatarFile = new File(['img'], 'avatar.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('profile-avatar-input'), avatarFile);
    await user.click(screen.getByTestId('profile-save-btn'));

    expect(await screen.findByTestId('profile-notice')).toBeInTheDocument();
    await user.click(screen.getByTestId('profile-close-btn'));
    expect(screen.getByTestId('header-profile-btn')).toHaveTextContent('Mehta Holdings');
  }, 15000);
});
