import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../../components/ui/PageState';

const fulfilmentTones = {
  draft: 'neutral',
  confirmed: 'primary',
  preparing: 'warning',
  ready_to_ship: 'warning',
  shipped: 'primary',
  completed: 'success',
  cancelled: 'danger',
};

const paymentTones = { unpaid: 'warning', partially_paid: 'warning', paid: 'success', partially_refunded: 'warning', refunded: 'neutral' };

export default function SalesOrderStatus({ fulfilmentStatus, paymentStatus, ledgerPayment = false, labelled = false }) {
  const { t } = useTranslation();
  const statuses = [
    {
      key: 'fulfilment',
      label: t(ledgerPayment ? 'business.orderState' : 'sales.fulfilmentStatus'),
      value: t(`sales.fulfilment.${fulfilmentStatus}`),
      tone: fulfilmentTones[fulfilmentStatus],
    },
    ...(paymentStatus ? [{
      key: 'payment',
      label: t('sales.paymentStatus'),
      value: t(ledgerPayment ? `business.paymentStates.${paymentStatus}` : `sales.payment.${paymentStatus}`),
      tone: paymentTones[paymentStatus],
    }] : []),
  ];

  return (
    <div className={`flex ${labelled ? 'flex-wrap gap-4' : 'flex-col items-start gap-1'}`}>
      {statuses.map((status) => (
        <div key={status.key} className={labelled ? 'flex items-center gap-2' : undefined}>
          {labelled ? <span className="text-xs ui-text-muted">{status.label}</span> : null}
          <StatusBadge tone={status.tone} label={`${status.label}: ${status.value}`}>{status.value}</StatusBadge>
        </div>
      ))}
    </div>
  );
}
