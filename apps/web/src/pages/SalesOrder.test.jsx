import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SalesOrder from '../modules/sales/pages/SalesOrder';
import * as salesService from '../modules/sales/services/salesService';
import * as modelService from '../services/modelService';
import * as printJobService from '../services/printJobService';
import * as businessService from '../modules/sales/services/businessService';

vi.mock('../modules/sales/services/salesService', () => ({
  createSalesChannel: vi.fn(), createSalesOrder: vi.fn(), deleteSalesOrder: vi.fn(), getCompatiblePrintJobs: vi.fn(), getPrintJobAllocations: vi.fn(),
  getSalesChannels: vi.fn(), getSalesOrder: vi.fn(), getSalesOrderAllocations: vi.fn(), replaceSalesOrderAllocations: vi.fn(),
  updateSalesOrder: vi.fn(), updateSalesOrderStatus: vi.fn(),
  getOrderAcceptance: vi.fn(), getOrderProduction: vi.fn(), getOrderProductionSources: vi.fn(), saveOrderProduction: vi.fn(),
}));
vi.mock('../services/modelService', () => ({ getModels: vi.fn() }));
vi.mock('../services/printJobService', () => ({ getPrintJobCost: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const models = [{ id: 'model-1', name: 'Enclosure' }, { id: 'model-2', name: 'Bracket' }];
const channels = [{ id: 'channel-1', name: 'Etsy', is_archived: false }];

function makeOrder(status = 'draft') {
  return {
    id: 'order-1', reference: 'WEB-1042', order_date: '2026-09-18T00:00:00Z', sales_channel_id: 'channel-1', sales_channel: channels[0],
    fulfilment_status: status, payment_status: 'paid', packaging_cost_cents: 100, shipping_cost_cents: 200, platform_fee_cents: 300, other_cost_cents: 0, notes: 'Handle carefully',
    items: [{ id: 'item-1', model_id: 'model-1', model_name_snapshot: 'Enclosure', quantity: 2, unit_price_cents: 2500 }],
    profitability: { state: 'calculated', revenue_cents: 5000, additional_costs_cents: 600, production_cost_cents: 1800, total_cost_cents: 2400, net_profit_cents: 2600, margin: { state: 'calculated', percent: 52 } },
  };
}

function allocationDocument(rows = []) {
  return { sales_order_id: 'order-1', revision: 'legacy-revision', items: [{ sales_order_item_id: 'item-1', quantity: 2, units_allocated: rows.reduce((sum, row) => sum + row.units_allocated, 0), units_available: 2, allocations: rows }] };
}

function renderOrder(path = '/business/orders/new') {
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/business/orders/new" element={<SalesOrder />} /><Route path="/business/orders/:id" element={<SalesOrder />} /><Route path="/business/orders" element={<p>Sales list</p>} /></Routes></MemoryRouter>);
}

describe('Sales Order workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    salesService.getSalesChannels.mockResolvedValue(channels);
    modelService.getModels.mockResolvedValue(models);
    salesService.getCompatiblePrintJobs.mockImplementation(async (modelId) => ({ items: [{ id: modelId === 'model-1' ? 'job-1' : 'job-2', model_id: modelId, print_date: '2026-09-17T00:00:00Z', units_printed: 10 }], total: 1, page: 1, page_size: 100 }));
    printJobService.getPrintJobCost.mockResolvedValue({ state: 'not_calculated' });
    salesService.getPrintJobAllocations.mockImplementation(async (jobId) => ({ print_job: { id: jobId, model_id: jobId === 'job-1' ? 'model-1' : 'model-2', units_printed: 10, units_allocated: 2, units_available: 8 }, used_by: [] }));
    salesService.getSalesOrder.mockResolvedValue(makeOrder());
    salesService.getSalesOrderAllocations.mockResolvedValue(allocationDocument());
    salesService.replaceSalesOrderAllocations.mockResolvedValue(allocationDocument());
    salesService.updateSalesOrder.mockResolvedValue(makeOrder());
    salesService.updateSalesOrderStatus.mockResolvedValue(makeOrder('confirmed'));
    salesService.deleteSalesOrder.mockResolvedValue();
  });

  it('refreshes the authoritative financial summary after cancelling an unshipped remainder', async () => {
    const order = { ...makeOrder('confirmed'), workflow_version: 2, legacy_write_supported: false };
    const cancelledOrder = { ...order, fulfilment_status: 'cancelled', profitability: { state: 'not_calculated', revenue_cents: 5000 } };
    const ledger = { payment_status: 'unpaid', invoice_status: 'not_invoiced', entries: [], balance_cents: 5000 };
    let cancelled = false;
    salesService.getSalesOrder.mockImplementation(async () => cancelled ? cancelledOrder : order);
    salesService.getOrderAcceptance.mockResolvedValue(null);
    salesService.getOrderProduction.mockResolvedValue({ status: 'complete', revision: 1, editable: false, items: [] });
    const read = vi.spyOn(businessService, 'getRecord').mockImplementation(async path => path.endsWith('/finance')
      ? ledger : { status: 'unfulfilled', can_cancel: !cancelled, cancelled, lines: [] });
    const save = vi.spyOn(businessService, 'saveRecord').mockImplementation(async () => { cancelled = true; return {}; });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      const user = userEvent.setup();
      renderOrder('/business/orders/order-1?section=financials');
      let summary = within(await screen.findByRole('region', { name: 'Financial summary' }));
      expect(summary.getByText('€26.00')).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'Production', exact: true }));
      await user.click(await screen.findByRole('button', { name: 'Cancel unshipped remainder' }));
      await waitFor(() => expect(save).toHaveBeenCalledWith('orders/order-1/cancel-remainder', expect.any(Object), 'put'));
      await user.click(await screen.findByRole('link', { name: 'Financials', exact: true }));
      summary = within(await screen.findByRole('region', { name: 'Financial summary' }));
      expect(summary.queryByText('€26.00')).not.toBeInTheDocument();
      expect(summary.getByText('Net profit').nextElementSibling).toHaveTextContent('Not calculated');
    } finally {
      read.mockRestore();
      save.mockRestore();
      confirm.mockRestore();
    }
  });

  it('saves verified run allocations for a proposal-backed order and preserves edits after a capacity conflict', async () => {
    const order = { ...makeOrder('confirmed'), workflow_version: 2, legacy_write_supported: false };
    const source = {
      print_run_item_id: 'run-item-1', print_run_id: 'run-1', print_job_id: 'job-1',
      print_date: '2026-09-18T00:00:00Z', status: 'completed', units_planned: 2, units_accepted: 1, units_available: 1,
    };
    const line = {
      status: 'not_started', sales_order_item_id: 'item-1', model_name: 'Enclosure', can_link: true, links: [],
      units_required: 2, units_planned: 0, units_accepted: 0, units_allocated: 0, units_outstanding: 2,
    };
    const link = { sales_order_item_id: 'item-1', print_run_item_id: 'run-item-1', units_planned: 0, units_allocated: 1 };
    salesService.getSalesOrder.mockResolvedValue(order);
    salesService.getOrderAcceptance.mockResolvedValue({
      revision: { proposal_revision: 2, confirmed_at: '2026-09-18', purchase_order: 'PO-01' },
      document: { customer_name: 'Sample workshop', terms: {} },
    });
    salesService.getOrderProduction.mockResolvedValue({ status: 'not_started', revision: 0, editable: true, items: [line] });
    salesService.getOrderProductionSources.mockResolvedValue({ items: [source] });
    salesService.saveOrderProduction.mockRejectedValueOnce({
      response: { status: 409, data: { error: 'Allocation exceeds the run item’s remaining verified accepted units' } },
    }).mockResolvedValueOnce({
      status: 'in_progress', revision: 1, editable: true,
      items: [{ ...line, status: 'in_progress', links: [{ ...link, source }], units_allocated: 1, units_accepted: 1, units_outstanding: 1 }],
    });
    const user = userEvent.setup();
    renderOrder('/business/orders/order-1?section=production');

    const panel = within(await screen.findByRole('region', { name: 'Production plan' }));
    expect(await panel.findByText('Order production: Not started')).toBeInTheDocument();
    await user.click(await panel.findByRole('button', { name: 'Find run items' }));
    await user.type(await panel.findByLabelText('Compatible run items'), 'run-item{Enter}');
    await user.click(panel.getByRole('button', { name: 'Add run item' }));
    expect(panel.getByRole('button', { name: 'Refresh production' })).toBeDisabled();
    expect(panel.getByLabelText('Planned')).toHaveAttribute('readonly');
    await user.click(panel.getByRole('button', { name: 'Save production plan' }));
    expect(await panel.findByText(/Each link needs planned or allocated units/)).toBeInTheDocument();
    expect(salesService.saveOrderProduction).not.toHaveBeenCalled();
    fireEvent.change(panel.getByLabelText('Allocated'), { target: { value: '-1' } });
    await user.click(panel.getByRole('button', { name: 'Save production plan' }));
    expect(await panel.findByText(/Enter whole units/)).toBeInTheDocument();
    expect(salesService.saveOrderProduction).not.toHaveBeenCalled();

    fireEvent.change(panel.getByLabelText('Allocated'), { target: { value: '1' } });
    await user.click(panel.getByRole('button', { name: 'Save production plan' }));
    expect(await panel.findByText(/quantities exceed available capacity/)).toBeInTheDocument();
    expect(panel.getByLabelText('Allocated')).toHaveValue(1);
    await user.click(panel.getByRole('button', { name: 'Save production plan' }));
    await waitFor(() => expect(panel.getByRole('button', { name: 'Save production plan' })).toBeDisabled());
    expect(salesService.saveOrderProduction).toHaveBeenLastCalledWith('order-1', 0, [link]);
    expect(panel.getByText('Outstanding').nextElementSibling).toHaveTextContent('1');
    expect(panel.getByText('Order production: In progress')).toBeInTheDocument();
    expect(salesService.replaceSalesOrderAllocations).not.toHaveBeenCalled();

    salesService.getOrderProduction.mockResolvedValueOnce({
      status: 'complete', revision: 2, editable: true,
      items: [{ ...line, status: 'complete', units_allocated: 2, units_accepted: 2, units_outstanding: 0 }],
    });
    await user.click(panel.getByRole('button', { name: 'Refresh production' }));
    expect(await panel.findByText('Order production: Complete')).toBeInTheDocument();
    expect(panel.getByText('Outstanding').nextElementSibling).toHaveTextContent('0');
    expect(salesService.updateSalesOrderStatus).not.toHaveBeenCalled();
  });

  it('creates an order with multiple items and remaps allocations to returned item IDs', async () => {
    const created = {
      ...makeOrder(), id: 'created-order', reference: 'NEW-1', payment_status: 'unpaid',
      items: [
        { id: 'created-item-1', model_id: 'model-1', model_name_snapshot: 'Enclosure', quantity: 2, unit_price_cents: 1200 },
        { id: 'created-item-2', model_id: 'model-2', model_name_snapshot: 'Bracket', quantity: 3, unit_price_cents: 800 },
      ],
    };
    salesService.createSalesOrder.mockResolvedValue(created);
    salesService.getSalesOrder.mockResolvedValue(created);
    salesService.getSalesOrderAllocations.mockResolvedValue({ sales_order_id: 'created-order', items: [] });
    const user = userEvent.setup();
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    await user.type(screen.getByLabelText('Reference'), 'NEW-1');
    await user.type(screen.getByLabelText('Sales channel'), 'Etsy{Enter}');
    await user.type(screen.getAllByLabelText('Model')[0], 'Enclosure{Enter}');
    fireEvent.change(screen.getAllByLabelText('Quantity')[0], { target: { value: '2' } });
    await user.type(screen.getAllByLabelText('Unit selling price (€)')[0], '12');
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getAllByLabelText('Model')[1], 'Bracket{Enter}');
    fireEvent.change(screen.getAllByLabelText('Quantity')[1], { target: { value: '3' } });
    await user.type(screen.getAllByLabelText('Unit selling price (€)')[1], '8');

    await user.type(await screen.findByLabelText('Units assigned to Print Job job-1'), '2');
    await user.type(await screen.findByLabelText('Units assigned to Print Job job-2'), '1');
    await user.click(screen.getByRole('button', { name: 'Create order' }));

    await waitFor(() => expect(salesService.createSalesOrder).toHaveBeenCalledWith(expect.objectContaining({
      reference: 'NEW-1', sales_channel_id: 'channel-1', fulfilment_status: 'draft', payment_status: 'unpaid',
      items: [{ model_id: 'model-1', quantity: 2, unit_price_cents: 1200 }, { model_id: 'model-2', quantity: 3, unit_price_cents: 800 }],
    })));
    expect(salesService.replaceSalesOrderAllocations).toHaveBeenCalledWith('created-order', [
      { sales_order_item_id: 'created-item-1', print_job_id: 'job-1', units_allocated: 2 },
      { sales_order_item_id: 'created-item-2', print_job_id: 'job-2', units_allocated: 1 },
    ]);
  });

  it('validates required order and item fields before calling the API', async () => {
    const user = userEvent.setup();
    renderOrder();
    await screen.findByRole('heading', { name: 'New order' });
    await user.click(screen.getByRole('button', { name: 'Create order' }));

    expect(await screen.findByText('Reference is required')).toBeInTheDocument();
    expect(screen.getByText('Model is required')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid unit selling price')).toBeInTheDocument();
    expect(salesService.createSalesOrder).not.toHaveBeenCalled();
  });

  it('keeps completed order values readable and frozen without edit or destructive actions', async () => {
    salesService.getSalesOrder.mockResolvedValue(makeOrder('completed'));
    renderOrder('/business/orders/order-1?section=financials');

    expect(await screen.findByText('Historical financial values are frozen.')).toBeInTheDocument();
    expect(screen.getByText('Frozen cost')).toBeInTheDocument();
    expect(screen.getByText('€18.00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('offers permanent deletion only for drafts and cancellation for active orders', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const view = renderOrder('/business/orders/order-1');
    expect(await screen.findByRole('button', { name: 'Delete order' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete order' }));
    await waitFor(() => expect(salesService.deleteSalesOrder).toHaveBeenCalledWith('order-1'));

    view.unmount();
    salesService.getSalesOrder.mockResolvedValue(makeOrder('confirmed'));
    renderOrder('/business/orders/order-1');
    expect(await screen.findByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete order' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(salesService.updateSalesOrderStatus).toHaveBeenCalledWith('order-1', { fulfilment_status: 'cancelled' }));
    confirm.mockRestore();
  });

  it('saves allocation changes for a non-draft active order', async () => {
    salesService.getSalesOrder.mockResolvedValue(makeOrder('confirmed'));
    salesService.getSalesOrderAllocations.mockResolvedValue(allocationDocument([{ id: 'allocation-1', sales_order_item_id: 'item-1', print_job_id: 'job-1', units_allocated: 1, print_job: { id: 'job-1', model_id: 'model-1', units_printed: 10, units_allocated: 2, units_available: 8 } }]));
    const user = userEvent.setup();
    renderOrder('/business/orders/order-1?section=production');

    const allocation = await screen.findByLabelText('Units assigned to Print Job job-1');
    await user.clear(allocation);
    await user.type(allocation, '2');
    await user.click(screen.getByRole('button', { name: 'Save allocations' }));
    await waitFor(() => expect(salesService.replaceSalesOrderAllocations).toHaveBeenCalledWith('order-1', [{ sales_order_item_id: 'item-1', print_job_id: 'job-1', units_allocated: 2 }], 'legacy-revision'));
  });

  it('suggests profit on per-piece cost, supports over 100%, and saves the chosen override', async () => {
    const created = { ...makeOrder(), id: 'no-channel-order', sales_channel_id: null, sales_channel: null, items: [{ id: 'created-item', model_id: 'model-1', model_name_snapshot: 'Enclosure', quantity: 1, unit_price_cents: 2600 }] };
    salesService.createSalesOrder.mockResolvedValue(created);
    printJobService.getPrintJobCost.mockResolvedValue({ state: 'calculated', total_cost: 100 });
    const user = userEvent.setup();
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    expect(screen.getByLabelText('Sales channel')).toHaveValue('');
    await user.type(screen.getByLabelText('Reference'), 'NO-CHANNEL');
    await user.type(screen.getByLabelText('Model'), 'Enclosure{Enter}');
    await user.type(screen.getByLabelText('Target profit (%)'), '150');
    expect(await screen.findByText('Unit cost: €10.00')).toBeInTheDocument();
    expect(screen.getByText('Suggested unit price: €25.00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use suggested price' }));
    expect(screen.getByLabelText('Unit selling price (€)')).toHaveValue(25);

    await user.clear(screen.getByLabelText('Target profit (%)'));
    await user.type(screen.getByLabelText('Target profit (%)'), '100');
    expect(screen.getByText('Suggested unit price: €20.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Unit selling price (€)')).toHaveValue(25);
    await user.clear(screen.getByLabelText('Unit selling price (€)'));
    await user.type(screen.getByLabelText('Unit selling price (€)'), '26');
    await user.click(screen.getByRole('button', { name: 'Create order' }));

    await waitFor(() => expect(salesService.createSalesOrder).toHaveBeenCalledWith(expect.objectContaining({
      sales_channel_id: null,
      items: [{ model_id: 'model-1', quantity: 1, unit_price_cents: 2600 }],
    })));
  });

  it('shows the profit-on-cost explanation in an accessible tooltip', async () => {
    const user = userEvent.setup();
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    await user.click(screen.getByRole('button', { name: 'Help for Target profit (%)' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Adds this percentage to the latest compatible Print Job’s cost per piece. It is only a suggestion and is not saved with the sale.');
  });

  it('rejects a negative target profit percentage', async () => {
    const user = userEvent.setup();
    renderOrder();
    await screen.findByRole('heading', { name: 'New order' });
    await user.type(screen.getByLabelText('Reference'), 'INVALID-TARGET');
    await user.type(screen.getByLabelText('Model'), 'Enclosure{Enter}');
    fireEvent.change(screen.getByLabelText('Target profit (%)'), { target: { value: '-1' } });
    await user.type(screen.getByLabelText('Unit selling price (€)'), '10');
    await user.click(screen.getByRole('button', { name: 'Create order' }));

    expect(await screen.findByText('Amount cannot be negative')).toBeInTheDocument();
    expect(salesService.createSalesOrder).not.toHaveBeenCalled();
  });

  it('creates a Sales Channel from the Order form and selects it', async () => {
    salesService.createSalesChannel.mockResolvedValue({ id: 'channel-new', name: 'Craft fair', notes: 'In person', is_archived: false });
    const user = userEvent.setup();
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    await user.click(screen.getByRole('button', { name: 'Add Sales Channel' }));
    await user.type(screen.getByLabelText('Channel name'), 'Craft fair');
    await user.type(screen.getByLabelText('Channel notes (optional)'), 'In person');
    await user.click(screen.getByRole('button', { name: 'Create channel' }));

    await waitFor(() => expect(salesService.createSalesChannel).toHaveBeenCalledWith({ name: 'Craft fair', notes: 'In person' }));
    await waitFor(() => expect(screen.getByLabelText('Sales channel')).toHaveValue('Craft fair'));
    await user.click(screen.getByLabelText('Sales channel'));
    expect(screen.getByRole('option', { name: 'Craft fair' })).toBeInTheDocument();
  });

  it('does not offer archived Channels for a new Order', async () => {
    salesService.getSalesChannels.mockImplementation(async (state) => state === 'active' ? channels : [...channels, { id: 'archived', name: 'Old shop', is_archived: true }]);
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    expect(salesService.getSalesChannels).toHaveBeenCalledWith('active');
    await userEvent.click(screen.getByLabelText('Sales channel'));
    expect(screen.queryByRole('option', { name: /Old shop/ })).not.toBeInTheDocument();
  });

  it('renders an existing Order with no Sales Channel clearly', async () => {
    salesService.getSalesOrder.mockResolvedValue({ ...makeOrder('completed'), sales_channel_id: null, sales_channel: null });
    renderOrder('/business/orders/order-1');

    expect(await screen.findByText('No sales channel')).toBeInTheDocument();
    expect(screen.queryByText('Data unavailable')).not.toBeInTheDocument();
  });

  it('preserves an archived Channel while editing its existing draft Order', async () => {
    const archived = { id: 'channel-1', name: 'Etsy', is_archived: true };
    salesService.getSalesChannels.mockResolvedValue([archived]);
    salesService.getSalesOrder.mockResolvedValue({ ...makeOrder(), sales_channel: archived });
    const user = userEvent.setup();
    renderOrder('/business/orders/order-1');

    expect(await screen.findByLabelText('Sales channel')).toHaveValue('Etsy (archived)');
    await user.click(screen.getByLabelText('Sales channel'));
    expect(screen.getByRole('option', { name: 'Etsy (archived)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(salesService.updateSalesOrder).toHaveBeenCalledWith('order-1', expect.objectContaining({ sales_channel_id: 'channel-1' })));
  });

  it('retries when Order loading fails', async () => {
    salesService.getSalesChannels.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(channels);
    const user = userEvent.setup();
    renderOrder();

    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'New order' })).toBeInTheDocument();
    expect(salesService.getSalesChannels).toHaveBeenCalledTimes(2);
  });

  it('updates refunded payment and advances fulfilment through the lifecycle controls', async () => {
    const user = userEvent.setup();
    renderOrder('/business/orders/order-1?section=financials');

    await screen.findByRole('heading', { name: 'WEB-1042' });
    await user.selectOptions(screen.getByLabelText('Payment status'), 'refunded');
    await user.click(screen.getByRole('button', { name: 'Update payment' }));
    await waitFor(() => expect(salesService.updateSalesOrderStatus).toHaveBeenCalledWith('order-1', { payment_status: 'refunded' }));
    await user.click(await screen.findByRole('link', { name: 'Summary' }));
    await user.click(screen.getByRole('button', { name: 'Move to Confirmed' }));
    await waitFor(() => expect(salesService.updateSalesOrderStatus).toHaveBeenCalledWith('order-1', { fulfilment_status: 'confirmed' }));
  });

  it('blocks an item over-allocation before calling the API', async () => {
    const user = userEvent.setup();
    renderOrder();

    await screen.findByRole('heading', { name: 'New order' });
    await user.type(screen.getByLabelText('Reference'), 'OVER-ALLOCATED');
    await user.type(screen.getByLabelText('Model'), 'Enclosure{Enter}');
    await user.type(screen.getByLabelText('Unit selling price (€)'), '10');
    await user.type(await screen.findByLabelText('Units assigned to Print Job job-1'), '2');
    await user.click(screen.getByRole('button', { name: 'Create order' }));

    expect(await screen.findByText('Assigned units cannot exceed the ordered quantity of 1')).toBeInTheDocument();
    expect(salesService.createSalesOrder).not.toHaveBeenCalled();
  });
});
