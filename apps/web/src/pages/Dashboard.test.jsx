import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';
import i18n from '../i18n';
import { getMaterials } from '../services/inventoryService';
import { getDashboardSummary } from '../services/printJobService';
import { getSalesSummary } from '../modules/sales/services/salesService';
import { getPrinters } from '../services/printerService';
import { DraftContext } from '../drafts/context';
import { FeatureContext } from '../contexts/featureState';

vi.mock('../services/printerService', () => ({ getPrinters: vi.fn() }));

vi.mock('../services/printJobService', () => ({
  getDashboardSummary: vi.fn(),
}));
vi.mock('../modules/sales/services/salesService', () => ({ getSalesSummary: vi.fn() }));

vi.mock('../services/inventoryService', async (importOriginal) => ({
  ...await importOriginal(),
  getMaterials: vi.fn(),
}));

const summary = {
  total_models: 2,
  total_filaments: 3,
  total_purchases: 4,
  total_print_jobs: 5,
  cost_stats: {
    total_units_printed: 8,
    total_filament_weight_g: 1250,
    calculated_jobs: 3,
    total_filament_cost: 20,
    total_electricity_cost: 2.5,
    total_wear_cost: 5,
    total_labor_cost: 15,
    total_cost: 42.5,
  },
  expenses: {
    printer_cost: 899,
    filament_cost: 115,
    spare_parts_cost: 29.9,
    additional_cost: 50,
    other_cost: 6.1,
    total_expenses: 1100,
  },
  recent_print_jobs: [
    {
      id: 'complete-job',
      print_date: '2026-04-02T00:00:00.000Z',
      units_printed: 2,
      labor_hours: 1.5,
      printer_name: 'A1 – Workshop',
      model: { state: 'assigned', id: 'model-1', name: 'Enclosure' },
      cost: { state: 'calculated', total: 12.5 },
    },
    {
      id: 'not-calculated-job',
      print_date: '2026-04-01T00:00:00.000Z',
      units_printed: 1,
      labor_hours: null,
      printer_name: 'Not assigned',
      model: { state: 'deleted', name: 'Deleted model' },
      cost: { state: 'not_calculated' },
    },
    {
      id: 'incomplete-job',
      print_date: 'not-a-date',
      units_printed: undefined,
      labor_hours: undefined,
      model: { state: 'not_assigned', name: 'Model not assigned' },
    },
  ],
};

const businessSummary = {
  v2_reconciliation: {
    orders: 3, cancelled_orders: 0, agreed_gross_cents: 2000, payable_cents: 1900,
    receipts_cents: 900, refunds_cents: 0, net_paid_cents: 900, balance_cents: 1000,
    dispatched_units: 5, returned_units: 0, covered_orders: 2, covered_payable_cents: 1400,
    covered_cost_cents: 230, covered_profit_cents: 1170, covered_margin_basis_points: 8357,
  },
  active_order_count: 2,
  completed_order_count: 4,
  unpaid_order_count: 1,
  revenue_cents: 20000,
  production_cost_cents: 6000,
  packaging_cost_cents: 500,
  shipping_cost_cents: 1000,
  platform_fee_cents: 500,
  other_cost_cents: 0,
  total_cost_cents: 8000,
  net_profit_cents: 12000,
  margin: { state: 'calculated', percent: 60 },
  recent_orders: [{
    id: 'order-1', reference: 'WEB-1042', order_date: '2026-09-18T00:00:00.000Z',
    sales_channel: { id: 'channel-1', name: 'Etsy' }, fulfilment_status: 'completed', payment_status: 'paid', revenue_cents: 8400,
  }],
};

function renderDashboard(salesOrders = false) {
  const features = { features: { sales_orders: salesOrders }, loading: false };
  return render(<DraftContext.Provider value={{ scope: 'a16e8539-bbc1-43d0-a5c1-cbcc92132ea3' }}><FeatureContext.Provider value={features}><MemoryRouter><Dashboard /></MemoryRouter></FeatureContext.Provider></DraftContext.Provider>);
}

