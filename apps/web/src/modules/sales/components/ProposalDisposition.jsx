import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import Modal from '../../../components/ui/Modal';
import { formatDate } from '../../../utils/formatters';
import { Field } from './BusinessFields';
import ProposalConfirmation from './ProposalConfirmation';
import useBusinessCommand from './useBusinessCommand';

const schema = yup.object({
  reason: yup.string().trim().required().test('reason-length', value => [...value].length <= 500 && !value.includes('\0')),
});

function DeclineDialog({ proposal, onClose, onDeclined, onReload, reloading, reloadError }) {
  const { t } = useTranslation();
  const command = useBusinessCommand();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: yupResolver(schema), defaultValues: { reason: '' },
  });
  const busy = command.busy || reloading;

  return <Modal title={t('business.declineProposal')} onClose={() => { if (!busy) onClose(); }}>
    <form noValidate onSubmit={handleSubmit(async ({ reason }) => {
      if (reloadError) return;
      const event = await command.run(`proposals/${encodeURIComponent(proposal.id)}/decline`, {
        expected_revision: proposal.revision, reason,
      });
      if (event) onDeclined(event);
    })}>
      <fieldset disabled={busy} className="space-y-4">
        <p>{t('business.declinePrompt', { revision: proposal.revision })}</p>
        <Field label="declineReason" multiline required {...register('reason')} error={errors.reason} />
        {(reloadError || command.error) && <p className="page-form-error" role="alert">
          {reloadError ? t('business.loadError') : command.error}
        </p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="page-action" disabled={reloadError}>{t('business.recordDecline')}</button>
          <button type="button" className="page-action page-action-secondary" onClick={onClose}>{t('common.cancel')}</button>
          {(reloadError || command.conflict) && <button type="button" className="page-action page-action-secondary" onClick={onReload}>{t('business.reloadProposal')}</button>}
        </div>
      </fieldset>
    </form>
  </Modal>;
}

export default function ProposalDisposition({ proposal, onReload, reloading, reloadError }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState(false);
  const [saved, setSaved] = useState(null);
  const resultRef = useRef(null);
  const status = saved ? 'declined' : proposal.status;
  const previousStatus = useRef(status);
  const decline = saved ?? proposal.decline;

  useEffect(() => {
    if (previousStatus.current === 'issued' && status !== 'issued') resultRef.current?.focus();
    previousStatus.current = status;
  }, [status]);

  if (status !== 'issued') return <section className="page-panel space-y-3 p-5 sm:p-6">
    <h2 className="text-lg font-semibold" tabIndex={-1} ref={resultRef}>{t(`business.proposalStatus_${status}`)}</h2>
    {decline && <dl className="space-y-2">
      <div>
        <dt>{t('business.declinedAt')}</dt>
        <dd><time dateTime={decline.declined_at}>{formatDate(decline.declined_at, { includeTime: true })}</time></dd>
      </div>
      <div>
        <dt>{t('business.declineReason')}</dt>
        <dd className="whitespace-pre-wrap break-words">{decline.reason}</dd>
      </div>
    </dl>}
  </section>;

  return <>
    <ProposalConfirmation document={proposal} onReload={onReload} reloading={reloading} reloadError={reloadError && !dialog} declineAction={
      <button type="button" className="page-action page-action-secondary ui-text-danger" disabled={reloadError} onClick={() => setDialog(true)}>
        {t('business.declineProposal')}
      </button>
    } />
    {dialog && <DeclineDialog proposal={proposal} onClose={() => setDialog(false)} onReload={onReload} reloading={reloading} reloadError={reloadError}
      onDeclined={(event) => {
        setDialog(false);
        setSaved(event);
      }} />}
  </>;
}
