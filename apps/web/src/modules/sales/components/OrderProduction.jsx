import { readAttempt } from '../../../drafts/storage';
import useWorkflowDraft from '../../../drafts/useWorkflowDraft';
import DraftControls from '../../../drafts/DraftControls';
import { useFormDraft } from '../../../drafts/useWorkflowDraft';
import SearchableSelect from '../../../components/ui/SearchableSelect';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import toast from 'react-hot-toast';
import RecordedProgress from '../../../components/ui/RecordedProgress';
import SectionHeader from '../../../components/ui/SectionHeader';
import { useTranslation } from 'react-i18next';
import { InlineError, LoadingState } from '../../../components/ui/PageState';
import { formatDate, formatNumber } from '../../../utils/formatters';
import OrderProductionEditor from './OrderProductionEditor';
import { createOrderProductionJob, getOrderProduction, getOrderProductionSources, saveOrderProduction } from '../services/salesService';

const fieldClass = 'mt-1 w-full rounded-md border ui-border-default px-3 py-2';
const quantity = yup.number().transform((value, input) => input === '' ? 0 : value)
  .integer().min(0).max(1_000_000_000).required();
const schema = yup.object({
  links: yup.array().of(yup.object({ units_planned: quantity, units_allocated: quantity }).test(
    'positive-link', ({ units_planned, units_allocated }, context) => units_planned > 0 || units_allocated > 0 ||
      context.createError({ path: `${context.path}.units_planned` }),
  )).max(1000).required(),
});
const metrics = ['required', 'planned', 'accepted', 'allocated', 'outstanding'];

