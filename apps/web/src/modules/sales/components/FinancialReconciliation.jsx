import { useTranslation } from 'react-i18next';
import ComparisonBar from '../../../components/ui/ComparisonBar';
import { formatCurrencyFromCents, formatNumber, formatPercentage } from '../../../utils/formatters';

export default function FinancialReconciliation({ totals }) {
  const { t } = useTranslation();
  const money = formatCurrencyFromCents;
  const coverage = t('reconciliation.coverage', { covered: formatNumber(totals.covered_orders), total: formatNumber(totals.orders) });
  const groups = [
    ['terms', [
      ['gross', money(totals.agreed_gross_cents)],
      ['payable', money(totals.payable_cents)],
      ['dispatched', formatNumber(totals.dispatched_units)],
      ['returned', formatNumber(totals.returned_units)],
      ['cancelled', formatNumber(totals.cancelled_orders)],
    ]],
    ['payments', [
      ['receipts', money(totals.receipts_cents)],
      ['refunds', money(totals.refunds_cents)],
      ['netPaid', money(totals.net_paid_cents)],
      ['balance', money(totals.balance_cents)],
    ]],
    ['profitability', [
      ['coveredPayable', money(totals.covered_payable_cents)],
      ['cost', money(totals.covered_cost_cents)],
      ['profit', money(totals.covered_profit_cents)],
      ['margin', formatPercentage(totals.covered_margin_basis_points == null ? null : totals.covered_margin_basis_points / 100, { fractionDigits: 2 })],
    ]],
  ];

  return <section className="page-panel p-5" aria-labelledby="v2-finance-title">
    <h2 id="v2-finance-title" className="text-lg font-semibold">{t('reconciliation.title')}</h2>
    <p className="mt-1 text-sm ui-text-muted">{t('reconciliation.scope')}</p>
    <div className="mt-4 grid gap-5 lg:grid-cols-3">
      {groups.map(([group, metrics]) => <div key={group}>
        <h3 className="font-medium">{t(`reconciliation.${group}`)}</h3>
        {group === 'profitability' && <div className="comparison-value mt-1 text-sm ui-text-muted">
          <ComparisonBar value={totals.covered_orders} total={totals.orders}>{coverage}</ComparisonBar>
        </div>}
        <dl className="mt-2 space-y-1 text-sm">{metrics.map(([key, value]) => <div key={key} className="flex items-baseline justify-between gap-3">
          <dt className="ui-text-secondary">{t(`reconciliation.${key}`)}</dt>
          <dd className="tabular-nums text-right">{value}</dd>
        </div>)}</dl>
      </div>)}
    </div>
  </section>;
}
