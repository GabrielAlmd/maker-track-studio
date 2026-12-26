import { readAttempt } from '../drafts/storage';
import PurchaseHistorySuggestion from './PurchaseHistorySuggestion';
import DraftControls from '../drafts/DraftControls';
import { useFormDraft } from '../drafts/useWorkflowDraft';
import FormSelect from './ui/FormSelect';
import { FieldError, FormError } from './ui/FormFeedback';
import PurchaseDetailsFields, { PurchaseAmountField, PurchaseDetailField, PurchasePriceField } from './PurchaseDetailsFields';
import { purchaseAmountSchema, purchaseDetailsSchema, purchasePriceSchema, purchaseURLSchema } from '../utils/purchaseDetails';
import { useState } from 'react';
import { useApi } from '../hooks/useApi';
import { getFilamentTypes } from '../services/filamentTypeService';
import FilamentTypesManager from './FilamentTypesManager';
import FilamentTypeSelect from './FilamentTypeSelect';
import FilamentTypeCatalog from './FilamentTypeCatalog';
import { useFieldArray, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import toast from 'react-hot-toast';
import { Loader2, Plus } from 'lucide-react';
import Modal from './ui/Modal';
import { InlineError } from './ui/PageState';
import { createFilamentPurchaseBatch } from '../services/filamentPurchaseService';
import { VALUE_FALLBACKS, formatCurrency, toFiniteNumber } from '../utils/formatters';
import { useTranslation } from 'react-i18next';
import FilamentSelect from './FilamentSelect';
import BrandSelect from './BrandSelect';
import { getFilamentBrands } from '../services/filamentService';

const newField = (label, t) => yup.string().when('is_new', {
  is: true,
  then: (schema) => schema.trim().required(t('validation.fieldRequired', { field: label })).max(200),
  otherwise: (schema) => schema.strip(),
});
const minPurchaseKg = 0.0000005;
const maxPurchaseKg = Number.MAX_SAFE_INTEGER / 1_000_000;
const batchSchema = (t, filaments) => yup.object({
  purchase_date: yup.string().required(t('validation.purchaseDateRequired')),
  items: yup.array().of(yup.object({
    ...purchaseDetailsSchema(t),
    product_url: purchaseURLSchema(t).when('is_new', { is: false, then: (field) => field.strip() }),
    filament_id: yup.string().when('is_new', {
      is: true,
      then: (field) => field.strip(),
      otherwise: (field) => field.required(t('validation.filamentRequired')).test(
        'available-filament', t('purchaseHistory.unavailable'), id => !!filaments?.some(f => f.id === id && !f.archived),
      ),
    }),
    is_new: yup.boolean().required(),
    brand: newField(t('filaments.brand'), t),
    type: newField(t('filaments.type'), t),
    color: newField(t('filaments.color'), t),
    price: purchasePriceSchema(t).max(Number.MAX_SAFE_INTEGER).test(
      'review-reused-price', t('purchaseHistory.reviewPrice'), (_, context) => context.parent.history_price_status !== 'review',
    ),
    history_details_status: yup.string().oneOf(['', 'confirmed', 'review']).test(
      'review-reused-details', t('purchaseHistory.reviewDetails'), status => status !== 'review',
    ),
    history_price_status: yup.string().oneOf(['', 'confirmed', 'review']),
    amount: purchaseAmountSchema(t).min(minPurchaseKg, t('purchaseHistory.amountRange')).test(
      'inventory-quantity-range', t('purchaseHistory.amountRange'), value => value * 1_000_000 <= Number.MAX_SAFE_INTEGER,
    ),
  })).min(1).max(100),
});
const emptyLine = (filamentId = '') => ({ filament_id: filamentId, is_new: false, price: '', amount: '', brand: '', type: '', color: '' });
const batchDefaults = (filamentId) => ({ purchase_date: '', items: [emptyLine(filamentId)] });
function canStorePurchase({ items }, attempt) {
  const submitted = readAttempt(attempt)?.args[0]?.items ?? [];
  return [...items, ...submitted].every(item => [item.product_url, item.purchase_url, item.new_filament?.product_url].every(value => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return !url.username && !url.password && !url.search && !url.hash;
    } catch { return false; }
  }));
}
const inputClass = 'w-full border ui-border-default rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ui-focus-ring';

