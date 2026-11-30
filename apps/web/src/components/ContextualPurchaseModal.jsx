import { useApi } from '../hooks/useApi';
import { getFilaments } from '../services/filamentService';
import PurchaseBatchModal from './PurchaseBatchModal';

export default function ContextualPurchaseModal({ filament, onClose, onSaved }) {
  const { data, loading, error, refetch } = useApi(getFilaments);
  return <PurchaseBatchModal initialFilamentId={filament.id} filaments={data}
    filamentsLoading={loading} filamentsError={error} onRetryFilaments={refetch}
    onClose={onClose} onSaved={onSaved} />;
}
