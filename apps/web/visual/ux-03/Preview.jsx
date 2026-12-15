import { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown, ArrowRight, Boxes, ChevronDown, CircleAlert, ClipboardList, Layers3,
  LayoutDashboard, Package, Printer, ReceiptText, Wallet,
} from 'lucide-react';

import i18n from '../../src/i18n';
import PageHeader from '../../src/components/ui/PageHeader';
import KpiCard from '../../src/components/ui/KpiCard';
import HelpTooltip from '../../src/components/ui/HelpTooltip';
import { EmptyState, LoadingState, StatusBadge } from '../../src/components/ui/PageState';
import { formatCurrencyFromCents, formatDate, formatDuration, formatWeight } from '../../src/utils/formatters';
import { copy, materialNames, modelNames } from './copy';
import { FdmPrinter, FilamentSpool, IconSheet } from './DomainIcons';
import { costParts, jobs, order, stock } from './fixture';

const pages = { dashboard: LayoutDashboard, production: Printer, business: ReceiptText };
const tones = { complete: 'success', partial: 'warning', planned: 'neutral' };
const choices = {
  direction: ['a', 'b', 'c'],
  theme: ['light', 'dark'],
  language: ['en', 'pt-PT'],
  scenario: ['populated', 'empty', 'loading', 'unavailable'],
  module: ['enabled', 'disabled'],
};
const labels = { en: 'English', 'pt-PT': 'Português' };
const money = formatCurrencyFromCents;

for (const [locale, resource] of Object.entries(copy)) {
  i18n.addResourceBundle(locale, 'translation', resource);
}

function usePreviewCopy() {
  const { t, i18n: locale } = useTranslation();
  const index = Number(locale.resolvedLanguage === 'pt-PT');
  return {
    t: (key, options) => t('preview.' + key, options),
    model: (id) => modelNames[id][index],
    material: (id) => materialNames[id][index],
  };
}

function date([day, hour = 12, minute = 0]) {
  return formatDate(new Date(2026, 11, day, hour, minute));
}

function ArrowLink({ to, children, primary = false }) {
  return <Link className={primary ? 'page-action' : 'preview-link'} to={to}>
    {children}<ArrowRight size={16} aria-hidden="true" />
  </Link>;
}

function Panel({ id, title, description, action, children }) {
  return <section className="preview-panel" aria-labelledby={id}>
    <header className="preview-section-heading">
      <div><h2 id={id} tabIndex={-1}>{title}</h2>{description && <p>{description}</p>}</div>
      {action}
    </header>
    {children}
  </section>;
}

function Progress({ accepted, required }) {
  const { t } = usePreviewCopy();
  const label = t('acceptedLabel', { accepted, required });
  return <div className="preview-progress">
    <strong>{label}</strong>
    <progress aria-label={label} max={required} value={accepted} />
  </div>;
}

function RecordedBar({ value, max, label }) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0 || value > max) return null;
  return <progress className="preview-recorded-bar" aria-label={label} value={value} max={max} />;
}

function JobTable({ records, path, filter, compact, dashboard = false }) {
  const { t, model } = usePreviewCopy();
  return <table role="table" className="preview-table" aria-labelledby={dashboard ? 'work' : 'runs'}>
    <thead role="rowgroup"><tr role="row">
      <th scope="col" role="columnheader">{t('job')}</th>
      <th scope="col" role="columnheader">{t('printer')}</th>
      <th scope="col" role="columnheader">{t('status')}</th>
      <th scope="col" role="columnheader" className="preview-number">{t('accepted')}</th>
      {!dashboard && <th scope="col" role="columnheader" className="preview-number">{t('cost')}</th>}
    </tr></thead>
    <tbody role="rowgroup">{records.map(job => <tr key={job.id} role="row">
      <th scope="row" role="rowheader">
        <Link className="preview-job-link" to={path('production', { ...(filter && { filter }), job: job.id }, '#job-detail')}>
          {model(job.model)} <span>{job.id}</span>
        </Link>
      </th>
      <td role="cell"><span className="preview-cell-label" aria-hidden="true">{t('printer')}</span><span className={compact ? 'preview-domain-label' : undefined}>
        {compact && <FdmPrinter size={16} aria-hidden="true" />}{job.printer}
      </span></td>
      <td role="cell"><StatusBadge tone={tones[job.status]}>{t(job.status)}</StatusBadge></td>
      <td role="cell" className="preview-number"><span className="preview-cell-label" aria-hidden="true">{t('accepted')}</span><span className={compact ? 'preview-job-quantity' : undefined}>
        {job.accepted == null ? `${t('unknownQuantity')} / ${job.required}` : `${job.accepted} / ${job.required}`}
        {compact && job.accepted !== job.required && <RecordedBar value={job.accepted} max={job.required}
          label={t('jobProgress', { id: job.id, accepted: job.accepted, required: job.required })} />}
      </span></td>
      {!dashboard && <td role="cell" className="preview-number"><span className="preview-cell-label" aria-hidden="true">{t('cost')}</span>{money(job.cost)}</td>}
    </tr>)}</tbody>
  </table>;
}

