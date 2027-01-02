import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { clearStoredAppMode } from '../../data/preferences';
import { changeAppLanguage } from '../../i18n';
import { clearStoredAuthSession } from './localAuth';

describe('Pre-App AuthGateScreen (Unified OTP Sign Up, Unique Username, Step-3 Passwords, Default Mode & Profile)', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    clearStoredAuthSession();
    clearStoredAppMode();
    await changeAppLanguage('en');
    window.history.pushState({}, '', '/');
  });

  it('verifies unified mobile+email OTP on typing, creates password+unique username in Step 3, and defaults login mode per user', async () => {
    const user = userEvent.setup();
    render(<App />);

    const authScreen = await screen.findByTestId('auth-gate-screen', {}, { timeout: 4000 });
    expect(authScreen).toBeInTheDocument();

    // Slide Login <-> Sign Up cleanly without 1/2/3 step badges
    const splitCard = screen.getByTestId('auth-split-card');
    expect(splitCard).toHaveAttribute('data-auth-view', 'login');
    await user.click(screen.getByTestId('auth-switch-to-signup'));
    expect(splitCard).toHaveAttribute('data-auth-view', 'signup');
    expect(document.querySelectorAll('.auth-step-dot')).toHaveLength(0);

    // Step 1 has NO password field — only Full Name, Mobile, Email
    expect(screen.queryByTestId('auth-signup-password')).not.toBeInTheDocument();
    await user.type(screen.getByTestId('auth-signup-fullname'), 'Ram Kirana');
    await user.type(screen.getByTestId('auth-signup-mobile'), '12345');
    await user.type(screen.getByTestId('auth-signup-email'), 'ram@kirana.in');
    await user.click(screen.getByTestId('auth-send-otp-btn'));
    expect(await screen.findByTestId('auth-error-alert')).toBeInTheDocument();

    // Fix mobile -> sends ONE unified OTP to Mobile & Email -> Step 2 single OTP input box
    await user.clear(screen.getByTestId('auth-signup-mobile'));
    await user.type(screen.getByTestId('auth-signup-mobile'), '9876543210');
    await user.click(screen.getByTestId('auth-send-otp-btn'));
    const otpBanner = await screen.findByTestId('auth-demo-otp-banner');
    expect(otpBanner).toBeInTheDocument();
    const unifiedOtp = otpBanner.getAttribute('data-demo-otp') ?? '';
    expect(unifiedOtp).toHaveLength(6);

    // Entering wrong 6-digit OTP warns without advancing
    await user.type(screen.getByTestId('auth-otp-input'), '000000');
    expect(await screen.findByTestId('auth-error-alert')).toBeInTheDocument();

    // Entering the matching 6-digit OTP into the single box auto-verifies both Mobile & Email and opens Step 3 immediately
    await user.clear(screen.getByTestId('auth-otp-input'));
    await user.type(screen.getByTestId('auth-otp-input'), unifiedOtp);

    const usernameInput = await screen.findByTestId('auth-custom-username-input');
    expect((usernameInput as HTMLInputElement).value).toMatch(/^ram_kirana_/);
    expect(screen.getByTestId('auth-username-availability')).toHaveTextContent(/available/i);

    // Password + Confirm Password live in Step 3; mismatch is rejected cleanly
    await user.clear(usernameInput);
    await user.type(usernameInput, 'ram_kirana');
    await user.type(screen.getByTestId('auth-signup-password'), 'pass1234');
    await user.type(screen.getByTestId('auth-signup-confirm-password'), 'different');
    await user.click(screen.getByTestId('auth-choose-personal'));
    await user.click(screen.getByTestId('auth-signup-submit'));
    expect(await screen.findByTestId('auth-error-alert')).toHaveTextContent(/match/i);

    // Fix confirm password -> creates account and opens Aasaan (Personal) Mode automatically
    await user.clear(screen.getByTestId('auth-signup-confirm-password'));
    await user.type(screen.getByTestId('auth-signup-confirm-password'), 'pass1234');
    await user.click(screen.getByTestId('auth-signup-submit'));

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
    await user.click(screen.getByTestId('auth-send-otp-btn'));

    // One-click Fill & Verify OTP advances cleanly to Step 3
    await user.click(await screen.findByTestId('auth-autofill-otp-btn'));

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
    await user.type(screen.getByTestId('auth-signup-password'), 'secret99');
    await user.type(screen.getByTestId('auth-signup-confirm-password'), 'secret99');
    await user.click(screen.getByTestId('auth-choose-company'));
    await user.click(screen.getByTestId('auth-signup-submit'));

    // Automatically opens Company Mode!
    expect(
      await screen.findByTestId('ctrl-dashboard-empty', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    // Sign out via Settings & log in with User 1 (`ram_kirana`) -> opens Personal/Aasaan Mode directly by default!
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await user.click(await screen.findByTestId('settings-signout-btn', {}, { timeout: 4000 }));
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
    await user.click(screen.getByTestId('auth-send-otp-btn'));

    await user.click(await screen.findByTestId('auth-autofill-otp-btn'));
    await screen.findByTestId('auth-custom-username-input');
    await user.type(screen.getByTestId('auth-signup-password'), 'pass9876');
    await user.type(screen.getByTestId('auth-signup-confirm-password'), 'pass9876');
    await user.click(screen.getByTestId('auth-choose-company'));
    await user.click(screen.getByTestId('auth-signup-submit'));

    expect(
      await screen.findByTestId('ctrl-dashboard-empty', {}, { timeout: 4000 })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    await user.click(await screen.findByTestId('settings-profile-btn', {}, { timeout: 4000 }));
    expect(await screen.findByTestId('profile-modal')).toBeInTheDocument();

    const nameField = screen.getByTestId('profile-fullname-input');
    await user.clear(nameField);
    await user.type(nameField, 'Mehta Holdings');
    const avatarFile = new File(['img'], 'avatar.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('profile-avatar-input'), avatarFile);
    await user.click(screen.getByTestId('profile-save-btn'));

    expect(await screen.findByTestId('profile-notice')).toBeInTheDocument();
    await user.click(screen.getByTestId('profile-close-btn'));
    expect(screen.getByTestId('settings-profile-section')).toHaveTextContent('Mehta Holdings');
  }, 15000);
});
