import { DraftContext } from '../../../drafts/context';
import { draftKey, readDraft, writeDraft } from '../../../drafts/storage';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import QuickSale from './QuickSale';
import { getModel, getModels } from '../../../services/modelService';
import { getFilaments } from '../../../services/filamentService';
import { getMaterials } from '../../../services/inventoryService';
import { getPrinters } from '../../../services/printerService';
import { allCustomers, listQuickSaleStock, saveRecord } from '../services/businessService';

vi.mock('../../../services/modelService', () => ({ getModel: vi.fn(), getModels: vi.fn() }));
vi.mock('../../../services/filamentService', () => ({ getFilaments: vi.fn() }));
vi.mock('../../../services/inventoryService', () => ({ getMaterials: vi.fn() }));
vi.mock('../../../services/printerService', () => ({ getPrinters: vi.fn() }));
vi.mock('../services/businessService', () => ({ allCustomers: vi.fn(), listQuickSaleStock: vi.fn(), saveRecord: vi.fn() }));

const model = '11111111-1111-4111-8111-111111111111';
const lot = '22222222-2222-4222-8222-222222222222';
const material = '33333333-3333-4333-8333-333333333333';
const filament = '44444444-4444-4444-8444-444444444444';

const product = {
  id: model, print_time: 15, material_requirements: [{ id: material, material_type: 'PLA', color: 'Blue', part_weight_g: 10 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  allCustomers.mockResolvedValue([]);
  getModels.mockResolvedValue({ items: [{ id: model, name: 'Synthetic bracket' }], page_size: 25, total: 1 });
  getModel.mockResolvedValue(product);
  getFilaments.mockResolvedValue([{ id: filament, brand: 'Vendor A', type: 'PLA', color: 'Blue', avg_price: 50 }]);
  getMaterials.mockResolvedValue([]);
  getPrinters.mockResolvedValue([]);
  listQuickSaleStock.mockResolvedValue({ items: [{ print_run_item_id: lot, print_date: '2026-01-02', units_available: 5 }] });
  saveRecord.mockImplementation(async (path, request) => path.endsWith('/estimate')
    ? { token: 'estimate-token', unit_cost_cents: 500, total_cost_cents: 500 * request.quantity,
      suggested_unit_price_cents: request.cost.target.mode === 'margin' ? 833 : 700 }
    : { id: 'confirmed' });
});

async function start() {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/business/orders/quick-sale']}>
    <Routes>
      <Route path="/business/orders/quick-sale" element={<QuickSale />} />
      <Route path="/business/orders/:id" element={<h1>Confirmed order</h1>} />
    </Routes>
  </MemoryRouter>);
  await user.type(await screen.findByLabelText('Sale reference'), 'Counter sale');
  await user.click(await screen.findByRole('combobox', { name: 'Model', exact: true }));
  await user.click(await screen.findByRole('option', { name: 'Synthetic bracket' }));
  return user;
}

