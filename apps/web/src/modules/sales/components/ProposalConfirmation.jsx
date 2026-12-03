import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { textField } from '../utils/businessValidation';
import { Field } from './BusinessFields';
import useBusinessCommand from './useBusinessCommand';

const schema = yup.object({ purchase_order: textField(160) });

export default function ProposalConfirmation({ document, onReload, reloading, reloadError, declineAction }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const command = useBusinessCommand();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: yupResolver(schema), defaultValues: { purchase_order: '' } });
  return <form className="page-panel p-5 sm:p-6" noValidate onSubmit={handleSubmit(async (values) => {
    if (reloadError) return;
    const order = await command.run('orders', {
      ...values, expected_revision: 0, proposal_id: document.id, proposal_revision: document.revision,
    });
    if (order) navigate(`/business/orders/${order.id}`);
  })}>
    <fieldset disabled={command.busy || reloading} className="space-y-3">
      <legend className="mb-3 text-lg font-semibold">{t('business.proposalDecision')}</legend>
      <Field label="po" maxLength={160} {...register('purchase_order')} error={errors.purchase_order} />
      {(reloadError || command.error) && <p className="page-form-error" role="alert">
        {reloadError ? t('business.loadError') : command.error}
      </p>}
      <div className="flex flex-wrap gap-2">
        <button className="page-action" type="submit" disabled={reloadError}>{t('business.confirm')}</button>
        {declineAction}
        {(reloadError || command.conflict) && onReload && <button type="button" className="page-action page-action-secondary" onClick={onReload}>{t('business.reloadProposal')}</button>}
      </div>
    </fieldset>
  </form>;
}
