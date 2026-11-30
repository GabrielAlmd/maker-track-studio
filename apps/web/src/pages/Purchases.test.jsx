import { apiPage } from '../test/apiFixtures';
import { getFilamentTypes, updateFilamentTypes } from '../services/filamentTypeService';
vi.mock('../services/filamentTypeService', () => ({
  getFilamentTypes: vi.fn().mockResolvedValue(['PLA', 'PETG', 'Custom']),
  updateFilamentTypes: vi.fn().mockResolvedValue([]),
}));

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
import i18n from '../i18n';
import Purchases from './Purchases';
import * as filamentPurchaseService from '../services/filamentPurchaseService';
import * as filamentService from '../services/filamentService';

vi.mock('../services/filamentPurchaseService', () => ({
  getFilamentPurchases: vi.fn(),
  createFilamentPurchase: vi.fn(),
  createFilamentPurchaseBatch: vi.fn(),
  updateFilamentPurchase: vi.fn(),
  deleteFilamentPurchase: vi.fn(),
}));

vi.mock('../services/filamentService', () => ({
  getFilaments: vi.fn(),
  getFilamentBrands: vi.fn().mockResolvedValue(['Bambu', 'Prusa']),
  createFilament: vi.fn(),
  updateFilament: vi.fn(),
  deleteFilament: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Purchases page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => i18n.changeLanguage('en'));

  it('requests the next server page while keeping the filament lookup unpaginated (A05/B04)', async () => {
    filamentService.getFilaments.mockResolvedValue([]);
    filamentPurchaseService.getFilamentPurchases
      .mockResolvedValueOnce(apiPage(Array.from({ length: 25 }, (_, index) => ({
        id: `purchase-${index}`, filament_id: `f${index}`, price: 20, amount: 1, purchase_date: '2026-09-01T12:00:00Z',
        filament: { brand: `Brand ${index}`, type: 'PLA', color: 'Blue' },
      })), { total: 26 }))
      .mockResolvedValueOnce(apiPage([{
        id: 'last', filament_id: 'f-last', price: 30, amount: 1, purchase_date: '2026-09-02T12:00:00Z',
        filament: { brand: 'Last brand', type: 'PETG', color: 'Red' },
      }], { total: 26, page: 2 }));
    const user = userEvent.setup();
    render(<Purchases />);
    await screen.findByText('Brand 0');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Last brand')).toBeInTheDocument();
    expect(screen.queryByText('Brand 0')).not.toBeInTheDocument();
    expect(filamentPurchaseService.getFilamentPurchases).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 25 }));
    expect(filamentService.getFilaments).toHaveBeenCalledWith();
  });

  it('renders purchases with resolved filament labels', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([
      {
        id: 'p1',
        filament_id: 'f1',
        price: 24.99,
        amount: 1000,
        purchase_date: '2026-04-01T00:00:00.000Z',
      },
    ]));
    filamentService.getFilaments.mockResolvedValueOnce([
      { id: 'f1', brand: 'Prusa', type: 'PLA', color: 'Orange' },
    ]);

    render(<Purchases />);

    expect(await screen.findByText('Prusa')).toBeInTheDocument();
    expect(screen.getByText(/PLA — Orange/i)).toBeInTheDocument();
    expect(screen.getByText('€24.99')).toBeInTheDocument();
  });

  it('shows validation errors when submitting empty purchase form', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([]));
    filamentService.getFilaments.mockResolvedValueOnce([]);
    const user = userEvent.setup();

    render(<Purchases />);

    await user.click(await screen.findByRole('button', { name: /record first purchase/i }));
    await user.click(screen.getAllByRole('button', { name: /record purchase/i })[1]);

    expect(await screen.findByText('Filament is required')).toBeInTheDocument();
    expect(screen.getByText('Price must be a number')).toBeInTheDocument();
    expect(screen.getByText('Amount must be a number')).toBeInTheDocument();
  });

  it('announces localized numeric errors while retaining the selected filament and quantity', async () => {
    await i18n.changeLanguage('pt-PT');
    filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
    filamentService.getFilaments.mockResolvedValue([{ id: 'f1', brand: 'Test', type: 'PLA', color: 'Jade' }]);
    const user = userEvent.setup();
    render(<Purchases />);
    await user.click(await screen.findByRole('button', { name: 'Registar a primeira compra' }));
    const filament = screen.getByRole('combobox', { name: 'Filamento', exact: true });
    await user.type(filament, 'Jade{Enter}');
    const amount = screen.getByRole('spinbutton', { name: 'Quantidade (kg)' });
    await user.type(amount, '1.125');
    await user.type(screen.getByLabelText('Data da compra'), '2026-09-18');
    await user.click(screen.getAllByRole('button', { name: 'Registar compra', exact: true }).at(-1));

    const price = screen.getByRole('spinbutton', { name: 'Preço (€)' });
    expect(await screen.findByText('O preço tem de ser um número')).toHaveAttribute('role', 'alert');
    expect(price).toHaveAccessibleDescription('O preço tem de ser um número');
    expect(price).toHaveFocus();
    expect(price).toHaveAttribute('placeholder', 'p. ex. 24,99');
    expect(filament).toHaveValue('Test PLA — Jade');
    expect(amount).toHaveValue(1.125);
    expect(filamentPurchaseService.createFilamentPurchaseBatch).not.toHaveBeenCalled();
  });

  it('submits valid purchase payload', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
    filamentService.getFilaments.mockResolvedValue([
      { id: 'f1', brand: 'Bambu', type: 'PETG', color: 'Black' },
    ]);
    filamentPurchaseService.createFilamentPurchaseBatch.mockResolvedValueOnce({ id: 'purchase-1' });
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([]));

    const user = userEvent.setup();
    render(<Purchases />);

    await user.click(await screen.findByRole('button', { name: /record first purchase/i }));

    const filament = screen.getByRole('combobox', { name: 'Filament' });
    await user.type(filament, 'black');
    await user.click(screen.getByRole('option', { name: /Black$/ }));
    await user.type(screen.getByPlaceholderText(/e.g. 24.99/i), '21.5');
    await user.type(screen.getByPlaceholderText(/^e.g. 1$/i), '1');
    const purchaseDateInput = document.querySelector('input[name="purchase_date"]');
    if (!purchaseDateInput) {
      throw new Error('purchase_date input not found');
    }
    await user.type(purchaseDateInput, '2026-04-01');
    await user.type(screen.getByLabelText('Supplier', { exact: true }), ' Workshop Supply ');
    await user.type(screen.getByLabelText('Supplier reference', { exact: true }), 'S-123');
    const url = screen.getByLabelText('Purchase URL');
    await user.type(url, 'file:///tmp/spool');
    await user.click(screen.getAllByRole('button', { name: /record purchase/i })[1]);
    expect(await screen.findByText(/Enter a valid HTTP or HTTPS URL/)).toBeVisible();
    expect(filamentPurchaseService.createFilamentPurchaseBatch).not.toHaveBeenCalled();
    await user.clear(url);
    await user.type(url, ' https://shop.example.test/spool ');
    await user.click(screen.getAllByRole('button', { name: /record purchase/i })[1]);

    await waitFor(() => {
      expect(filamentPurchaseService.createFilamentPurchaseBatch).toHaveBeenCalledWith({
        operation_id: expect.any(String),
        items: [{ filament_id: 'f1', price: 21.5, amount: 1, supplier: 'Workshop Supply', supplier_reference: 'S-123', purchase_url: 'https://shop.example.test/spool' }],
        purchase_date: '2026-04-01T00:00:00.000Z',
      });
    });
  });

  it('records existing and new filaments together and preserves the form after failure', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
    filamentService.getFilaments.mockResolvedValue([
      { id: 'f1', brand: 'Bambu', type: 'PLA', color: 'Black' },
    ]);
    filamentPurchaseService.createFilamentPurchaseBatch.mockRejectedValueOnce(new Error('Failed')).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    render(<Purchases />);
    await user.click(await screen.findByRole('button', { name: /record first purchase/i }));
    await user.type(screen.getByLabelText('Purchase Date'), '2026-04-01');
    const filament = screen.getByRole('combobox', { name: 'Filament' });
    await user.type(filament, 'black');
    await user.click(screen.getByRole('option', { name: /Black$/ }));
    await user.type(screen.getByLabelText('Price (€)'), '20');
    await user.type(screen.getByLabelText('Amount (kg)'), '1');
    await user.click(screen.getByText('Add another filament'));
    const createActions = screen.getAllByRole('button', { name: /create new filament/i });
    expect(createActions).toHaveLength(2);
    expect(screen.queryByRole('option', { name: /new filament/i })).not.toBeInTheDocument();
    await user.click(createActions[1]);
    expect(screen.getAllByLabelText('Filament')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Select an existing filament' }));
    expect(screen.getAllByLabelText('Filament')[1]).toHaveValue('');
    await user.click(screen.getAllByRole('button', { name: /create new filament/i })[1]);
    await user.type(screen.getByRole('combobox', { name: 'Brand' }), 'bamb');
    await user.click(screen.getByRole('option', { name: 'Bambu' }));
    await user.type(screen.getByLabelText('Type'), 'PETG{Enter}');
    await user.type(screen.getByLabelText('Color'), 'Blue');
    await user.type(screen.getByLabelText('Product URL (optional)'), 'https://catalog.example.test/blue');
    await user.type(screen.getAllByLabelText('Price (€)')[1], '30');
    await user.type(screen.getAllByLabelText('Amount (kg)')[1], '2');
    expect(screen.getByText('Total: €50.00')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /^record purchase$/i })[1]);
    await waitFor(() => expect(filamentPurchaseService.createFilamentPurchaseBatch).toHaveBeenCalledWith({
      operation_id: expect.any(String),
      purchase_date: '2026-04-01T00:00:00.000Z',
      items: [
        { filament_id: 'f1', price: 20, amount: 1, supplier: '', supplier_reference: '', purchase_url: '' },
        { new_filament: { brand: 'Bambu', type: 'PETG', color: 'Blue', product_url: 'https://catalog.example.test/blue' }, price: 30, amount: 2, supplier: '', supplier_reference: '', purchase_url: '' },
      ],
    }));
    expect(screen.getByRole('combobox', { name: 'Brand' })).toHaveValue('Bambu');
    await user.click(screen.getAllByRole('button', { name: /^record purchase$/i })[1]);
    await waitFor(() => expect(screen.queryByText('Record New Purchase')).not.toBeInTheDocument());
    expect(filamentPurchaseService.createFilamentPurchaseBatch.mock.calls[0][0].operation_id)
      .toBe(filamentPurchaseService.createFilamentPurchaseBatch.mock.calls[1][0].operation_id);
    expect(filamentService.getFilaments).toHaveBeenCalledTimes(2);
  });

  it('manages types during a purchase without losing entered values', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
    filamentService.getFilaments.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<Purchases />);
    await user.click(await screen.findByRole('button', { name: /record first purchase/i }));
    await user.type(screen.getByLabelText('Purchase Date'), '2026-04-01');
    await user.click(screen.getByRole('button', { name: /create new filament/i }));
    await user.type(screen.getByLabelText('Brand'), 'My brand');
    await user.click(await screen.findByRole('combobox', { name: 'Type' }));
    expect(screen.getByRole('option', { name: 'Custom' })).toBeInTheDocument();
    await user.click(screen.getByText('Manage types'));
    await user.click(screen.getByText('Add type'));
    await user.type(screen.getByLabelText('Type 4'), 'PLA Silk');
    getFilamentTypes.mockResolvedValueOnce(['PLA', 'PETG', 'Custom', 'PLA Silk']);
    await user.click(screen.getByText('Save types'));
    await user.click(await screen.findByRole('combobox', { name: 'Type' }));
    expect(await screen.findByRole('option', { name: 'PLA Silk' })).toBeInTheDocument();
    expect(updateFilamentTypes).toHaveBeenCalledWith(['PLA', 'PETG', 'Custom', 'PLA Silk']);
    expect(screen.getByLabelText('Brand')).toHaveValue('My brand');
    expect(screen.getByLabelText('Purchase Date')).toHaveValue('2026-04-01');
    await user.type(screen.getByLabelText('Type'), 'PLA Silk{Enter}');
    expect(screen.getByLabelText('Type')).toHaveValue('PLA Silk');
  });

  it('removes an unused line before validation', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
    filamentService.getFilaments.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<Purchases />);
    await user.click(await screen.findByRole('button', { name: /record first purchase/i }));
    await user.click(screen.getByText('Add another filament'));
    await user.click(screen.getByRole('button', { name: 'Remove filament 2' }));
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });

  it('edits an existing purchase', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([
      { id: 'p1', filament_id: 'f1', price: 24.99, amount: 1000, purchase_date: '2026-04-01T00:00:00.000Z' },
    ]));
    filamentService.getFilaments.mockResolvedValue([
      { id: 'f1', brand: 'Prusa', type: 'PLA', color: 'Orange' },
    ]);
    filamentPurchaseService.updateFilamentPurchase.mockResolvedValueOnce({});
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([]));

    const user = userEvent.setup();
    render(<Purchases />);

    await user.click(await screen.findByRole('button', { name: /edit/i }));

    const priceInput = screen.getByPlaceholderText(/e.g. 24.99/i);
    await user.clear(priceInput);
    await user.type(priceInput, '30.00');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(filamentPurchaseService.updateFilamentPurchase).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ filament_id: 'f1', price: 30 }),
      );
    });
  });

  it('deletes a purchase after confirmation', async () => {
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([
      { id: 'p1', filament_id: 'f1', price: 24.99, amount: 1000, purchase_date: '2026-04-01T00:00:00.000Z' },
    ]));
    filamentService.getFilaments.mockResolvedValue([
      { id: 'f1', brand: 'Prusa', type: 'PLA', color: 'Orange' },
    ]);
    filamentPurchaseService.deleteFilamentPurchase.mockResolvedValueOnce({});
    filamentPurchaseService.getFilamentPurchases.mockResolvedValueOnce(apiPage([]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const user = userEvent.setup();
    render(<Purchases />);

    await user.click(await screen.findByRole('button', { name: /delete/i }));

    await waitFor(() => {
      expect(filamentPurchaseService.deleteFilamentPurchase).toHaveBeenCalledWith('p1');
    });
  });
});

