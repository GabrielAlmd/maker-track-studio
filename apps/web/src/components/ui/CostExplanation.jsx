import { useTranslation } from 'react-i18next';
import { formatCurrencyFromCents, formatNumber, VALUE_FALLBACKS } from '../../utils/formatters';

export function CostFacts({ rows }) {
  return <dl className="space-y-1 text-sm">
    {rows.map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-3">
      <dt className="ui-text-secondary min-w-0">{label}</dt>
      <dd className="text-right tabular-nums break-words min-w-0">{value ?? VALUE_FALLBACKS.notRecorded}</dd>
    </div>)}
  </dl>;
}

export function CostComponents({ components }) {
  const { t } = useTranslation();
  return <CostFacts rows={[
    ['material_cents', 'dashboard.filament'], ['energy_cents', 'dashboard.electricity'],
    ['wear_cents', 'dashboard.machineWear'], ['labor_cents', 'dashboard.labor'],
    ['post_process_cents', 'costExplanation.postProcess'], ['other_cents', 'costExplanation.other'],
    ['total_cents', 'cost.total'],
  ].map(([key, label]) => [t(label), formatCurrencyFromCents(components?.[key], { fallback: VALUE_FALLBACKS.notCalculated })])} />;
}

export function CapturedConfig({ config, normalized = false }) {
  const { t } = useTranslation();
  if (!config) return <p>{t('costExplanation.missingInputs')}</p>;
  const advanced = !normalized && config.machine_cost_mode === 1;
  const keys = [
    'machine_cost_mode', 'electricity_cost_kwh', 'labor_cost_hour', 'filament_waste_factor',
    ...(advanced ? ['printer_purchase_cost', 'printer_upfront_cost', 'printer_annual_maintenance', 'printer_lifetime_years',
      'printer_uptime_percent', 'printer_power_watts', 'printer_buffer_factor'] : ['printer_wear_cost_hour']),
  ];
  return <CostFacts rows={keys.filter(key => config[key] != null).map(key => [
    t(key === 'electricity_cost_kwh' && (normalized || config.machine_cost_mode === 0) ? 'costSettings.electricityHour' : `costSettings.fields.${key}.label`),
    key === 'machine_cost_mode' && [0, 1].includes(config[key])
      ? t(config[key] === 0 ? 'costSettings.simple' : 'costSettings.advanced')
      : formatNumber(config[key], { maximumFractionDigits: 9 }),
  ])} />;
}

export default function CostExplanation({ children, label }) {
  const { t } = useTranslation();
  return <details className="mt-3 rounded-md border ui-border-subtle px-3 py-2 text-sm">
    <summary className="cursor-pointer font-medium ui-text-primary-action">{label ?? t('costExplanation.inspect')}</summary>
    <div className="mt-3 space-y-3">{children}</div>
  </details>;
}
