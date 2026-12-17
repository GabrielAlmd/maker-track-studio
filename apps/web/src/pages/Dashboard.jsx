import StockWarnings from '../components/StockWarnings';
import { productionCostRows } from '../components/productionCostRows';
import PageHeader from '../components/ui/PageHeader';
import ComparisonBar from '../components/ui/ComparisonBar';
import SectionHeader from '../components/ui/SectionHeader';
import { FilamentSpool } from '../components/ui/DomainIcons';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, ChevronRight, Euro, FileSpreadsheet, Layers, ClipboardList, ShoppingCart, WalletCards, Weight } from 'lucide-react';
import { getDashboardSummary } from '../services/printJobService';
import { VALUE_FALLBACKS, formatCurrency, formatDate, formatNumber, formatProductionCost, formatWeight, isFiniteNumber, toFiniteNumber } from '../utils/formatters';
import { EmptyState, InlineError, TableSkeleton, StatusBadge } from '../components/ui/PageState';
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../contexts/featureState';
import { dashboardContributions } from '../modules';

import KpiCard from '../components/ui/KpiCard';

function formatLaborHours(value) {
  const formatted = formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1, fallback: VALUE_FALLBACKS.notRecorded });
  return isFiniteNumber(value) ? `${formatted} h` : formatted;
}

function savedPrinterName(name, t) {
  // The dashboard projection uses English sentinels for absent snapshots.
  if (!name || name === 'Not assigned') return t('dashboard.notAssigned');
  if (name === 'Printer unavailable') return t('dashboard.printerUnavailable');
  return name;
}

function jobStatus(cost, t) {
  if (cost?.state === 'calculated') return t('dashboard.costCalculated');
  if (cost?.state === 'not_calculated') return t('common.notCalculated');
  return t('common.dataUnavailable');
}

function costPresentation(stats, t) {
  const calculatedJobs = isFiniteNumber(stats?.calculated_jobs) ? Number(stats.calculated_jobs) : null;
  const hasCalculatedCosts = calculatedJobs !== null && calculatedJobs > 0;
  return {
    value: (cents, euros) => hasCalculatedCosts
      ? formatProductionCost(cents, euros)
      : VALUE_FALLBACKS.notCalculated,
    note: hasCalculatedCosts
      ? t('dashboard.basedOn', { count: calculatedJobs })
      : t('dashboard.noCalculated'),
  };
}

function CostBreakdown({ stats, costs }) {
  const { t } = useTranslation();
  const rows = productionCostRows(t, stats?.components_cents, {
    filament_cost: stats?.total_filament_cost,
    electricity_cost: stats?.total_electricity_cost,
    wear_cost: stats?.total_wear_cost,
    labor_cost: stats?.total_labor_cost,
  });
  const cents = stats?.components_cents;
  const total = cents ? cents.total_cents : stats?.total_cost;
  const basis = stats?.actual_cost_cents != null
    ? t(stats.legacy_estimate_cents != null ? 'dashboard.mixedCostBasis' : 'production.actualCost')
    : t('dashboard.estimatedCostHeading');
  return <section className="dashboard-secondary-panel" aria-labelledby="cost-breakdown-title">
    <SectionHeader divided id="cost-breakdown-title" title={t('dashboard.costBreakdown')}
      description={stats?.calculated_jobs > 0 ? t('dashboard.costCoverage', { basis, jobs: costs.note }) : undefined} />
    <dl className="dashboard-breakdown-list">
      {rows.map(([label, amountCents, euros]) => <div key={label} className="dashboard-breakdown-row">
        <dt>{label}</dt>
        <dd className="comparison-value">
          {stats?.calculated_jobs > 0
            ? <ComparisonBar value={cents ? amountCents : euros} total={total}>{costs.value(amountCents, euros)}</ComparisonBar>
            : costs.value(amountCents, euros)}
        </dd>
      </div>)}
    </dl>
  </section>;
}

function InventoryPanel({ summary }) {
  const { t } = useTranslation();
  const rows = [
    { label: t('dashboard.models'), value: summary?.total_models, to: '/models', icon: <Boxes className="h-4 w-4" aria-hidden="true" />, tone: 'blue' },
    { label: t('dashboard.filaments'), value: summary?.total_filaments, to: '/filaments', icon: <FilamentSpool className="h-4 w-4" aria-hidden="true" />, tone: 'cyan' },
    { label: t('dashboard.purchases'), value: summary?.total_purchases, to: '/purchases', icon: <ShoppingCart className="h-4 w-4" aria-hidden="true" />, tone: 'orange' },
  ];
  return <section className="dashboard-secondary-panel" aria-labelledby="inventory-title">
    <SectionHeader divided id="inventory-title" title={t('dashboard.inventory')} />
    <div className="dashboard-inventory-list">
      {rows.map(({ label, value, to, icon, tone }) => <Link key={label} to={to} className="dashboard-inventory-row" data-tone={tone}>
        <span className="dashboard-inventory-label">{icon}{label}</span>
        <span className="dashboard-inventory-value">{formatNumber(value, { fallback: VALUE_FALLBACKS.unknown })}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
      </Link>)}
    </div>
  </section>;
}