it('uses the latest exact history per line and blocks a copied total after its supplier changes', async () => {
  const purchaseDate = '2026-09-12T00:00:00.000Z';
  const prior = { id: 'latest', filament_id: 'f1', price: 24.99, amount: 1, supplier: 'Workshop Supply',
    supplier_reference: 'PLA-1', purchase_url: 'https://shop.example.test/pla-1', purchase_date: purchaseDate };
  const filaments = [
    { id: 'f1', brand: 'Prusa', type: 'PLA', color: 'Orange', purchases: [
      { ...prior, id: 'older', supplier: 'Former shop', supplier_reference: 'FORMER-1', purchase_date: '2026-09-01T00:00:00Z' },
      { ...prior, id: 'different', filament_id: 'f2', purchase_date: '2026-10-01T00:00:00Z' }, prior,
    ] },
    { id: 'f2', brand: 'Prusa', type: 'PLA', color: 'Blue' },
  ];
  filamentService.getFilaments.mockResolvedValue(filaments);
  filamentPurchaseService.getFilamentPurchases.mockResolvedValue(apiPage([]));
  filamentPurchaseService.createFilamentPurchaseBatch.mockResolvedValue([]);
  filamentPurchaseService.createFilamentPurchaseBatch.mockClear();
  const user = userEvent.setup();
  render(<Purchases />);
  await user.click(await screen.findByRole('button', { name: 'Record first purchase' }));
  const choose = async (index, color) => {
    const input = screen.getAllByRole('combobox', { name: 'Filament', exact: true })[index];
    await user.type(input, color);
    await user.click(screen.getByRole('option', { name: `Prusa PLA — ${color}` }));
  };
  await choose(0, 'Orange');
  expect(screen.getByText('Workshop Supply · PLA-1')).toBeVisible();
  expect(screen.queryByText('Former shop · FORMER-1')).not.toBeInTheDocument();
  const firstSupplier = screen.getByLabelText('Supplier', { exact: true });
  await user.type(firstSupplier, 'Former shop');
  expect(screen.getByText('Former shop · FORMER-1')).toBeVisible();
  await user.clear(firstSupplier);
  await user.click(screen.getByRole('button', { name: 'Fill blank details and quantity' }));
  await user.click(screen.getByRole('button', { name: 'Use previous total price' }));
  await user.click(screen.getByRole('button', { name: 'Use previous date for this batch' }));
  await user.click(screen.getByRole('button', { name: 'Add another filament' }));
  await choose(1, 'Blue');
  expect(screen.getByText('No previous purchase for this filament.')).toBeVisible();
  const prices = screen.getAllByLabelText('Price (€)');
  const amounts = screen.getAllByLabelText('Amount (kg)');
  const suppliers = screen.getAllByLabelText('Supplier', { exact: true });
  await user.type(prices[1], '37');
  await user.type(amounts[1], '2');
  await user.type(suppliers[1], 'Another supplier');
  await user.clear(suppliers[0]);
  await user.type(suppliers[0], 'New supplier');
  const submit = screen.getByRole('dialog').querySelector('button[type=submit]');
  await user.click(submit);
  expect(filamentPurchaseService.createFilamentPurchaseBatch).not.toHaveBeenCalled();

  // Correct the acquisition details and enter the new quote independently for line one.
  await user.clear(screen.getAllByLabelText('Supplier reference', { exact: true })[0]);
  await user.clear(screen.getAllByLabelText('Purchase URL', { exact: true })[0]);
  await user.clear(prices[0]);
  await user.type(prices[0], '29.5');
  await user.click(submit);
  expect(filamentPurchaseService.createFilamentPurchaseBatch).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Confirm current supplier details' }));
  await user.click(submit);
  await waitFor(() => expect(filamentPurchaseService.createFilamentPurchaseBatch).toHaveBeenCalledWith(expect.objectContaining({
    purchase_date: purchaseDate,
    items: [
      { filament_id: 'f1', price: 29.5, amount: 1, supplier: 'New supplier', supplier_reference: '', purchase_url: '' },
      { filament_id: 'f2', price: 37, amount: 2, supplier: 'Another supplier', supplier_reference: '', purchase_url: '' },
    ],
  })));
});
