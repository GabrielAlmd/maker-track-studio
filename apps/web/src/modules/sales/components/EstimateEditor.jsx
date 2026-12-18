import EstimateExplanation from './EstimateExplanation';
import DraftControls from '../../../drafts/DraftControls';
import { useFormDraft } from '../../../drafts/useWorkflowDraft';
import { useCallback } from 'react';
import { useController, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../../hooks/useApi';
import { getFilaments } from '../../../services/filamentService';
import { getPrinters } from '../../../services/printerService';
import { InlineError, LoadingState } from '../../../components/ui/PageState';
import MaterialEstimateDetails, { MaterialEstimateConflict } from '../../../components/MaterialEstimateDetails';
import { useEstimateStock } from '../../../hooks/useEstimateStock';
import { estimateRunMaterials, savedModelMinutes } from '../../../utils/productionEstimates';
import { getModels } from '../../../services/modelService';
import { formatCurrencyFromCents } from '../../../utils/formatters';
import { nullableNumber } from '../../../utils/numberValidation';
import { FormError } from '../../../components/ui/FormFeedback';
import { hundredthsField, numberField, textField } from '../utils/businessValidation';
import { EntityField, Field, HundredthsField } from './BusinessFields';
import PrinterEstimateBasis from './PrinterEstimateBasis';
import { printerEstimateFields, printerEstimatePayload } from '../utils/printerEstimateBasis';

const assumptions = {
  print_time_minutes: [0, 1_000_000],
  labor_hours: [0, 1_000_000, false],
  post_process_cents: [0, Number.MAX_SAFE_INTEGER],
  other_cents: [0, Number.MAX_SAFE_INTEGER],
};
const amountFields = new Set(['post_process_cents', 'other_cents']);
const blankItem = { quantity: 1, name: '', model_id: '', assumptions: { ...Object.fromEntries(Object.keys(assumptions).map((key) => [key, 0])), printer_id: '', printer_basis: '', printer_mix: [], materials: [] } };
const material = yup.object({
  filament_id: yup.string().required(),
  weight_g: numberField(0, 1_000_000, false).moreThan(0),
  waste_g: nullableNumber().min(0).max(yup.ref('weight_g')),
});
const customerSchema = yup.object({
  name: textField(160, true), email: textField(254), phone: textField(64), address: textField(500), is_archived: yup.boolean(),
});
const budgetSchema = yup.object({
  title: textField(160, true), customer_id: yup.string(), is_archived: yup.boolean(),
  items: yup.array().min(1).max(100).of(yup.object({
    needs_estimate_review: yup.boolean().oneOf([false]),
    id: yup.string(), name: textField(200).when('model_id', { is: '', then: (field) => field.required() }),
    model_id: yup.string(), quantity: numberField(1, 1_000_000),
    assumptions: yup.object({
      ...Object.fromEntries(Object.entries(assumptions).map(([key, bounds]) =>
        [key, (amountFields.has(key) ? hundredthsField : numberField)(...bounds)])),
      ...printerEstimateFields,
      materials: yup.array().max(20).of(material).test('distinct', 'Choose distinct materials', (rows) =>
        !rows || new Set(rows.map((row) => row.filament_id)).size === rows.length),
    }),
  })),
  refresh_costs: yup.boolean(),
});

function MaterialAmountField({ control, name, label }) {
  const { field, fieldState } = useController({ control, name });
  const amount = field.value;
  // Hide arithmetic display noise while the form retains the exact estimate.
  const shorter = typeof amount === 'number' ? Number(amount.toPrecision(15)) : amount;
  const value = Math.abs(shorter - amount) <= Math.abs(amount) * Number.EPSILON ? shorter : amount;
  return <Field label={label} type="number" min={0} max={1_000_000} step="any" {...field} value={value ?? ''} error={fieldState.error} />;
}

function MaterialInputs({ index, control, errors, options, current, stock, filaments }) {
  const { t } = useTranslation();
  const name = `items.${index}.assumptions.materials`;
  const { fields, append, remove } = useFieldArray({ control, name, keyName: 'fieldKey' });
  const rows = useWatch({ control, name }) ?? [];
  const quantity = useWatch({ control, name: `items.${index}.quantity` });
  const stockRows = rows.map(row => ({ ...row, weight_used: Number(row.weight_g) * Number(quantity), waste_weight_g: row.waste_g }));
  return <div className="space-y-3">
    {fields.map((row, i) => {
      const retained = options.some(([id]) => id === row.filament_id) ? options :
        [...options, [row.filament_id, current?.sources?.materials?.[i]?.name ?? t('common.notRecorded')]];
      return <div key={row.fieldKey} className="grid items-end gap-3 sm:grid-cols-4">
        <EntityField required control={control} label="filament" options={retained} name={`${name}.${i}.filament_id`} error={errors?.[i]?.filament_id} />
        <MaterialAmountField control={control} label="weight" name={`${name}.${i}.weight_g`} />
        <MaterialAmountField control={control} label="waste" name={`${name}.${i}.waste_g`} />
        <button className="page-action page-action-secondary" type="button" onClick={() => remove(i)}>{t('common.remove')}</button>
        {stockRows[i]?._sources && <div className="sm:col-span-4">
          <MaterialEstimateDetails row={stockRows[i]} rows={stockRows} filaments={filaments} stock={stock} unknownWasteLabel={t('business.budgetWasteIncomplete')} />
        </div>}
      </div>;
    })}
    {errors?.message && <p role="alert" className="ui-text-danger">{t('business.invalidField')}</p>}
    <button className="page-action page-action-secondary" type="button" disabled={fields.length >= 20} onClick={() => append({ filament_id: '', weight_g: '', waste_g: '' })}>{t('business.addMaterial')}</button>
  </div>;
}

export default function EstimateEditor({ kind, record, customers, onSave, command, onReload, onRetryCommit }) {
  const { t } = useTranslation();
  const budget = kind === 'budgets';
  const fetchCatalog = useCallback(() => budget ? Promise.all([getModels(), getPrinters(), getFilaments()]) : Promise.resolve([]), [budget]);
  const { data: catalog, loading, error, refetch } = useApi(fetchCatalog);
  const [models = [], printers = [], filaments = []] = catalog ?? [];
  const { stock } = useEstimateStock(budget);
  const form = useForm({
    resolver: yupResolver(budget ? budgetSchema : customerSchema),
    defaultValues: budget ? {
      title: record?.title ?? '', customer_id: record?.customer_id ?? '', is_archived: record?.is_archived ?? false,
      items: record?.items.map((item) => ({
        ...item, model_id: item.model_id ?? '',
        assumptions: {
          ...item.assumptions, printer_id: item.assumptions.printer_id ?? '', materials: item.assumptions.materials ?? [],
          printer_basis: item.assumptions.printer_basis ?? (item.assumptions.printer_id ? 'machine' : 'retained'),
        },
      })) ?? [blankItem],
    } : { name: '', email: '', phone: '', address: '', is_archived: false, ...record },
  });
  const { register, control, handleSubmit, getValues, setValue, formState: { errors } } = form;
  const draft = useFormDraft(form, { editor: [kind, record?.id ?? 'new'], revision: record?.revision, enabled: budget, busy: command.busy });
  const { fields, append, remove } = useFieldArray({ control, name: 'items', keyName: 'fieldKey' });
  const currentItems = useWatch({ control, name: 'items' });
  const modelOptions = [['', t('business.adHoc')], ...(models ?? []).map(({ id, name }) => [id, name])];
  const printerOptions = [['', t('business.choosePrinterBasis')], ...printers.filter(p => !p.is_archived).map(({ id, name }) => [id, name])];
  const filamentOptions = [['', t('business.chooseFilament')], ...filaments.filter(f => !f.archived).map(({ id, brand, type, color }) => [id, [brand, type, color].filter(Boolean).join(' ')])];
  function applyModelDefaults(index, modelId) {
    const model = models.find(candidate => candidate.id === modelId);
    const prefix = `items.${index}.assumptions`;
    const minutes = savedModelMinutes(model, 1_000_000);
    const materials = model?.is_multicolor && !model.material_requirements?.length ? [] : estimateRunMaterials([{ model_id: modelId, planned: 1 }], models, filaments, stock)
      .map(row => {
        const knownWaste = row._sources.filter(source => source.wastePerUnit != null);
        return {
          filament_id: row.filament_id, weight_g: row._sources.reduce((total, source) => total + source.gramsPerUnit, 0),
          waste_g: knownWaste.length ? knownWaste.reduce((total, source) => total + source.wastePerUnit, 0) : null,
          _sources: row._sources,
        };
      });
    setValue(`${prefix}.print_time_minutes`, modelId ? minutes ?? '' : 0, { shouldValidate: true });
    setValue(`items.${index}.print_time_edited`, false);
    setValue(`${prefix}.materials`, materials, { shouldValidate: true });
    setValue(`items.${index}.needs_estimate_review`, false, { shouldValidate: true });
  }
  function selectModel(index, modelId, previousModelId) {
    if (modelId === previousModelId) return;
    const item = getValues(`items.${index}`);
    const current = item.assumptions;
    const hasTime = current.print_time_minutes !== '' &&
      (Number(current.print_time_minutes) !== 0 || item.print_time_edited || item.id || previousModelId);
    current.printer_mix?.forEach((row, i) => {
      if (row.compatible) setValue(`items.${index}.assumptions.printer_mix.${i}.compatible`, false);
    });
    if (current.materials.length || hasTime || current.printer_basis === 'planned_mix') {
      setValue(`items.${index}.needs_estimate_review`, true);
    } else {
      applyModelDefaults(index, modelId);
    }
  }
  if (budget && loading) return <LoadingState />;
  if (budget && error) return <InlineError title={t('business.loadError')} onRetry={refetch} />;
  return <form className="page-panel p-5 sm:p-6" noValidate onSubmit={handleSubmit((values) => {
    if (!budget) {
      const { name, email, phone, address, is_archived } = values;
      return onSave({ name, email, phone, address, is_archived });
    }
    return onSave({
      title: values.title, customer_id: values.customer_id || null, is_archived: values.is_archived,
      refresh_costs: values.refresh_costs,
      items: values.items.map((item) => ({
        id: item.id, model_id: item.model_id || null, name: item.name, quantity: item.quantity,
        assumptions: {
          ...Object.fromEntries(Object.keys(assumptions).map(key => [key, item.assumptions[key]])), materials: item.assumptions.materials.map(({ filament_id, weight_g, waste_g }) => ({ filament_id, weight_g, waste_g })),
          ...printerEstimatePayload(item.assumptions),
        },
      })),
    }, draft);
  })}>
    <DraftControls draft={draft} onRetryCommit={draft.previousAttempt && !draft.waiting ? () => onRetryCommit(draft) : undefined} />
    <fieldset disabled={command.busy || draft.pending || draft.waiting} className="space-y-4">
      {budget ? <>
        <Field label="title" {...register('title')} maxLength={160} required error={errors.title} />
        <EntityField control={control} label="customer" name="customer_id" options={[['', t('business.unassigned')], ...customers.filter((customer) => !customer.is_archived || record?.customer_id === customer.id).map(({ id, name }) => [id, name])]} />
        {fields.map((item, index) => {
          const current = record?.items.find(({ id }) => id === item.id);
          const line = currentItems?.[index];
          const printerId = line?.assumptions.printer_id;
          const availablePrinters = printerId && !printerOptions.some(([id]) => id === printerId) ?
            [...printerOptions, [printerId, current?.sources?.printer_name ?? t('common.notRecorded')]] : printerOptions;

          return <fieldset key={item.fieldKey} className="rounded-lg border ui-border-subtle p-4">
            <legend className="px-2 font-semibold">{t('sales.itemNumber', { number: index + 1 })}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <EntityField control={control} label="model" name={`items.${index}.model_id`} onSelect={value => selectModel(index, value, line?.model_id)} options={item.model_id && !modelOptions.some(([id]) => id === item.model_id) ? [...modelOptions, [item.model_id, item.name]] : modelOptions} />
              <Field label="name" {...register(`items.${index}.name`)} maxLength={200} error={errors.items?.[index]?.name} />
              <Field label="quantity" type="number" min={1} max={1_000_000} step={1} {...register(`items.${index}.quantity`)} error={errors.items?.[index]?.quantity} />
              <PrinterEstimateBasis prefix={`items.${index}.assumptions.`} control={control} register={register} options={availablePrinters}
                errors={errors.items?.[index]?.assumptions} model={currentItems?.[index]?.model_id}
                minutes={currentItems?.[index]?.assumptions?.print_time_minutes}
                defaultPrinter={printers.find(p => p.is_default && !p.is_archived)} setValue={setValue}
                retained={current && !current.assumptions.printer_id && !current.assumptions.printer_basis} allowPlate />
              {Object.entries(assumptions).map(([key, [min, max, whole]]) => amountFields.has(key)
                ? <HundredthsField key={key} label={key} control={control} name={`items.${index}.assumptions.${key}`} />
                : <Field key={key} label={key} type="number" min={min} max={max} step={whole === false ? 'any' : 1} {...register(`items.${index}.assumptions.${key}`, key === 'print_time_minutes' ? {
                onChange: () => setValue(`items.${index}.print_time_edited`, true),
              } : undefined)} error={errors.items?.[index]?.assumptions?.[key]} />)}
            </div>
            {line?.model_id && <p className="mt-3 text-sm ui-text-secondary">{t('business.budgetPerUnit')}</p>}
            {line?.model_id && !line.assumptions.materials.length && <p className="text-sm ui-text-secondary">{t('business.budgetMissingMaterials')}</p>}
            {line?.needs_estimate_review && <MaterialEstimateConflict className="mt-3 text-sm ui-text-secondary"
              message={t('business.reviewModelAssumptions')} replaceLabel={t('business.replaceBudgetDefaults')}
              onKeep={() => setValue(`items.${index}.needs_estimate_review`, false, { shouldValidate: true })}
              onReplace={() => applyModelDefaults(index, line.model_id)} />}
            <div className="mt-4">
              <MaterialInputs key={index} index={index} control={control} errors={errors.items?.[index]?.assumptions?.materials} options={filamentOptions} current={current} stock={stock} filaments={filaments} />
            </div>
            {current && <EstimateExplanation item={current} saved />}
            {fields.length > 1 && <button className="page-action page-action-secondary mt-3" type="button" onClick={() => remove(index)}>{t('sales.removeItem', { number: index + 1 })}</button>}
          </fieldset>;
        })}
        <button className="page-action page-action-secondary" type="button" disabled={fields.length >= 100} onClick={() => append(blankItem)}>{t('sales.addItem')}</button>
        {record && <p>{t('business.estimate')} {formatCurrencyFromCents(record.estimated_cost_cents)}</p>}
        {record?.costs_stale && <p className="ui-text-danger" role="status">{t('business.printerMixStale')}</p>}
        {record && <label className="flex items-center gap-2"><input type="checkbox" {...register('refresh_costs')} />{t('business.refreshPrinterCosts')}</label>}
      </> : Object.entries({ name: 160, email: 254, phone: 64, address: 500 }).map(([key, maxLength]) =>
        <Field key={key} label={key} multiline={key === 'address'} maxLength={maxLength} required={key === 'name'} {...register(key)} error={errors[key]} />)}
      {record && <label className="flex items-center gap-2"><input type="checkbox" {...register('is_archived')} />{t('sales.archived')}</label>}
      {command.conflict && onReload && <button type="button" className="page-action page-action-secondary"
        onClick={() => draft.reload(onReload)}>{t('drafts.reviewLatest')}</button>}
      <FormError>{command.error}</FormError>
      <button className="page-action" type="submit">{t('common.saveChanges')}</button>
    </fieldset>
  </form>;
}
