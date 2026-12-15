import SearchableSelect from '../../../components/ui/SearchableSelect';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { InlineError, LoadingState } from '../../../components/ui/PageState';
import SectionHeader from '../../../components/ui/SectionHeader';
import { formatDate, formatNumber } from '../../../utils/formatters';
import useBusinessCommand from './useBusinessCommand';
import { getRecord } from '../services/businessService';

function actionsFor(doc) {
  const actions = [];
  for (const line of doc.lines) {
    const add = (kind, reference, max, event) => actions.push({ line, kind, reference, max, event });
    if (!doc.cancelled && line.reservable > 0) add('reserve', line.allocation_id, line.reservable);
    for (const event of line.events) {
      if (event.remaining <= 0) continue;
      if (event.kind === 'reserve' && !doc.cancelled) {
        add('dispatch', event.operation_id, event.remaining, event);
        add('release', event.operation_id, event.remaining, event);
      } else if (event.kind === 'dispatch') {
        add('restock', event.operation_id, event.remaining, event);
        add('reject_return', event.operation_id, event.remaining, event);
      }
    }
  }
  return actions;
}

const actionKey = action => action.kind + ':' + action.reference;

function allocationLabel(line, lines, t) {
  const { printer_name, print_date, source_label } = line.production ?? {};
  return [
    line.name,
    printer_name,
    print_date && formatDate(print_date),
    source_label,
    t('shipping.lot', { id: line.run_item_id.slice(0, 8) }),
    lines.some(other => other !== line && other.run_item_id === line.run_item_id && other.name === line.name)
      && t('shipping.allocation', { id: line.allocation_id.slice(0, 8) }),
  ].filter(Boolean).join(' · ');
}

