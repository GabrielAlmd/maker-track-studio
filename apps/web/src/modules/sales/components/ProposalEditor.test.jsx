import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProposalEditor from './ProposalEditor';

it('allows issuing a saved revision after restoring the original price in localized units', async () => {
  const user = userEvent.setup();
  const line = { id: 'budget-line', name: 'Bracket', estimate: { unit_cents: 1200 } };
  const budget = { id: 'budget', revision: 1, title: 'Quote', customer_id: 'workshop', items: [line] };
  const record = {
    id: 'proposal', revision: 1, customer_id: 'workshop',
    terms: { title: 'Quote', valid_until: '2099-12-31', due_date: '', lead_time_days: 0, delivery_terms: '', payment_terms: '' },
    lines: [{ budget_line_id: line.id, description: line.name, price: { mode: 'manual', value: 1200 }, discount: { mode: '', value: 0 } }],
    order_discount: { mode: '', value: 0 },
  };
  const onIssue = vi.fn();
  render(<ProposalEditor record={record} budget={budget} customers={[{ id: 'workshop', name: 'Workshop' }]}
    command={{}} onIssue={onIssue} />);
  const price = screen.getByLabelText('Amount (EUR)', { exact: true });
  const issue = screen.getByRole('button', { name: 'Issue proposal' });
  expect(issue).toBeEnabled();
  await user.clear(price);
  await user.type(price, '12.01');
  await user.tab();
  expect(issue).toBeDisabled();
  await user.clear(price);
  await user.type(price, '12,0');
  await user.tab();
  expect(price).toHaveValue('12.00');
  expect(issue).toBeEnabled();
  await user.click(issue);
  expect(onIssue).toHaveBeenCalledOnce();
});
