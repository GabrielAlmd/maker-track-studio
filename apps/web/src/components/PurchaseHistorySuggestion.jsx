import { useTranslation } from 'react-i18next';
import { formatCurrency, formatDate, formatNumber } from '../utils/formatters';
import ReorderLink from './ReorderLink';

const detailFields = ['supplier', 'supplier_reference', 'purchase_url'];
const detailValue = (item, name) => item[name]?.trim() || '';
const blank = (value) => value == null || String(value).trim() === '';

export default function PurchaseHistorySuggestion({ filament, line, purchaseDate, applyLine, applyDate }) {
  const { t } = useTranslation();
  const history = filament.purchases?.filter(purchase => purchase.filament_id === filament.id)
    .sort((a, b) => Date.parse(b.purchase_date) - Date.parse(a.purchase_date)
      || Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
  const matchingDetails = history?.filter(purchase =>
    detailFields.every(name => blank(line[name]) || detailValue(purchase, name) === detailValue(line, name)));
  const matchingPurchase = matchingDetails?.find(purchase => blank(line.amount) || Number(line.amount) === purchase.amount)
    ?? matchingDetails?.[0];
  const previous = matchingPurchase || history?.[0];
  const suggested = matchingPurchase ? Object.fromEntries([...detailFields, 'amount']
    .filter(name => blank(line[name]) && !blank(previous[name]))
    .map(name => [name, previous[name]])) : {};
  const compatible = previous && detailFields.every(name => detailValue(previous, name) === detailValue(line, name))
    && Number(line.amount) === previous.amount;
  return <div className="space-y-2 rounded-md border ui-border-subtle p-3 text-sm">
    {previous ? <>
      <p className="font-medium">{t('purchaseHistory.previous', {
        date: formatDate(previous.purchase_date.slice(0, 10) + 'T12:00:00'),
        price: formatCurrency(previous.price, { maximumFractionDigits: 20 }),
        amount: formatNumber(previous.amount, { maximumFractionDigits: 6 }),
      })}</p>
      {(previous.supplier || previous.supplier_reference) && <p>{[previous.supplier, previous.supplier_reference].filter(Boolean).join(' · ')}</p>}
      <ReorderLink url={previous.purchase_url} />
      <div className="flex flex-wrap gap-2">
        {Object.keys(suggested).length > 0 && <button type="button" className="page-action page-action-secondary"
          onClick={() => applyLine({
            ...suggested,
            ...(detailFields.some(name => Object.hasOwn(suggested, name)) && line.history_details_status !== 'review'
              ? { history_details_status: 'confirmed' } : {}),
          })}>{t('purchaseHistory.useDetails')}</button>}
        {compatible && blank(line.price) && <button type="button" className="page-action page-action-secondary"
          onClick={() => applyLine({ price: previous.price, history_price_status: 'confirmed' })}>{t('purchaseHistory.usePrice')}</button>}
        {matchingPurchase && !purchaseDate && <button type="button" className="page-action page-action-secondary"
          onClick={() => applyDate(previous.purchase_date.slice(0, 10))}>{t('purchaseHistory.useDate')}</button>}
      </div>
    </> : <p className="ui-text-muted">{t('purchaseHistory.empty')}</p>}
    {filament.product_url && filament.product_url !== previous?.purchase_url &&
      <div className="flex flex-wrap gap-2"><span>{t('purchaseHistory.catalogueLink')}</span><ReorderLink url={filament.product_url} /></div>}
  </div>;
}