function FulfilmentForm({ path, doc, refresh, onCancelled, onRecorded, locked }) {
  const { t } = useTranslation();
  const command = useBusinessCommand();
  const actions = actionsFor(doc);
  const [key, setKey] = useState(() => actions[0] ? actionKey(actions[0]) : '');
  const selected = actions.find(action => actionKey(action) === key);
  const { register, handleSubmit, formState: { errors, isDirty } } = useForm({
    resolver: yupResolver(yup.object({
      units: yup.number().integer().min(1).max(selected?.max ?? 0).required(),
      reason: yup.string().trim().required().max(512),
    })), defaultValues: { units: 1, reason: '' },
  });

  function labelFor(action) {
    const label = t('shipping.actionLabel', { action: t(`shipping.${action.kind}`),
      allocation: allocationLabel(action.line, doc.lines, t), units: formatNumber(action.max), count: action.max });
    const multiple = action.event && actions.some(other => other !== action && other.kind === action.kind &&
      other.line.allocation_id === action.line.allocation_id);
    return multiple ? `${label} · ${action.event.reason} · ${action.reference.slice(0, 8)}` : label;
  }

  async function save(values) {
    if (locked || !selected) return;
    const result = await command.run(path, {
      ...values, allocation_id: selected.line.allocation_id, reference: selected.reference,
      expected_revision: selected.line.revision, kind: selected.kind,
    });
    if (result) {
      refresh();
      onRecorded?.();
    }
  }

  async function cancel() {
    if (!locked && window.confirm(t('shipping.confirmCancel')) &&
      await command.run(path.replace('/fulfilment', '/cancel-remainder'), {}, 'put')) onCancelled();
  }

  return <>
    <p role="status" className="mt-2">{t(`shipping.${doc.status}`)}{doc.cancelled && ` · ${t('sales.fulfilment.cancelled')}`}</p>
    {doc.lines.map((line) => <div key={line.allocation_id} className="mt-3 border-t ui-border-subtle pt-3">
      <h3 className="font-semibold break-words">{allocationLabel(line, doc.lines, t)}</h3>
      <p className="text-sm ui-text-secondary">{t('shipping.totals', Object.fromEntries(
        ['reserved', 'shipped', 'returned'].map(key => [key, formatNumber(line[key])]),
      ))}</p>
      {!doc.cancelled && line.reservable > 0 && <p className="text-sm ui-text-secondary">
        {t('shipping.eligible', { count: line.reservable, units: formatNumber(line.reservable) })}
      </p>}
      {line.events.length > 0 && <details className="mt-2 text-sm"><summary>{t('business.history')}</summary>
        <ul>{line.events.map((event) => <li key={event.operation_id}>{t(`shipping.${event.kind}`)} · {event.units} · {event.reason}</li>)}</ul>
      </details>}
    </div>)}
    {actions.length > 0 || isDirty ? <form onSubmit={handleSubmit(save)} className="mt-4 flex flex-wrap items-end gap-3">
      <div className="w-full min-w-0"><SearchableSelect label={t('shipping.action')}
        options={actions} value={selected ? key : ''} getKey={actionKey} onChange={setKey}
        placeholder={t('shipping.selectAction')} clearable={false} disabled={actions.length === 0}
        title={selected ? labelFor(selected) : undefined} getLabel={labelFor} /></div>
      <label>{t('shipping.units')}<input type="number" className="block w-24" min="1" max={selected?.max} step="1" required {...register('units')} /></label>
      <label>{t('shipping.reason')}<input className="block" required maxLength={512} {...register('reason')} /></label>
      <button className="page-action" disabled={locked || command.busy || !selected}>{t('shipping.record')}</button>
      {key && !selected && <p role="alert" className="w-full text-sm ui-text-secondary">{t('shipping.actionUnavailable')}</p>}
      {Object.keys(errors).length > 0 && <p role="alert">{t('business.invalid')}</p>}
    </form> : <p className="mt-3 text-sm ui-text-muted">{t('shipping.noActions')}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="page-action page-action-secondary" disabled={locked || command.busy} onClick={refresh}>{t('shipping.refresh')}</button>
      {doc.can_cancel && <button type="button" className="page-action page-action-secondary ui-text-danger" disabled={locked || command.busy} onClick={cancel}>{t('shipping.cancel')}</button>}
    </div>
    {command.error && <p role="alert" className="page-form-error">{command.error}</p>}
  </>;
}

export default function OrderFulfilment({ id, allocationRevision, onCancelled, onRecorded, summary = false, panelRef }) {
  const { t } = useTranslation();
  const path = `orders/${id}/fulfilment`;
  const [view, setView] = useState(null);
  const [request, setRequest] = useState(0);
  const key = JSON.stringify([path, request, allocationRevision]);
  const pending = view?.key !== key;
  const failed = !pending && view.failed;
  const doc = view?.path === path ? view.doc : null;
  function retry() { setRequest(previous => previous + 1); }
  function refresh() { setView(null); retry(); }

  useEffect(() => {
    let current = true;
    getRecord(path)
      .then((doc) => { if (current) setView({ key, path, doc, failed: false }); })
      .catch(() => {
        if (current) setView(previous => ({
          key, path, doc: previous?.path === path ? previous.doc : null, failed: true,
        }));
      });
    return () => { current = false; };
  }, [path, key]);
  const available = !pending && !failed && doc ? actionsFor(doc) : [];
  const canShip = available.some(action => action.kind === 'dispatch');
  const canReserve = available.some(action => action.kind === 'reserve');
  return <>
    {summary && <section className="page-panel p-4">
      <SectionHeader title={t('shipping.title')} />
      {failed ? <InlineError title={t('shipping.loadError')} onRetry={retry} /> : doc ?
        <p className="text-sm ui-text-secondary">{t(`shipping.${doc.status}`)}{doc.cancelled && ` · ${t('sales.fulfilment.cancelled')}`}</p> : <LoadingState />}
      <Link to="?section=production&step=fulfilment" className="page-action page-action-secondary mt-3">
        {t(canShip ? 'shipping.openDispatch' : canReserve ? 'shipping.openReserve' : 'shipping.open')}
      </Link>
    </section>}
    <section ref={panelRef} tabIndex={-1} hidden={summary} className="page-panel overflow-visible! p-5 sm:p-6" aria-label={t('shipping.title')}>
      <SectionHeader title={t('shipping.title')} />
      {failed && <InlineError title={t('shipping.loadError')} onRetry={retry} />}
      {doc ? <FulfilmentForm path={path} doc={doc} refresh={refresh} onCancelled={onCancelled} onRecorded={onRecorded} locked={pending || failed} />
        : !failed && <LoadingState />}
    </section>
  </>;
}
