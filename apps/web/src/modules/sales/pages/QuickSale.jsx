import { readAttempt } from '../../../drafts/storage';
import DraftControls from '../../../drafts/DraftControls';
import useWorkflowDraft from '../../../drafts/useWorkflowDraft';
import useQuickSaleEstimateForm from '../components/useQuickSaleEstimateForm';
import { useCallback, useEffect, useState } from 'react';
import { yupResolver } from '@hookform/resolvers/yup';
import { useForm, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import * as yup from 'yup';
import PageHeader from '../../../components/ui/PageHeader';
import { InlineError, LoadingState } from '../../../components/ui/PageState';
import { useApi } from '../../../hooks/useApi';
import { getModels } from '../../../services/modelService';
import { formatCurrencyFromCents, formatDate } from '../../../utils/formatters';
import { EntityField, Field } from '../components/BusinessFields';
import QuickSaleEstimate from '../components/QuickSaleEstimate';
import { decimalFromHundredths, parseHundredths } from '../utils/moneyInput';
import useBusinessCommand from '../components/useBusinessCommand';
import { allCustomers, listQuickSaleStock } from '../services/businessService';
import { numberField, textField } from '../utils/businessValidation';

const maxQuantity = 1_000_000_000;
const maxCents = Number.MAX_SAFE_INTEGER;
const schema = yup.object({
  reference: textField(160, true),
  model_id: yup.string().uuid().required(),
  customer_id: yup.string().transform((value) => value || undefined).uuid(),
  quantity: numberField(1, maxQuantity),
  unit_price: numberField(1, maxCents).transform((_, text) => parseHundredths(text)).test('total', (value, { parent }) =>
    Number.isSafeInteger(value * parent.quantity)),
  mode: yup.string().oneOf(['made_to_order', 'stock']).required(),
  stock_run_item_id: yup.string().transform((value) => value || undefined).uuid().when('mode', {
    is: 'stock', then: (field) => field.required(),
  }),
});

function StockChoice({ model, quantity, lot, control, error, onRefresh, onSelect, onChecked }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const key = JSON.stringify([model, quantity, lot, page]);
  const load = useCallback(async () => {
    const result = await listQuickSaleStock(model, quantity, page);
    let selected = result.items.find(candidate => candidate.print_run_item_id === lot);
    if (lot && !selected && (page > 1 || result.has_more)) {
      const match = await listQuickSaleStock(model, quantity, 1, lot);
      selected = match.items[0];
    }
    return { ...result, key, selected };
  }, [model, quantity, page, lot, key]);
  const { data, loading, error: stockError, refetch } = useApi(load);
  const current = data?.key === key && !loading && !stockError ? data : null;
  useEffect(() => {
    if (lot && current) onChecked(lot, quantity, Boolean(current.selected));
  }, [lot, current, quantity, onChecked]);

  const lots = current?.items ?? [];
  const choices = current?.selected && !lots.some(candidate => candidate.print_run_item_id === lot)
    ? [current.selected, ...lots] : lots;
  return <div className="space-y-2">
    {stockError ? <InlineError title={t('business.loadError')} onRetry={refetch} /> : !current ? <LoadingState /> :
      choices.length > 0 ? <EntityField required control={control} label="quickLot" error={error} options={[
        ['', t('business.quickSelectLot')],
        ...choices.map((lot) => [lot.print_run_item_id, t('business.quickLotLabel', {
          date: formatDate(lot.print_date), count: lot.units_available, lot: lot.print_run_item_id.slice(0, 8),
        })]),
      ]} name="stock_run_item_id" onSelect={onSelect} /> : <p className="text-sm ui-text-secondary">{t('business.quickNoStock')}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="page-action page-action-secondary" disabled={loading}
        onClick={() => { onRefresh(); refetch(); }}>{t('business.quickRefreshStock')}</button>
      {(page > 1 || data?.has_more) && <>
        <button type="button" className="page-action page-action-secondary" disabled={loading || page <= 1}
          onClick={() => setPage(page - 1)}>{t('business.previous')}</button>
        <button type="button" className="page-action page-action-secondary" disabled={loading || Boolean(stockError) || !data?.has_more}
          onClick={() => setPage(page + 1)}>{t('business.next')}</button>
      </>}
    </div>
  </div>;
}

async function loadCustomers() {
  const customers = await allCustomers();
  return customers.filter(customer => !customer.is_archived);
}

async function searchModels({ query, cursor, signal }) {
  const page = cursor ?? 1;
  const result = await getModels({ search: query, page, page_size: 25 }, signal);
  return {
    items: result.items.map(model => [model.id, model.name]),
    nextCursor: page * result.page_size < result.total ? page + 1 : null,
  };
}

export default function QuickSale() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: customers, loading, error, refetch } = useApi(loadCustomers);
  const command = useBusinessCommand();
  const form = useForm({
    resolver: yupResolver(schema),
    defaultValues: { reference: '', model_id: '', customer_id: '', quantity: 1, unit_price: '', mode: 'made_to_order', stock_run_item_id: '' },
  });
  const { control, register, watch, setValue, handleSubmit, formState: { errors } } = form;
  const [model, quantity, price, mode, lot] = watch(['model_id', 'quantity', 'unit_price', 'mode', 'stock_run_item_id']);
  const [settingsModel, setSettingsModel] = useState('');
  const [mappings, setMappings] = useState({});
  const fromStock = mode === 'stock';
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [estimate, setEstimate] = useState(null);
  const [estimateRequested, setEstimateRequested] = useState(false);
  const [stockCheck, setStockCheck] = useState(null);
  const [stockUnavailable, setStockUnavailable] = useState(false);
  const [appliedEstimate, setAppliedEstimate] = useState(null);
  const estimateForm = useQuickSaleEstimateForm(fromStock);
  const { defaultValues: saleDefaults } = useFormState({ control });
  const { defaultValues: estimateDefaults } = useFormState({ control: estimateForm.control });
  const draft = useWorkflowDraft({
    editor: 'quick-sale', busy: command.busy,
    base: { sale: saleDefaults, estimate: estimateDefaults, estimateOpen: false, mappings: {}, settingsModel: '', appliedEstimate: false },
    values: { sale: watch(), estimate: estimateForm.watch(), estimateOpen, mappings, settingsModel, appliedEstimate: appliedEstimate !== null },
    restore: saved => {
      form.reset(saved.sale, { keepDefaultValues: true });
      estimateForm.reset(saved.estimate, { keepDefaultValues: true });
      setEstimateOpen(saved.estimateOpen);
      setMappings(saved.mappings);
      setSettingsModel(saved.settingsModel);
      setEstimate(null);
      setAppliedEstimate(saved.appliedEstimate ? {} : null);
      setStockCheck(null);
    },
  });
  const context = {
    model_id: model, quantity: Number(quantity),
    stock_run_item_id: fromStock ? lot || undefined : undefined,
  };
  const estimateKey = JSON.stringify(context);
  const stockReady = !fromStock || Boolean(lot && stockCheck?.lot === lot && stockCheck.quantity === context.quantity);
  const ready = Boolean(model) && Number.isInteger(context.quantity) && context.quantity >= 1 && context.quantity <= maxQuantity && stockReady;
  const quote = estimateOpen && estimate?.key === estimateKey ? estimate.quote : null;
  const appliedPriceStale = appliedEstimate !== null &&
    (appliedEstimate.context !== estimateKey || appliedEstimate.token !== quote?.pricing.token);
  const total = context.quantity * parseHundredths(price);
  const clearLot = () => {
    setValue('stock_run_item_id', '', { shouldValidate: false });
    setStockCheck(null);
    setStockUnavailable(false);
    setEstimate(null);
  };

  const checkStock = useCallback((lot, quantity, available) => {
    if (available) setStockCheck({ lot, quantity });
    else {
      setValue('stock_run_item_id', '', { shouldValidate: false });
      setStockCheck(null);
      setStockUnavailable(true);
      setEstimate(null);
    }
  }, [setValue]);

  function recheckStock() {
    setStockCheck(null);
    setEstimate(null);
  }

  const previous = readAttempt(draft.previousAttempt);
  const retryable = !draft.waiting && previous?.args[0] === 'quick-sales' && previous.args[1];
  async function finish(order) {
    if (!order) return;
    draft.saved();
    navigate(`/business/orders/${order.id}`, { replace: true });
  }
  async function retryCommit() {
    await finish(await command.run('quick-sales', previous.args[1], undefined, {
      ...draft, operationID: () => previous.id,
    }));
  }

  async function submit({ mode, customer_id, stock_run_item_id, unit_price, ...values }) {
    if (!stockReady || appliedPriceStale || (estimateOpen && !quote)) return;
    const order = await command.run('quick-sales', {
      ...values, customer_id: customer_id || undefined, unit_price_cents: unit_price,
      stock_run_item_id: mode === 'stock' ? stock_run_item_id : undefined,
      cost: quote?.cost, estimate_token: quote?.pricing.token,
    }, undefined, draft);
    await finish(order);
  }

  return <>
    <PageHeader title={t('business.quickSale')} description={t('business.quickSaleHelp')}>
      <Link to="/business/orders" className="page-action page-action-secondary">{t('sales.backToOrders')}</Link>
    </PageHeader>
    {loading ? <LoadingState /> : error ? <InlineError title={t('business.loadError')} onRetry={refetch} /> :
      <form className="page-panel max-w-3xl p-5 sm:p-6" noValidate onSubmit={handleSubmit(submit)}>
        <DraftControls draft={draft} onRetryCommit={retryable ? retryCommit : undefined} />
        <fieldset disabled={command.busy || draft.pending || draft.waiting} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="quickReference" error={errors.reference} maxLength={160} {...register('reference')} />
            <EntityField control={control} label="quickCustomer" error={errors.customer_id} options={[
              ['', t('business.walkIn')], ...customers.map((customer) => [customer.id, customer.name]),
            ]} name="customer_id" />
            <EntityField required control={control} label="quickModel" error={errors.model_id} loadOptions={searchModels}
              options={[['', t('business.quickSelectModel')]]} name="model_id" onSelect={clearLot} />
            <Field label="quantity" error={errors.quantity} type="number" min={1} max={maxQuantity} step={1}
              {...register('quantity', { onChange: recheckStock })} />
            <Field label="quickPrice" error={errors.unit_price} inputMode="decimal"
              {...register('unit_price', { onChange: () => setAppliedEstimate(null) })} />
            <Field label="quickFulfilment" options={[
              ['made_to_order', t('business.quickMadeToOrder')], ['stock', t('business.quickInStock')],
            ]} {...register('mode', { onChange: clearLot })} />
          </div>
          {fromStock && model && Number.isInteger(Number(quantity)) && quantity >= 1 && quantity <= maxQuantity &&
            <StockChoice key={model} model={model} quantity={context.quantity} lot={lot} control={control}
              error={errors.stock_run_item_id} onRefresh={recheckStock} onChecked={checkStock} onSelect={id => {
                setStockCheck(id ? { lot: id, quantity: context.quantity } : null);
                setStockUnavailable(false);
                setEstimate(null);
              }} />}
          {fromStock && stockUnavailable && <p role="status" className="text-sm ui-text-secondary">{t('business.quickStockChanged')}</p>}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={estimateOpen} onChange={event => {
              setEstimateOpen(event.target.checked);
              setEstimate(null);
            }} />
            {t('business.quickEstimate')}
          </label>
          {estimateOpen && !quote && estimateRequested && !appliedPriceStale &&
            <p role="status" className="text-sm ui-text-secondary">{t('business.quickQuoteRefresh')}</p>}
          <div hidden={!estimateOpen}>
            <QuickSaleEstimate form={estimateForm} {...{ settingsModel, setSettingsModel, mappings, setMappings }} context={context} ready={ready && estimateOpen} fromStock={fromStock} quote={quote}
              onQuote={next => {
                if (next) setEstimateRequested(true);
                setEstimate(next ? { key: estimateKey, quote: next } : null);
              }}
              onApply={cents => {
                setValue('unit_price', decimalFromHundredths(cents), { shouldValidate: true });
                setAppliedEstimate({ context: estimateKey, token: quote.pricing.token });
              }}
              finalTotal={Number.isSafeInteger(total) && total > 0 ? total : 0} />
          </div>
          {appliedPriceStale && <div className="space-y-2">
            <p role="status" className="text-sm ui-text-secondary">{t('business.quickAppliedPriceStale')}</p>
            <button type="button" className="page-action page-action-secondary" onClick={() => setAppliedEstimate(null)}>
              {t('business.quickKeepPrice')}
            </button>
          </div>}
          {command.error && <p role="alert" className="page-form-error">{command.error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold" aria-live="polite">
              {Number.isSafeInteger(total) && total > 0 && t('business.quickTotal', { amount: formatCurrencyFromCents(total) })}
            </p>
            <button type="submit" className="page-action" disabled={command.busy || !stockReady || (estimateOpen && !quote) || appliedPriceStale}>
              {t(fromStock ? 'business.quickConfirmStock' : 'business.quickConfirm')}
            </button>
          </div>
        </fieldset>
      </form>}
  </>;
}
