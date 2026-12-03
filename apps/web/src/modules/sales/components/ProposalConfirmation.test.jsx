import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProposalConfirmation from './ProposalConfirmation';
import ProposalDisposition from './ProposalDisposition';
import { saveRecord } from '../services/businessService';

vi.mock('../services/businessService', () => ({ saveRecord: vi.fn() }));

const document = { id: 'proposal-id', revision: 3, terms: { valid_until: '2099-01-01' } };

function renderConfirmation(record = document) {
  render(<MemoryRouter initialEntries={['/proposal']}>
    <Routes>
      <Route path="/proposal" element={<ProposalConfirmation document={record} />} />
      <Route path="/business/orders/:id" element={<h1>Confirmed order</h1>} />
    </Routes>
  </MemoryRouter>);
}

beforeEach(() => vi.resetAllMocks());

it('retries an uncertain confirmation with the same operation ID and navigates only after success', async () => {
  saveRecord.mockRejectedValueOnce(new Error('Connection closed')).mockResolvedValueOnce({ id: 'order-id' });
  renderConfirmation();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Customer PO'), 'PO-123');
  const submit = () => user.click(screen.getByRole('button', { name: 'Confirm customer acceptance' }));
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  expect(screen.getByLabelText('Customer PO')).toHaveValue('PO-123');
  expect(screen.queryByRole('heading', { name: 'Confirmed order' })).not.toBeInTheDocument();

  await submit();
  expect(await screen.findByRole('heading', { name: 'Confirmed order' })).toBeInTheDocument();
  const [path, payload] = saveRecord.mock.calls[0];
  expect(path).toBe('orders');
  expect(payload).toEqual({
    purchase_order: 'PO-123', proposal_id: 'proposal-id', proposal_revision: 3, expected_revision: 0,
    operation_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  });
  expect(saveRecord.mock.calls[1]).toEqual(saveRecord.mock.calls[0]);
});

it('keeps a conflicting acceptance on the document and shows a localized error', async () => {
  saveRecord.mockRejectedValue({ response: { status: 409, data: { error: { message: 'internal details' } } } });
  renderConfirmation();
  await userEvent.click(screen.getByRole('button', { name: 'Confirm customer acceptance' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('this action is no longer available');
  expect(screen.queryByText('internal details')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Confirmed order' })).not.toBeInTheDocument();
});

it('does not offer either action when the server reports expiry', async () => {
  render(<ProposalDisposition proposal={{ ...document, status: 'expired' }} />);
  expect(screen.getByText('This proposal has expired.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm customer acceptance' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Decline proposal' })).not.toBeInTheDocument();
  await waitFor(() => expect(saveRecord).not.toHaveBeenCalled());
});

it('validates the reason, retains it on failure and reuses the retry receipt', async () => {
  const reason = 'Customer chose a different option';
  saveRecord.mockRejectedValueOnce(new Error('Connection closed')).mockResolvedValueOnce({
    id: document.id, revision: document.revision, reason, declined_at: '2026-09-20T10:00:00Z',
  });
  render(<MemoryRouter><ProposalDisposition proposal={{ ...document, status: 'issued' }} /></MemoryRouter>);
  const user = userEvent.setup();
  const open = screen.getByRole('button', { name: 'Decline proposal' });
  await user.click(open);
  const input = screen.getByRole('textbox', { name: 'Decline reason' });
  expect(input).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(open).toHaveFocus();
  await user.click(open);
  const submit = screen.getByRole('button', { name: 'Record decline' });
  await user.click(submit);
  expect(screen.getByRole('textbox', { name: 'Decline reason' })).toHaveAccessibleDescription('Enter a valid value.');
  expect(saveRecord).not.toHaveBeenCalled();
  await user.type(screen.getByRole('textbox', { name: 'Decline reason' }), reason);
  await user.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.');
  expect(screen.getByRole('textbox', { name: 'Decline reason' })).toHaveValue(reason);
  await user.click(submit);
  expect(await screen.findByRole('heading', { name: 'This proposal revision was declined.' })).toHaveFocus();
  expect(screen.getByText(reason)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm customer acceptance' })).not.toBeInTheDocument();
  expect(saveRecord.mock.calls[0]).toEqual(['proposals/proposal-id/decline', {
    expected_revision: 3, reason, operation_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  }, undefined]);
  expect(saveRecord.mock.calls[1]).toEqual(saveRecord.mock.calls[0]);
});

it('retains the decline reason while retrying a failed status refresh', async () => {
  const proposal = { ...document, status: 'issued' };
  const onReload = vi.fn();
  const view = (reloadError = false, current = proposal) => <MemoryRouter>
    <ProposalDisposition proposal={current} onReload={onReload} reloadError={reloadError} />
  </MemoryRouter>;
  const { rerender } = render(view());
  const user = userEvent.setup();
  saveRecord.mockRejectedValue({ response: { status: 409, data: { error: { code: 'superseded' } } } });
  await user.click(screen.getByRole('button', { name: 'Decline proposal' }));
  const dialog = within(screen.getByRole('dialog'));
  const reason = dialog.getByRole('textbox', { name: 'Decline reason' });
  await user.type(reason, 'Sample reason');
  await user.click(dialog.getByRole('button', { name: 'Record decline' }));
  await user.click(await dialog.findByRole('button', { name: 'Reload proposal status' }));
  expect(onReload).toHaveBeenCalledOnce();
  rerender(view(true));
  expect(dialog.getByRole('alert')).toHaveTextContent('Could not load this information');
  expect(dialog.getByRole('button', { name: 'Record decline' })).toBeDisabled();
  expect(reason).toHaveValue('Sample reason');
  await user.click(dialog.getByRole('button', { name: 'Reload proposal status' }));
  expect(onReload).toHaveBeenCalledTimes(2);
  rerender(view(false, { ...proposal, status: 'superseded' }));
  expect(screen.getByRole('heading', { name: 'A newer revision replaced this proposal revision.' })).toHaveFocus();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
