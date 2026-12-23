import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Cloud,
  CloudOff,
  Download,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatDisplayDate } from '../../core/dates';
import { formatINR } from '../../core/money';
import {
  exportEncryptedCompanyBackup,
  exportFullCompanyBackup,
  getAutoBackupConfig,
  getAutoSaveDirectoryHandle,
  getLastBackupMeta,
  listPreRestoreSnapshots,
  recordBackupCompleted,
  restoreCompanyFromPreview,
  saveAutoBackupConfig,
  saveAutoSaveDirectoryHandle,
  writeEncryptedBackupToDirectoryHandle,
  type AutoBackupConfig,
  type LastBackupMeta,
} from '../../data/repositories/backupRepository';
import type { PreRestoreSnapshotRecord } from '../../data/db/registryDb';
import { decryptAndInspectBackup, type BackupInspectPreview } from '../../security/backupCrypto';
import {
  connectGoogleDrive,
  deleteDriveBackup,
  disconnectGoogleDrive,
  downloadDriveBackup,
  getInMemoryDriveToken,
  listDriveBackups,
  resolveGoogleClientId,
  uploadEncryptedDriveBackup,
  type DriveBackupFileEntry,
} from '../../security/googleDrive';
import {
  ensurePersistentStorage,
  formatBytesCompact,
  getStorageStatus,
  type StorageStatusReport,
} from '../../security/storageSafety';
import { useDomainErrorMessage } from '../../ui/hooks/useDomainErrorMessage';
import { useCompany } from '../company/useCompany';
import { CloudAccountPanel } from '../cloud/CloudAccountPanel';

