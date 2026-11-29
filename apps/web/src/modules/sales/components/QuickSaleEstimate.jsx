import { useCallback, useEffect, useRef, useState } from 'react';
import { yupResolver } from '@hookform/resolvers/yup';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import * as yup from 'yup';
import { useApi } from '../../../hooks/useApi';
import { FormError } from '../../../components/ui/FormFeedback';
import { getFilaments } from '../../../services/filamentService';
import { getMaterials } from '../../../services/inventoryService';
import { getModel } from '../../../services/modelService';
import { getPrinters } from '../../../services/printerService';
import { formatCurrencyFromCents, formatPercentage } from '../../../utils/formatters';
import { saveRecord } from '../services/businessService';
import { percentFromCents } from '../utils/salesPricing';
import { parseHundredths } from '../utils/moneyInput';
import { numberField } from '../utils/businessValidation';
import { Field } from './BusinessFields';
import { quickSaleFilamentChoices, quickSaleFilamentInputs } from '../utils/quickSaleFilaments';
import QuickSaleFilaments from './QuickSaleFilaments';
import PrinterEstimateBasis from './PrinterEstimateBasis';
import { printerEstimateFields, printerEstimatePayload } from '../utils/printerEstimateBasis';

const maxMinutes = 1_000_000;

function validPrintMinutes(minutes) {
  return Number.isInteger(minutes) && minutes > 0 && minutes <= maxMinutes ? minutes : undefined;
}

const schema = yup.object({
  source: yup.string().oneOf(['manual', 'model']).required(),
  target: yup.string().oneOf(['', 'margin', 'markup']).defined(),
  rate: yup.number().when('target', {
    is: target => Boolean(target),
    then: field => field.transform((_, text) => parseHundredths(text)).integer().min(0).required()
      .test('rate-limit', (value, { parent }) => parent.target !== 'margin' || value < 10000),
    otherwise: field => field.strip(),
  }),
  manual: yup.number().when('source', {
    is: 'manual', then: () => numberField(1, Number.MAX_SAFE_INTEGER).transform((_, text) => parseHundredths(text)),
    otherwise: field => field.strip(),
  }),
  minutes: yup.number().when('source', {
    is: 'model', then: field => field.transform((value, original) => original === '' ? undefined : value)
      .integer().min(1).max(maxMinutes),
    otherwise: field => field.strip(),
  }),
  labor: yup.number().when('source', {
    is: 'model', then: () => numberField(0, 1_000_000, false), otherwise: field => field.strip(),
  }),
  printerSettings: yup.object().when('source', {
    is: 'model', then: field => field.shape(printerEstimateFields), otherwise: field => field.strip(),
  }),
});

function ModelAssumptions({ model, quantity, control, register, errors, timeOverride, basis, onMapping, invalidate }) {
  const { t } = useTranslation();
  const load = useCallback(async () => {
    const [product, filaments, materials, printers] = await Promise.all([
      getModel(model), getFilaments(), getMaterials(), getPrinters(),
    ]);
    const stock = new Map(materials.map(row => [row.id, row]));
    return { product, filaments, stock, printers };
  }, [model]);
  const { data, loading, error, refetch } = useApi(load);
  const [selections, setSelections] = useState({});
  const choices = data ? quickSaleFilamentChoices(data, quantity, selections) : [];
  const requiredChoices = choices.filter(choice => !choice.suggested);
  const optionalChoices = choices.filter(choice => choice.suggested && choice.options.length > 1);
  const canEstimate = choices.length > 0 && choices.every(choice => choice.value);
  function selectFilament(key, value) {
    setSelections(previous => ({ ...previous, [key]: value }));
    invalidate();
  }

  const minutes = validPrintMinutes(data?.product.print_time);
  const overriddenMinutes = validPrintMinutes(Number(timeOverride));
  const minutesField = <Field label="quickMinutes" error={errors.minutes} type="number"
    min={1} max={maxMinutes} step={1} placeholder={minutes?.toString()} {...register('minutes')} />;

  return <>
    {loading && <p role="status" className="text-sm sm:col-span-2">{t('business.quickLoadingCost')}</p>}
    {error && <button type="button" className="page-action page-action-secondary sm:col-span-2" onClick={() => { invalidate(); refetch(); }}>{t('business.quickRetryCost')}</button>}
    {data && !loading && !error && <>
      {choices.length === 0 && <p className="text-sm ui-text-secondary sm:col-span-2">{t('business.quickMissingBreakdown')}</p>}
      <QuickSaleFilaments choices={requiredChoices} onSelect={selectFilament} />
      <p className="text-sm ui-text-secondary sm:col-span-2">
        {overriddenMinutes ? t('business.quickOverrideMinutes', { minutes: overriddenMinutes })
          : minutes ? t('business.quickSavedMinutes', { minutes }) : t('business.quickMissingMinutes')}
      </p>
      {!minutes && basis !== 'planned_mix' && minutesField}
      <PrinterEstimateBasis prefix="printerSettings." model={model} minutes={overriddenMinutes ?? minutes}
        control={control} register={register} options={[
          ['', t('production.selectPrinter')], ...data.printers.map(printer => [printer.id, printer.name]),
        ]} errors={errors.printerSettings} changed={invalidate} />
      <details className="text-sm sm:col-span-2" open={errors.minutes || errors.labor ? true : undefined}>
        <summary className="cursor-pointer ui-text-secondary">{t('business.quickCostSettings')}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <QuickSaleFilaments choices={optionalChoices} onSelect={selectFilament} />
          {minutes && basis !== 'planned_mix' && minutesField}
          <Field label="quickLabor" error={errors.labor} type="number" min={0} max={1_000_000} step="any" {...register('labor')} />
          <p className="ui-text-secondary sm:col-span-2">{t('business.quickModelAssumptions')}</p>
        </div>
      </details>
      <button type="button" className="page-action page-action-secondary justify-self-start" disabled={!canEstimate} onClick={() => onMapping(data.product, quickSaleFilamentInputs(choices))}>
        {t('business.quickPreview')}
      </button>
    </>}
  </>;
}