it('uses saved model details, applies the target price, and confirms edited cents', async () => {
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  expect(await screen.findByText(/saved print time of 15 min per unit/)).toBeVisible();
  expect(screen.getByLabelText('Print minutes per unit')).not.toBeVisible();
  await user.type(screen.getByLabelText('Target (%)'), '100');
  const preview = await screen.findByRole('button', { name: 'Calculate estimate' });
  await user.click(preview);
  expect(await screen.findByLabelText('Target (%)')).toHaveAttribute('aria-invalid', 'true');
  expect(saveRecord).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Target (%)'));
  await user.type(screen.getByLabelText('Target (%)'), '40,00');
  await user.click(preview);
  const apply = await screen.findByRole('button', { name: 'Apply suggested price' });
  expect(saveRecord).toHaveBeenCalledWith('quick-sales/estimate', expect.objectContaining({
    quantity: 1,
    cost: expect.objectContaining({
      source: 'model', minutes_per_unit: 15,
      filament_mapping: { [material]: filament },
      target: { mode: 'margin', value: 4000 },
    }),
  }));
  await user.click(apply);
  const price = screen.getByLabelText('Unit price (EUR)');
  expect(price).toHaveValue('8.33');
  await user.clear(price);
  await user.type(price, '9,10');
  expect(screen.getByText(/Estimated profit at final price €4.10/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Confirm sale' }));
  expect(await screen.findByRole('heading', { name: 'Confirmed order' })).toBeVisible();
  expect(saveRecord).toHaveBeenLastCalledWith('quick-sales', expect.objectContaining({
    unit_price_cents: 910, estimate_token: 'estimate-token', cost: expect.objectContaining({ source: 'model' }),
  }), undefined);
});

it('asks for print time only when missing and keeps time overrides available', async () => {
  getModel.mockResolvedValue({ ...product, print_time: 0 });
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  expect(await screen.findByText(/no usable print time/)).toBeVisible();
  await user.type(screen.getByLabelText('Target (%)'), '20');
  const preview = screen.getByRole('button', { name: 'Calculate estimate' });
  await user.click(preview);
  const minutes = screen.getByLabelText('Print minutes per unit');
  expect(minutes).toHaveAttribute('aria-invalid', 'true');
  expect(saveRecord).not.toHaveBeenCalled();
  await user.type(minutes, '7');
  await user.click(preview);
  expect(await screen.findByRole('button', { name: 'Apply suggested price' })).toBeVisible();
  expect(saveRecord).toHaveBeenCalledWith('quick-sales/estimate', expect.objectContaining({
    cost: expect.objectContaining({ minutes_per_unit: 7 }),
  }));
});

it('allows overriding saved print time without changing the model', async () => {
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  await user.click(await screen.findByText('Adjust cost assumptions'));
  await user.type(screen.getByLabelText('Print minutes per unit'), '30');
  expect(screen.getByText(/30 min per unit for this sale/)).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Pricing method'), 'markup');
  await user.type(screen.getByLabelText('Target (%)'), '40');
  await user.click(screen.getByRole('button', { name: 'Calculate estimate' }));
  expect(await screen.findByText(/Suggested price €7.00 per unit/)).toBeVisible();
  expect(saveRecord).toHaveBeenCalledWith('quick-sales/estimate', expect.objectContaining({
    cost: expect.objectContaining({ minutes_per_unit: 30, target: { mode: 'markup', value: 4000 } }),
  }));
});

it('lets the operator resolve ambiguous priced filaments without changing the model', async () => {
  const other = '55555555-5555-4555-8555-555555555555';
  getFilaments.mockResolvedValue([
    { id: filament, brand: 'Vendor A', type: 'PLA', color: 'Blue', avg_price: 50 },
    { id: other, brand: 'Vendor B', type: 'PLA', color: 'Blue', avg_price: 40 },
    { id: 'unpriced', brand: 'Unpriced', type: 'PLA', color: 'Blue', avg_price: 0 },
    { id: 'archived', brand: 'Archived', type: 'PLA', color: 'Blue', avg_price: 20, archived: true },
    { id: 'petg', brand: 'Different', type: 'PETG', color: 'Blue', avg_price: 20 },
  ]);
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  const picker = await screen.findByRole('combobox', { name: 'Filament for PLA — Blue' });
  const calculate = screen.getByRole('button', { name: 'Calculate estimate' });
  expect(calculate).toBeDisabled();
  await user.click(picker);
  expect(screen.queryByRole('option', { name: /Unpriced|Archived|Different/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: /Vendor B.*€40.00/ }));
  await user.type(screen.getByLabelText('Target (%)'), '40');
  await user.click(calculate);
  expect(await screen.findByRole('button', { name: 'Apply suggested price' })).toBeVisible();
  expect(saveRecord).toHaveBeenCalledWith('quick-sales/estimate', expect.objectContaining({
    cost: expect.objectContaining({ filament_mapping: { [material]: other }, minutes_per_unit: 15 }),
  }));
});

it('requires an explicit filament choice before pricing an older model’s total weight', async () => {
  getModel.mockResolvedValue({ ...product, material_requirements: [], material_weight: 12, waste_material: 2 });
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  expect(await screen.findByText(/price all 14 g per unit/)).toBeVisible();
  const calculate = screen.getByRole('button', { name: 'Calculate estimate' });
  expect(calculate).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: 'Filament for the full weight' }));
  await user.click(screen.getByRole('option', { name: /Vendor A.*€50.00/ }));
  await user.type(screen.getByLabelText('Target (%)'), '40');
  await user.click(calculate);
  expect(await screen.findByRole('button', { name: 'Apply suggested price' })).toBeVisible();
  expect(saveRecord).toHaveBeenCalledWith('quick-sales/estimate', expect.objectContaining({
    cost: expect.objectContaining({ legacy_filament_id: filament, minutes_per_unit: 15 }),
  }));
});