function downloadBytesFile(
  filename: string,
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string
): void {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function BackupRestorePage() {
  const { t } = useTranslation();
  const formatError = useDomainErrorMessage();
  const { companies, activeCompany, refreshCompanies } = useCompany();

  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [pendingRestoreBytes, setPendingRestoreBytes] = useState<Uint8Array | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restorePreview, setRestorePreview] = useState<BackupInspectPreview | null>(null);

  const [storageReport, setStorageReport] = useState<StorageStatusReport>({
    supported: false,
    persisted: null,
    usageBytes: null,
    quotaBytes: null,
  });
  const [lastBackupMeta, setLastBackupMeta] = useState<LastBackupMeta | null>(null);
  const [preSnapshots, setPreSnapshots] = useState<PreRestoreSnapshotRecord[]>([]);
  const [autoSaveFolderName, setAutoSaveFolderName] = useState<string | null>(null);

  const [autoBackupCfg, setAutoBackupCfg] = useState<AutoBackupConfig>({
    enabled: false,
    onOpen: true,
    everyNChanges: 10,
    maxDriveBackups: 10,
  });
  const [driveClientIdInput, setDriveClientIdInput] = useState(() => resolveGoogleClientId());
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getInMemoryDriveToken())
  );
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCompanyId && activeCompany) {
      setSelectedCompanyId(activeCompany.id);
    } else if (!selectedCompanyId && companies[0]) {
      setSelectedCompanyId(companies[0].id);
    }
  }, [activeCompany, companies, selectedCompanyId]);

  const loadMetadata = useCallback(async () => {
    const [st, meta, snaps, dirHandle, autoCfg] = await Promise.all([
      getStorageStatus(),
      getLastBackupMeta(),
      listPreRestoreSnapshots(),
      getAutoSaveDirectoryHandle(),
      getAutoBackupConfig(),
    ]);
    setStorageReport(st);
    setLastBackupMeta(meta);
    setPreSnapshots(snaps);
    setAutoSaveFolderName(dirHandle?.name ?? null);
    setAutoBackupCfg(autoCfg);
    if (autoCfg.googleClientId) {
      setDriveClientIdInput(autoCfg.googleClientId);
    }
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  const refreshDriveFiles = useCallback(async (token: string) => {
    const files = await listDriveBackups(token);
    setDriveFiles(files);
  }, []);

  useEffect(() => {
    const tok = getInMemoryDriveToken();
    if (tok) {
      setDriveConnected(true);
      void refreshDriveFiles(tok).catch(() => {
        setDriveConnected(false);
      });
    }
  }, [refreshDriveFiles]);

  const handleRequestPersist = async () => {
    setErrorMsg(null);
    setNotice(null);
    const granted = await ensurePersistentStorage();
    const updated = await getStorageStatus();
    setStorageReport(updated);
    setNotice(granted ? t('security.storage.persistGranted') : t('security.storage.persistDenied'));
  };

  const handleLocalBackupDownload = async () => {
    if (!selectedCompanyId) return;
    setErrorMsg(null);
    setNotice(null);
    if (passphrase !== confirmPassphrase) {
      setErrorMsg(t('security.backup.passphraseMismatch'));
      return;
    }
    setBusy(true);
    try {
      const { filename, bytes, snapshot } = await exportEncryptedCompanyBackup(
        selectedCompanyId,
        passphrase
      );
      downloadBytesFile(filename, bytes, 'application/octet-stream');

      // Optional File System Access API auto-save folder mirror
      const dirHandle = await getAutoSaveDirectoryHandle();
      if (dirHandle) {
        await writeEncryptedBackupToDirectoryHandle(dirHandle, filename, bytes).catch(() => false);
      }

      const meta = await recordBackupCompleted({
        companyId: snapshot.company.id,
        companyName: snapshot.company.name,
        target: 'local',
      });
      setLastBackupMeta(meta);
      setNotice(t('security.backup.downloadSuccess', { filename }));
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleShareBackup = async () => {
    if (!selectedCompanyId) return;
    setErrorMsg(null);
    setNotice(null);
    if (passphrase !== confirmPassphrase) {
      setErrorMsg(t('security.backup.passphraseMismatch'));
      return;
    }
    setBusy(true);
    try {
      const { filename, bytes, snapshot } = await exportEncryptedCompanyBackup(
        selectedCompanyId,
        passphrase
      );
      const file = new File([bytes], filename, { type: 'application/octet-stream' });
      const navShare = navigator as unknown as {
        share?: (data: { title?: string; text?: string; files?: File[] }) => Promise<void>;
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (
        typeof navShare.share === 'function' &&
        typeof navShare.canShare === 'function' &&
        navShare.canShare({ files: [file] })
      ) {
        await navShare.share({
          title: snapshot.company.name,
          text: t('security.backup.shareText'),
          files: [file],
        });
        const meta = await recordBackupCompleted({
          companyId: snapshot.company.id,
          companyName: snapshot.company.name,
          target: 'local',
        });
        setLastBackupMeta(meta);
        setNotice(t('security.backup.shareSuccess'));
      } else {
        downloadBytesFile(filename, bytes, 'application/octet-stream');
        setNotice(t('security.backup.shareFallbackDownload', { filename }));
      }
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickAutoSaveFolder = async () => {
    setErrorMsg(null);
    const winPicker = window as Window & {
      showDirectoryPicker?: (options?: {
        mode?: 'readwrite';
      }) => Promise<FileSystemDirectoryHandle>;
    };
    if (typeof winPicker.showDirectoryPicker !== 'function') {
      setErrorMsg(t('security.backup.folderApiUnsupported'));
      return;
    }
    try {
      const handle = await winPicker.showDirectoryPicker({ mode: 'readwrite' });
      await saveAutoSaveDirectoryHandle(handle);
      setAutoSaveFolderName(handle.name);
      setNotice(t('security.backup.folderConnected', { folder: handle.name }));
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleRestoreFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRestorePreview(null);
    setErrorMsg(null);
    setNotice(null);
    if (!file) {
      setPendingRestoreBytes(null);
      setRestoreFileName('');
      return;
    }
    setRestoreFileName(file.name);
    void file.arrayBuffer().then((buf) => {
      setPendingRestoreBytes(new Uint8Array(buf));
    });
  };

  const handleInspectRestore = async () => {
    if (!pendingRestoreBytes) return;
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const preview = await decryptAndInspectBackup(pendingRestoreBytes, restorePassphrase);
      setRestorePreview(preview);
    } catch (err) {
      setRestorePreview(null);
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await restoreCompanyFromPreview(restorePreview);
      await refreshCompanies();
      await loadMetadata();
      setSelectedCompanyId(res.company.id);
      setRestorePreview(null);
      setPendingRestoreBytes(null);
      setRestorePassphrase('');
      setNotice(
        res.preRestoreSnapshot
          ? t('security.backup.restoreSuccessWithSnapshot', { company: res.company.name })
          : t('security.backup.restoreSuccess', { company: res.company.name })
      );
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConnectDrive = async () => {
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const nextCfg: AutoBackupConfig = {
        ...autoBackupCfg,
        googleClientId: driveClientIdInput.trim() || undefined,
      };
      await saveAutoBackupConfig(nextCfg);
      setAutoBackupCfg(nextCfg);
      const token = await connectGoogleDrive(driveClientIdInput);
      setDriveConnected(true);
      await refreshDriveFiles(token);
      setNotice(t('security.drive.connectedMsg'));
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectDrive = () => {
    disconnectGoogleDrive();
    setDriveConnected(false);
    setDriveFiles([]);
    setNotice(t('security.drive.disconnectedMsg'));
  };

  const handleUploadDriveNow = async () => {
    if (!selectedCompanyId) return;
    const token = getInMemoryDriveToken();
    if (!token) {
      setErrorMsg(t('security.drive.connectFirst'));
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setErrorMsg(t('security.backup.passphraseMismatch'));
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const { filename, bytes, snapshot } = await exportEncryptedCompanyBackup(
        selectedCompanyId,
        passphrase
      );
      const res = await uploadEncryptedDriveBackup({
        accessToken: token,
        filename,
        bytes,
        retentionLimit: autoBackupCfg.maxDriveBackups,
      });
      await refreshDriveFiles(token);
      const meta = await recordBackupCompleted({
        companyId: snapshot.company.id,
        companyName: snapshot.company.name,
        target: 'google_drive',
      });
      setLastBackupMeta(meta);
      setNotice(
        t('security.drive.uploadSuccess', {
          filename: res.uploaded.name,
          pruned: res.prunedIds.length,
        })
      );
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleInspectDriveFile = async (entry: DriveBackupFileEntry) => {
    const token = getInMemoryDriveToken();
    if (!token) {
      setErrorMsg(t('security.drive.connectFirst'));
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    setBusy(true);
    try {
      const bytes = await downloadDriveBackup(token, entry.id);
      setPendingRestoreBytes(bytes);
      setRestoreFileName(entry.name);
      if (restorePassphrase.trim()) {
        const preview = await decryptAndInspectBackup(bytes, restorePassphrase);
        setRestorePreview(preview);
      } else {
        setNotice(t('security.drive.downloadedEnterPassphrase', { filename: entry.name }));
      }
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDriveFile = async (entry: DriveBackupFileEntry) => {
    const token = getInMemoryDriveToken();
    if (!token) return;
    setErrorMsg(null);
    try {
      await deleteDriveBackup(token, entry.id);
      await refreshDriveFiles(token);
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  };

  const handleSaveAutoBackupCfg = async (patch: Partial<AutoBackupConfig>) => {
    const next = await saveAutoBackupConfig({ ...autoBackupCfg, ...patch });
    setAutoBackupCfg(next);
  };

  const handleDownloadPreSnapshot = (snap: PreRestoreSnapshotRecord) => {
    const blob = new Blob([snap.snapshotJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pre-restore-${snap.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPlainSafetyCheck = async () => {
    if (!selectedCompanyId) return;
    const snap = await exportFullCompanyBackup(selectedCompanyId);
    const bytes = new TextEncoder().encode(JSON.stringify(snap, null, 2));
    const buf = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buf).set(bytes);
    downloadBytesFile(
      `${snap.company.nameKey.replace(/[^a-z0-9]+/g, '-')}-snapshot.json`,
      new Uint8Array(buf),
      'application/json'
    );
  };

  return (
    <div className="page-card">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('security.backup.pageTitle')}</h1>
          <p className="page-subtitle">{t('security.backup.pageSubtitle')}</p>
        </div>
        {lastBackupMeta && (
          <span className="status-chip is-accent" data-testid="last-backup-chip">
            {t('security.backup.lastBackupLabel', {
              date: formatDisplayDate(lastBackupMeta.lastBackupAtIso.slice(0, 10)),
            })}
          </span>
        )}
      </div>

      {notice && (
        <div className="placeholder-banner" role="status" data-testid="backup-notice">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="error-banner" role="alert" data-testid="backup-error">
          {errorMsg}
        </div>
      )}

      <div className="settings-stack" style={{ marginTop: 12 }}>
        {/* Section 1: Storage Safety & Persistent Storage */}
        <Card className="border-border py-0">
          <CardContent className="settings-row border-0 p-4">
            <div className="settings-row-info" style={{ flex: 1 }}>
              <div className="flex items-center gap-2">
                <HardDrive size={18} className="text-primary" aria-hidden="true" />
                <h2>{t('security.storage.sectionTitle')}</h2>
              </div>
              <p>{t('security.storage.sectionDesc')}</p>
              <div className="toolbar-actions mt-2">
                <Badge
                  variant="secondary"
                  className="status-chip"
                  data-testid="storage-persist-status"
                >
                  {t('security.storage.persistedStatus', {
                    status:
                      storageReport.persisted === true
                        ? t('common.yes')
                        : storageReport.persisted === false
                          ? t('common.no')
                          : '—',
                  })}
                </Badge>
                <Badge variant="secondary" className="status-chip" data-testid="storage-usage-chip">
                  {t('security.storage.usageLabel', {
                    used: formatBytesCompact(storageReport.usageBytes),
                    quota: formatBytesCompact(storageReport.quotaBytes),
                  })}
                </Badge>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] px-3.5"
              onClick={() => void handleRequestPersist()}
              data-testid="request-persist-btn"
            >
              {t('security.storage.requestPersistBtn')}
            </Button>
          </CardContent>
        </Card>

        {/* Section 2: Encrypted Local Backup (.hpbackup) & Auto-Save Folder */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <div className="toolbar-row">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={18} className="text-primary" aria-hidden="true" />
                  <CardTitle className="text-base font-bold">
                    {t('security.backup.localSectionTitle')}
                  </CardTitle>
                </div>
                <CardDescription>{t('security.backup.localSectionDesc')}</CardDescription>
              </div>
              {companies.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] px-3"
                  onClick={() => void handleDownloadPlainSafetyCheck()}
                >
                  {t('security.backup.jsonSnapshotBtn')}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="form-grid">
              <label className="form-field">
                <span>{t('security.backup.companyLabel')}</span>
                <select
                  value={selectedCompanyId}
                  onChange={(e) => {
                    setSelectedCompanyId(e.target.value);
                  }}
                  data-testid="backup-company-select"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>{t('security.backup.passphraseLabel')}</span>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value);
                  }}
                  placeholder={t('security.backup.passphrasePlaceholder')}
                  data-testid="backup-passphrase-input"
                />
              </label>

              <label className="form-field">
                <span>{t('security.backup.confirmPassphraseLabel')}</span>
                <input
                  type="password"
                  value={confirmPassphrase}
                  onChange={(e) => {
                    setConfirmPassphrase(e.target.value);
                  }}
                  data-testid="backup-confirm-passphrase-input"
                />
              </label>
            </div>

            <div className="toolbar-actions">
              <Button
                type="button"
                variant="default"
                className="min-h-[44px] px-4"
                disabled={busy || !selectedCompanyId || !passphrase}
                onClick={() => void handleLocalBackupDownload()}
                data-testid="backup-download-btn"
              >
                <Download size={16} aria-hidden="true" />
                <span>{t('security.backup.downloadEncryptedBtn')}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                disabled={busy || !selectedCompanyId || !passphrase}
                onClick={() => void handleShareBackup()}
                data-testid="backup-share-btn"
              >
                <Share2 size={16} aria-hidden="true" />
                <span>{t('security.backup.shareBtn')}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-3"
                onClick={() => void handlePickAutoSaveFolder()}
                data-testid="backup-folder-btn"
              >
                <FolderOpen size={16} aria-hidden="true" />
                <span>
                  {autoSaveFolderName
                    ? t('security.backup.folderActive', { folder: autoSaveFolderName })
                    : t('security.backup.chooseFolderBtn')}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Restore with Preview & Pre-Restore Auto-Snapshot */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Upload size={18} className="text-primary" aria-hidden="true" />
              <CardTitle className="text-base font-bold">
                {t('security.backup.restoreSectionTitle')}
              </CardTitle>
            </div>
            <CardDescription>{t('security.backup.restoreSectionDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="form-grid">
              <label className="form-field">
                <span>{t('security.backup.pickFileLabel')}</span>
                <input
                  type="file"
                  accept=".hpbackup,.json"
                  onChange={handleRestoreFilePick}
                  data-testid="backup-restore-file-input"
                />
              </label>

              <label className="form-field">
                <span>{t('security.backup.restorePassphraseLabel')}</span>
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => {
                    setRestorePassphrase(e.target.value);
                  }}
                  data-testid="backup-restore-passphrase"
                />
              </label>
            </div>

            <div className="toolbar-actions">
              <Button
                type="button"
                variant="default"
                className="min-h-[44px] px-4"
                disabled={busy || !pendingRestoreBytes}
                onClick={() => void handleInspectRestore()}
                data-testid="backup-inspect-btn"
              >
                <span>
                  {restoreFileName
                    ? t('security.backup.inspectFileBtn', { filename: restoreFileName })
                    : t('security.backup.inspectBtn')}
                </span>
              </Button>
            </div>

            {restorePreview && (
              <div
                className="opening-summary-banner is-balanced"
                data-testid="backup-restore-preview"
              >
                <div>
                  <strong>
                    {restorePreview.companyName} ({restorePreview.companyState})
                  </strong>
                  <p style={{ margin: '4px 0' }}>
                    {t('security.backup.previewSummary', {
                      date: formatDisplayDate(restorePreview.exportedAt.slice(0, 10)),
                      fromSchema: restorePreview.sourceSchemaVersion,
                      toSchema: restorePreview.migratedToSchemaVersion,
                      groups: restorePreview.counts.groups,
                      ledgers: restorePreview.counts.ledgers,
                      vouchers: restorePreview.counts.vouchers,
                      items: restorePreview.counts.stockItems,
                    })}
                  </p>
                  <p className="muted-text mb-2">{t('security.backup.preSnapshotAutoNotice')}</p>
                  <Button
                    type="button"
                    variant="default"
                    className="min-h-[44px] px-4"
                    disabled={busy}
                    onClick={() => void handleConfirmRestore()}
                    data-testid="backup-restore-confirm-btn"
                  >
                    {t('security.backup.confirmRestoreBtn')}
                  </Button>
                </div>
              </div>
            )}

            {preSnapshots.length > 0 && (
              <div className="mt-2">
                <h3 className="mb-1.5 text-sm font-semibold">
                  {t('security.backup.preRestoreListTitle')}
                </h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t('routes.companies.title')}</th>
                        <th>{t('vouchers.dateLabel')}</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {preSnapshots.map((s) => (
                        <tr key={s.id}>
                          <td>{s.companyName}</td>
                          <td>{formatDisplayDate(s.createdAt.slice(0, 10))}</td>
                          <td>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-[44px] px-3"
                              onClick={() => {
                                handleDownloadPreSnapshot(s);
                              }}
                            >
                              <Download size={14} aria-hidden="true" />
                              <span>{t('security.backup.downloadJsonBtn')}</span>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Section 4: Google Drive Backup (drive.appdata) */}
        <Card className="border-border">
          <CardHeader className="pb-2">
            <div className="toolbar-row">
              <div>
                <div className="flex items-center gap-2">
                  <Cloud size={18} className="text-primary" aria-hidden="true" />
                  <CardTitle className="text-base font-bold">
                    {t('security.drive.sectionTitle')}
                  </CardTitle>
                </div>
                <CardDescription>{t('security.drive.sectionDesc')}</CardDescription>
              </div>
              <Badge
                variant={driveConnected ? 'default' : 'secondary'}
                className={`status-chip ${driveConnected ? 'is-accent' : ''}`}
                data-testid="drive-status-chip"
              >
                {driveConnected ? t('security.drive.connected') : t('security.drive.disconnected')}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="form-grid">
              <label className="form-field form-field-wide">
                <span>{t('security.drive.clientIdLabel')}</span>
                <input
                  type="text"
                  value={driveClientIdInput}
                  onChange={(e) => {
                    setDriveClientIdInput(e.target.value);
                  }}
                  placeholder="1234567890-abc.apps.googleusercontent.com"
                  data-testid="drive-client-id-input"
                />
              </label>
            </div>

            <div className="toolbar-actions">
              {!driveConnected ? (
                <Button
                  type="button"
                  variant="default"
                  className="min-h-[44px] px-4"
                  disabled={busy}
                  onClick={() => void handleConnectDrive()}
                  data-testid="drive-connect-btn"
                >
                  <Cloud size={16} aria-hidden="true" />
                  <span>{t('security.drive.connectBtn')}</span>
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="default"
                    className="min-h-[44px] px-4"
                    disabled={busy || !selectedCompanyId || !passphrase}
                    onClick={() => void handleUploadDriveNow()}
                    data-testid="drive-backup-now-btn"
                  >
                    <Upload size={16} aria-hidden="true" />
                    <span>{t('security.drive.backupNowBtn')}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] px-3"
                    disabled={busy}
                    onClick={() => {
                      const tok = getInMemoryDriveToken();
                      if (tok) void refreshDriveFiles(tok);
                    }}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    <span>{t('security.drive.refreshBtn')}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] px-3"
                    onClick={handleDisconnectDrive}
                    data-testid="drive-disconnect-btn"
                  >
                    <CloudOff size={15} aria-hidden="true" />
                    <span>{t('security.drive.disconnectBtn')}</span>
                  </Button>
                </>
              )}
            </div>

            <div className="checkbox-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={autoBackupCfg.enabled}
                  onChange={(e) => {
                    void handleSaveAutoBackupCfg({ enabled: e.target.checked });
                  }}
                  data-testid="drive-autobackup-toggle"
                />
                <span>
                  {t('security.drive.autoBackupToggle', {
                    count: autoBackupCfg.everyNChanges,
                    max: autoBackupCfg.maxDriveBackups,
                  })}
                </span>
              </label>
            </div>

            {driveConnected && (
              <div className="table-wrap">
                <table className="data-table" data-testid="drive-backups-table">
                  <thead>
                    <tr>
                      <th>{t('security.drive.colFile')}</th>
                      <th>{t('vouchers.dateLabel')}</th>
                      <th className="num-col">{t('security.drive.colSize')}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {driveFiles.map((f) => (
                      <tr key={f.id}>
                        <td>{f.name}</td>
                        <td>
                          {f.modifiedTime ? formatDisplayDate(f.modifiedTime.slice(0, 10)) : '—'}
                        </td>
                        <td className="num-col">{formatBytesCompact(f.size)}</td>
                        <td className="toolbar-row" style={{ gap: 6 }}>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-[44px] px-3"
                            onClick={() => void handleInspectDriveFile(f)}
                          >
                            {t('security.backup.inspectBtn')}
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            className="min-h-[44px] min-w-[44px] px-2.5"
                            onClick={() => void handleDeleteDriveFile(f)}
                            aria-label={t('common.delete')}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {driveFiles.length === 0 && (
                      <tr>
                        <td colSpan={4} className="empty-state-cell">
                          {t('security.drive.emptyList')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <p className="muted-text">
              {t('security.drive.setupGuideNote')} ({formatINR(0).slice(0, 1)}{' '}
              <code>VITE_GOOGLE_CLIENT_ID</code>)
            </p>
          </CardContent>
        </Card>

        {/* Section: Supabase Multi-Device OTP Sync (up to 3 devices) */}
        <CloudAccountPanel
          onDataSynced={() => {
            void refreshCompanies();
          }}
        />
      </div>
    </div>
  );
}