function StockPanel({ compact }) {
  const { t, material } = usePreviewCopy();
  return <Panel id="stock" title={t('stock')} description={t('stockBasis')}>
    <ul className="preview-stock">
      {stock.map(({ material: id, balance, minimum }) => <li key={id}>
        <div><strong className={compact ? 'preview-domain-label' : undefined}>
          {compact && <FilamentSpool size={16} aria-hidden="true" />}{material(id)}
        </strong>{minimum != null && <small>{t('threshold')} {formatWeight(minimum)}</small>}</div>
        <div className="preview-stock-value">
          {balance != null && <strong className="preview-number">{formatWeight(balance)}</strong>}
          <StatusBadge tone={balance == null ? 'neutral' : balance < minimum ? 'warning' : 'success'}>
            {t(balance == null ? 'unverified' : balance < minimum ? 'lowStock' : 'inStock')}
          </StatusBadge>
        </div>
      </li>)}
    </ul>
  </Panel>;
}

function CostBreakdown({ bars = false }) {
  const { t } = usePreviewCopy();
  const total = Object.values(costParts).reduce((sum, amount) => sum + amount, 0);
  return <div className="preview-cost-data">
    <p>{t('costBasis')}</p>
    <dl>{Object.entries(costParts).map(([label, amount]) => <div key={label}>
      <dt>{t(label)}</dt><dd className="preview-number">{money(amount)}</dd>
      {bars && <div className="preview-bar-track" aria-hidden="true"><span style={{ width: `${amount / total * 100}%` }} /></div>}
    </div>)}</dl>
  </div>;
}

function MetricStrip({ path, unavailable }) {
  const { t } = usePreviewCopy();
  return <div className="preview-metrics">
    <KpiCard label={t('jobCount')} value={jobs.length} note={t('jobNote')} icon={ClipboardList} to={path('production')} />
    <KpiCard label={t('acceptedCount')} value={110} note={t('acceptedNote')} icon={Boxes} to={path('production')} />
    <KpiCard label={t('cost')} value={money(unavailable ? null : 14164)} note={unavailable ? undefined : t('costNote')} icon={Wallet} to={path('dashboard', null, '#costs')} />
    <KpiCard label={t('lowStock')} value={1} note={t('lowStockNote')} icon={Package} to={path('dashboard', null, '#stock')} />
  </div>;
}

function NextAction({ title, description, children, action }) {
  const { t } = usePreviewCopy();
  return <section className="preview-next" aria-labelledby="next-heading">
    <span className="preview-next-icon"><ArrowRight size={21} aria-hidden="true" /></span>
    <div className="preview-next-copy">
      <p className="preview-next-label">{t('next')}</p>
      <h2 id="next-heading">{title}</h2>
      <p>{description}</p>
      {action}
    </div>
    {children}
  </section>;
}

function CompactCosts({ unavailable }) {
  const { t } = usePreviewCopy();
  const total = Object.values(costParts).reduce((sum, amount) => sum + amount, 0);
  return <Panel id="costs" title={t('costBreakdown')}>
    {unavailable ? <p className="preview-cost-unavailable">{t('unavailable')}</p> : <dl className="preview-cost-summary">
      {Object.entries(costParts).map(([label, amount]) => <div key={label}>
        <dt>{t(label)}</dt><dd className="preview-number">{money(amount)}</dd>
        <div className="preview-bar-track" aria-hidden="true"><span style={{ width: `${amount / total * 100}%` }} /></div>
      </div>)}
    </dl>}
    <details className="preview-disclosure preview-cost-disclosure">
      <summary>{t('costCoverage')} <ChevronDown size={16} aria-hidden="true" /></summary>
      <p>{t(unavailable ? 'missingCostBasis' : 'costBasis')}</p>
    </details>
  </Panel>;
}