it('explains when an older model has no priced filament choices', async () => {
  getModel.mockResolvedValue({ ...product, material_requirements: [], material_weight: 12 });
  getFilaments.mockResolvedValue([{ id: filament, type: 'PLA', avg_price: 0 }]);
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  expect(await screen.findByText(/No active filaments have a price/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Calculate estimate' })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Cost source'), 'manual');
  expect(screen.getByLabelText('Cost per unit (EUR)')).toBeVisible();
});

it('retains a compatible stock lot and manual assumptions while requiring a fresh quote or explicit price', async () => {
  const otherLot = '99999999-9999-4999-8999-999999999999';
  listQuickSaleStock.mockResolvedValue({ items: [
    { print_run_item_id: lot, print_date: '2026-01-02', units_available: 5 },
    { print_run_item_id: otherLot, print_date: '2026-01-03', units_available: 3 },
  ] });
  const user = await start();
  await user.selectOptions(screen.getByLabelText('Fulfilment'), 'stock');
  async function chooseLot() {
    await user.click(await screen.findByRole('combobox', { name: 'Finished stock lot' }));
    await user.click(await screen.findByRole('option', { name: /5 available/ }));
  }
  await chooseLot();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  expect(screen.getByText(/uses the selected lot’s actual cost/)).toBeVisible();
  await user.type(screen.getByLabelText('Cost per unit (EUR)'), '5.00');
  await user.selectOptions(screen.getByLabelText('Pricing method'), 'markup');
  await user.type(screen.getByLabelText('Target (%)'), '40');
  await user.click(screen.getByRole('button', { name: 'Calculate estimate' }));
  await user.click(await screen.findByRole('button', { name: 'Apply suggested price' }));
  const confirm = screen.getByRole('button', { name: 'Confirm and dispatch' });
  expect(confirm).toBeEnabled();
  const quantity = screen.getByLabelText('Quantity', { exact: true });
  await user.clear(quantity);
  await user.type(quantity, '2');
  expect((await screen.findByRole('combobox', { name: 'Finished stock lot' })).value).toContain('22222222');
  expect(screen.getByLabelText('Cost per unit (EUR)')).toHaveValue('5.00');
  expect(screen.getByLabelText('Pricing method')).toHaveValue('markup');
  expect(screen.getByLabelText('Target (%)')).toHaveValue('40');
  expect(confirm).toBeDisabled();
  expect(screen.getByText(/applied price came from an earlier estimate/)).toBeVisible();
  await user.click(screen.getByRole('combobox', { name: 'Finished stock lot' }));
  await user.click(screen.getByRole('option', { name: /3 available/ }));
  expect(screen.getByLabelText('Cost per unit (EUR)')).toHaveValue('5.00');
  expect(screen.getByLabelText('Target (%)')).toHaveValue('40');
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  expect(confirm).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Keep current price' }));
  await user.click(confirm);
  await waitFor(() => expect(saveRecord).toHaveBeenLastCalledWith('quick-sales', expect.objectContaining({
    quantity: 2, stock_run_item_id: otherLot, unit_price_cents: 700, cost: undefined, estimate_token: undefined,
  }), undefined));
});