function ExpensesPanel({ expenses }) {
  const { t } = useTranslation();
  const total = toFiniteNumber(expenses?.total_expenses);
  const rows = [
    [t('dashboard.printerAcquisition'), expenses?.printer_cost],
    [t('dashboard.filamentPurchases'), expenses?.filament_cost],
    [t('dashboard.spareParts'), expenses?.spare_parts_cost],
    [t('dashboard.additionalExpenses'), expenses?.additional_cost],
    [t('dashboard.otherExpenses'), expenses?.other_cost],
  ];
  return <section className="dashboard-expenses-panel" aria-labelledby="expenses-title">
    <SectionHeader divided id="expenses-title" title={t('dashboard.expenses')} description={t('dashboard.expensesHelp')}>
      <WalletCards className="dashboard-panel-icon" aria-hidden="true" />
    </SectionHeader>
    <div className="dashboard-expenses-total"><span>{t('dashboard.totalExpenses')}</span><strong>{formatCurrency(total)}</strong></div>
    {total == null ? null : total === 0 ? <EmptyState icon={WalletCards} title={t('dashboard.noExpenses')} description={t('dashboard.noExpensesHelp')} /> : <dl className="dashboard-breakdown-list">
      {rows.map(([label, amount]) => <div key={label} className="dashboard-breakdown-row">
        <dt>{label}</dt>
        <dd className="comparison-value">
          <ComparisonBar value={amount} total={total}>{formatCurrency(amount)}</ComparisonBar>
        </dd>
      </div>)}
    </dl>}
  </section>;
}

