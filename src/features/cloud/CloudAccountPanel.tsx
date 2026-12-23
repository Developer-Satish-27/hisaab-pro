import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  KeyRound,
  Laptop,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { formatDisplayDate } from '../../core/dates';
import {
  getCloudAccountState,
  getSupabaseConfig,
  pullActiveCompanyFromCloud,
  pushActiveCompanyToCloud,
  registerCurrentDeviceSession,
  revokeCloudDevice,
  saveRuntimeSupabaseConfig,
  sendCloudEmailOtp,
  signOutCloudAccount,
  verifyCloudEmailOtp,
  type CloudAccountState,
} from './supabaseSync';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface CloudAccountPanelProps {
  readonly onDataSynced?: () => Promise<void> | void;
}

export function CloudAccountPanel({ onDataSynced }: CloudAccountPanelProps) {
  const [state, setState] = useState<CloudAccountState | null>(null);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const initCfg = getSupabaseConfig();
  const [cfgUrl, setCfgUrl] = useState(initCfg.url);
  const [cfgAnon, setCfgAnon] = useState(initCfg.anonKey);
  const [showSetup, setShowSetup] = useState(false);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await getCloudAccountState();
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSaveConfig = async (e: SyntheticEvent) => {
    e.preventDefault();
    setError(null);
    saveRuntimeSupabaseConfig(cfgUrl, cfgAnon);
    setShowSetup(false);
    setNotice('Supabase settings saved! You can now sign in with Email OTP.');
    await refresh();
  };

  const handleSendOtp = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendCloudEmailOtp(email);
      setOtpSent(true);
      setNotice(`6-digit OTP sent to ${email.trim()}. Check your inbox.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!email.trim() || !otp.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const seat = await verifyCloudEmailOtp(email, otp);
      if (!seat.allowed) {
        setError(
          `3/3 device limit reached! Please remove one old device below before activating this ${state?.deviceLabel ?? 'device'}.`
        );
      } else {
        setNotice(
          `OTP verified! Device active (${String(seat.seatsUsed)} / ${String(seat.maxSeats)}).`
        );
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (deviceId: string) => {
    setBusy(true);
    setError(null);
    try {
      await revokeCloudDevice(deviceId);
      if (state && deviceId === state.deviceId) {
        await signOutCloudAccount();
      } else {
        await registerCurrentDeviceSession();
      }
      setNotice('Device access removed cleanly.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const syncedAt = await pushActiveCompanyToCloud();
      setNotice(`Account data pushed to cloud (${syncedAt.slice(0, 16).replace('T', ' ')}).`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await pullActiveCompanyFromCloud();
      setNotice(`Synced "${res.companyName}" cleanly to this device!`);
      await refresh();
      if (onDataSynced) {
        await onDataSynced();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    await signOutCloudAccount();
    setOtpSent(false);
    setOtp('');
    await refresh();
    setBusy(false);
  };

  return (
    <Card className="border-border shadow-sm" data-testid="cloud-otp-sync-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Cloud className="size-4 text-primary" aria-hidden="true" />
            <span>Account OTP Login & 3-Device Cloud Sync (Supabase)</span>
          </CardTitle>
          <CardDescription>
            Access the same company data across up to 3 OTP-verified devices.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={state?.signedIn ? 'default' : 'outline'}>
            Seats Used: {String(state?.seatsUsed ?? 0)} / 3
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[38px]"
            onClick={() => {
              setShowSetup((v) => !v);
            }}
          >
            <KeyRound className="mr-1 size-3.5" aria-hidden="true" />
            {showSetup ? 'Hide Setup' : 'Backend Key'}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {(!state?.configured || showSetup) && (
          <form
            onSubmit={(e) => {
              void handleSaveConfig(e);
            }}
            className="space-y-3 rounded-xl border border-border bg-muted/30 p-3"
          >
            <p className="text-xs text-muted-foreground">
              Connect your free Supabase project (see <code>docs/SUPABASE_SETUP.md</code> and{' '}
              <code>supabase/schema.sql</code>) to enable live Email OTP & 3-device enforcement:
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                value={cfgUrl}
                onChange={(e) => {
                  setCfgUrl(e.target.value);
                }}
                placeholder="https://xxxxx.supabase.co"
                className="h-10 bg-background"
                aria-label="Supabase URL"
              />
              <Input
                value={cfgAnon}
                onChange={(e) => {
                  setCfgAnon(e.target.value);
                }}
                placeholder="Supabase Public Anon Key"
                className="h-10 bg-background"
                aria-label="Supabase Anon Key"
              />
            </div>
            <Button type="submit" size="sm" className="min-h-[40px]">
              Save Supabase Connection
            </Button>
          </form>
        )}

        {state?.configured && !state.signedIn && (
          <div className="space-y-3 rounded-xl border border-border p-3">
            <form
              onSubmit={(e) => {
                void handleSendOtp(e);
              }}
              className="flex flex-wrap gap-2"
            >
              <Input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
                placeholder="Enter account email for OTP"
                className="h-11 min-w-[200px] flex-1"
                required
              />
              <Button type="submit" className="min-h-[44px]" disabled={busy}>
                {otpSent ? 'Resend OTP' : 'Send Email OTP'}
              </Button>
            </form>

            {otpSent && (
              <form
                onSubmit={(e) => {
                  void handleVerifyOtp(e);
                }}
                className="flex flex-wrap gap-2"
              >
                <Input
                  type="text"
                  inputMode="numeric"
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value);
                  }}
                  placeholder="Enter 6-digit OTP"
                  className="h-11 min-w-[160px] flex-1"
                  required
                />
                <Button type="submit" className="min-h-[44px]" disabled={busy}>
                  Verify OTP & Register Device
                </Button>
              </form>
            )}
          </div>
        )}

        {state?.signedIn && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-foreground">{state.email}</p>
                  <p className="text-xs text-muted-foreground">
                    This device: {state.deviceLabel}
                    {state.lastSyncAtIso
                      ? ` • Last sync: ${formatDisplayDate(state.lastSyncAtIso.slice(0, 10))}`
                      : ''}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[38px]"
                onClick={() => {
                  void handleSignOut();
                }}
                disabled={busy}
              >
                <LogOut className="mr-1.5 size-3.5" aria-hidden="true" />
                Sign Out
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="min-h-[44px]"
                disabled={busy}
                onClick={() => {
                  void handlePush();
                }}
              >
                <RefreshCw className="mr-1.5 size-4" aria-hidden="true" />
                Push Changes to Cloud
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                disabled={busy}
                onClick={() => {
                  void handlePull();
                }}
              >
                Pull Latest from Cloud
              </Button>
            </div>

            {state.devices.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-border p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Registered Devices ({String(state.devices.length)} / 3)
                </p>
                <ul className="divide-y divide-border text-sm">
                  {state.devices.map((dev) => (
                    <li
                      key={dev.device_id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <div className="flex items-center gap-2">
                        {dev.device_label.includes('Phone') ? (
                          <Smartphone className="size-4 text-primary" aria-hidden="true" />
                        ) : (
                          <Laptop className="size-4 text-primary" aria-hidden="true" />
                        )}
                        <div>
                          <span className="font-medium">{dev.device_label}</span>
                          {dev.device_id === state.deviceId && (
                            <Badge variant="secondary" className="ml-2 text-[10px]">
                              Current
                            </Badge>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-[36px] text-destructive"
                        disabled={busy}
                        onClick={() => {
                          void handleRevoke(dev.device_id);
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {notice && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {notice}
          </p>
        )}
        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
