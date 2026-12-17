import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ProductionModal from '../../../components/ProductionModal';
import Modal from '../../../components/ui/Modal';
import { InlineError, LoadingState } from '../../../components/ui/PageState';
import { useEstimateStock } from '../../../hooks/useEstimateStock';
import { useApi } from '../../../hooks/useApi';
import { getFilaments } from '../../../services/filamentService';
import { getModel, getModels } from '../../../services/modelService';
import { getPrinters } from '../../../services/printerService';
import { getPrintJob } from '../../../services/printJobService';
import { createOrderProductionJob, getOrderProductionPlan } from '../services/salesService';

export default function OrderProductionEditor({ orderId, line, jobId, onClose, onSaved }) {
  const { t } = useTranslation();
  const [reviewedPlan, setReviewedPlan] = useState(null);
  const load = useCallback(async () => {
    const [context, filaments, printers] = await Promise.all([
      jobId ? getPrintJob(jobId) : getOrderProductionPlan(orderId, line.sales_order_item_id),
      getFilaments(), getPrinters(jobId ? 'all' : 'active'),
    ]);
    const models = jobId ? await getModels() : [await getModel(context.model_id)];
    return { context, filaments, printers, models };
  }, [orderId, line, jobId]);
  const { data, loading, error, refetch } = useApi(load);
  const { rows, failed, stock } = useEstimateStock(!jobId);

  if (loading || error || (!jobId && rows === null && !failed)) return <Modal title={t(jobId ? 'production.runs' : 'sales.production.create')} onClose={onClose} size="wide" focusTitle>
    {error ? <InlineError title={t('sales.production.planLoadError')} onRetry={refetch} /> : <LoadingState />}
  </Modal>;

  const { context, filaments, printers, models } = data;
  const latest = reviewedPlan ?? context;
  const plan = jobId ? undefined : { ...latest, modelName: line.model_name,
    mixedPlate: latest.assumptions?.printer_mix?.some(member => member.plate_share_weight > 0) };

  async function reviewPlan() {
    const latest = await getOrderProductionPlan(orderId, line.sales_order_item_id);
    setReviewedPlan(latest);
  }
  return <ProductionModal plan={plan} job={jobId ? context : undefined}
    filaments={filaments} printers={printers} models={models} estimateStock={plan && stock}
    savePlan={plan && ((input, options, revision = plan.revision) => createOrderProductionJob({ ...plan, revision }, input, options))} reviewPlan={plan && reviewPlan}
    onClose={onClose} onSaved={onSaved} />;
}
