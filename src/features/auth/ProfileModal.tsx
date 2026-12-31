import { useEffect, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Camera, CheckCircle2, Mail, Phone, Store, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { UserDefaultMode } from './authSession';
import { useAuth } from './useAuth';

function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Could not read image'));
        return;
      }
      if (typeof document === 'undefined' || typeof Image === 'undefined') {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 160;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          resolve(dataUrl.startsWith('data:image/') ? dataUrl : rawUrl);
        } catch {
          resolve(rawUrl);
        }
      };
      img.onerror = () => {
        resolve(rawUrl);
      };
      img.src = rawUrl;
    };
    reader.onerror = () => {
      reject(new Error('Could not read image file'));
    };
    reader.readAsDataURL(file);
  });
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return (parts[0] ?? 'U').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

export function ProfileModal({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation();
  const { session, updateProfile } = useAuth();

  const [fullName, setFullName] = useState(session?.fullName ?? '');
  const [username, setUsername] = useState(session?.username ?? '');
  const [defaultMode, setDefaultMode] = useState<UserDefaultMode>(
    session?.defaultMode ?? 'company'
  );
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null | undefined>(
    session?.avatarDataUrl
  );
  const [usernameOk, setUsernameOk] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void import('./localAuth').then(({ isUsernameAvailable }) => {
      if (!active || !session) return;
      setUsernameOk(isUsernameAvailable(username, session.userId));
    });
    return () => {
      active = false;
    };
  }, [username, session]);

  if (!session) return null;

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarDataUrl(compressed);
    } catch {
      setErrorMsg('Could not process selected photo.');
    }
  };

  const handleSave = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await updateProfile({
        fullName,
        username,
        defaultMode,
        avatarDataUrl,
      });
      setNotice(t('auth.profileSaved'));
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'AUTH_NAME_REQUIRED') setErrorMsg(t('auth.errors.nameRequired'));
      else if (code === 'AUTH_USERNAME_TAKEN') setErrorMsg(t('auth.errors.usernameTaken'));
      else if (code === 'AUTH_USERNAME_FORMAT') setErrorMsg(t('auth.errors.usernameFormat'));
      else setErrorMsg(t('auth.errors.invalidCredentials'));
    } finally {
      setSaving(false);
    }
  };

  const effectiveAvatar = avatarDataUrl === null ? undefined : avatarDataUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('auth.profileTitle')}
      data-testid="profile-modal"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">{t('auth.profileTitle')}</h2>
            <p className="text-xs text-muted-foreground">{t('auth.profileSubtitle')}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-[40px] min-w-[40px]"
            onClick={onClose}
            aria-label={t('common.close')}
            data-testid="profile-close-btn"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          {/* Avatar upload preview */}
          <div className="flex items-center gap-4">
            {effectiveAvatar ? (
              <img
                src={effectiveAvatar}
                alt={fullName || session.username}
                className="size-16 rounded-full border-2 border-primary object-cover"
                data-testid="profile-avatar-img"
              />
            ) : (
              <div
                className="flex size-16 items-center justify-center rounded-full border-2 border-primary/50 bg-primary/15 text-lg font-bold text-primary"
                data-testid="profile-avatar-initials"
              >
                {initialsOf(fullName || session.username)}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted">
                <Camera className="size-3.5" aria-hidden="true" />
                <span>{t('auth.uploadPhotoBtn')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePhotoChange(e)}
                  data-testid="profile-avatar-input"
                />
              </label>
              {effectiveAvatar && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px]"
                  onClick={() => {
                    setAvatarDataUrl(null);
                  }}
                  data-testid="profile-avatar-remove"
                >
                  <Trash2 className="mr-1 size-3.5" aria-hidden="true" />
                  <span>{t('auth.removePhotoBtn')}</span>
                </Button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              data-testid="profile-error"
            >
              {errorMsg}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              data-testid="profile-notice"
            >
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground">
              {t('auth.fullNameLabel')}
            </label>
            <Input
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
              }}
              className="h-11"
              data-testid="profile-fullname-input"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-foreground">
                {t('auth.customUsernameLabel')}
              </label>
              <span
                className={`text-[11px] font-semibold ${
                  usernameOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
                }`}
                data-testid="profile-username-status"
              >
                {usernameOk ? t('auth.usernameAvailable') : t('auth.usernameTaken')}
              </span>
            </div>
            <Input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value.replace(/\s+/g, ''));
              }}
              className="h-11"
              data-testid="profile-username-input"
            />
          </div>

          {/* Verified Contact Info */}
          {(session.mobile || session.email) && (
            <div className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3 text-xs">
              {session.mobile && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="size-3.5" aria-hidden="true" />
                    <span>{session.mobile}</span>
                  </span>
                  {session.mobileVerified && (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      ✓ {t('auth.verifiedBadge')}
                    </span>
                  )}
                </div>
              )}
              {session.email && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Mail className="size-3.5" aria-hidden="true" />
                    <span className="truncate">{session.email}</span>
                  </span>
                  {session.emailVerified && (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      ✓ {t('auth.verifiedBadge')}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Default Mode Preference */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-foreground">
              {t('auth.defaultModePrompt')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDefaultMode('company');
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border-2 px-3 py-2 text-xs font-bold transition-colors ${
                  defaultMode === 'company'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-background text-muted-foreground'
                }`}
                data-testid="profile-mode-company"
              >
                <Building2 className="size-4" aria-hidden="true" />
                <span>{t('auth.modeCompanyLabel')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDefaultMode('simple');
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border-2 px-3 py-2 text-xs font-bold transition-colors ${
                  defaultMode === 'simple'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-background text-muted-foreground'
                }`}
                data-testid="profile-mode-simple"
              >
                <Store className="size-4" aria-hidden="true" />
                <span>{t('auth.modePersonalLabel')}</span>
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              {t('common.close')}
            </Button>
            <Button
              type="submit"
              disabled={saving || !usernameOk}
              className="min-h-[44px]"
              data-testid="profile-save-btn"
            >
              {t('auth.saveProfileBtn')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
