import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import OrderFulfilment from './OrderFulfilment';
import { getRecord, saveRecord } from '../services/businessService';

vi.mock('../services/businessService', () => ({ getRecord: vi.fn(), saveRecord: vi.fn() }));

it('ships against the selected hold and reuses the operation ID after an uncertain response', async () => {
  getRecord.mockResolvedValue({
    status: 'unfulfilled', can_cancel: true, lines: [{
      allocation_id: 'allocation', name: 'Test model', run_item_id: 'run-item', revision: 4,
      reservable: 0, reserved: 2, shipped: 0, returned: 0,
      events: [{ kind: 'reserve', operation_id: 'hold', units: 2, remaining: 2, reason: 'Sample' }],
    }],
  });
  saveRecord.mockRejectedValueOnce(new Error('connection closed')).mockResolvedValueOnce({ sequence: 5 });
  render(<OrderFulfilment id="order" />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Reason or shipment reference'), 'Shipment 101');
  const submit = () => user.click(screen.getByRole('button', { name: 'Record event' }));
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  await submit();
  await waitFor(() => expect(getRecord).toHaveBeenCalledTimes(2));
  expect(saveRecord.mock.calls[0]).toEqual(['orders/order/fulfilment', {
    operation_id: expect.any(String), units: 1, reason: 'Shipment 101',
    allocation_id: 'allocation', reference: 'hold', expected_revision: 4, kind: 'dispatch',
  }, undefined]);
  expect(saveRecord.mock.calls[1]).toEqual(saveRecord.mock.calls[0]);
});

it('keeps a drafted fulfilment event tied to its lot after refresh failure and retry', async () => {
  vi.clearAllMocks();
  const first = {
    allocation_id: 'allocation-a', name: 'First lot', run_item_id: 'run-a', revision: 4,
    reservable: 2, reserved: 0, shipped: 0, returned: 0, events: [],
  };
  const second = { ...first, allocation_id: 'allocation-b', name: 'Second lot', run_item_id: 'run-b' };
  const loaded = { status: 'unfulfilled', can_cancel: true, lines: [first, second] };
  getRecord.mockResolvedValueOnce(loaded).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ ...loaded, lines: [second] });
  saveRecord.mockResolvedValue({ sequence: 5 });
  const { rerender } = render(<OrderFulfilment id="order" allocationRevision={1} />);
  const user = userEvent.setup();
  expect(await screen.findByRole('combobox')).toHaveValue('Reserve · First lot · Lot run-a (2 eligible)');
  await user.type(screen.getByLabelText('Reason or shipment reference'), 'Order 101');
  rerender(<OrderFulfilment id="order" allocationRevision={2} />);
  const submit = screen.getByRole('button', { name: 'Record event' });
  expect(submit).toBeDisabled();
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/selected action is no longer available/)).toBeVisible();
  expect(screen.getByLabelText('Reason or shipment reference')).toHaveValue('Order 101');
  expect(submit).toBeDisabled();
  await user.click(submit);
  expect(saveRecord).not.toHaveBeenCalled();

  await user.click(screen.getByRole('combobox'));
  await user.click(screen.getByRole('option', { name: /Second lot/ }));
  await user.click(submit);
  await waitFor(() => expect(saveRecord).toHaveBeenCalledWith('orders/order/fulfilment', expect.objectContaining({
    allocation_id: 'allocation-b', kind: 'reserve', reason: 'Order 101',
  }), undefined));
});
