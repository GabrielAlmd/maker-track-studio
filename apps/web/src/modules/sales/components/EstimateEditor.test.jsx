import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EstimateEditor from './EstimateEditor';
import { getFilaments } from '../../../services/filamentService';
import { getModels } from '../../../services/modelService';
import { getMaterials } from '../../../services/inventoryService';
import { getPrinters } from '../../../services/printerService';

vi.mock('../../../services/filamentService', () => ({ getFilaments: vi.fn() }));
vi.mock('../../../services/modelService', () => ({ getModels: vi.fn() }));
vi.mock('../../../services/printerService', () => ({ getPrinters: vi.fn() }));

vi.mock('../../../services/inventoryService', () => ({ getMaterials: vi.fn() }));
beforeEach(() => getMaterials.mockResolvedValue([]));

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

it('loads per-unit model defaults, preserves zero overrides, and requires review when the model changes', async () => {
  getModels.mockResolvedValue([
    { id: 'm1', name: 'Bracket', print_time: 23, material_requirements: [{ id: 'r1', material_type: 'PLA', color: 'Blue', part_weight_g: 12, waste_weight_g: 2 }] },
    { id: 'm2', name: 'Cover', print_time: 40, material_requirements: [{ id: 'r2', material_type: 'PLA', color: 'Blue', part_weight_g: 3 }] },
  ]);
  getPrinters.mockResolvedValue([{ id: 'p1', name: 'Workshop', is_default: true }]);
  getFilaments.mockResolvedValue([{ id: 'f1', brand: 'Test', type: 'PLA', color: 'Blue' }]);
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(<EstimateEditor kind="budgets" customers={[]} command={{ busy: false }} onSave={onSave} />);
  await user.type(await screen.findByRole('combobox', { name: 'Model', exact: true }), 'Bracket');
  await user.click(screen.getByRole('option', { name: 'Bracket' }));
  expect(screen.getByLabelText(/Print minutes per unit/)).toHaveValue(23);
  expect(screen.getByLabelText('Grams per unit')).toHaveValue(14);
  const quantity = screen.getByLabelText('Quantity');
  await user.clear(quantity);
  await user.type(quantity, '8');
  expect(screen.getByLabelText('Grams per unit')).toHaveValue(14);
  await user.clear(screen.getByLabelText('Waste included (g)'));
  await user.type(screen.getByLabelText('Waste included (g)'), '0');
  await user.selectOptions(screen.getByLabelText('Printer cost basis'), 'machine');
  await user.click(screen.getByRole('button', { name: /Use default printer/ }));
  await user.type(screen.getByRole('combobox', { name: 'Model', exact: true }), 'Cover');
  await user.click(screen.getByRole('option', { name: 'Cover' }));
  await user.type(await screen.findByLabelText('Title'), 'Workshop quote');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(onSave).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Keep current estimates' }));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].items[0]).toMatchObject({
    model_id: 'm2', quantity: 8,
    assumptions: { printer_id: 'p1', print_time_minutes: 23, materials: [{ filament_id: 'f1', weight_g: 14, waste_g: 0 }] },
  });
});

it('passes full per-unit precision and known included waste to the canonical estimate', async () => {
  getModels.mockResolvedValue([{ id: 'm1', name: 'Bracket', print_time: 23, material_requirements: [
    { id: 'r1', material_type: 'PLA', color: 'Blue', part_weight_g: 1.2344, waste_weight_g: 5 },
    { id: 'r2', material_type: 'PLA', color: 'Blue', part_weight_g: 10, waste_weight_g: null },
  ] }]);
  getPrinters.mockResolvedValue([]);
  getFilaments.mockResolvedValue([{ id: 'f1', brand: 'Test', type: 'PLA', color: 'Blue' }]);
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(<EstimateEditor kind="budgets" customers={[]} command={{ busy: false }} onSave={onSave} />);
  await user.type(await screen.findByLabelText('Title'), 'Workshop quote');
  await user.type(await screen.findByRole('combobox', { name: 'Model', exact: true }), 'Bracket');
  await user.click(screen.getByRole('option', { name: 'Bracket' }));
  expect(screen.getByLabelText('Grams per unit')).toHaveValue(16.2344);
  expect(screen.getByLabelText('Waste included (g)')).toHaveValue(5);
  expect(screen.getByText(/Some waste per unit is unknown/)).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Printer cost basis'), 'global');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].items[0].assumptions.materials).toEqual([{ filament_id: 'f1', weight_g: 16.2344, waste_g: 5 }]);
});

it('preserves zero minutes for an ad hoc line and leaves missing model time blank', async () => {
  getModels.mockResolvedValue([{ id: 'm1', name: 'Untimed housing', print_time: 0 }]);
  getPrinters.mockResolvedValue([]);
  getFilaments.mockResolvedValue([]);
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(<EstimateEditor kind="budgets" customers={[]} command={{ busy: false }} onSave={onSave} />);
  await user.type(await screen.findByLabelText('Title'), 'Workshop quote');
  await user.type(screen.getByLabelText('Name'), 'Housing');
  await user.selectOptions(screen.getByLabelText('Printer cost basis'), 'global');
  const postProcess = screen.getByLabelText('Post-processing per unit (EUR)');
  await user.clear(postProcess);
  await user.type(postProcess, '0.25');
  const minutes = screen.getByLabelText('Print minutes per unit');
  expect(minutes).toHaveValue(0);
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].items[0].assumptions.print_time_minutes).toBe(0);
  expect(onSave.mock.calls[0][0].items[0].assumptions.post_process_cents).toBe(25);

  await user.type(screen.getByRole('combobox', { name: 'Model', exact: true }), 'Untimed');
  await user.click(screen.getByRole('option', { name: 'Untimed housing' }));
  expect(minutes).toHaveValue(null);
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Enter a valid value.')).toBeVisible();
  expect(onSave).toHaveBeenCalledOnce();
});