function RunPicker({ orderId, lineId, linked, onAdd }) {
  const { t } = useTranslation();
  const [sources, setSources] = useState([]);
  const [cursor, setCursor] = useState();
  const [selected, setSelected] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const available = sources.filter((source) => !linked.some((link) => link.print_run_item_id === source.print_run_item_id));
  const choice = available.find((source) => source.print_run_item_id === selected);

  async function loadSources() {
    setLoading(true);
    setError(false);
    try {
      const result = await getOrderProductionSources(orderId, lineId, cursor);
      setSources((previous) => [...previous, ...result.items]);
      setCursor(result.next_cursor);
      setLoaded(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      {loaded && available.length > 0 && <>
        <div className="min-w-0 flex-1 text-sm">
          <SearchableSelect label={t('sales.production.select')} value={choice?.print_run_item_id ?? ''}
            options={available} getKey={source => source.print_run_item_id} onChange={setSelected}
            clearLabel={t('sales.production.choose')} getLabel={source => t('sales.production.source', {
              date: formatDate(source.print_date), run: source.print_run_id.slice(0, 8),
              item: source.print_run_item_id.slice(0, 8), status: t(`production.${source.status}`),
            })} />
        </div>
        <button type="button" className="page-action page-action-secondary" disabled={!choice} onClick={() => {
          onAdd(choice);
          setSelected('');
        }}>{t('sales.production.add')}</button>
      </>}
      {(!loaded || cursor) && <button type="button" className="page-action page-action-secondary" disabled={loading} onClick={loadSources}>
        {t(loading ? 'common.loading' : loaded ? 'sales.production.more' : 'sales.production.find')}
      </button>}
      {loaded && available.length === 0 && !cursor && <p className="text-sm ui-text-muted">{t('sales.production.empty')}</p>}
      {error && <p role="alert" className="page-form-error">{t('sales.production.sourcesError')}</p>}
    </div>
  );
}

const empty = {};

function LinkedPlanRecovery({ orderId, item, onSaved, disabled, onBusyChange }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const draft = useWorkflowDraft({
    editor: ['production-plan', orderId, item.sales_order_item_id],
    base: empty, values: empty, restore: () => {}, busy,
    mayMerge: () => false,
  });
  const previous = readAttempt(draft.previousAttempt);
  if (!draft.pending) return null;

  async function retry() {
    setBusy(true);
    onBusyChange(true);
    setFailed(false);
    try {
      await createOrderProductionJob({ order_id: orderId, line_id: item.sales_order_item_id, revision: previous.args[0] },
        { ...previous.args[1], operation_id: previous.id }, draft.requestOptions);
      draft.saved();
      onSaved();
    } catch (failure) {
      draft.endFailedWrite(failure);
      setFailed(true);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return <>
    <DraftControls draft={draft} disabled={disabled} readOnly onRetryCommit={previous?.args[1] ? retry : undefined} />
    {failed && <p role="alert" className="page-form-error">{t('production.saveError')}</p>}
  </>;
}

export default function OrderProduction({ orderId, onLinksSaved, summary = false, panelRef }) {
  const { t } = useTranslation();
  const [document, setDocument] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [request, setRequest] = useState(0);
  const [recoveringPlan, setRecoveringPlan] = useState(false);
  const [editor, setEditor] = useState(null);
  const form = useForm({
    resolver: yupResolver(schema), defaultValues: { links: [] },
  });
  const { control, formState: { errors, isDirty, isSubmitting }, handleSubmit, register, reset } = form;
  const draft = useFormDraft(form, {
    editor: ['order-production-links', orderId], revision: document?.revision,
    enabled: Boolean(document?.editable), busy: isSubmitting,
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'links', keyName: 'formKey' });

  useEffect(() => {
    let current = true;
    getOrderProduction(orderId).then((result) => {
      if (!current) return;
      setDocument(result);
      reset({ links: result.items.flatMap((item) => item.links) });
    }).catch(() => {
      if (current) setLoadError(true);
    });
    return () => { current = false; };
  }, [orderId, request, reset]);

  async function save({ links }) {
    setSaveError('');
    try {
      const payload = links.map(({ sales_order_item_id, print_run_item_id, units_planned, units_allocated }) => ({
        sales_order_item_id, print_run_item_id, units_planned, units_allocated,
      }));
      const result = await saveOrderProduction(orderId, document.revision, payload, ...(draft.requestOptions ? [draft.requestOptions] : []));
      draft.saved();
      setDocument(result);
      reset({ links: result.items.flatMap((item) => item.links) });
      toast.success(t('sales.production.saved'));
      onLinksSaved?.();
    } catch (error) {
      setSaveError(t(error?.response?.status === 409 ? 'sales.production.linkConflict' : 'sales.production.saveError'));
    }
  }

  function reload() {
    setLoadError(false);
    setSaveError('');
    setDocument(null);
    setRequest((previous) => previous + 1);
  }

  const canPlan = document?.editable && document.items.some(item => item.units_to_plan > 0);
  return <>
    {summary && <section className="page-panel p-4">
      <SectionHeader title={t('sales.production.title')} />
      {loadError ? <InlineError title={t('sales.production.loadError')} onRetry={reload} /> : document ?
        <div className="space-y-2 text-sm ui-text-secondary">
          <p>{t(`sales.production.states.${document.status}`)}</p>
          <ul className="space-y-2">{document.items.map(item => <li key={item.sales_order_item_id}>
            <p className="font-medium ui-text-primary">{item.model_name}</p>
            <p>{t('sales.production.summaryQuantities', {
              planned: formatNumber(item.units_planned), accepted: formatNumber(item.units_accepted),
              required: formatNumber(item.units_required), allocated: formatNumber(item.units_allocated),
            })}</p>
            <RecordedProgress value={item.units_accepted} total={item.units_required}
              label={t('sales.production.acceptedProgress', { model: item.model_name, accepted: formatNumber(item.units_accepted), required: formatNumber(item.units_required) })} />
          </li>)}</ul>
        </div> : <LoadingState />}
      <Link to="?section=production&step=production" className={`page-action ${canPlan ? '' : 'page-action-secondary'} mt-3`}>
        {t(canPlan ? 'sales.production.openPlan' : 'sales.production.open')}
      </Link>
    </section>}
    <section ref={panelRef} tabIndex={-1} hidden={summary} className="page-panel p-5 sm:p-6" aria-label={t('sales.production.title')}>
      <SectionHeader title={t('sales.production.title')} />
      {editor && <OrderProductionEditor orderId={orderId} {...editor}
        onClose={() => setEditor(null)} onSaved={() => {
          toast.success(t('sales.production.saved'));
          setEditor(null);
          reload();
        }} />}
      {loadError && <InlineError title={t('sales.production.loadError')} onRetry={reload} />}
      {!document && !loadError && <LoadingState />}
      {document && (
        <form onSubmit={handleSubmit(save)} noValidate className="mt-3">
          <p role="status" className="mb-4 text-sm font-semibold ui-text-primary">
            {t('sales.production.orderStatus', { status: t(`sales.production.states.${document.status}`) })}
          </p>
          <DraftControls draft={draft} />
          <fieldset disabled={isSubmitting || recoveringPlan || draft.pending || draft.waiting} className="min-w-0 divide-y ui-divide-subtle">
            {document.items.map((item) => {
              const linked = fields.map((link, index) => ({ link, index })).filter(({ link }) => link.sales_order_item_id === item.sales_order_item_id);
              return (
                <article key={item.sales_order_item_id} className="py-4 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-semibold">{item.model_name}</h3>
                    <p className="text-sm ui-text-secondary">{t(`sales.production.states.${item.status}`)}</p>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {metrics.map((metric) => <div key={metric} className="rounded-md ui-surface-nested px-3 py-2">
                      <dt className="text-xs ui-text-muted">{t(`sales.production.${metric}`)}</dt>
                      <dd className="metric-number">{formatNumber(item[`units_${metric}`])}
                        {metric === 'accepted' && <RecordedProgress value={item.units_accepted} total={item.units_required}
                          label={t('sales.production.acceptedProgress', { model: item.model_name, accepted: formatNumber(item.units_accepted), required: formatNumber(item.units_required) })} />}
                      </dd>
                    </div>)}
                  </dl>
                  {linked.map(({ link, index }) => {
                    const source = link.source;
                    const rowErrors = errors.links?.[index];
                    const plannedEditable = document.editable && (link.units_planned > 0 || ['planned', 'in_progress'].includes(source.status));
                    const allocatedEditable = document.editable && source.status === 'completed' && source.units_accepted > 0;
                    return (
                      <div key={link.formKey} className="mt-3 grid items-end gap-3 rounded-md border ui-border-subtle p-3 sm:grid-cols-[minmax(10rem,1fr)_7rem_7rem_auto]">
                        <div className="text-sm">
                          <p title={source.print_job_id}>{t('sales.production.source', {
                            date: formatDate(source.print_date), run: source.print_run_id.slice(0, 8),
                            item: source.print_run_item_id.slice(0, 8), status: t(`production.${source.status}`),
                          })}</p>
                          <p className="ui-text-muted">{t('sales.production.sourceCapacity', {
                            planned: formatNumber(source.units_planned), accepted: formatNumber(source.units_accepted),
                            available: formatNumber(source.units_available),
                          })}</p>
                          <button type="button" className="mt-1 underline ui-text-primary" disabled={isDirty}
                            onClick={() => setEditor({ jobId: source.print_job_id })}>
                            {t('sales.production.openJob')}
                          </button>
                        </div>
                        <label className="text-sm">{t('sales.production.planned')}
                          <input className={fieldClass} type="number" min="0" max="1000000000" step="1" readOnly={!plannedEditable}
                            aria-invalid={Boolean(rowErrors?.units_planned)} {...register(`links.${index}.units_planned`)} />
                        </label>
                        <label className="text-sm">{t('sales.production.allocated')}
                          <input className={fieldClass} type="number" min="0" max="1000000000" step="1" readOnly={!allocatedEditable}
                            aria-invalid={Boolean(rowErrors?.units_allocated)} {...register(`links.${index}.units_allocated`)} />
                        </label>
                        {document.editable && <button type="button" className="page-action page-action-secondary" onClick={() => remove(index)}>{t('common.remove')}</button>}
                      </div>
                    );
                  })}
                  {item.units_to_plan === 0 && <LinkedPlanRecovery orderId={orderId} item={item} disabled={isDirty || isSubmitting || draft.pending} onBusyChange={setRecoveringPlan} onSaved={() => {
                    toast.success(t('sales.production.saved'));
                    reload();
                  }} />}
                  {item.units_to_plan > 0 && <button type="button" className="page-action mt-3" disabled={isDirty}
                    onClick={() => setEditor({ line: item })}>{t('sales.production.create')}</button>}
                  {document.editable && item.can_link && <RunPicker orderId={orderId} lineId={item.sales_order_item_id}
                    linked={linked.map(({ link }) => link)} onAdd={(source) => append({
                      sales_order_item_id: item.sales_order_item_id, print_run_item_id: source.print_run_item_id,
                      units_planned: 0, units_allocated: 0, source,
                    })} />}
                  {document.editable && !item.can_link && <p className="mt-3 text-sm ui-text-muted">{t('sales.production.modelRequired')}</p>}
                </article>
              );
            })}
          </fieldset>
          {errors.links && <p className="page-form-error" role="alert">{t('sales.production.invalid')}</p>}
          {saveError && <p className="page-form-error" role="alert">{saveError}</p>}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" className="page-action page-action-secondary" onClick={() => draft.reload(reload)}
              disabled={isSubmitting || recoveringPlan || draft.pending || (isDirty && !saveError)}>
              {t(saveError ? 'sales.production.reload' : 'sales.production.refresh')}
            </button>
            {document.editable && <button type="submit" className="page-action" disabled={!isDirty || isSubmitting || recoveringPlan || draft.pending || draft.waiting}>
              {t(isSubmitting ? 'common.saving' : 'sales.production.save')}
            </button>}
          </div>
        </form>
      )}
    </section>
  </>;
}
