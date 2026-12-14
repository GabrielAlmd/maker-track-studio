import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from './ui/FormFeedback';
import { formatNumber } from '../utils/formatters';

const inputClass = 'w-full border ui-border-default rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ui-focus-ring';
const fields = [
  ['supplier', 'supplier'],
  ['supplier_reference', 'reference'],
  ['purchase_url', 'purchaseURL'],
];

function PurchaseField({ label, error, ...input }) {
  const id = useId();
  return <div>
    <label htmlFor={id} className="block text-sm font-medium ui-text-secondary mb-1">{label}</label>
    <input id={id} {...input} className={inputClass}
      aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} />
    <FieldError id={`${id}-error`}>{error?.message}</FieldError>
  </div>;
}

export function PurchaseDetailField({ name, label, register, error, url = false }) {
  const { t } = useTranslation();
  return <PurchaseField label={t(`purchaseDetails.${label}`)} error={error}
    {...register(name)} inputMode={url ? 'url' : undefined} />;
}

export function PurchasePriceField({ label = 'purchases.price', example = 24.99, error, ...input }) {
  const { t } = useTranslation();
  return <PurchaseField label={t(label)} error={error} type="number" min="0.01" max={Number.MAX_SAFE_INTEGER}
    step="0.01" placeholder={t('purchases.numberExample', { number: formatNumber(example, { maximumFractionDigits: 2 }) })} {...input} />;
}

export function PurchaseAmountField({ error, ...input }) {
  const { t } = useTranslation();
  return <PurchaseField label={t('purchases.amount')} error={error} type="number" min="0.001"
    max={Number.MAX_SAFE_INTEGER} step="0.001" placeholder={t('purchases.numberExample', { number: 1 })} {...input} />;
}
export default function PurchaseDetailsFields({ register, errors, prefix = '' }) {
  const { t } = useTranslation();
  return <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
    <legend className="mb-2 text-sm font-semibold ui-text-primary">{t('purchaseDetails.optionalDetails')}</legend>
    {fields.map(([name, label]) => <div key={name} className={name === 'purchase_url' ? 'sm:col-span-2' : undefined}>
      <PurchaseDetailField name={prefix + name} label={label} register={register} error={errors?.[name]} url={name === 'purchase_url'} />
    </div>)}
  </fieldset>;
}