describe('Dashboard page', () => {
  it('shows authoritative component cents and distinguishes zero, legacy and unavailable data', async () => {
    getDashboardSummary.mockResolvedValue({
      ...summary,
      cost_stats: {
        ...summary.cost_stats,
        components_cents: { material_cents: 123, energy_cents: 0 },
        total_wear_cost: null,
      },
    });
    renderDashboard();
    const breakdown = await screen.findByRole('region', { name: 'Cost Breakdown' });
    expect(within(breakdown).getAllByRole('definition').map(row => row.textContent)).toEqual([
      '€1.23', '€0.00', 'Not calculated', '€15.00',
    ]);
  });

  it('keeps the exact last cent in a large production total', async () => {
    getDashboardSummary.mockResolvedValue({
      ...summary,
      cost_stats: {
        ...summary.cost_stats,
        total_cost: 90_000_000_000_000.02,
        components_cents: { total_cents: 9_000_000_000_000_001 },
      },
    });
    renderDashboard();
    expect(await screen.findByText('€90,000,000,000,000.01')).toBeInTheDocument();
    expect(screen.queryByText('€90,000,000,000,000.02')).not.toBeInTheDocument();
  });


  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    getPrinters.mockResolvedValue([]);
    getMaterials.mockResolvedValue([]);
    getSalesSummary.mockResolvedValue(businessSummary);
  });

  it('prioritizes operational KPIs and groups secondary cost and inventory information', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard();

    expect(await screen.findByRole('heading', { name: 'Print Jobs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Units Printed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Estimated Cost' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cost Breakdown' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Inventory' })).toBeInTheDocument();
    expect(screen.getByText('Models')).toBeInTheDocument();
    expect(screen.getByText('Filament Used')).toBeInTheDocument();
    expect(screen.getByText('€42.50')).toBeInTheDocument();
    expect(screen.getByText('Based on 3 calculated print jobs')).toBeInTheDocument();
    expect(screen.getByText('Filament')).toBeInTheDocument();
    expect(screen.getByText('€20.00')).toBeInTheDocument();
    expect(screen.getByText('1.25 kg')).toBeInTheDocument();
  });

  it.each(['dark', 'light'])('keeps the same metric hierarchy in %s mode', async (theme) => {
    document.documentElement.dataset.theme = theme;
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard();

    await screen.findByRole('heading', { name: 'Inventory' });
    expect(document.querySelectorAll('.dashboard-kpi-card')).toHaveLength(4);
    expect(document.querySelectorAll('.dashboard-secondary-panel')).toHaveLength(2);
    expect(document.querySelectorAll('.dashboard-inventory-row')).toHaveLength(3);
  });

  it('shows recorded expenses by category separately from production costs', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard();

    const panel = await screen.findByRole('region', { name: 'Expenses' });
    expect(within(panel).getByText('€1,100.00')).toBeInTheDocument();
    expect(within(panel).getByText('Printer acquisition')).toBeInTheDocument();
    expect(within(panel).getByText('€899.00')).toBeInTheDocument();
    expect(within(panel).getByText('81.7%')).toBeInTheDocument();
    expect(within(panel).getByText(/separate from calculated production cost/i)).toBeInTheDocument();
  });

  it('shows a safe empty state when no expenses are recorded', async () => {
    getDashboardSummary.mockResolvedValue({
      ...summary,
      expenses: { printer_cost: 0, filament_cost: 0, spare_parts_cost: 0, additional_cost: 0, other_cost: 0, total_expenses: 0 },
    });
    renderDashboard();

    const panel = await screen.findByRole('region', { name: 'Expenses' });
    expect(within(panel).getByText('€0.00')).toBeInTheDocument();
    expect(within(panel).getByText('No recorded expenses')).toBeInTheDocument();
  });

  it('offers spreadsheet migration when the workspace is empty', async () => {
    getDashboardSummary.mockResolvedValue({
      ...summary,
      total_models: 0, total_filaments: 0, total_purchases: 0, total_print_jobs: 0,
      recent_print_jobs: [],
    });
    renderDashboard();

    expect(await screen.findByRole('heading', { name: 'Already have spreadsheet records?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start data migration' })).toHaveAttribute('href', '/settings?section=migration');
  });

  it('uses the print-job representation, safe model links, and cost status indicators', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard();

    expect(await screen.findByRole('link', { name: 'Enclosure' })).toHaveAttribute('href', '/models');
    expect(screen.queryByRole('link', { name: 'Deleted model' })).not.toBeInTheDocument();
    expect(screen.getByText('Calculated')).toBeInTheDocument();
    expect(screen.getAllByText('Not calculated')).toHaveLength(3);
    expect(screen.getByRole('columnheader', { name: 'Cost status' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Printer' })).toBeInTheDocument();
    expect(screen.getByText('A1 – Workshop')).toBeInTheDocument();
    expect(screen.getAllByText('Not recorded')).toHaveLength(2);
    expect(screen.getAllByText('Data unavailable')).toHaveLength(3);
  });

  it('does not present aggregate zeroes as calculated costs', async () => {
    getDashboardSummary.mockResolvedValue({
      ...summary,
      cost_stats: { ...summary.cost_stats, calculated_jobs: 0, total_cost: 0 },
    });
    renderDashboard();

    expect(await screen.findByText('No calculated print jobs')).toBeInTheDocument();
    expect(screen.queryByText('€0.00')).not.toBeInTheDocument();
  });

  it('keeps loading, empty, and error states available', async () => {
    let resolveSummary;
    getDashboardSummary.mockReturnValue(new Promise((resolve) => { resolveSummary = resolve; }));
    const { unmount } = renderDashboard();
    expect(screen.getByRole('status', { name: 'Loading dashboard' })).toBeInTheDocument();

    resolveSummary({ ...summary, recent_print_jobs: [] });
    expect(await screen.findByText('No print jobs yet')).toBeInTheDocument();

    unmount();
    getDashboardSummary.mockRejectedValueOnce(new Error('Network unavailable'));
    renderDashboard();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable'));
    expect(screen.queryByText('No print jobs yet')).not.toBeInTheDocument();
  });

  it('keeps Business metrics available when production summary fails', async () => {
    getDashboardSummary.mockRejectedValueOnce(new Error('Network unavailable'));
    renderDashboard(true);

    expect(await screen.findByRole('link', { name: 'WEB-1042' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    expect(screen.queryByText('No print jobs yet')).not.toBeInTheDocument();
    expect(getSalesSummary).toHaveBeenCalledOnce();
  });

  it('shows independently verified stock warnings when production summary fails', async () => {
    getDashboardSummary.mockRejectedValueOnce(new Error('Network unavailable'));
    getMaterials.mockResolvedValueOnce([{
      id: 'stock-1', brand: 'Workshop', type: 'PLA', color: 'Black', threshold_mg: 100_000,
      balance: { verified: true, available: 45_000 },
    }]);
    renderDashboard();

    expect(await screen.findByText('45 g available')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Review inventory' })).toHaveAttribute('href', '/inventory');
    expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    expect(getMaterials).toHaveBeenCalledOnce();
  });

  it('localizes recent printer fallbacks in Portuguese', async () => {
    await i18n.changeLanguage('pt-PT');
    try {
      getDashboardSummary.mockResolvedValue({ ...summary, recent_print_jobs: [
        { ...summary.recent_print_jobs[0], printer_name: 'Printer unavailable' },
        summary.recent_print_jobs[1],
      ] });
      renderDashboard();
      expect(await screen.findByText('Impressora indisponível')).toBeVisible();
      expect(screen.getByText('Não atribuída')).toBeVisible();
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it('retries after a dashboard error', async () => {
    getDashboardSummary.mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce(summary);
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('€42.50')).toBeInTheDocument());
    expect(getDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it('does not fetch or render business metrics while Sales is disabled', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard(false);
    await screen.findByRole('heading', { name: 'Production' });
    expect(screen.queryByRole('heading', { name: 'Business' })).not.toBeInTheDocument();
    expect(getSalesSummary).not.toHaveBeenCalled();
  });

  it('shows business KPIs and recent Orders when Sales is enabled', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    renderDashboard(true);

    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Business' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Net Profit' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Margin' })).toBeInTheDocument();
    expect(screen.getByText('4 completed · 1 unpaid')).toBeInTheDocument();
    expect(screen.getByText('€200.00')).toBeInTheDocument();
    expect(screen.getByText('€120.00')).toBeInTheDocument();
    expect(screen.getByText('60.0%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'WEB-1042' })).toHaveAttribute('href', '/business/orders/order-1');
    expect(screen.getByText('Etsy')).toBeInTheDocument();
    const reconciliation = within(screen.getByRole('region', { name: 'Business V2 · all orders' }));
    expect(reconciliation.getByText('Frozen cost available for 2 of 3 orders')).toBeVisible();
    for (const [label, expected] of Object.entries({
      'Agreed payable': '€19.00', 'Net receipts': '€9.00', 'Outstanding balance': '€10.00',
      'Payable on covered orders': '€14.00', 'Total cost': '€2.30', Profit: '€11.70', 'Weighted margin': '83.57%',
    })) expect(reconciliation.getByText(label).nextElementSibling).toHaveTextContent(expected);
    expect(getSalesSummary).toHaveBeenCalledOnce();
  });

  it('shows unavailable frozen profit for an uncovered sale in Portuguese', async () => {
    await i18n.changeLanguage('pt-PT');
    try {
      getDashboardSummary.mockResolvedValue(summary);
      getSalesSummary.mockResolvedValue({ ...businessSummary, v2_reconciliation: {
        ...businessSummary.v2_reconciliation, orders: 1, covered_orders: 0,
        agreed_gross_cents: 500, payable_cents: 500, receipts_cents: 0, net_paid_cents: 0, balance_cents: 500,
        dispatched_units: 1, covered_payable_cents: 0, covered_cost_cents: null, covered_profit_cents: null, covered_margin_basis_points: null,
      } });
      renderDashboard(true);
      const region = within(await screen.findByRole('region', { name: 'Negócio V2 · todas as encomendas' }));
      expect(region.getByText('Custo fixado disponível em 0 de 1 encomendas')).toBeVisible();
      expect(region.getByText('Total acordado a pagar').nextElementSibling).toHaveTextContent('5,00 €');
      expect(region.getByText('Lucro').nextElementSibling).toHaveTextContent(i18n.t('common.dataUnavailable'));
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it('keeps Production usable and retries only the failed Sales summary', async () => {
    getDashboardSummary.mockResolvedValue(summary);
    getSalesSummary.mockRejectedValueOnce(new Error('Sales unavailable')).mockResolvedValueOnce(businessSummary);
    const user = userEvent.setup();
    renderDashboard(true);

    expect(await screen.findByText('€42.50')).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load business metrics');
    expect(alert).not.toHaveTextContent('Sales unavailable');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'WEB-1042' })).toBeInTheDocument();
    expect(getDashboardSummary).toHaveBeenCalledOnce();
    expect(getSalesSummary).toHaveBeenCalledTimes(2);
  });

  it('shows scoped Business loading and empty states', async () => {
    let resolveSales;
    getDashboardSummary.mockResolvedValue(summary);
    getSalesSummary.mockReturnValue(new Promise((resolve) => { resolveSales = resolve; }));
    renderDashboard(true);

    expect(await screen.findByRole('status', { name: 'Loading business metrics' })).toBeInTheDocument();
    resolveSales({ ...businessSummary, recent_orders: [] });
    expect(await screen.findByText('No recent orders')).toBeInTheDocument();
    expect(screen.getByText('Create an order to start tracking business activity.')).toBeInTheDocument();
  });
});
