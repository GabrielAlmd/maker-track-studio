import CostExplanation, { CapturedConfig, CostComponents, CostFacts } from './ui/CostExplanation';
import HelpTooltip from './ui/HelpTooltip';
import { readAttempt, serialize } from '../drafts/storage';
import DraftControls from '../drafts/DraftControls';
import { useFormDraft } from '../drafts/useWorkflowDraft';
import FormSelect from './ui/FormSelect';
import { useEffect, useId, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { readSlicerFiles } from '../utils/slicerImport';
import Modal from './ui/Modal';
import FilamentSelect from './FilamentSelect';
import MaterialEstimateDetails, { MaterialEstimateConflict } from './MaterialEstimateDetails';
import { FieldError, FormError } from './ui/FormFeedback';
import { useEstimateStock } from '../hooks/useEstimateStock';
import { combineMappedEstimates, estimateRunMaterials, estimateRunMinutes, modelMaterialSources, savedModelMinutes, scaleModelMaterials } from '../utils/productionEstimates';
import { formatCurrency, formatCurrencyFromCents, formatDate, formatNumber, formatWeight } from '../utils/formatters';
import { nullableNumber } from '../utils/numberValidation';

const MAX_RUNS = 100;
const actualCounts = ['attempted', 'accepted', 'rejected'];
const count = yup.number().integer().min(0).max(1000000000).required();
const schema = (t, plan) => yup.object({
  printer_id: yup.string().required(t('production.selectPrinter')),
  actual_printer_id: yup.string(),
  print_date: yup.string().required(),
  runs: yup.array().min(1).max(MAX_RUNS).of(yup.object({
    status: yup.string().oneOf(['planned', 'in_progress', 'completed', 'failed', 'cancelled']).required(),
    needs_estimate_review: yup.boolean().oneOf([false]),
    labor_hours: yup.number().min(0).max(1000000).required(),
    estimated_time_minutes: count.nullable().transform((v, raw) => raw === '' ? null : v),
    print_time_minutes: count.nullable().transform((v, raw) => raw === '' ? null : v),
    items: yup.array().min(1).max(100).of(yup.object({
      planned: count.min(1), attempted: count, accepted: count, rejected: count,
      cost_weight: yup.number().integer().min(0).max(1e9).transform((value, raw) => raw === '' ? undefined : value),
    })),
    materials: yup.array().max(100).of(yup.object({ filament_id: yup.string().required(t('validation.selectFilamentRows')), weight_used: yup.number().positive().max(1e9).required(), waste_weight_g: nullableNumber().min(0).max(1e9)
      .test('within-total', t('validation.wasteWithinTotal'), function (value) {
        return value == null || value <= Number(this.parent.weight_used);
      }) })).test('duplicates', t('validation.duplicateFilament'), rows => {
        const mapped = combineMappedEstimates(rows ?? []).filter(row => row.filament_id);
        return new Set(mapped.map(row => row.filament_id)).size === mapped.length;
      }).test('total', t('materialEstimates.weightLimit'), rows =>
        combineMappedEstimates(rows ?? []).every(row => !(Number(row.weight_used) > 1e9))),
  })).test('remaining-demand', t('sales.production.planLimit'), runs =>
    !plan || (runs ?? []).reduce((sum, run) => sum + (run.items?.[0]?.planned || 0), 0) <= plan.units_to_plan),
});
const isTerminal = status => ['completed', 'failed', 'cancelled'].includes(status);
const newItem = () => ({ planned: 1, attempted: 0, accepted: 0, rejected: 0, model_id: null });
const newRun = () => ({ status: 'planned', labor_hours: 0, print_time_minutes: null, estimated_time_minutes: null, items: [newItem()], materials: [] });
const fieldClass = 'mt-1 w-full rounded-lg border ui-border-subtle ui-surface-input ui-text-primary p-2';

function plannedMinutes(plan, model, printer) {
  if (!plan.assumptions || plan.mixedPlate) return savedModelMinutes(model);
  const mix = plan.assumptions.printer_mix?.find(row => row.printer_id === printer);
  if (mix) return mix.minutes_per_attempt;
  if (plan.assumptions.printer_mix?.length && plan.assumptions.print_time_minutes === 0) return null;
  return plan.assumptions.print_time_minutes;
}

function seedPlanRun(plan, model, filaments, stock, printer, quantity) {
  const minutes = plannedMinutes(plan, model, printer);
  const item = { ...newItem(), model_id: plan.model_id, planned: quantity, model_minutes_per_unit: minutes || null };
  const items = [item];
  const materials = plan.assumptions && !plan.mixedPlate
    ? (plan.assumptions.materials ?? []).map(row => {
      const sources = [{ model_id: plan.model_id, grams_per_unit: row.weight_g, waste_per_unit: row.waste_g }];
      return { ...scaleModelMaterials(sources, items), filament_id: row.filament_id,
        measurement_state: 'estimated', model_estimate_sources: sources };
    })
    : estimateRunMaterials(items, [model], filaments, stock);
  return { ...newRun(), items, materials, estimated_time_basis: minutes === 0 ? 'manual' : 'model',
    estimated_time_minutes: minutes === 0 ? 0 : estimateRunMinutes(items) };
}

function RunFields({ plan, index, control, register, watch, getValues, setValue, errors, models, filaments, filamentsLoading, stock, initial, onRemove }) {
  const { t } = useTranslation();
  const statusID = useId();
  const base = `runs.${index}`;
  const items = useFieldArray({ control, name: `${base}.items`, keyName: 'formKey' });
  const materials = useFieldArray({ control, name: `${base}.materials`, keyName: 'formKey' });
  const [focusedActual, setFocusedActual] = useState('');
  const status = watch(`${base}.status`);
  const sourceLabel = watch(`${base}.source_label`);
  const materialRows = watch(`${base}.materials`) ?? [];
  const manualMaterials = watch(`${base}._manual_materials`) ??
    Boolean(initial?.materials?.length || materialRows.some(row => row.source_tool || (plan && row.model_estimate_sources?.length)));
  const mappingOverrides = new Map(watch(`${base}._material_mappings`) ?? []);
  const markOverride = () => setValue(`${base}._manual_materials`, true);
  const conflict = watch(`${base}.needs_estimate_review`);
  const timeBasis = watch(`${base}.estimated_time_basis`);
  const time = watch(`${base}.estimated_time_minutes`);
  const selectedItems = watch(`${base}.items`);
  const selectedModelIDs = selectedItems?.map(item => item.model_id);
  const hasMissingMaterials = (!plan || !materialRows.length) && selectedItems?.some(item => {
    const model = models.find(candidate => candidate.id === item.model_id);
    return model && !model.material_requirements?.length && !(model.material_weight > 0 || model.waste_material > 0);
  });
  const plannedAmounts = useRef(new Map(items.fields.map((item, index) => [index, Number(item.planned)])));
  const review = needed => setValue(`${base}.needs_estimate_review`, needed, { shouldValidate: true });
  const updateEstimates = ({ replace = false, modelChanged = false, reviewChange = true } = {}) => {
    if (status !== 'planned') return;
    const currentItems = getValues(`${base}.items`);
    const currentBasis = getValues(`${base}.estimated_time_basis`);
    const existingTime = getValues(`${base}.estimated_time_minutes`);
    const keepTime = currentBasis !== 'model' && (currentBasis || (initial && existingTime != null));
    if (!keepTime) {
      if (!currentBasis && initial) currentItems.forEach((item, index) => {
        if (item.model_minutes_per_unit == null) {
          const minutes = savedModelMinutes(models.find(model => model.id === item.model_id));
          setValue(`${base}.items.${index}.model_minutes_per_unit`, minutes);
        }
      });
      setValue(`${base}.estimated_time_basis`, 'model');
      setValue(`${base}.estimated_time_minutes`, estimateRunMinutes(getValues(`${base}.items`)));
    }
    const keepMaterials = !replace && (manualMaterials || modelChanged && mappingOverrides.size > 0);
    let hasFixedMaterials = keepMaterials;
    if (keepMaterials && !modelChanged) {
      hasFixedMaterials = false;
      getValues(`${base}.materials`).forEach((row, index) => {
        const scaled = scaleModelMaterials(modelMaterialSources(row), currentItems);
        if (!scaled) {
          hasFixedMaterials = true;
          return;
        }
        for (const [field, value] of Object.entries(scaled)) setValue(`${base}.materials.${index}.${field}`, value);
      });
    }
    if (!keepMaterials) {
      const existing = initial?.materials?.length ? getValues(`${base}.materials`) : [];
      const estimates = estimateRunMaterials(currentItems, models, filaments, stock, 3, mappingOverrides);
      if (existing.length) {
        const byFilament = new Map(existing.filter(row => row.id && !row.source_tool).map(row => [row.filament_id, row.id]));
        for (const estimate of estimates) {
          const id = byFilament.get(estimate.filament_id);
          if (id) estimate.id = id;
        }
      }
      if (replace && initial?.materials?.length) setValue(`${base}.replace_estimated_materials`, true);
      materials.replace(estimates);
      setValue(`${base}._manual_materials`, false);
    }
    if (replace) review(false);
    else if (reviewChange && (keepTime || hasFixedMaterials)) review(true);
  };
  const selectModel = (itemIndex, modelID) => {
    if (status !== 'planned' || (selectedModelIDs?.[itemIndex] ?? '') === (modelID ?? '')) return;
    setValue(`${base}.items.${itemIndex}.model_minutes_per_unit`, savedModelMinutes(models.find(model => model.id === modelID)));
    updateEstimates({ modelChanged: true });
  };
  function keepEstimates() {
    getValues(`${base}.materials`).forEach((row, index) => {
      const sources = modelMaterialSources(row);
      if (sources?.length && !scaleModelMaterials(sources, getValues(`${base}.items`))) {
        setValue(`${base}.materials.${index}.model_estimate_sources`, []);
      }
    });
    review(false);
  }
  const terminal = isTerminal(initial?.status);
  const statuses = terminal ? [initial.status] : initial?.status === 'in_progress' ? ['in_progress', 'completed', 'failed', 'cancelled'] : initial ? ['planned', 'in_progress', 'cancelled'] : ['planned'];
  const planning = status === 'planned';
  const reviewCounts = !plan && planning && selectedItems?.some(item =>
    actualCounts.some(name => item[name] !== 0 && item[name] !== '0'));
  const reviewMeasurements = planning && materialRows.some(row => row.measurement_state === 'verified');
  const needsMapping = materialRows.some(row => !row.filament_id);
  const needsQuantity = selectedItems?.some(item => !(Number(item.planned) > 0));
  const importReview = needsQuantity ? 'slicer.quantityNeeded' : needsMapping ? 'slicer.mappingNeeded'
    : conflict ? 'slicer.reviewNeeded' : 'slicer.plateReviewed';
  const addMaterial = <button type="button" className="page-action page-action-secondary" onClick={() => {
    markOverride();
    materials.append({ filament_id: '', weight_used: 1, measurement_state: 'estimated' });
  }}>{t('production.addMaterial')}</button>;
  return <fieldset className="rounded-xl border ui-border-subtle p-4 space-y-4" disabled={terminal}>
    <legend className="px-2 font-semibold">{t('production.run')} {index + 1}</legend>
    {sourceLabel && <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <p className="break-all font-medium">{sourceLabel}</p>
      {planning && <p className="ui-text-secondary">{t(importReview)}</p>}
    </div>}
    <label className="block">{t('slicer.minutes')}<input className={fieldClass} type="number" min="0" max="1000000000" step="1" readOnly={status !== 'planned'} {...register(`${base}.estimated_time_minutes`, {
      onChange: () => { if (status === 'planned') setValue(`${base}.estimated_time_basis`, 'manual'); },
    })} /></label>
    {timeBasis === 'model' && <p className="text-sm ui-text-muted">{t(time == null ? 'production.missingModelMinutes' : 'production.modelMinutes')}</p>}
    {timeBasis === 'slicer' && <p className="text-sm ui-text-muted">{t('production.slicerMinutes')}</p>
    }
    {!plan && <div>
      <label htmlFor={statusID}>{t('production.status')}</label>
      {initial?.status === 'in_progress' && <HelpTooltip topic="production-completion" />}
      <select id={statusID} className={fieldClass} {...register(`${base}.status`)}>{statuses.map(value => <option key={value} value={value}>{t(`production.${value}`)}</option>)}</select>
    </div>}
    {terminal && <p className="text-sm ui-text-muted">{t('production.terminal')}</p>}
    {initial?.cost_snapshot && <p className="text-sm ui-text-secondary">
      {t('production.actualPrinter')}: {initial.cost_snapshot.printer.printer_name}
    </p>}
    {terminal && initial?.cost_snapshot && <div className="text-sm ui-text-secondary">
      <p>{t('production.actualCost')}: {initial.actual_cost ? formatCurrencyFromCents(initial.actual_cost.components.total_cents) : t('common.notRecorded')}</p>
      <CostExplanation>
        <p>{t('costExplanation.runSnapshot')}</p>
        <CostFacts rows={[
          [t('costExplanation.calculator'), initial.cost_snapshot.version],
          [t('production.actualMinutes'), formatNumber(initial.print_time_minutes)],
          [t('production.actualLabor'), initial.cost_snapshot.labor_recorded ? formatNumber(initial.labor_hours, { maximumFractionDigits: 5 }) : undefined],
          [t('costExplanation.captured'), formatDate(initial.cost_snapshot.printer.captured_at, { includeTime: true })],
          [t('costExplanation.materialValued'), initial.cost_snapshot.valued_at ? formatDate(initial.cost_snapshot.valued_at, { includeTime: true }) : undefined],
        ]} />
        {initial.actual_cost ? <CostComponents components={initial.actual_cost.components} /> : <p>{t('costExplanation.missingCost')}</p>}
        <CapturedConfig config={initial.cost_snapshot.printer.config} />
        {initial.cost_snapshot.material_rates?.map(rate => {
          const material = initial.materials?.find(row => row.id === rate.material_id);
          return <CostFacts key={rate.material_id} rows={[
            [t('costExplanation.filamentId'), rate.filament_id],
            [t('costExplanation.rate'), formatCurrency(rate.eur_per_kg, { maximumFractionDigits: 6 })],
            [t('costExplanation.consumption'), formatWeight(material?.weight_used)],
            [t('costExplanation.waste'), formatWeight(material?.waste_weight_g)],
          ]} />;
        })}
        {initial.actual_cost && <p>{t(initial.cost_snapshot.equal_attempted ? 'costExplanation.equalAttempted' : 'costExplanation.weightedAllocation')}</p>}
        {initial.items?.map(item => <CostFacts key={item.id} rows={[
          [item.model_name, formatCurrencyFromCents(initial.actual_cost?.items?.[item.id]?.cents)],
          [t('production.accepted'), formatNumber(item.accepted)],
          [t('production.rejected'), formatNumber(item.rejected)],
        ]} />)}
      </CostExplanation>
      {initial.actual_cost?.zero_output_expense_cents > 0 && <p>
        {t('production.zeroOutputExpense')}: {formatCurrencyFromCents(initial.actual_cost.zero_output_expense_cents)}
      </p>}
    </div>}
    {(reviewCounts || reviewMeasurements) && <p className="text-sm ui-text-secondary" role="status">{t('production.reviewPlannedActuals')}</p>}
    {items.fields.map((item, n) => <div key={item.formKey} className="grid grid-cols-2 gap-3">
      {item.source_model && <p className="col-span-2 text-sm ui-text-muted">{t('slicer.imported')}: {item.source_model}</p>}
      <div className="col-span-2"><FormSelect label={t('production.model')} control={control} disabled={Boolean(plan) || status !== 'planned' || filamentsLoading} name={`${base}.items.${n}.model_id`}
        options={models} onSelect={value => selectModel(n, value)} clearLabel={t('production.uncatalogued')} /></div>
      {(planning && !reviewCounts && focusedActual !== 'counts' ? ['planned'] : ['planned', ...actualCounts]).map(name => <label key={name} className="capitalize"
        onFocus={() => { if (planning && name !== 'planned') setFocusedActual('counts'); }}
        onBlur={() => setFocusedActual('')}>{t(`production.${name}`)}<input className={fieldClass} readOnly={name === 'planned' && status !== 'planned'} type="number" min={name === 'planned' ? 1 : 0} max={1000000000} step="1" {...register(`${base}.items.${n}.${name}`, name === 'planned' ? { onChange: event => {
        const quantity = Number(event.target.value);
        if (Number.isSafeInteger(quantity) && quantity > 0) {
          const previous = plannedAmounts.current.get(n);
          plannedAmounts.current.set(n, quantity);
          updateEstimates({ reviewChange: Boolean(previous && previous !== quantity || item.source_model) });
        } else if (getValues(`${base}.estimated_time_basis`) === 'model') setValue(`${base}.estimated_time_minutes`, null);
      } } : undefined)} /></label>)}
      {items.fields.length > 1 && <label>{t('production.costWeight')}<input className={fieldClass} type="number"
        min="0" max="1000000000" step="1" {...register(`${base}.items.${n}.cost_weight`)} /></label>}
    </div>)}
    {!plan && (!initial || initial.status === 'planned') && <button type="button" className="page-action page-action-secondary" onClick={() => { items.append(newItem()); updateEstimates(); }}>{t('production.addModel')}</button>}
    {!planning && <p className="text-sm ui-text-muted">{t('production.quantities')}</p>}
    {status !== 'planned' && <div className="grid grid-cols-2 gap-3">
      <label>{t('production.actualMinutes')}<input className={fieldClass} type="number" min="0" max="1000000000" step="1" {...register(`${base}.print_time_minutes`)} /></label>
      <label>{t('production.actualLabor')}<input className={fieldClass} type="number" min="0" max="1000000" step="0.01" {...register(`${base}.labor_hours`)} /></label>
    </div>}
    {initial?.status === 'in_progress' && isTerminal(status) && <div className="space-y-2 text-sm">
      <label className="flex gap-2"><input type="checkbox" {...register(`${base}.labor_recorded`)} />{t('production.laborRecorded')}</label>
      <label className="flex gap-2"><input type="checkbox" {...register(`${base}.materials_complete`)} />{t('production.materialsComplete')}</label>
      {items.fields.length > 1 && <label className="flex gap-2">
        <input type="checkbox" {...register(`${base}.equal_attempted`)} />{t('production.equalAttempted')}
      </label>}
    </div>}
    {hasMissingMaterials && <p className="text-sm ui-text-muted">{t('production.missingModelMaterials')}</p>}
    {conflict && <MaterialEstimateConflict className="text-sm ui-text-muted"
      message={!manualMaterials && !mappingOverrides.size ? t('production.keepTime') : undefined}
      onKeep={keepEstimates} onReplace={status === 'planned' && (manualMaterials || mappingOverrides.size) ? () => updateEstimates({ replace: true }) : undefined} />}
    <FieldError className="ui-text-danger">{errors?.materials?.message}</FieldError>
    {materials.fields.map((material, n) => {
      const name = `${base}.materials.${n}`;
      const pinWeight = () => {
        markOverride();
        if (status === 'planned' && modelMaterialSources(getValues(name))?.length) setValue(`${name}.model_estimate_sources`, []);
      };
      return <div key={material.formKey} className="grid grid-cols-2 gap-3">
        {material.source_tool && <p className="col-span-2 text-sm ui-text-muted">{t('slicer.tool', { number: material.source_tool })}</p>}
        <div className="col-span-2"><FormSelect component={FilamentSelect} label={t('production.filament')}
          control={control} name={`${name}.filament_id`} filaments={filaments} retainedId={material.filament_id}
          clearLabel={t('production.selectFilament')} required disabled={terminal} onSelect={value => {
            if (materialRows[n]?._sources && !manualMaterials) {
              for (const source of materialRows[n]._sources) mappingOverrides.set(source.key, value);
              setValue(`${base}._material_mappings`, [...mappingOverrides]);
            } else markOverride();
          }}
          aria-describedby={errors?.materials?.[n]?.filament_id ? `${name}-filament-error` : undefined} /></div>
        <label>{t('production.grams')}<input className={fieldClass} type="number" min="0.001" max="1000000000" step="0.001"
          {...register(`${name}.weight_used`, { onChange: pinWeight })} /></label>
        <label>{t('production.waste')}<input className={fieldClass} type="number" min="0" max="1000000000" step="0.001"
          {...register(`${name}.waste_weight_g`, { onChange: pinWeight })} /></label>
        {(!planning || materialRows[n]?.measurement_state === 'verified' || focusedActual === name) && <label
          onFocus={() => { if (planning) setFocusedActual(name); }} onBlur={() => setFocusedActual('')}>
          {t('production.measurement')}<select className={fieldClass} {...register(`${name}.measurement_state`, {
          onChange: event => {
            markOverride();
            if (event.target.value === 'verified') {
              const estimate = Number(getValues(`${name}.weight_used`));
              if (Number.isFinite(estimate) && estimate > 0) setValue(`${name}.estimated_weight_g`, estimate);
              setValue(`${name}.weight_used`, '');
              setValue(`${name}.waste_weight_g`, '');
            }
          },
        })}><option value="estimated">{t('production.estimate')}</option><option value="verified">{t('production.actual')}</option></select></label>}
        {!terminal && !material.id && <button type="button" className="page-action page-action-secondary self-end" onClick={() => {
          markOverride();
          materials.remove(n);
        }}>{t('printJobs.removeFilament')}</button>}
        <FieldError id={`${name}-filament-error`} className="col-span-2 ui-text-danger">{errors?.materials?.[n]?.filament_id?.message}</FieldError>
        <MaterialEstimateDetails row={materialRows[n] ?? material} rows={materialRows} filaments={filaments} stock={stock} showStock={Boolean(plan || sourceLabel || initial?.materials?.length)} />
      </div>;
    })}
    {planning && sourceLabel ? <details className="text-sm">
      <summary className="cursor-pointer ui-text-secondary">{t('slicer.extraMaterials')}</summary>
      <div className="mt-2">{addMaterial}</div>
    </details> : addMaterial}
    {!planning && <p className="text-sm ui-text-muted">{t('production.weights')}</p>}
    {onRemove && <button type="button" className="page-action page-action-secondary" onClick={onRemove}>{t('slicer.remove')}</button>}
  </fieldset>;
}

export default function ProductionModal({ job, plan, savePlan, reviewPlan, estimateStock, models = [], filaments = [], filamentsLoading = false, printers = [], onClose, onSaved }) {
  const { t } = useTranslation();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [imported, setImported] = useState(0);
  const [loading, setLoading] = useState(Boolean(job));
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [loadRequest, setLoadRequest] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [initial, setInitial] = useState([]);
  const { stock: loadedStock } = useEstimateStock(!estimateStock);
  const stock = estimateStock ?? loadedStock;
  const mix = plan?.assumptions?.printer_mix ?? [];
  const preferredPrinter = plan?.assumptions?.printer_id || (mix.length === 1 ? mix[0].printer_id : null);
  const preferredUnavailable = preferredPrinter && !printers.some(printer => printer.id === preferredPrinter);
  const defaultPrinter = printers.find(printer => printer.is_default &&
    (mix.length === 0 || mix.some(member => member.printer_id === printer.id)));
  const initialPrinter = preferredUnavailable ? '' : preferredPrinter || defaultPrinter?.id || '';
  const planModel = plan && models.find(model => model.id === plan.model_id);
  const [defaults] = useState(() => ({
    printer_id: job?.printer_id || initialPrinter,
    print_date: job?.print_date?.slice(0, 10) || new Date().toISOString().slice(0, 10), expected_revision: 0, printer_needs_review: false,
    runs: [plan ? seedPlanRun(plan, planModel, filaments, stock, initialPrinter, plan.units_to_plan) : newRun()],
  }));
  const form = useForm({
    resolver: yupResolver(schema(t, plan)), defaultValues: defaults,
  });
  const { control, register, watch, getValues, setValue, reset, handleSubmit, formState: { isSubmitting, errors } } = form;
  const draft = useFormDraft(form, {
    editor: plan ? ['production-plan', plan.order_id, plan.line_id] : ['production', job?.id ?? 'new'],
    revision: plan?.revision ?? watch('expected_revision'),
    enabled: !loading,
    busy: isSubmitting || reviewing || importing || retrying,
    mayMerge: (previous, latest) => previous.printer_id === latest.printer_id &&
      JSON.stringify(previous.runs) === JSON.stringify(latest.runs),
  });
  const printerNeedsReview = watch('printer_needs_review');
  const setPrinterNeedsReview = value => setValue('printer_needs_review', value);
  const runs = useFieldArray({ control, name: 'runs', keyName: 'formKey' });
  const jobId = job?.id;
  const jobDate = job?.print_date;
  const jobPrinter = job?.printer_id;
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    api.get(`/v2/production/jobs/${jobId}`, { localizedError: true }).then(({ data }) => {
      if (!active) return;
      setInitial(data.runs);
      reset({
        printer_id: 'printer_id' in data ? data.printer_id ?? '' : jobPrinter ?? '',
        print_date: (data.print_date ?? jobDate).slice(0, 10),
        expected_revision: data.revision, printer_needs_review: false, runs: data.runs,
      });
      setError('');
      setConflict(false);
      setLoading(false);
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [jobId, jobDate, jobPrinter, reset, loadRequest]);
  const importFiles = async event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    setImporting(true);
    setImportError('');
    try {
      const parsed = await readSlicerFiles(files);
      if (!parsed.length) {
        setImportError('slicer.invalid');
        return;
      }
      const current = getValues('runs');
      const replaceStarter = !job && !plan && serialize(current) === serialize(defaults.runs);
      if ((replaceStarter ? 0 : current.length) + parsed.length > MAX_RUNS) {
        setImportError('slicer.runLimit');
        return;
      }
      const importedRuns = parsed.map(plate => ({
        ...newRun(), ...plate, estimated_time_basis: plate.estimated_time_minutes == null ? undefined : 'slicer',
        items: plate.items?.map(item => ({ ...newItem(), ...item })) || [{ ...newItem(), planned: '' }],
      }));
      if (replaceStarter) runs.replace(importedRuns);
      else runs.append(importedRuns, { shouldFocus: false });
      setImported(importedRuns.length);
    } catch (error) {
      const response = error?.response;
      if (response?.data?.code === 'APP_STATE_UNSAFE') setImportError('slicer.restart');
      else if (error?.isAxiosError && ![400, 413].includes(response?.status)) setImportError('slicer.inspectionUnavailable');
      else setImportError('slicer.invalid');
    } finally { setImporting(false); }
  };
  async function writeProduction(data, revision) {
    if (savePlan) {
      if (revision !== undefined) await savePlan(data, draft.requestOptions, revision);
      else if (draft.requestOptions) await savePlan(data, draft.requestOptions);
      else await savePlan(data);
    }
    else await api.request({ method: job ? 'put' : 'post', url: job ? `/v2/production/jobs/${job.id}` : '/v2/production/jobs',
      data, localizedError: true, ...draft.requestOptions });
    draft.saved();
    onSaved();
  }

  const previous = readAttempt(draft.previousAttempt);
  async function retryCommit() {
    setRetrying(true);
    try {
      await writeProduction({ ...previous.args[1], operation_id: previous.id }, previous.args[0]);
    } catch (failure) {
      draft.endFailedWrite(failure);
      setError(t(failure.response?.status === 409 ? 'production.saveConflict' : 'production.saveError'));
    } finally {
      setRetrying(false);
    }
  }

  const submit = async values => {
    if (printerNeedsReview) return;
    const body = {
      ...values,
      actual_printer_id: startsFirst ? values.actual_printer_id || values.printer_id : undefined,
      print_date: new Date(values.print_date).toISOString(),
      runs: values.runs.map((run, index) => {
        const input = { ...run };
        delete input.needs_estimate_review;
        delete input._manual_materials;
        delete input._material_mappings;
        delete input.cost_snapshot;
        delete input.actual_cost;
        return {
          ...input,
          items: run.items.map(row => ({ ...row, model_id: row.model_id || null })),
          materials: combineMappedEstimates(run.materials ?? []).map(row => {
            const material = { ...row };
            const sources = modelMaterialSources(row);
            delete material._sources;
            if (sources) material.model_estimate_sources = sources;
            return {
              ...material,
              estimated_weight_g: material.measurement_state === 'estimated' && !isTerminal(initial[index]?.status)
                ? material.weight_used : material.estimated_weight_g ?? null,
            };
          }),
        };
      }),
    };
    delete body.printer_needs_review;
    const signature = JSON.stringify([plan?.revision, body]);
    try {
      setError('');
      await writeProduction({ ...body, operation_id: draft.operationID(signature) });
    } catch (failure) {
      draft.endFailedWrite(failure);
      const changed = failure.response?.status === 409;
      setConflict(changed);
      setError(plan ? t(changed ? 'sales.production.planConflict' : 'sales.production.planSaveError')
        : t(changed ? 'production.saveConflict' : 'production.saveError'));
    }
  };
  async function reviewCurrentDemand() {
    setReviewing(true);
    try {
      await reviewPlan();
      setError('');
      setConflict(false);
      setReviewed(true);
    } catch {
      setError(t('sales.production.planReviewError'));
    } finally {
      setReviewing(false);
    }
  }

  function selectPrinter(printer) {
    if (!printer || printer === plannedPrinter) return;
    const current = getValues('runs');
    const quotedPrinter = mix.find(member => member.printer_id === printer);
    if (quotedPrinter && !plan.mixedPlate) {
      current.forEach((run, index) => {
        if (run.estimated_time_basis !== 'model') return;
        const item = { ...run.items[0], model_minutes_per_unit: quotedPrinter.minutes_per_attempt };
        setValue(`runs.${index}.items.0.model_minutes_per_unit`, item.model_minutes_per_unit);
        setValue(`runs.${index}.estimated_time_minutes`, estimateRunMinutes([item]));
      });
      setPrinterNeedsReview(current.some(run => run.estimated_time_basis !== 'model' && run.estimated_time_minutes != null));
    } else if (job || preferredPrinter || mix.length) {
      setPrinterNeedsReview(current.some(run => run.estimated_time_minutes != null || run.materials?.length > 0));
    }
  }

  function close() {
    if (draft.confirmLeave()) onClose();
  }

  const started = initial.some(run => run.cost_snapshot || ['in_progress', 'completed', 'failed'].includes(run.status));
  const currentRuns = watch('runs') ?? [];
  const plannedPrinter = watch('printer_id');
  const unitsLeft = plan && plan.units_to_plan - currentRuns.reduce((sum, run) => sum + Number(run.items?.[0]?.planned || 0), 0);
  const startsFirst = !started && currentRuns.some((run, index) => initial[index]?.status === 'planned' && run.status === 'in_progress');
  return <Modal title={t(plan ? 'sales.production.create' : job ? 'production.runs' : 'production.plan')} onClose={close} size="wide" focusTitle>
    <DraftControls draft={draft} onRetryCommit={previous?.args[1] && !draft.waiting ? retryCommit : undefined} />
    {(error || loadFailed) && <div className="mb-4"><FormError>{loadFailed ? t('production.loadError') : error}</FormError>
      {(conflict || (job && loading)) && <button type="button" className="page-action page-action-secondary mt-2"
        disabled={reviewing || draft.pending} onClick={plan ? reviewCurrentDemand : () => draft.reload(() => {
          setLoading(true);
          setLoadFailed(false);
          setError('');
          setLoadRequest(previous => previous + 1);
        })}>{t(plan ? 'sales.production.reviewPlan' : 'drafts.reviewLatest')}</button>}
    </div>}
    {reviewed && !error && <p role="status" className="mb-4 text-sm ui-text-secondary">{t('sales.production.planReviewed')}</p>}
    {loading ? <p role="status">{t('production.loading')}</p> : <form onSubmit={handleSubmit(submit)}>
      <fieldset className="min-w-0 space-y-5" disabled={isSubmitting || retrying || reviewing || draft.pending || draft.waiting}>
      {plan ? <p className="text-sm ui-text-secondary">{t('sales.production.planContext', {
        model: plan.modelName, count: formatNumber(plan.units_to_plan),
      })}</p> : <section className="rounded-xl border ui-border-subtle p-4 space-y-2">
        <label className="block font-semibold">{t('slicer.title')}<input className={fieldClass} type="file" accept=".gcode,.3mf" multiple disabled={importing || isSubmitting} onChange={importFiles} /></label>
        <p className="text-sm ui-text-muted">{t('slicer.help')}</p>
        {importing && <p role="status">{t('slicer.reading')}</p>}
        <FormError>{importError && t(importError, { limit: MAX_RUNS })}</FormError>
        {imported > 0 && <p role="status" className="text-sm ui-text-secondary">{t('slicer.reviewPlates', { count: imported })}</p>}
      </section>}
      {plan?.mixedPlate && <p className="text-sm ui-text-secondary">{t('sales.production.planMixedPlate')}</p>}
      {!job && printers.length === 0 && <p role="status" className="text-sm ui-text-secondary">{t('printJobs.needPrinter')}</p>}
      {preferredUnavailable && <p className="text-sm ui-text-secondary">{t('sales.production.planPrinterUnavailable')}</p>}
      <div className="block"><FormSelect label={t('production.printer')} control={control} name={'printer_id'}
        options={printers} onSelect={selectPrinter} disabled={started || isSubmitting} clearLabel={t('production.selectPrinter')} required /></div>
      {printerNeedsReview && <MaterialEstimateConflict className="text-sm ui-text-secondary"
        message={t('production.reviewPrinterEstimates')} onKeep={() => setPrinterNeedsReview(false)} />}
      {startsFirst && <FormSelect label={t('production.actualPrinter')} control={control} name="actual_printer_id"
        options={printers.filter(printer => !printer.is_archived)} clearLabel={t('production.usePlannedPrinter')} />}
      {startsFirst && <label className="flex gap-2 text-sm">
        <input type="checkbox" required />{t('production.confirmActualPrinter')}
      </label>}
      <label className="block">{t('production.date')}<input className={fieldClass} type="date" {...register('print_date')} /></label>
      {!job && <p className="text-sm ui-text-muted">{t('production.planEstimates')}</p>}
      {filamentsLoading && <p role="status" className="text-sm ui-text-muted">{t('materialEstimates.loading')}</p>}
      {runs.fields.map((run, index) => <RunFields key={run.formKey} plan={plan} index={index} control={control} register={register} watch={watch} getValues={getValues} setValue={setValue} stock={stock} errors={errors.runs?.[index]} models={models} filaments={filaments} filamentsLoading={filamentsLoading} initial={initial[index]} onRemove={index >= initial.length && runs.fields.length > 1 ? () => runs.remove(index) : undefined} />)}
      <button type="button" className="page-action page-action-secondary" disabled={currentRuns.length >= MAX_RUNS || Boolean(plan && !(unitsLeft > 0))}
        onClick={() => runs.append(plan ? seedPlanRun(plan, planModel, filaments, stock, getValues('printer_id'), unitsLeft) : newRun())}>
        {t('production.addRun')}
      </button>
      <FieldError>{errors.runs?.root?.message ?? errors.runs?.message}</FieldError>
      {Object.keys(errors).length > 0 && <p role="alert" className="text-red-600">{t('production.validation')}</p>}
      <div className="flex justify-end gap-3"><button type="button" className="page-action page-action-secondary" onClick={close} disabled={isSubmitting || reviewing}>{t('common.cancel')}</button><button className="page-action" disabled={isSubmitting || importing || conflict || printerNeedsReview}>{t(isSubmitting ? 'common.saving' : 'production.save')}</button></div>
      </fieldset>
    </form>}
  </Modal>;
}
