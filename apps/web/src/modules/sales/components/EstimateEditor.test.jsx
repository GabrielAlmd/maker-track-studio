import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EstimateEditor from './EstimateEditor';
import { getFilaments } from '../../../services/filamentService';
import { getModels } from '../../../services/modelService';
import { getPrinters } from '../../../services/printerService';

vi.mock('../../../services/filamentService', () => ({ getFilaments: vi.fn() }));
vi.mock('../../../services/modelService', () => ({ getModels: vi.fn() }));
vi.mock('../../../services/printerService', () => ({ getPrinters: vi.fn() }));

it('keeps historical material IDs, manual weights, zero and blank waste when quantity changes', async () => {
  getModels.mockResolvedValue([]);
  getPrinters.mockResolvedValue([]);
  getFilaments.mockResolvedValue([{ id: 'active', brand: 'Test', type: 'PETG', color: 'Blue' }]);
  const materials = [
    { filament_id: 'historical', weight_g: 12.5, waste_g: 0 },
    { filament_id: 'active', weight_g: 8.75, waste_g: null },
  ];
  const assumptions = { printer_basis: 'global', print_time_minutes: 8, labor_hours: 0, post_process_cents: 0, other_cents: 0, materials };
  const record = { title: 'Workshop budget', items: [{
    id: 'line-1', name: 'Sample product', quantity: 1, assumptions,
    sources: { materials: [{ name: 'Historical PLA' }] },
  }] };
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(<EstimateEditor kind="budgets" record={record} customers={[]} command={{ busy: false }} onSave={onSave} />);
  const [historical] = await screen.findAllByRole('combobox', { name: 'Filament', exact: true });
  expect(historical).toHaveValue('Historical PLA');

  const quantity = screen.getByRole('spinbutton', { name: 'Quantity' });
  await user.clear(quantity);
  await user.type(quantity, '3');
  const [zero, blank] = screen.getAllByRole('spinbutton', { name: 'Waste included (g)' });
  expect(zero).toHaveValue(0);
  await user.type(blank, '1');
  await user.clear(blank);
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].items).toEqual([
    { id: 'line-1', model_id: null, name: 'Sample product', quantity: 3, assumptions },
  ]);
});