function Dashboard({ guided, compact, unavailable, path }) {
  const { t, model } = usePreviewCopy();
  const outstanding = jobs.filter(job => job.status !== 'complete');
  return <>
    <PageHeader title={t('dashboard')} description={t('dashboardDescription')}>
      <span className="preview-period">{t('period')}</span>
    </PageHeader>
    {guided && <NextAction title={model(order.model)} description={t('workHelp')}
      action={<ArrowLink to={path('production', { filter: 'remaining' })} primary>{t('openJobs')}</ArrowLink>}>
      <Progress accepted={order.accepted} required={order.required} />
    </NextAction>}
    <MetricStrip path={path} unavailable={compact && unavailable} />
    <div className="preview-dashboard-grid">
      <div className="preview-stack">
        <Panel id="work" title={t('work')} description={guided || compact ? undefined : t('workHelp')}
          action={outstanding.length > 0 && <ArrowLink to={path('production', { filter: 'remaining' })}>{t(compact ? 'reviewJobs' : 'openJobs')}</ArrowLink>}>
          <JobTable records={outstanding} path={path} compact={compact} dashboard />
        </Panel>
        {compact ? <CompactCosts unavailable={unavailable} /> : guided ? <Panel id="costs" title={t('costBreakdown')}><CostBreakdown bars /></Panel>
          : <details className="preview-disclosure" id="costs">
          <summary>{t('showCost')} <ChevronDown size={16} aria-hidden="true" /></summary>
          <CostBreakdown />
        </details>}
      </div>
      <StockPanel compact={compact} />
    </div>
  </>;
}

function JobDetail({ job }) {
  const { t, model, material } = usePreviewCopy();
  return <Panel id="job-detail" title={model(job.model)} description={`${job.id} · ${job.printer}`}>
    <div className="preview-detail">
      <StatusBadge tone={tones[job.status]}>{t(job.status)}</StatusBadge>
      {job.accepted == null ? <p>{t('unknownQuantity')}</p> : <Progress accepted={job.accepted} required={job.required} />}
      <dl className="preview-values">
        <div><dt>{t('materialCost')}</dt><dd>{material(job.material)}</dd></div>
        <div><dt>{t('duration')}</dt><dd>{formatDuration(job.minutes)}</dd></div>
        <div><dt>{t('cost')}</dt><dd>{money(job.cost)}</dd></div>
        <div><dt>{t('recorded')}</dt><dd>{date(job.date)}</dd></div>
      </dl>
    </div>
  </Panel>;
}

function Production({ guided, compact, unavailable, path, params }) {
  const { t, model } = usePreviewCopy();
  const filter = params.get('filter') === 'remaining' ? 'remaining' : 'all';
  const source = unavailable ? jobs.map(job => job.id === 'PJ-1047' ? { ...job, accepted: null, cost: null, status: 'jobUnknown' } : job) : jobs;
  const records = filter === 'all' ? source : source.filter(job => job.status !== 'complete');
  const selected = source.find(job => job.id === params.get('job'));
  return <>
    <PageHeader icon={compact ? ClipboardList : undefined} title={t('production')} description={t('productionDescription')}>
      <span className="preview-period">{t('period')}</span>
    </PageHeader>
    {guided && <NextAction title={model(order.model)} description={t('runNote')}
      action={<ArrowLink to={path('production', { job: 'PJ-1046' }, '#job-detail')} primary>{t('reviewJob')}</ArrowLink>}>
      <Progress accepted={order.accepted} required={order.required} />
    </NextAction>}
    {selected && <JobDetail job={selected} />}
    <Panel id="runs" title={t('runs')} description={t('origin')}
      action={<div className="preview-filters">
        {['all', 'remaining'].map(key => <Link className="page-action page-action-secondary" key={key}
          aria-current={filter === key ? 'true' : undefined} to={path('production', { filter: key }, '#runs')}>{t(key)}</Link>)}
      </div>}>
      {guided ? <ul className="preview-job-list">
        {records.map(job => <li key={job.id}>
          <div className="preview-job-name">
            <Link className="preview-job-link" to={path('production', { job: job.id, filter }, '#job-detail')}>
              {model(job.model)} <span>{job.id} · {job.printer}</span>
            </Link>
            <StatusBadge tone={tones[job.status]}>{t(job.status)}</StatusBadge>
          </div>
          <Progress accepted={job.accepted} required={job.required} />
          <div className="preview-job-cost"><small>{t('cost')}</small><strong className="preview-number">{money(job.cost)}</strong></div>
        </li>)}
      </ul> : <JobTable records={records} path={path} filter={filter} compact={compact} />}
    </Panel>
  </>;
}

