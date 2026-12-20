import { useTranslation } from 'react-i18next';
import CostExplanation, { CapturedConfig, CostComponents, CostFacts } from '../../../components/ui/CostExplanation';
import { formatCurrency, formatCurrencyFromCents, formatDate, formatDuration, formatNumber, formatWeight } from '../../../utils/formatters';

export default function EstimateExplanation({ item, saved = false }) {
  const { t } = useTranslation();
  if (!item) return null;
  const { estimate, assumptions, sources } = item;
  const mix = assumptions?.printer_basis === 'planned_mix';
  const components = estimate?.line_components ?? (sources?.calculator_version === 1 ? estimate : undefined);
  return <CostExplanation>
    <p>{t(saved ? 'costExplanation.savedEstimate' : 'costExplanation.previewEstimate')}</p>
    <CostFacts rows={[
      [t('costExplanation.basis'), t(mix ? 'business.plannedPrinterMix' : assumptions?.printer_id ? 'business.machineEstimate' : assumptions?.printer_basis === 'global' || (assumptions && sources?.calculator_version === 1) ? 'business.quickAppCosts' : 'common.notRecorded')],
      [t('costExplanation.calculator'), sources?.calculator_version],
      [t('costExplanation.captured'), sources?.captured_at ? formatDate(sources.captured_at, { includeTime: true }) : undefined],
      [t('business.quantity'), formatNumber(item.quantity)],
      ...(saved && sources?.calculator_version !== 1 ? [[t('costExplanation.unitCost'), formatCurrencyFromCents(estimate?.unit_cents)]] : []),
      ...(saved && !estimate?.line_components ? [[t('costExplanation.lineCost'), formatCurrencyFromCents(estimate?.total_cents)]] : []),
    ]} />
    {mix && <p>{t('costExplanation.weighted')}</p>}
    {components ? <>
      <h3 className="font-medium">{t(sources?.calculator_version >= 2 ? 'costExplanation.lineComponents' : 'costExplanation.unitComponents')}</h3>
      <CostComponents components={sources?.calculator_version >= 2 ? components : { ...components, total_cents: estimate.unit_cents }} />
    </> : <p>{t('costExplanation.missingInputs')}</p>}
    {assumptions && <CostFacts rows={[
      ...(!mix ? [[t('costExplanation.timePerAttempt'), formatDuration(assumptions.print_time_minutes)]] : []),
      [t('costExplanation.capturedLabor'), formatNumber(assumptions.labor_hours, { maximumFractionDigits: 5 })],
    ]} />}
    {assumptions?.materials?.map((row, index) => <div key={index} className="border-t ui-border-subtle pt-2">
      <h3 className="font-medium">{sources?.materials?.[index]?.name ?? t('common.notRecorded')}</h3>
      <CostFacts rows={[
        [t('costExplanation.consumption'), formatWeight(row.weight_g)],
        [t('costExplanation.waste'), formatWeight(row.waste_g)],
        [t('costExplanation.rate'), formatCurrency(sources?.materials?.[index]?.price_eur_per_kg, { maximumFractionDigits: 6 })],
      ]} />
    </div>)}
    {mix ? assumptions.printer_mix?.map((row) => {
      const printer = sources?.printers?.find(source => source.printer_id === row.printer_id);
      return <div key={row.printer_id} className="border-t ui-border-subtle pt-2">
        <h3 className="font-medium">{printer?.printer_name ?? t('common.notRecorded')}</h3>
        <CostFacts rows={[
          [t('costExplanation.mixUnits'), formatNumber(row.mix_units)],
          [t('production.attempted'), formatNumber(row.attempted)],
          [t('production.accepted'), formatNumber(row.accepted)],
          [t('costExplanation.timePerAttempt'), formatDuration(row.minutes_per_attempt)],
          ...(row.plate_share_weight ? [[t('costExplanation.plateShare'), `${formatNumber(row.plate_share_weight)} / ${formatNumber(row.plate_total_weight)}`]] : []),
        ]} />
        <CapturedConfig config={printer?.config} />
      </div>;
    }) : <>
      {sources?.printer_name && <h3 className="font-medium">{sources.printer_name}</h3>}
      <CapturedConfig config={sources?.config} normalized={sources?.calculator_version === 1 && !assumptions?.printer_id} />
    </>}
  </CostExplanation>;
}