it('keeps assumptions and entered price after quantity changes and requires a new quote', async () => {
  const user = await start();
  await user.click(screen.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }));
  await user.selectOptions(await screen.findByLabelText('Printer cost basis'), 'global');
  await user.click(screen.getByText('Adjust cost assumptions', { exact: true }));
  await user.type(screen.getByLabelText('Print minutes per unit'), '22');
  const labor = screen.getByLabelText('Labor hours per unit');
  await user.clear(labor);
  await user.type(labor, '0.25');
  await user.type(screen.getByLabelText('Target (%)'), '40');
  await user.type(screen.getByLabelText('Unit price (EUR)'), '9.10');
  const preview = await screen.findByRole('button', { name: 'Calculate estimate' });
  await user.click(preview);
  await screen.findByRole('button', { name: 'Apply suggested price' });
  await user.clear(screen.getByLabelText('Quantity'));
  await user.type(screen.getByLabelText('Quantity'), '4');
  expect(screen.getByLabelText('Target (%)')).toHaveValue('40');
  expect(screen.getByLabelText('Print minutes per unit')).toHaveValue(22);
  expect(screen.getByLabelText('Unit price (EUR)')).toHaveValue('9.10');
  expect(screen.getByRole('button', { name: 'Confirm sale' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Calculate estimate' }));
  await screen.findByRole('button', { name: 'Apply suggested price' });
  expect(saveRecord).toHaveBeenLastCalledWith('quick-sales/estimate', expect.objectContaining({
    quantity: 4, cost: expect.objectContaining({ minutes_per_unit: 22, labor_hours_per_unit: 0.25, printer_basis: 'global' }),
  }));
});

it('rechecks a retained stock lot beyond the current page and clears it after depletion', async () => {
  const alternative = '99999999-9999-4999-8999-999999999999';
  listQuickSaleStock.mockImplementation(async (_model, quantity, _page, lotId) => ({
    items: lotId ? [] : [{
      print_run_item_id: quantity === 1 ? lot : alternative, print_date: '2026-01-02', units_available: 4,
    }],
    has_more: !lotId && quantity === 2,
  }));
  const user = await start();
  await user.selectOptions(screen.getByLabelText('Fulfilment'), 'stock');
  await user.click(await screen.findByRole('combobox', { name: 'Finished stock lot' }));
  await user.click(await screen.findByRole('option', { name: /22222222/ }));
  await user.type(screen.getByLabelText('Unit price (EUR)'), '9.10');
  const confirm = screen.getByRole('button', { name: 'Confirm and dispatch' });
  expect(confirm).toBeEnabled();
  const quantity = screen.getByLabelText('Quantity', { exact: true });
  await user.clear(quantity);
  await user.type(quantity, '2');
  expect(await screen.findByText(/That lot no longer has enough available stock/)).toBeVisible();
  expect(listQuickSaleStock).toHaveBeenCalledWith(model, 2, 1, lot);
  expect(confirm).toBeDisabled();
  expect(screen.getByLabelText('Unit price (EUR)')).toHaveValue('9.10');
  expect((await screen.findByRole('combobox', { name: 'Finished stock lot' })).value).toBe('');
  expect(saveRecord).not.toHaveBeenCalled();
});

it('explicitly retries a recovered stock sale with its original operation after a lost response', async () => {
  const scope = '789c968c-0f4b-4196-ab82-f8e55b1119a0';
  const operation = '73188480-bec2-4745-a809-e8dda4a940df';
  const key = draftKey(scope, 'quick-sale');
  const payload = { reference: 'Fixture sale', model_id: model, stock_run_item_id: lot, quantity: 1, unit_price_cents: 725 };
  writeDraft(key, {
    base: {}, values: {}, stamp: 'previous', revision: 0,
    attempt: { id: operation, signature: JSON.stringify(['quick-sales', payload]) },
  });
  listQuickSaleStock.mockResolvedValue({ items: [] });
  const user = userEvent.setup();
  const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    render(<DraftContext.Provider value={{ scope, refresh: async () => scope }}>
      <MemoryRouter initialEntries={['/business/orders/quick-sale']}>
        <Routes>
          <Route path="/business/orders/quick-sale" element={<QuickSale />} />
          <Route path="/business/orders/:id" element={<h1>Confirmed order</h1>} />
        </Routes>
      </MemoryRouter>
    </DraftContext.Provider>);
    expect(await screen.findByRole('button', { name: 'Retry previous save' })).toBeVisible();
    expect(saveRecord).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Merge draft with latest' }));
    expect(await screen.findByText('Local draft kept on this device.')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Retry previous save' }));
    expect(await screen.findByRole('heading', { name: 'Confirmed order' })).toBeVisible();
    expect(saveRecord).toHaveBeenCalledOnce();
    expect(saveRecord).toHaveBeenCalledWith('quick-sales', { ...payload, operation_id: operation }, undefined, {
      headers: { 'X-Maker-Draft-Scope': scope }, localizedError: true,
    });
    expect(readDraft(key)).toBeNull();
  } finally {
    confirmation.mockRestore();
    localStorage.removeItem(key);
  }
});
