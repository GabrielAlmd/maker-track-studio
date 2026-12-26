import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, CircleHelp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../hooks/useApi';
import { getPrinters } from '../services/printerService';
import { useFeatures } from '../contexts/featureState';
import SectionHeader from '../components/ui/SectionHeader';
import { useOnboardingPreference } from './preferences';

function countState(value, pending = false) {
  if (pending) return 'loading';
  return Number.isInteger(value) && value >= 0 ? (value > 0 ? 'done' : 'remaining') : 'unknown';
}

export default function SetupChecklist({ summary, summaryAvailable = true, summaryLoading = false, onRefresh }) {
  const { t } = useTranslation();
  const { features, loading: featureLoading, error: featureError } = useFeatures();
  const { scope, preference, update, reset } = useOnboardingPreference();
  const [openedScope, setOpenedScope] = useState(null);
  const opened = openedScope !== null && openedScope.scope === scope;
  const [showDetails, setShowDetails] = useState(false);
  const focusRequest = useRef(false);
  const toggleButton = useRef(null);
  const lastJob = countState(summary?.cost_stats?.calculated_jobs);
  const visible = opened || (!preference.dismissed && lastJob === 'remaining' && scope !== undefined);
  const fetchPrinters = useCallback(() => visible ? getPrinters('active', { localizedError: true }) : Promise.resolve(null), [visible]);
  const { data: printers, loading, error, refetch } = useApi(fetchPrinters);
  useEffect(() => {
    const refresh = () => { refetch(); onRefresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('maker-track-draft-scope-changed', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('maker-track-draft-scope-changed', refresh);
    };
  }, [refetch, onRefresh]);

  const current = summaryAvailable ? summary : null;
  const job = countState(current?.cost_stats?.calculated_jobs, summaryLoading);
  const filament = countState(current?.total_filaments);
  const purchase = countState(current?.total_purchases);
  const material = summaryLoading ? 'loading' : filament === 'done' || purchase === 'done' ? 'done'
    : filament === 'remaining' && purchase === 'remaining' ? 'remaining' : 'unknown';
  const printer = loading ? 'loading' : error || !Array.isArray(printers) ? 'unknown' : countState(printers.length);
  const steps = [
    ['printer', printer, '/printers', 'printer-cost-mode'],
    ['costs', job === 'done' || preference.reviewed ? 'done' : job, '/settings?section=calculations&onboarding=1', 'printer-cost-mode'],
    ['material', material, '/purchases', 'models-filaments'],
    ['model', countState(current?.total_models, summaryLoading), '/models', 'models-filaments'],
    ['job', job, '/print-jobs', 'first-print'],
  ];
  const completed = steps.filter(([, state]) => state === 'done').length;
  const next = steps.find(([, state]) => state === 'remaining');
  const unknown = steps.some(([, state]) => state === 'unknown');
  useEffect(() => {
    if (focusRequest.current) {
      toggleButton.current?.focus();
      focusRequest.current = false;
    }
  }, [visible]);

  if (!visible) return <button ref={toggleButton} type="button" className="w-fit text-sm ui-text-primary-action underline" onClick={() => { focusRequest.current = true; update({ dismissed: false }); setOpenedScope({ scope }); }}>{t('onboarding.open')}</button>;

  return <section className="page-panel" aria-labelledby="setup-title">
    <SectionHeader divided id="setup-title" title={t('onboarding.title')} description={t('onboarding.description')}>
      <button ref={toggleButton} type="button" className="page-action page-action-secondary shrink-0" onClick={() => { focusRequest.current = true; update({ dismissed: true }); setOpenedScope(null); }}>{t('onboarding.skip')}</button>
    </SectionHeader>
    <div className="section-padding space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id="setup-progress-label" role="status" className="text-sm font-medium ui-text-primary">{t('onboarding.progress', { count: completed })}</p>
        <progress aria-labelledby="setup-progress-label" className="recorded-progress" max={steps.length} value={completed} />
        {unknown && <button type="button" className="text-sm ui-text-primary-action underline" onClick={() => { refetch(); onRefresh(); }}>{t('common.retry')}</button>}
      </div>
      <button type="button" aria-expanded={showDetails} aria-controls="setup-steps" className="text-sm ui-text-primary-action underline" onClick={() => setShowDetails(value => !value)}>{t(showDetails ? 'onboarding.hideDetails' : 'onboarding.showDetails')}</button>
      <ol id="setup-steps" className="divide-y ui-divide-subtle">
        {steps.map(([id, state, to, article]) => {
          const Icon = state === 'done' ? CheckCircle2 : state === 'unknown' ? CircleHelp : Circle;
          const isNext = next?.[0] === id;
          const detail = showDetails || isNext;
          return <li key={id} aria-current={isNext ? 'step' : undefined} className="flex items-start gap-3 py-2">
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0 ui-text-primary-action" />
            <div className="min-w-0 flex-1">
              {isNext && <span className="block text-xs font-medium ui-text-muted">{t('onboarding.next')}</span>}
              <Link to={to} className="font-medium ui-text-primary-action underline">{t(`onboarding.steps.${id}.title`)}</Link>
              {detail && <p className="text-sm ui-text-muted">{t(`onboarding.steps.${id}.help`)}</p>}
              <div className="flex flex-wrap gap-x-3 text-sm">
                {id === 'material' && <Link className="ui-text-primary-action underline" to="/filaments">{t('onboarding.filaments')}</Link>}
                <Link aria-label={t('onboarding.help', { step: t(`onboarding.steps.${id}.title`) })} className="ui-text-primary-action underline" to={`/help/${article}/overview`}>{t('onboarding.helpAction')}</Link>
              </div>
            </div>
            <span className="text-sm ui-text-secondary shrink-0">{t(`onboarding.${state}`)}</span>
          </li>;
        })}
        {!featureLoading && !featureError && features?.sales_orders && <li className="flex flex-wrap items-start gap-3 py-3"><Circle aria-hidden="true" className="h-5 w-5 shrink-0 ui-text-muted" /><div className="flex-1 min-w-0"><Link to="/business/orders" className="font-medium ui-text-primary-action underline">{t('onboarding.steps.business.title')}</Link>{showDetails && <p className="text-sm ui-text-muted">{t('onboarding.steps.business.help')}</p>}<Link aria-label={t('onboarding.help', { step: t('onboarding.steps.business.title') })} to="/help/business-orders/overview" className="block text-sm ui-text-primary-action underline">{t('onboarding.helpAction')}</Link></div><span className="text-sm ui-text-secondary">{t('onboarding.optional')}</span></li>}
      </ol>
      <button type="button" className="text-sm ui-text-primary-action underline" onClick={reset}>{t('onboarding.reset')}</button>
    </div>
  </section>;
}
