/**
 * Feature flag controlling Aasaan (Simple) Mode & Mode Chooser visibility.
 * Defaults to enabled unless `VITE_ENABLE_SIMPLE_MODE=false` is explicitly set.
 */
export function isSimpleModeEnabled(): boolean {
  const raw = import.meta.env.VITE_ENABLE_SIMPLE_MODE as string | undefined;
  return raw !== 'false';
}
