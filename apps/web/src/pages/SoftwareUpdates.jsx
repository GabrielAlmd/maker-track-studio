import HelpTooltip from '../components/ui/HelpTooltip';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import Modal from '../components/ui/Modal';
import { useSoftwareUpdates } from '../platform/updateState';

const options = {
  channel: ['stable', 'rc', 'beta', 'alpha'],
  mode: ['manual', 'notify', 'download', 'exit'],
  frequency: ['startup', 'daily', 'weekly'],
};

export default function SoftwareUpdates() {
  const { t, i18n } = useTranslation();
  const { app, status, refresh } = useSoftwareUpdates();
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exported, setExported] = useState(null);
  const label = (key, args) => t('updates.' + key, args);
  const command = async (method, ...args) => {
    setSaving(true);
    try { await app[method](...args); await refresh(); }
    catch { toast.error(label('commandError')); }
    finally { setSaving(false); }
  };
  const exportInstaller = async () => {
    setSaving(true);
    try {
      const path = await app.ExportUpdateInstaller();
      if (path) setExported({ source: status.path, path });
    } catch { toast.error(label('exportError')); }
    finally { try { await refresh(); } finally { setSaving(false); } }
  };
  if (!status?.preferences) return <p role="status">{label(status ? 'unavailable' : 'loading')}</p>;
  const p = status.preferences;
  const change = (key, value) => {
    const next = { ...p, [key]: value };
    if ((key === 'channel' && value !== 'stable') || (key === 'mode' && value === 'exit')) {
      setConfirm({ key, next });
    } else command('SetUpdatePreferences', next, false);
  };
  const busy = ['checking', 'downloading'].includes(status.phase);
  const handoff = ['recovery', 'success', 'prepared'].includes(status.phase);
  const date = seconds => new Date(seconds * 1000).toLocaleString(i18n.language);
  const action = (method, text, primary = false) => <button type="button" disabled={saving} className={primary ? 'button-primary' : 'page-action page-action-secondary'} onClick={() => command(method)}>{label(text)}</button>;
  return <section className="page-panel" aria-labelledby="updates-title">
    <div className="page-panel-header">
      <h2 id="updates-title" className="text-lg font-semibold ui-text-primary">{label('title')}</h2>
      <p className="mt-1 text-sm ui-text-muted">{label('source')}</p>
    </div>
    <div className="space-y-5 p-6">
      <dl className="grid gap-4 sm:grid-cols-3">
        {[[label('installed'), status.installed], [label('latest'), status.latest || '—'], [label('last'), status.lastCheck ? date(status.lastCheck) : label('never')]].map(([name, value]) =>
          <div key={name}><dt className="text-sm ui-text-muted">{name}</dt><dd className="font-semibold ui-text-primary">{value}</dd></div>)}
      </dl>
      <div className="grid gap-4 lg:grid-cols-3">{Object.entries(options).map(([key, values]) =>
        <div key={key} className="text-sm font-medium ui-text-primary">
          <label htmlFor={`update-${key}`}>{label(key)}</label>
          {key === 'channel' && <HelpTooltip label={label(key)} topic="update-channels" variant="popover" />}
          <select id={`update-${key}`} className="block mt-2 w-full rounded-lg border ui-border-default ui-surface-card px-3 py-2" value={p[key]} disabled={saving || handoff || (key === 'frequency' && p.mode === 'manual')} onChange={e => change(key, e.target.value)}>
            {values.map(v => <option key={v} value={v}>{label('options.' + v)}</option>)}
          </select></div>)}</div>
      <div role="status" className="ui-surface-card rounded-lg p-4 text-sm">
        <p className="font-semibold ui-text-primary">{label('phases.' + status.phase)}</p>
        {status.problem && <p className="mt-1 ui-text-danger">{label('errors.' + status.problem, { defaultValue: label('commandError') })}</p>}
        {status.problem === 'rate' && status.retryAt > 0 && <p>{label('retry', { date: date(status.retryAt) })}</p>}
        {status.phase === 'downloading' && <progress aria-label={label('progress')} value={status.received} max={status.size} className="mt-2 w-full" />}
      </div>
      {status.latest && <div><h3 className="font-semibold ui-text-primary">{label('notes')} · {status.latest}</h3>
        <p className="my-1 text-sm ui-text-muted">{label('package', { size: (status.size / 1048576).toLocaleString(i18n.language, { maximumFractionDigits: 1 }), format: label('formats.' + status.distribution) })}</p>
        <p className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-sm">{status.notes || label('noNotes')}</p></div>}
      <p className="text-sm ui-text-muted">{label('manualHelp')}</p>
      {status.path && <p className="break-all text-sm">{label('file', { path: status.path })}</p>}
      {status.phase === 'verified' && exported?.source === status.path && exported?.path && <p role="status" className="break-all text-sm">{label('exportedInstaller', { path: exported.path })}</p>}
      {status.backup && <p className="break-all text-sm">{label('backup', { path: status.backup })}</p>}
      <div className="flex flex-wrap gap-3">
        {!busy && !handoff && status.phase !== 'unsupported' && action('CheckForUpdates', 'check', true)}
        {status.phase === 'available' && action('DownloadUpdate', 'downloadButton')}
        {busy && action('CancelUpdate', 'cancel')}
        {status.phase === 'verified' && status.distribution === 'nsis' && app?.ExportUpdateInstaller && <button type="button" disabled={saving} className="page-action page-action-secondary" onClick={exportInstaller}>{label('exportInstaller')}</button>}
        {status.phase === 'verified' && <button type="button" disabled={saving} className="page-action page-action-secondary" onClick={() => setConfirm({ key: 'close' })}>{label('prepare')}</button>}
        {['success', 'recovery'].includes(status.phase) && action('AcknowledgeUpdate', 'ack')}
      </div>
    </div>
    {confirm && <Modal title={label('confirm.' + confirm.key)} onClose={() => setConfirm(null)}>
      <p className="text-sm">{label('warning.' + confirm.key)}</p>
      <div className="mt-4 flex gap-3"><button className="page-action page-action-secondary" onClick={() => setConfirm(null)}>{label('cancel')}</button>
        <button className="button-primary" onClick={() => { setConfirm(null); if (confirm.key === 'close') command('CloseForManualUpgrade'); else command('SetUpdatePreferences', confirm.next, true); }}>{label('continue')}</button></div>
    </Modal>}
  </section>;
}