export default function QuickSaleEstimate({ context, quote, onQuote, onApply, finalTotal }) {
  const { t } = useTranslation();
  const { model_id: model, stock_run_item_id: lot, quantity } = context;
  const { control, register, watch, setError: setFieldError, handleSubmit, formState: { errors } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { source: lot ? 'manual' : 'model', manual: '', target: 'margin', rate: '', minutes: '', labor: 0, printerSettings: { printer_basis: '', printer_id: '', printer_mix: [] } },
  });
  const [source, target, timeOverride, basis] = watch(['source', 'target', 'minutes', 'printerSettings.printer_basis']);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef(0);

  useEffect(() => () => { attempt.current++; }, []);

  function invalidate() {
    attempt.current++;
    setBusy(false);
    setError(null);
    onQuote(null);
  }

  const field = name => register(name, { onChange: invalidate });
  const preview = (product, materialInputs) => handleSubmit(async values => {
    const cost = { source: values.source };
    if (values.target) cost.target = { mode: values.target, value: values.rate };
    if (values.source === 'manual') cost.manual_unit_cents = values.manual;
    else {
      const minutes = values.minutes ?? validPrintMinutes(product.print_time);
      if (minutes === undefined && values.printerSettings.printer_basis !== 'planned_mix') {
        setFieldError('minutes', { type: 'required' }, { shouldFocus: true });
        return;
      }
      Object.assign(cost, materialInputs, { minutes_per_unit: minutes, labor_hours_per_unit: values.labor, ...printerEstimatePayload(values.printerSettings) });
    }
    const request = ++attempt.current;
    onQuote(null);
    setBusy(true);
    setError(null);
    try {
      const pricing = await saveRecord('quick-sales/estimate', { ...context, cost });
      if (request === attempt.current) onQuote({ cost, pricing });
    } catch (failure) {
      if (request === attempt.current) {
        const code = failure?.response?.data?.error?.code;
        const errorsByCode = {
          cost_unavailable: 'quickMissingCost',
          cost_settings_unavailable: 'quickMissingCostSettings',
          stock_unavailable: 'quickStockChanged',
        };
        setError(errorsByCode[code] ?? 'quickEstimateError');
      }
    } finally {
      if (request === attempt.current) setBusy(false);
    }
  });

  const pricing = quote?.pricing;
  const suggested = pricing?.suggested_unit_price_cents;
  const revenue = finalTotal || (suggested == null ? 0 : suggested * quantity);
  const profit = pricing && revenue ? revenue - pricing.total_cost_cents : null;

  return <fieldset disabled={busy} className="space-y-3 rounded-md border ui-border-default p-4">
    <legend className="sr-only">{t('business.quickEstimate')}</legend>
    {lot && <p className="text-sm ui-text-secondary">{t('business.quickLotCostUnavailable')}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {!lot && <Field label="quickCostSource" options={[
        ['model', t('business.quickModelCost')], ['manual', t('business.quickManualCost')],
      ]} {...field('source')} />}
      {source === 'manual' && <Field label="quickManualUnit" error={errors.manual} inputMode="decimal" {...field('manual')} />}
      <Field label="quickPriceTarget" {...field('target')} options={[
        ['margin', t('business.quickMargin')], ['markup', t('business.quickMarkup')], ['', t('business.quickCostOnly')],
      ]} />
      {target && <Field label="quickTargetRate" error={errors.rate} inputMode="decimal" {...field('rate')} />}
      {source === 'model' ? <ModelAssumptions model={model} quantity={quantity} control={control} register={field} errors={errors}
        timeOverride={timeOverride} basis={basis} invalidate={invalidate} onMapping={(product, choices) => preview(product, choices)()} /> :
        <button type="button" className="page-action page-action-secondary self-end justify-self-start" onClick={() => preview()()}>
          {t('business.quickPreview')}
        </button>}
    </div>
    <FormError>{error && t(`business.${error}`)}</FormError>
    {busy && <p role="status" className="text-sm">{t('business.quickLoadingCost')}</p>}
    {pricing && <div className="space-y-2 text-sm" aria-live="polite">
      {pricing.production && <p>{t(`business.${basis === 'planned_mix' ? 'plannedPrinterMix' : basis === 'global' ? 'quickAppCosts' : 'machineEstimate'}`)}
        {pricing.production.sources?.printer_name && ` · ${pricing.production.sources.printer_name}`}</p>}
      <p>{t(pricing.production?.sources?.calculator_version >= 2 ? 'business.quickRoundedCostSummary' : 'business.quickCostSummary', {
        unit: formatCurrencyFromCents(pricing.unit_cost_cents), total: formatCurrencyFromCents(pricing.total_cost_cents),
      })}</p>
      {suggested != null && <div className="flex flex-wrap items-center gap-2">
        <span>{t('business.quickSuggestion', {
          unit: formatCurrencyFromCents(suggested), total: formatCurrencyFromCents(suggested * quantity),
        })}</span>
        <button type="button" className="page-action page-action-secondary" onClick={() => onApply(suggested)}>
          {t('business.quickApplyPrice')}
        </button>
      </div>}
      {profit != null && <p>{t(finalTotal ? 'business.quickFinalProfit' : 'business.quickSuggestedProfit', {
        profit: formatCurrencyFromCents(profit), margin: formatPercentage(percentFromCents(profit, revenue), { fractionDigits: 2 }),
      })}</p>}
    </div>}
  </fieldset>;
}