function OrderProgress({ guided, compact, accepted }) {
  const { t } = usePreviewCopy();
  return <Panel id="fulfilment" title={t('orderProgress')} description={t('progressHelp')}
    action={<HelpTooltip label={t('orderProgress')}>{t('acceptedHelp')}</HelpTooltip>}>
    {guided && <div className="preview-detail"><Progress accepted={order.accepted} required={order.required} /></div>}
    <dl className="preview-stages">
      {[['required', order.required], ['acceptedStage', accepted], ['reserved', order.reserved], ['shipped', order.shipped]].map(([label, count]) =>
        <div key={label}><dt>{t(compact && label === 'acceptedStage' ? 'acceptedAgainstOrdered' : label)}</dt><dd className="preview-number">{count == null ? t('unknownQuantity') : t('quantity', { count })}
          {compact && label === 'acceptedStage' && <RecordedBar value={count} max={order.required}
            label={t('orderAccepted', { id: order.id, accepted: count, required: order.required })} />}
        </dd></div>)}
    </dl>
  </Panel>;
}

function OrderFinance() {
  const { t } = usePreviewCopy();
  return <Panel id="finance" title={t('finance')} action={<StatusBadge tone="primary">{t('partPaid')}</StatusBadge>}>
    <dl className="preview-money">
      {['total', 'received', 'outstanding'].map(key =>
        <div key={key}><dt>{t(key)}</dt><dd className="preview-number">{money(order[key])}</dd></div>)}
    </dl>
  </Panel>;
}

function OrderActivity({ guided, unavailable }) {
  const { t } = usePreviewCopy();
  const events = [['eventReserved', 12], ['eventAccepted', 12], ['eventPaid', 10], ['eventConfirmed', 9]];
  return <Panel id="activity" title={t('activity')}>
    <ol role="list" className={guided ? 'preview-timeline' : 'preview-activity'}>
      {events.filter(([event]) => !unavailable || event !== 'eventAccepted').map(([event, day]) => <li key={event}>
        <span>{t(event)}{event === 'eventPaid' && ` · ${money(order.received)}`}</span>
        <time dateTime={`2026-12-${String(day).padStart(2, '0')}`}>{date([day])}</time>
      </li>)}
    </ol>
  </Panel>;
}

function Business({ guided, compact, unavailable, path }) {
  const { t, model } = usePreviewCopy();
  const accepted = unavailable ? null : order.accepted;
  const nextRun = compact && accepted != null && accepted < order.required
    ? jobs.find(job => order.linkedJobs.includes(job.id) && job.status === 'planned')
    : null;
  return <>
    <p className="preview-breadcrumb">{t('business')} <span aria-hidden="true">/</span> <b>{order.id}</b></p>
    <PageHeader title={model(order.model)} description={`${order.customer} · ${t('businessDescription')}`}>
      <StatusBadge tone="success">{t('confirmed')}</StatusBadge>
    </PageHeader>
    {guided ? <NextAction title={t('reviewProduction')} description={t('runNote')}
      action={<ArrowLink to={path('production', { filter: 'remaining' })} primary>{t('openJobs')}</ArrowLink>} />
      : (!compact || nextRun) && <section className="preview-order-action"><span><strong>{t('next')}</strong> {t('reviewProduction')}</span>
        <ArrowLink to={nextRun ? path('production', { job: nextRun.id, filter: 'remaining' }, '#job-detail') : path('production', { filter: 'remaining' })}>
          {t(nextRun ? 'reviewJob' : 'openJobs')}</ArrowLink></section>}
    <div className="preview-order-grid">
      <OrderProgress guided={guided} compact={compact} accepted={accepted} />
      <OrderFinance />
      <OrderActivity guided={guided} unavailable={unavailable} />
    </div>
  </>;
}

