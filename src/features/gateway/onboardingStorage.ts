export const ONBOARDING_STORAGE_KEY = 'hisaabpro.onboardingDismissed';

export function isOnboardingDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
}

export function dismissOnboarding(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  }
}