export default function PurchaseBatchModal({ filaments, filamentsLoading, filamentsError, onRetryFilaments, initialFilamentId, onClose, onSaved }) {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [managingTypes, setManagingTypes] = useState(false);
  const { data: types, loading: typesLoading, error: typesError, refetch: refetchTypes } = useApi(getFilamentTypes);
  const { data: brands } = useApi(getFilamentBrands);
  const form = useForm({
    resolver: yupResolver(batchSchema(t, filaments)),
    defaultValues: batchDefaults(initialFilamentId),
  });
  const { register, control, watch, setValue, handleSubmit, formState: { errors, isSubmitting } } = form;
  const draft = useFormDraft(form, { editor: 'purchase-batch', base: batchDefaults(), busy: isSubmitting || retrying, mayStore: canStorePurchase });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const items = watch('items');
  const purchaseDate = watch('purchase_date');
  const applyLine = (index, values) => {
    for (const [name, value] of Object.entries(values)) setValue(`items.${index}.${name}`, value, { shouldDirty: true });
  };
  const reviewPrice = (index) => {
    if (form.getValues(`items.${index}.history_price_status`) === 'confirmed') {
      applyLine(index, { history_price_status: 'review' });
    }
  };
  const reviewSupplier = (index) => {
    reviewPrice(index);
    if (form.getValues(`items.${index}.history_details_status`) === 'confirmed') {
      applyLine(index, { history_details_status: 'review' });
    }
  };
  const registerPurchaseContext = (index, name) => register(name, {
    onChange: () => name.endsWith('.supplier') ? reviewSupplier(index) : reviewPrice(index),
  });
  const prices = items.map((item) => toFiniteNumber(item.price));
  const total = prices.every((price) => price !== null) ? prices.reduce((sum, price) => sum + price, 0) : null;
  const close = () => { if (draft.confirmLeave()) onClose(); };
  async function writeBatch(payload, operationId) {
    await createFilamentPurchaseBatch({ ...payload, operation_id: operationId },
      ...(draft.requestOptions ? [draft.requestOptions] : []));
    draft.saved();
    toast.success(t('purchases.saved'), { className: 'purchase-success-notice' });
    onSaved();
  }

  const previous = readAttempt(draft.previousAttempt);
  async function retryCommit() {
    setRetrying(true);
    setSaveError(false);
    try { await writeBatch(previous.args[0], previous.id); }
    catch (failure) { draft.endFailedWrite(failure); setSaveError('drafts.purchaseError'); }
    finally { setRetrying(false); }
  }

  const submit = async (data) => {
    try {
      setSaveError(false);
      const payload = {
        purchase_date: new Date(data.purchase_date).toISOString(),
        items: data.items.map(({ filament_id, is_new, brand, type, color, product_url, price, amount, supplier, supplier_reference, purchase_url }) => ({
          ...(is_new ? { new_filament: { brand, type, color, product_url } } : { filament_id }),
          price, amount, supplier, supplier_reference, purchase_url,
        })),
      };
      await writeBatch(payload, draft.operationID(JSON.stringify([payload])));
    } catch (failure) {
      draft.endFailedWrite(failure);
      if (failure.response?.data?.code === 'PURCHASE_FILAMENT_ARCHIVED') {
        setSaveError('purchaseHistory.unavailable');
        onRetryFilaments?.();
      } else setSaveError('drafts.purchaseError');
    }
  };

  if (managingTypes) return <FilamentTypesManager types={types || []} onClose={() => setManagingTypes(false)} onSaved={() => { setManagingTypes(false); refetchTypes(); }} />;

  return (
    <Modal title={t('purchases.new')} onClose={close} size="wide">
      <DraftControls draft={draft} onRetryCommit={previous?.args[0] && !draft.waiting ? retryCommit : undefined} />
      {saveError && <FormError>{t(saveError)}</FormError>}
      <form onSubmit={handleSubmit(submit)} className="space-y-4">
        {filamentsLoading && <p role="status">{t('filaments.loading')}</p>}
        {filamentsError && <InlineError title={t('filaments.loadError')} message={filamentsError} onRetry={onRetryFilaments} />}
        <fieldset disabled={isSubmitting || retrying || draft.pending || draft.waiting} className="space-y-4">
          {!items.some((item) => item.is_new) && <p className="text-sm ui-text-secondary">{t('purchaseBatch.help')}</p>}
          <label className="block text-sm font-medium ui-text-secondary">
            <span className="mb-1 block">{t('purchases.purchaseDate')}</span>
            <input type="date" {...register('purchase_date')} className={inputClass} />
          </label>
          {errors.purchase_date && <p className="ui-text-danger text-xs">{errors.purchase_date.message}</p>}
          {fields.map((field, index) => {
            const line = items[index];
            const filament = filaments?.find(item => item.id === line?.filament_id && !item.archived);
            return (
              <fieldset key={field.id} className="min-w-0 border ui-border-subtle rounded-md p-3 space-y-3">
                <legend className="text-sm font-medium px-1">{t('purchaseBatch.filamentNumber', { number: index + 1 })}</legend>
                {items[index]?.is_new ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setValue(`items.${index}.is_new`, false, { shouldDirty: true })}
                      className="text-xs ui-text-primary-action hover:underline"
                    >
                      {t('purchaseBatch.selectExisting')}
                    </button>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`purchase-brand-${field.id}`} className="mb-1 block text-sm font-medium ui-text-secondary">{t('filaments.brand')}</label>
                        <FormSelect component={BrandSelect} required id={`purchase-brand-${field.id}`}
                          control={control} name={`items.${index}.brand`} brands={brands || []} />
                      </div>
                      <label className="block text-sm font-medium ui-text-secondary">
                        <span className="mb-1 block">{t('filaments.color')}</span>
                        <input {...register(`items.${index}.color`)} maxLength={200} className={inputClass} />
                      </label>
                    </div>
                    <div className="block text-sm font-medium ui-text-secondary">
                      <FilamentTypeSelect label={t('filaments.type')} control={control} name={`items.${index}.type`} types={types}
                        disabled={typesLoading || !!typesError} />
                    </div>
                    <FilamentTypeCatalog loading={typesLoading} error={typesError} onRetry={refetchTypes} onManage={() => setManagingTypes(true)} />
                    <PurchaseDetailField name={`items.${index}.product_url`} label="productURL" register={register}
                      error={errors.items?.[index]?.product_url} url />
                    <p className="text-xs ui-text-muted">{t('purchaseBatch.averageHelp')}</p>
                  </>
                ) : (
                  <div>
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <label htmlFor={`purchase-filament-${field.id}`} className="block text-sm font-medium ui-text-secondary">{t('purchases.filament')}</label>
                      <button
                        type="button"
                        onClick={() => {
                          reviewSupplier(index);
                          setValue(`items.${index}.filament_id`, '', { shouldDirty: true });
                          setValue(`items.${index}.is_new`, true, { shouldDirty: true });
                        }}
                        className="flex items-center gap-1 text-xs ui-text-primary-action hover:underline"
                      >
                        <Plus className="h-3 w-3" /> {t('purchaseBatch.createFilament')}
                      </button>
                    </div>
                    <FormSelect component={FilamentSelect} id={`purchase-filament-${field.id}`} control={control}
                      name={`items.${index}.filament_id`} required filaments={filaments} onSelect={() => reviewSupplier(index)}
                      aria-describedby={errors.items?.[index]?.filament_id ? `purchase-filament-${field.id}-error` : undefined} />
                    <FieldError id={`purchase-filament-${field.id}-error`}>{errors.items?.[index]?.filament_id?.message}</FieldError>
                  </div>
                )}
                {!line?.is_new && filament && <PurchaseHistorySuggestion key={filament.id} filament={filament} line={line}
                  purchaseDate={purchaseDate} applyLine={values => {
                    if (!Object.hasOwn(values, 'price')) reviewPrice(index);
                    applyLine(index, values);
                    form.setFocus(`items.${index}.price`);
                  }}
                  applyDate={date => {
                    setValue('purchase_date', date, { shouldDirty: true });
                    form.setFocus('purchase_date');
                  }} />}
                {line?.history_details_status === 'review' && <div className="space-y-2 text-sm">
                  <p role={errors.items?.[index]?.history_details_status ? 'alert' : 'status'}>{t('purchaseHistory.reviewDetails')}</p>
                  <button type="button" className="page-action page-action-secondary"
                    onClick={() => { applyLine(index, { history_details_status: 'confirmed' }); form.clearErrors(`items.${index}.history_details_status`); form.setFocus(`items.${index}.supplier`); }}>
                    {t('purchaseHistory.confirmCurrentDetails')}
                  </button>
                </div>}
                {line?.history_price_status === 'review' && <div className="space-y-2 text-sm">
                  <p role="status">{t('purchaseHistory.reviewPrice')}</p>
                  <button type="button" className="page-action page-action-secondary"
                    onClick={() => { applyLine(index, { history_price_status: 'confirmed' }); form.clearErrors(`items.${index}.price`); form.setFocus(`items.${index}.price`); }}>
                    {t('purchaseHistory.confirmCurrentPrice')}
                  </button>
                </div>}
                <div className="grid grid-cols-2 gap-3">
                  <PurchasePriceField min="0" step="any" error={errors.items?.[index]?.price} {...register(`items.${index}.price`, { onChange: () => applyLine(index, { history_price_status: '' }) })} />
                  <PurchaseAmountField min={minPurchaseKg} max={maxPurchaseKg} step="any" error={errors.items?.[index]?.amount} {...registerPurchaseContext(index, `items.${index}.amount`)} />
                </div>
                <PurchaseDetailsFields register={name => registerPurchaseContext(index, name)} errors={errors.items?.[index]} prefix={`items.${index}.`} />
                {Object.entries(errors.items?.[index] || {}).filter(([name]) => ['brand', 'color', 'type'].includes(name)).map(([name, error]) => <FieldError key={name}>{error.message}</FieldError>)}
                {fields.length > 1 && <button type="button" onClick={() => remove(index)} className="text-sm ui-text-danger">{t('purchaseBatch.removeFilament', { number: index + 1 })}</button>}
              </fieldset>
            );
          })}
          <button type="button" disabled={fields.length >= 100} onClick={() => append(emptyLine())} className="text-sm ui-text-primary-action disabled:opacity-50">{t('purchaseBatch.addAnother')}</button>
          <p className="font-medium text-sm">{t('purchaseBatch.total')}: {formatCurrency(total, { fallback: VALUE_FALLBACKS.notCalculated })}</p>
        </fieldset>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" disabled={isSubmitting} onClick={close} className="px-4 py-2 text-sm border rounded-md">{t('common.cancel')}</button>
          <button type="submit" disabled={isSubmitting || retrying || draft.pending || draft.waiting || (items.some((item) => item.is_new) && (typesLoading || !!typesError))} className="px-4 py-2 text-sm ui-text-inverse ui-bg-primary rounded-md disabled:opacity-50 flex items-center gap-2">
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}{t('purchases.record')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
