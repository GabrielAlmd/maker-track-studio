import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SalesFinancialSummary from './SalesFinancialSummary';

it('does not describe unavailable modern costs as live legacy estimates', async () => {
  render(<SalesFinancialSummary profitability={{ state: 'not_calculated', revenue_cents: 500 }} fulfilmentStatus="confirmed" />);
  await userEvent.click(screen.getByText('Inspect cost basis'));
  expect(screen.getByText(/Incomplete cost evidence/)).toBeVisible();
  expect(screen.queryByText(/Live order estimate uses/)).not.toBeInTheDocument();
});