function Dashboard() {
  const { t } = useTranslation();
  const { features } = useFeatures();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchSummary = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setSummary(await getDashboardSummary());
    } catch (err) {
      setError(err?.message || t('dashboard.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => { fetchSummary(); }, [fetchSummary]);

  const costStats = summary?.cost_stats;
  const recentJobs = summary?.recent_print_jobs ?? [];
  const costs = costPresentation(costStats, t);
  const hasActualCost = costStats?.actual_cost_cents != null;
  const hasRecentActualCost = recentJobs.some(job => job.cost?.basis === 'actual');
  const costHeading = hasRecentActualCost ? t('dashboard.productionCostHeading') : t('dashboard.estimatedCostHeading');
  const businessSections = dashboardContributions(features).map((contribution) => <contribution.Component key={contribution.id} DashboardSectionHeading={SectionHeader} />);
  const isFirstRun = summary && [summary.total_models, summary.total_filaments, summary.total_purchases, summary.total_print_jobs].every((value) => toFiniteNumber(value) === 0);

  return <div>
    <PageHeader title={t('dashboard.title')} description={t('dashboard.description')} />

    {error && <div className="mb-6"><InlineError title={t('dashboard.loadError')} message={summary ? t('common.existingDataSafe') : error} onRetry={fetchSummary} /></div>}
    {loading && !summary ? <div className="page-panel"><TableSkeleton columns={4} label={t('dashboard.loading')} /></div> : <div className="dashboard-content">
      {summary && <>
        {isFirstRun && <section className="page-panel p-6" aria-labelledby="migration-first-run-title"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><FileSpreadsheet className="mt-0.5 h-6 w-6 ui-text-primary-action" aria-hidden="true" /><div><h2 id="migration-first-run-title" className="font-semibold ui-text-primary">{t('migration.firstRunTitle')}</h2><p className="mt-1 text-sm ui-text-muted">{t('migration.firstRunHelp')}</p></div></div><Link to="/settings?section=migration" className="page-action shrink-0">{t('migration.firstRunAction')}</Link></div></section>}
        <SectionHeader id="production-dashboard-title" title={t('dashboard.production')} description={t('dashboard.productionHelp')} />
        <section className="dashboard-kpi-grid" aria-label={t('dashboard.overview')}>
          <KpiCard label={t('dashboard.printJobs')} value={formatNumber(summary?.total_print_jobs, { fallback: VALUE_FALLBACKS.unknown })} tone="blue" icon={ClipboardList} to="/print-jobs" />
          <KpiCard label={t('dashboard.unitsPrinted')} value={formatNumber(costStats?.total_units_printed, { fallback: VALUE_FALLBACKS.unknown })} tone="blue" icon={Layers} to="/print-jobs" />
          <KpiCard label={t('dashboard.filamentUsed')} value={formatWeight(costStats?.total_filament_weight_g, { fallback: VALUE_FALLBACKS.unknown })} tone="cyan" icon={Weight} to="/print-jobs" />
          <KpiCard label={t(hasActualCost ? 'production.actualCost' : 'dashboard.estimatedCost')}
            value={hasActualCost ? formatProductionCost(costStats.actual_cost_cents) : costs.value(costStats?.components_cents?.total_cents, costStats?.total_cost)}
            tone="green" icon={Euro} to="/print-jobs"
            note={hasActualCost && costStats?.legacy_estimate_cents != null
              ? `${t('dashboard.estimatedCost')}: ${formatProductionCost(costStats.legacy_estimate_cents)}` : costs.note} />
        </section>

      </>}

      {businessSections}

      {summary && <div className="dashboard-secondary-grid">
        <CostBreakdown stats={costStats} costs={costs} />
        <InventoryPanel summary={summary} />
      </div>}

      <StockWarnings />

      {summary && <>
        <ExpensesPanel expenses={summary?.expenses} />

        <section className="page-panel" aria-labelledby="recent-print-jobs-title">
          <SectionHeader divided id="recent-print-jobs-title" title={t('dashboard.recent')}>
            <Link to="/print-jobs" className="text-sm ui-text-primary-action hover:ui-text-primary-action">{t('dashboard.viewAll')}</Link>
          </SectionHeader>
          {recentJobs.length === 0 ? <EmptyState icon={ClipboardList} title={t('dashboard.noJobs')} description={t('dashboard.noJobsHelp')} action={<Link to="/print-jobs" className="page-action">{t('dashboard.addFirst')}</Link>} /> : <div className="overflow-x-auto">
            <table className="dashboard-responsive-table min-w-full divide-y ui-divide-subtle">
              <thead className="ui-surface-nested"><tr>
                {[t('dashboard.model'), t('dashboard.printer'), t('dashboard.date'), t('dashboard.unitsPrinted'), t('dashboard.laborHeading'), costHeading, t('dashboard.costStatus')].map((heading, index) => <th key={heading} className={`px-6 py-3 text-xs font-medium ui-text-muted uppercase tracking-wider ${[3, 4, 5].includes(index) ? 'text-right' : 'text-left'}`}>{heading}</th>)}
              </tr></thead>
              <tbody className="ui-surface-card divide-y ui-divide-subtle">
                {recentJobs.map((job) => <tr key={job.id} className="hover:ui-surface-hover">
                  <td data-label={t('dashboard.model')} className="px-6 py-4 whitespace-nowrap text-sm font-medium ui-text-primary">
                    {job.model?.state === 'assigned' && job.model?.id ? <Link to="/models" className="ui-text-primary-action hover:ui-text-primary-action hover:underline">{job.model.name}</Link> : (job.model?.name ?? job.model_name ?? VALUE_FALLBACKS.dataUnavailable)}
                  </td>
                  <td data-label={t('dashboard.printer')} className="px-6 py-4 whitespace-nowrap text-sm ui-text-secondary">
                    <span>
                      {job.actual_printer_name || savedPrinterName(job.printer_name, t)}
                      {job.actual_printer_name
                        ? <span className="block text-xs">{t('dashboard.recordedRunPrinter')}</span>
                        : job.printer_id && job.printer_name && <span className="block text-xs">{t('dashboard.savedJobAssignment')}</span>}
                    </span>
                  </td>
                  <td data-label={t('dashboard.date')} className="px-6 py-4 whitespace-nowrap text-sm ui-text-secondary">{formatDate(job.print_date)}</td>
                  <td data-label={t('dashboard.unitsPrinted')} className="px-6 py-4 whitespace-nowrap text-right text-sm ui-text-secondary tabular-nums">{formatNumber(job.units_printed, { fallback: VALUE_FALLBACKS.dataUnavailable })}</td>
                  <td data-label={t('dashboard.laborHeading')} className="px-6 py-4 whitespace-nowrap text-right text-sm ui-text-secondary tabular-nums">{formatLaborHours(job.labor_hours)}</td>
                  <td data-label={costHeading} className="px-6 py-4 whitespace-nowrap text-right text-sm ui-text-secondary tabular-nums">
                    <span>
                      {formatProductionCost(job.cost?.total_cents, job.cost?.total ?? job.estimated_cost)}
                      {job.cost?.basis === 'actual' && <span className="block text-xs">{t('production.actualCost')}</span>}
                      {job.cost?.state === 'calculated' && job.cost?.basis === 'estimate' && hasRecentActualCost &&
                        <span className="block text-xs">{t('dashboard.estimatedCostHeading')}</span>}
                    </span>
                  </td>
                  <td data-label={t('dashboard.costStatus')} className="px-6 py-4 whitespace-nowrap text-sm ui-text-secondary"><StatusBadge>{jobStatus(job.cost, t)}</StatusBadge></td>
                </tr>)}
              </tbody>
            </table>
          </div>}
        </section>
      </>}
    </div>}
  </div>;
}

export default Dashboard;
