import { useContext, useEffect, useRef, useState } from 'react';
import { DraftContext } from '../drafts/context';
import toast from 'react-hot-toast';
import { Download, Loader2, Upload } from 'lucide-react';
import { exportDesktopData, importDesktopData } from '../services/appConfigService';
import Modal from '../components/ui/Modal';
import { useTranslation } from 'react-i18next';

function backupError(error, t, fallback) {
  if (error?.response?.status === 413) return t('backups.archiveLimit');
  const code = error?.response?.data?.code || error?.response?.headers?.['x-backup-error'] || error?.message || error;
  switch (code) {
    case 'BACKUP_SIZE_LIMIT': return t('backups.workspaceLimit');
    case 'BACKUP_INPUT_SIZE_LIMIT': return t('backups.archiveLimit');
    case 'BACKUP_CREATION_FAILED': return t('backups.creationFailed');
    default: {
      if (fallback === 'backups.importError' && error?.response?.status === 400) return t('backups.invalidArchive');
      const detail = error?.response?.data?.error;
      if (typeof detail === 'string' && error.response.status < 500) return detail;
      if (typeof error === 'string') return error;
      return (!error?.isAxiosError && error?.message) || t(fallback);
    }
  }
}

export default function DataBackupsSection() {
  const { t } = useTranslation();
  const drafts = useContext(DraftContext);
  const [exporting, setExporting] = useState(false);
  const backupInput = useRef(null);
  const [backupFile, setBackupFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const restorePending = useRef(false);
  const focusFileAfterRestore = useRef(false);
  const pendingStatus = useRef(null);
  const [formError, setFormError] = useState('');
  useEffect(() => {
    if (importing) pendingStatus.current?.focus();
    if (!confirming && focusFileAfterRestore.current) {
      focusFileAfterRestore.current = false;
      backupInput.current?.focus();
    }
  }, [confirming, importing]);
  const exportBackup = async () => { setExporting(true); try { const { blob, filename, path, cancelled } = await exportDesktopData(); if (cancelled) return; if (path) { toast.success(t('backups.savedTo', { path }), { duration: 6000 }); return; } const url = window.URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove(); window.URL.revokeObjectURL(url); toast.success(t('backups.downloadStarted')); } catch (error) { toast.error(backupError(error, t, 'backups.exportError')); } finally { setExporting(false); } };
  const closeConfirmation = () => {
    if (!restorePending.current) setConfirming(false);
  };
  const importBackup = async () => {
    if (!backupFile || !confirming || restorePending.current) return;
    restorePending.current = true;
    setImporting(true);
    setFormError('');
    try {
      await importDesktopData(backupFile);
      await drafts?.refresh(true);
      toast.success(t('backups.imported'));
      focusFileAfterRestore.current = true;
      setBackupFile(null);
      if (backupInput.current) backupInput.current.value = '';
    } catch (error) {
      setFormError(backupError(error, t, 'backups.importError'));
    } finally {
      restorePending.current = false;
      setImporting(false);
      setConfirming(false);
    }
  };
  return <div className="space-y-6"><section className="page-panel" aria-labelledby="backup-export-title"><div className="page-panel-header"><h2 id="backup-export-title" className="text-lg font-semibold ui-text-primary">{t('backups.exportTitle')}</h2><p className="mt-1 text-sm ui-text-muted">{t('backups.exportHelp')}</p></div><div className="p-6"><button type="button" onClick={exportBackup} disabled={exporting} className="page-action page-action-secondary">{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{t(exporting ? 'backups.exporting' : 'backups.export')}</button></div></section><section className="page-panel" aria-labelledby="backup-import-title"><div className="page-panel-header"><h2 id="backup-import-title" className="text-lg font-semibold ui-text-primary">{t('backups.importTitle')}</h2><p className="mt-1 text-sm ui-text-muted">{t('backups.importHelp')}</p></div><div className="p-6">{formError && <p className="page-form-error mb-3" role="alert">{formError}</p>}<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><input ref={backupInput} aria-label={t('backups.file')} type="file" accept=".zip,application/zip" disabled={importing || confirming} onChange={(event) => setBackupFile(event.target.files?.[0] || null)} className="block min-w-0 w-full text-sm ui-text-secondary file:mr-4 file:rounded-md file:border-0 file:ui-file-inverse file:px-3 file:py-2 file:text-sm file:font-medium file:ui-file-text hover:file:ui-file-hover" /><button type="button" onClick={(event) => { event.currentTarget.focus(); setConfirming(true); }} disabled={importing || !backupFile} className="page-action page-action-secondary" aria-busy={importing}>{importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{t(importing ? 'backups.importing' : 'backups.import')}</button></div></div></section>
    {confirming && backupFile && <Modal title={t('backups.confirmTitle')} onClose={closeConfirmation} closeDisabled={importing}>
      <div className="space-y-4 text-sm ui-text-secondary">
        <p className="break-all font-medium ui-text-primary"><bdi>{backupFile.name}</bdi></p>
        <p className="font-semibold ui-text-danger">{t('backups.replaceWarning')}</p>
        <p>{t('backups.newerRecords')}</p>
        <p>{t('backups.recoveryPoint')}</p>
        <p>{t('backups.recoveryInstructions')}</p>
        {importing && <p ref={pendingStatus} tabIndex={-1} role="status">{t('backups.importing')}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="page-action page-action-secondary" disabled={importing} onClick={closeConfirmation}>{t('common.cancel')}</button>
          <button type="button" className="button-danger inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50" disabled={importing} aria-busy={importing} onClick={importBackup}>
            {importing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {t(importing ? 'backups.importing' : 'backups.restoreConfirm')}
          </button>
        </div>
      </div>
    </Modal>}
  </div>;
}