function PreviewState({ page, scenario }) {
  const { t } = usePreviewCopy();
  const Icon = pages[page];
  if (scenario === 'loading') {
    return <><PageHeader title={t(page)} /><div className="preview-panel"><LoadingState label={t('loadingData')} /></div></>;
  }
  if (page !== 'dashboard') {
    return <><PageHeader title={t(page)} /><div className="preview-panel">
      <EmptyState icon={Icon} title={t(page === 'production' ? 'emptyJobs' : 'emptyOrder')}
        description={t(page === 'production' ? 'emptyJobsDetail' : 'emptyOrderDetail')} />
    </div></>;
  }
  return <><PageHeader title={t('dashboard')} />
    <div className="preview-panel"><EmptyState icon={Printer} title={t('firstTitle')} description={t('firstDetail')}
      action={<a className="page-action" href="#setup">{t('setup')}<ArrowDown size={16} aria-hidden="true" /></a>} /></div>
    <Panel id="setup" title={t('setup')}>
      <div className="preview-detail">
        <p>{t('machineMode')} <StatusBadge tone="primary">{t('advanced')}</StatusBadge>
          <HelpTooltip label={t('machineMode')}>{t('machineHelp')}</HelpTooltip></p>
      </div>
    </Panel>
  </>;
}

function Navigation({ page, businessEnabled, path, compact }) {
  const { t } = usePreviewCopy();
  const links = Object.entries(pages).filter(([key]) => businessEnabled || key !== 'business')
    .map(([key, icon]) => {
      const Icon = compact && key === 'production' ? ClipboardList : icon;
      return <Link key={key} to={path(key, null, '#workspace')} aria-current={key === page ? 'page' : undefined}>
        <Icon size={17} aria-hidden="true" />{t(key)}
      </Link>;
    });
  return <aside className="preview-sidebar">
    <Link to={path('dashboard')} className="preview-brand">
      <img src="/MakerTrackStudio-fav.png" width="36" height="36" alt="" />
      <span>Maker Track Studio</span>
    </Link>
    <nav className="preview-desktop-nav" aria-label={t('navigation')}>{links}</nav>
    <details className="preview-mobile-nav" key={page}>
      <summary>{t('menu')}<ChevronDown size={16} aria-hidden="true" /></summary>
      <nav aria-label={t('navigation')}>{links}</nav>
    </details>
    <p className="preview-local"><Layers3 size={15} aria-hidden="true" />{t('local')}</p>
  </aside>;
}

export default function Preview() {
  const [params, setParams] = useSearchParams();
  const { hash, key } = useLocation();
  const { t } = usePreviewCopy();
  const settings = Object.fromEntries(Object.entries(choices).map(([key, options]) => [
    key, options.includes(params.get(key)) ? params.get(key) : options[0],
  ]));
  const { direction, theme, language, scenario, module } = settings;
  const requested = params.get('screen');
  const page = Object.hasOwn(pages, requested) && (requested !== 'business' || module === 'enabled') ? requested : 'dashboard';
  const guided = direction === 'b';
  const compact = direction === 'c';
  const unavailable = compact && scenario === 'unavailable';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
    void i18n.changeLanguage(language);
  }, [theme, language]);

  useEffect(() => {
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.querySelector('summary').focus();
    } else {
      target.focus();
    }
    target.scrollIntoView();
  }, [hash, key]);

  const path = (screen, options, hash = '') => '?' + new URLSearchParams({ ...settings, screen, ...options }) + hash;
  const change = (key, value) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next);
  };
  const screen = { dashboard: Dashboard, production: Production, business: Business };
  const Screen = screen[page];

  if (requested === 'icons') return <IconSheet />;

  return <>
    <div className="preview-controls">
      <strong><CircleAlert size={16} aria-hidden="true" />{t('preview')}</strong>
      {Object.entries(choices).map(([key, options]) => <label key={key}>
        <span>{t(key)}</span>
        <select value={settings[key]} onChange={event => change(key, event.target.value)}>
          {options.map(value => <option key={value} value={value}>{labels[value] || t(value)}</option>)}
        </select>
      </label>)}
    </div>
    <div className={`preview-app ${guided ? 'preview-guided' : compact ? 'preview-compact' : 'preview-operational'}`}>
      <a className="preview-skip" href="#workspace">{t('skip')}</a>
      <Navigation page={page} businessEnabled={module === 'enabled'} path={path} compact={compact} />
      <main id="workspace" tabIndex={-1}>
        <div className="preview-content">
          {!['empty', 'loading'].includes(scenario) ?
            <Screen guided={guided} compact={compact} unavailable={unavailable} path={path} params={params} /> : <PreviewState page={page} scenario={scenario} />}
        </div>
      </main>
    </div>
  </>;
}
