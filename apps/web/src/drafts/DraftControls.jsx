import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function DraftControls({ draft, onRetryCommit, readOnly = false, disabled = false }) {
  const { t } = useTranslation();
  const [showValues, setShowValues] = useState(false);
  const [askToKeep, setAskToKeep] = useState(false);
  if (!(onRetryCommit || draft.pending || draft.stored || draft.error || (draft.available && draft.dirty))) return null;
  return <div className="mb-3 space-y-2 rounded-md border ui-border-subtle p-3 text-sm">
    {onRetryCommit && <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled} onClick={() => { if (window.confirm(t('drafts.retryCommitConfirm'))) onRetryCommit(); }}>{t('drafts.retryCommit')}</button>}
    {draft.error && <p role="alert" className="ui-text-danger">{t(draft.error)}</p>}
    {draft.pending ? <>
      <p role="status">{t(readOnly ? 'drafts.editorUnavailable' : draft.stale ? 'drafts.stale' : 'drafts.found')}</p>
      <div className="flex flex-wrap gap-2">
        {!readOnly && <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled} onClick={draft.recover}>
          {t(draft.stale ? 'drafts.merge' : 'drafts.restore')}
        </button>}
        <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled} onClick={draft.discard}>{t('drafts.discard')}</button>
        {(readOnly || draft.error === 'drafts.overlap') && <button type="button" className="page-action page-action-secondary"
          aria-expanded={showValues} onClick={() => setShowValues(value => !value)}>{t('drafts.reviewInputs')}</button>}
      </div>
      {showValues && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded ui-surface-nested p-2" tabIndex={0}
        aria-label={t('drafts.reviewInputs')}>{JSON.stringify(draft.pendingValues, null, 2)}</pre>}
    </> : draft.stored ? <>
      <p role="status">{t('drafts.kept')}</p>
      <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled} onClick={draft.removeCopy}>{t('drafts.removeCopy')}</button>
    </> : draft.available && draft.dirty && (askToKeep ? <>
      <p role="status">{t('drafts.privacy')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled}
          onClick={() => { setAskToKeep(false); draft.keep(); }}>{t('drafts.keepHere')}</button>
        <button type="button" className="page-action page-action-secondary" onClick={() => setAskToKeep(false)}>{t('common.cancel')}</button>
      </div>
    </> : <button type="button" className="page-action page-action-secondary" disabled={draft.busy || disabled}
      onClick={() => setAskToKeep(true)}>{t('drafts.keep')}</button>)}
  </div>;
}
