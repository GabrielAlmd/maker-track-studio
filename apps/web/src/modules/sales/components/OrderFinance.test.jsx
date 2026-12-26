import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OrderFinance from './OrderFinance';
import { saveRecord } from '../services/businessService';

vi.mock('../services/businessService', () => ({ saveRecord: vi.fn() }));

it.each([
  [undefined, false, 'Actual allocated production cost', 'Not recorded'],
  [0, false, 'Actual allocated production cost', '€0.00'],
  [189, true, 'Actual cost at dispatch', '€1.89'],
])('shows the finance cost basis for an actual cost of %s cents', async (actualCost, frozen, label, display) => {
  const data = {
    invoice_status: 'none', payment_status: 'unpaid', entries: [],
    quoted_production_cents: 580, actual_production_cents: actualCost, actual_frozen: frozen,
    ...(frozen ? { returned_stock_cost_cents: 50 } : {}),
  };
  render(<OrderFinance orderId="fixture" finance={{ data }} />);
  const quoted = await screen.findByText('Quoted production cost');
  expect(within(quoted.parentElement).getByRole('definition')).toHaveTextContent('€5.80');
  const actual = screen.getByText(label);
  expect(within(actual.parentElement).getByRole('definition')).toHaveTextContent(display);
  await userEvent.click(screen.getByText('Inspect cost basis'));
  expect(screen.getByText(/Cost variance compares/)).toBeVisible();
  if (actualCost == null) expect(screen.getByText(/Incomplete cost evidence/)).toBeVisible();
  else expect(screen.queryByText(/Incomplete cost evidence/)).not.toBeInTheDocument();
  if (frozen) {
    const returned = screen.getByText('Returned stock cost');
    expect(within(returned.parentElement).getByRole('definition')).toHaveTextContent('€0.50');
  }
});

it('links a partial refund to its receipt and submits the exact cent amount', async () => {
  const data = {
    invoice_status: 'none', payment_status: 'paid', invoiced_cents: 0, estimated_profit_cents: 30,
    net_paid_cents: 1200, balance_cents: 0, entries: [
      { revision: 1, kind: 'payment', date: '2026-01-02', amount_cents: 1200, reference: 'Deposit' },
    ],
  };
  saveRecord.mockResolvedValue({ revision: 2 });
  const saved = vi.fn();
  render(<OrderFinance orderId="sample" finance={{ data, refetch: saved }} />);
  const user = userEvent.setup();
  await user.selectOptions(await screen.findByLabelText('Entry type'), 'refund');
  await user.type(screen.getByLabelText('Original entry'), 'Deposit{Enter}');
  await user.type(screen.getByLabelText('Amount (EUR)'), '1,01');
  await user.type(screen.getByLabelText('Reference or reason'), 'Correction');
  await user.click(screen.getByRole('button', { name: 'Record entry' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(saveRecord).toHaveBeenCalledWith('orders/sample/finance', expect.objectContaining({
    amount_cents: 101, reference: 'Correction', kind: 'refund', original_revision: 1, expected_revision: 1, operation_id: expect.any(String),
  }), undefined);
});
