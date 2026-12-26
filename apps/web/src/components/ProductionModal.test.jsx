import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../i18n';
import { DraftContext } from '../drafts/context';
import { draftKey, writeDraft } from '../drafts/storage';
import api from '../services/api';
import ProductionModal from './ProductionModal';

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), request: vi.fn() } }));

const printers = [{ id: 'printer-1', name: 'Workshop', is_default: true }];

const material = { id: 'r1', material_type: 'PLA', color: 'Black', part_weight_g: 5 };
const models = [
  { id: 'm1', name: 'Bracket', print_time: 18, material_requirements: [material] },
  { id: 'm2', name: 'Cover', print_time: 11, material_requirements: [{ ...material, part_weight_g: 2 }] },
  { id: 'm3', name: 'Spacer', material_requirements: [{ ...material, color: 'Orange' }] },
];

function renderProduction() {
  render(<ProductionModal models={models}
    filaments={[{ id: 'f1', brand: 'Workshop', type: 'PLA', color: 'Black' }]}
    printers={[{ id: 'p1', name: 'Workshop printer', is_default: true }]}
    onClose={vi.fn()} onSaved={vi.fn()} />);
}

async function chooseModel(user, run, name, index = 0) {
  await user.type(run.getAllByRole('combobox', { name: 'Model', exact: true })[index], name);
  await user.click(screen.getByRole('option', { name }));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: [] });
  api.request.mockResolvedValue({});
});

it('aggregates mixed models per plate and submits estimates through the production API', async () => {
  const user = userEvent.setup();
  renderProduction();
  const first = within(screen.getByRole('group', { name: 'Run 1' }));
  await chooseModel(user, first, 'Bracket');
  fireEvent.change(first.getByLabelText('planned'), { target: { value: '3' } });
  await user.click(first.getByRole('button', { name: 'Add model' }));
  await chooseModel(user, first, 'Cover', 1);
  expect(first.getByLabelText('Total grams')).toHaveValue(17);
  expect(first.getByLabelText('Estimated time (minutes)')).toHaveValue(65);
  expect(first.getByText('Bracket × 3 · PLA / Black')).toBeVisible();
  expect(first.getByText('Cover × 1 · PLA / Black')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Add run' }));
  const second = within(screen.getByRole('group', { name: 'Run 2' }));
  await chooseModel(user, second, 'Spacer');
  await user.click(screen.getByRole('button', { name: 'Save production' }));
  expect(await second.findByText('Select a filament for each material row')).toBeVisible();
  expect(api.request).not.toHaveBeenCalled();
  await user.type(second.getByRole('combobox', { name: 'Filament' }), 'black');
  await user.click(screen.getByRole('option', { name: /black/i }));
  await user.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(api.request).toHaveBeenCalled());
  const { runs } = api.request.mock.calls[0][0].data;
  expect(runs.map(run => run.estimated_time_minutes)).toEqual([65, null]);
  expect(runs.map(run => run.materials)).toEqual([17, 5].map(weight => [expect.objectContaining({
    filament_id: 'f1', weight_used: weight, estimated_weight_g: weight, waste_weight_g: null, measurement_state: 'estimated',
  })]));
});

it('keeps imported plate grams and duration when selecting a model and changing the quantity', async () => {
  const user = userEvent.setup();
  renderProduction();
  const text = '; filament used [g] = 0, 0, 28\n; estimated printing time (normal mode) = 41m';
  fireEvent.change(screen.getByLabelText('Import slicer estimates'), {
    target: { files: [{ name: 'plate.gcode', size: text.length, text: async () => text }] },
  });
  await screen.findByText('plate.gcode', { exact: true });
  const run = within(screen.getByRole('group', { name: 'Run 1' }));
  expect(screen.queryByRole('group', { name: 'Run 2' })).not.toBeInTheDocument();
  await chooseModel(user, run, 'Bracket');
  fireEvent.change(run.getByLabelText('planned'), { target: { value: '2' } });
  expect(run.getByLabelText('Total grams')).toHaveValue(28);
  expect(run.getByDisplayValue('41')).toBeVisible();
  expect(run.getByText(/Material rows were kept/)).toBeVisible();
  await user.click(run.getByRole('button', { name: 'Replace materials with model estimates' }));
  expect(run.getByLabelText('Total grams')).toHaveValue(10);
  expect(run.getByDisplayValue('41')).toBeVisible();
});

it('saves a planned run and reuses its operation ID after a lost response', async () => {
  const saved = vi.fn();
  api.request.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({});
  render(<ProductionModal printers={printers} onClose={() => {}} onSaved={saved} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save production' }));
  await screen.findByRole('alert');
  expect(api.request).toHaveBeenCalledTimes(1);
  expect(api.request.mock.calls[0][0].data.runs[0].status).toBe('planned');
  fireEvent.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(api.request.mock.calls[1][0].data.operation_id).toBe(api.request.mock.calls[0][0].data.operation_id);
});

it('retains the original archived filament in its saved run and preserves zero waste', async () => {
  const user = userEvent.setup();
  const savedJob = { revision: 4, runs: [{
    id: 'run-1', status: 'planned', labor_hours: 0, estimated_time_minutes: null, print_time_minutes: null,
    items: [{ model_id: 'm1', planned: 1, attempted: 0, accepted: 0, rejected: 0 }],
    materials: [{ id: 'material-1', filament_id: 'archived', weight_used: 6, waste_weight_g: 0, measurement_state: 'estimated' }],
  }] };
  api.get.mockImplementation(async path => ({ data: path === '/v2/production/jobs/job-1' ? savedJob : [] }));
  api.request.mockResolvedValue({});
  render(<ProductionModal job={{ id: 'job-1', printer_id: 'printer-1', print_date: '2026-09-18' }}
    printers={printers} models={models} filaments={[
      { id: 'archived', brand: 'Test', type: 'PLA', color: 'Black', archived: true },
      { id: 'active', brand: 'Test', type: 'PLA', color: 'White' },
      { id: 'other', brand: 'Test', type: 'PLA', color: 'Orange', archived: true },
    ]} onClose={vi.fn()} onSaved={vi.fn()} />);
  const filament = await screen.findByRole('combobox', { name: 'Filament', exact: true });
  expect(filament).toHaveValue('Test PLA — Black');
  await user.click(filament);
  expect(screen.queryByRole('option', { name: /Orange/ })).not.toBeInTheDocument();
  await user.type(filament, 'White{Enter}');
  expect(filament).toHaveValue('Test PLA — White');
  await user.type(filament, 'Black{Enter}');
  expect(filament).toHaveValue('Test PLA — Black');
  await user.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
  expect(api.request.mock.calls[0][0].data).toMatchObject({
    expected_revision: 4, runs: [{ id: 'run-1', materials: [{ filament_id: 'archived', weight_used: 6, waste_weight_g: 0 }] }],
  });
});

it('blocks fractional unit counts before sending a request', async () => {
  render(<ProductionModal printers={printers} onClose={() => {}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('planned'), { target: { value: '1.5' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Save production' }).closest('form'));
  await screen.findByRole('alert');
  expect(api.request).not.toHaveBeenCalled();
});

it('allows correcting actual values carried by a restored planned run', async () => {
  const scope = '48e347a3-0696-4386-ae0c-63b02daea815';
  const key = draftKey(scope, ['production', 'new']);
  const item = { planned: 1, attempted: 0, accepted: 0, rejected: 0, model_id: null };
  const run = { status: 'planned', labor_hours: 0, print_time_minutes: null, estimated_time_minutes: null, items: [item], materials: [] };
  const base = {
    printer_id: 'printer-1', print_date: new Date().toISOString().slice(0, 10), expected_revision: 0,
    printer_needs_review: false, runs: [run],
  };
  writeDraft(key, {
    revision: 0, base, values: { ...base, runs: [{ ...run, items: [{ ...item, attempted: 1 }], materials: [
      { filament_id: 'f1', weight_used: 5, measurement_state: 'verified' },
    ] }] },
  });
  try {
    const user = userEvent.setup();
    render(<DraftContext.Provider value={{ scope, refresh: async () => scope }}>
      <ProductionModal printers={printers} filaments={[{ id: 'f1', brand: 'Test', type: 'PLA', color: 'Blue' }]}
        onClose={vi.fn()} onSaved={vi.fn()} />
    </DraftContext.Provider>);
    await user.click(await screen.findByRole('button', { name: 'Restore draft' }));
    const attempted = await screen.findByLabelText('attempted', { exact: true });
    expect(attempted).toHaveValue(1);
    await user.click(attempted);
    fireEvent.change(attempted, { target: { value: '0' } });
    expect(attempted).toHaveFocus();
    const measurement = screen.getByLabelText('Measurement');
    await user.click(measurement);
    await user.selectOptions(measurement, 'estimated');
    expect(measurement).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Save production' }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    expect(api.request.mock.calls[0][0].data.runs[0]).toMatchObject({
      status: 'planned', items: [{ attempted: 0, accepted: 0, rejected: 0 }],
      materials: [{ filament_id: 'f1', weight_used: 5, measurement_state: 'estimated' }],
    });
  } finally {
    localStorage.removeItem(key);
  }
});

it('appends imported estimates, preserves manual runs and requires review before atomic save', async () => {
  api.request.mockResolvedValue({});
  render(<ProductionModal printers={printers} filaments={[{ id: 'f1', brand: 'Test', type: 'PLA', color: 'Blue' }]} onClose={() => {}} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('planned'), { target: { value: '7' } });
  const text = '; filament used [g] = 12.5\n; estimated printing time (normal mode) = 2m';
  fireEvent.change(screen.getByLabelText('Import slicer estimates'), { target: { files: [{ name: 'plate.gcode', size: text.length, text: async () => text }] } });
  await screen.findByText('plate.gcode', { exact: true });
  expect(screen.getAllByLabelText('planned')[0]).toHaveValue(7);
  expect(screen.getAllByLabelText('planned')[1]).toHaveValue(null);
  expect(screen.getAllByLabelText('Estimated time (minutes)')[1]).toHaveValue(2);
  fireEvent.submit(screen.getByRole('button', { name: 'Save production' }).closest('form'));
  expect(await screen.findByText('Select a filament for each material row')).toBeVisible();
  expect(api.request).not.toHaveBeenCalled();
  fireEvent.change(screen.getAllByLabelText('planned')[1], { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Filament'), { target: { value: 'Blue' } });
  fireEvent.click(screen.getByRole('option', { name: 'Test PLA — Blue' }));
  fireEvent.change(screen.getByLabelText(/Total grams/), { target: { value: '15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
  const imported = api.request.mock.calls[0][0].data.runs[1];
  expect(imported.estimated_time_minutes).toBe(2);
  expect(imported.print_time_minutes).toBeNull();
  expect(imported.materials[0]).toMatchObject({ weight_used: 15, estimated_weight_g: 15, measurement_state: 'estimated', waste_weight_g: null });
  expect(imported.source_label).toBe('plate.gcode');
  expect(imported.estimated_time_basis).toBe('slicer');
  expect(imported.materials[0].source_tool).toBe(1);
});

it.each([
  ['en', 'Import slicer estimates', 'planned', 'Re-export', 'No runs were added'],
  ['pt-PT', 'Importar estimativas do slicer', 'planeado', 'Volte a exportar', 'Não foram adicionadas execuções'],
])('rejects invalid G-code, 3MF and mixed batches in %s without adding runs', async (locale, title, planned, retry, noRuns) => {
  await i18n.changeLanguage(locale);
  api.post.mockRejectedValue({ isAxiosError: true, response: { status: 400, data: { error: 'private parser details' } } });
  render(<ProductionModal printers={printers} onClose={() => {}} onSaved={() => {}} />);
  const input = screen.getByLabelText(title);
  const invalidGcode = { name: 'broken.gcode', size: 3, text: async () => 'bad' };
  const validGcode = { name: 'valid.gcode', size: 30, text: async () => '; filament used [g] = 12.5,0,4' };
  const invalid3mf = new File(['bad'], 'broken.3mf');
  for (const files of [[invalid3mf], [invalidGcode], [validGcode, invalid3mf]]) {
    await act(async () => fireEvent.change(input, { target: { files } }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(retry);
    expect(alert).toHaveTextContent('PrusaSlicer');
    expect(alert).toHaveTextContent('.gcode');
    expect(alert).toHaveTextContent('Bambu .3mf');
    expect(alert).toHaveTextContent(noRuns);
    expect(alert).not.toHaveTextContent('private parser details');
    expect(screen.getAllByLabelText(planned)).toHaveLength(1);
    expect(api.request).not.toHaveBeenCalled();
  }
  expect(api.post).toHaveBeenLastCalledWith('/v2/production/slicer/inspect', expect.any(FormData),
    expect.objectContaining({ localizedError: true }));

  api.post.mockResolvedValue({ data: { plates: [{ source_label: '3MF plate 1' }] } });
  fireEvent.change(input, { target: { files: [validGcode, new File(['layout'], 'valid.3mf')] } });
  await screen.findByText(/3MF plate 1/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getAllByLabelText(planned)).toHaveLength(2);
  expect(api.request).not.toHaveBeenCalled();
});

it.each([
  ['en', 'Import slicer estimates', 'planned', 'Restart the application', 'Check your connection', '100 runs'],
  ['pt-PT', 'Importar estimativas do slicer', 'planeado', 'Reinicie a aplicação', 'Verifique a ligação', '100 execuções'],
])('distinguishes inspection service failures and the run limit in %s', async (locale, title, planned, restart, connection, limit) => {
  await i18n.changeLanguage(locale);
  render(<ProductionModal printers={printers} onClose={() => {}} onSaved={() => {}} />);
  const input = screen.getByLabelText(title);
  const files = [new File(['layout'], 'layout.3mf')];
  api.post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 503, data: { code: 'APP_STATE_UNSAFE' } } })
    .mockRejectedValueOnce({ isAxiosError: true })
    .mockResolvedValueOnce({ data: { plates: Array.from({ length: 101 }, () => ({})) } });
  for (const message of [restart, connection, limit]) {
    await act(async () => fireEvent.change(input, { target: { files } }));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getAllByLabelText(planned)).toHaveLength(1);
    expect(api.request).not.toHaveBeenCalled();
  }
});

it('scales reopened model assumptions with captured inputs and preserves row IDs and zero waste', async () => {
  api.get.mockImplementation(async path => ({ data: path.startsWith('/v2/production/jobs/') ? {
    revision: 3, printer_id: 'printer-1', runs: [{
      id: 'run-1', status: 'planned', labor_hours: 0, estimated_time_minutes: 26, estimated_time_basis: 'model', print_time_minutes: null,
      items: [{ id: 'item-1', model_id: 'm1', model_minutes_per_unit: 13, planned: 2, attempted: 0, accepted: 0, rejected: 0 }],
      materials: [{
        id: 'material-1', filament_id: 'f1', weight_used: 14, waste_weight_g: 0, measurement_state: 'estimated',
        model_estimate_sources: [{ model_id: 'm1', requirement_id: 'r1', grams_per_unit: 7, waste_per_unit: 0 }],
      }],
    }],
  } : [] }));
  render(<ProductionModal job={{ id: 'job-1', printer_id: 'printer-1', print_date: '2026-09-18' }}
    printers={printers} models={models} filaments={[{ id: 'f1', type: 'PLA', color: 'Black' }]}
    onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('planned'), { target: { value: '4' } });
  expect(screen.getByLabelText('Estimated time (minutes)')).toHaveValue(52);
  expect(screen.getByLabelText('Total grams')).toHaveValue(28);
  fireEvent.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
  expect(api.request.mock.calls[0][0].data.runs[0]).toMatchObject({
    estimated_time_minutes: 52, print_time_minutes: null,
    items: [{ id: 'item-1', model_id: 'm1', model_minutes_per_unit: 13, planned: 4 }],
    materials: [{ id: 'material-1', filament_id: 'f1', weight_used: 28, waste_weight_g: 0 }],
  });
});

it('holds a manual material amount while scaling the other model-derived row', async () => {
  const user = userEvent.setup();
  render(<ProductionModal models={[{ id: 'mixed', name: 'Mixed', print_time: 24, material_requirements: [
    { id: 'pla', material_type: 'PLA', color: 'Black', part_weight_g: 5 },
    { id: 'petg', material_type: 'PETG', color: 'Red', part_weight_g: 7, waste_weight_g: 1 },
  ] }]} filaments={[
    { id: 'f1', type: 'PLA', color: 'Black' },
    { id: 'f2', type: 'PETG', color: 'Red' },
  ]} printers={printers} onClose={vi.fn()} onSaved={vi.fn()} />);
  const run = within(screen.getByRole('group', { name: 'Run 1' }));
  await chooseModel(user, run, 'Mixed');
  fireEvent.change(run.getAllByLabelText('Total grams')[0], { target: { value: '6' } });
  fireEvent.change(run.getByLabelText('planned'), { target: { value: '3' } });
  expect(run.getAllByLabelText('Total grams').map(input => input.value)).toEqual(['6', '24']);
  expect(run.getByLabelText('Estimated time (minutes)')).toHaveValue(72);
  expect(run.getByRole('button', { name: 'Keep current estimates' })).toBeVisible();
});

it('requires a new review when an uncatalogued G-code plate quantity is edited again', async () => {
  render(<ProductionModal printers={printers} onClose={vi.fn()} onSaved={vi.fn()} />);
  const text = '; estimated printing time (normal mode) = 41m';
  fireEvent.change(screen.getByLabelText('Import slicer estimates'), {
    target: { files: [{ name: 'plate.gcode', size: text.length, text: async () => text }] },
  });
  await screen.findByText('plate.gcode', { exact: true });
  const run = within(screen.getByRole('group', { name: 'Run 1' }));
  fireEvent.change(run.getByLabelText('planned'), { target: { value: '2' } });
  expect(run.queryByRole('button', { name: 'Keep current estimates' })).toBeNull();
  fireEvent.change(run.getByLabelText('planned'), { target: { value: '5' } });
  expect(run.getByRole('button', { name: 'Keep current estimates' })).toBeVisible();
  expect(run.getByLabelText('Estimated time (minutes)')).toHaveValue(41);
});

it('uses single-model defaults when the confirmed estimate covers a whole mixed plate', async () => {
  const savePlan = vi.fn().mockResolvedValue({});
  const user = userEvent.setup();
  render(<ProductionModal models={models} printers={printers}
    filaments={[{ id: 'f1', brand: 'Workshop', type: 'PLA', color: 'Black' }]}
    onClose={vi.fn()} onSaved={vi.fn()} savePlan={savePlan} plan={{
      modelName: 'Bracket', model_id: 'm1', units_to_plan: 2, revision: 0, mixedPlate: true,
      assumptions: {
        print_time_minutes: 120, materials: [{ filament_id: 'f1', weight_g: 50, waste_g: 15 }],
        printer_mix: [{ printer_id: 'printer-1', minutes_per_attempt: 120, plate_share_weight: 1, plate_total_weight: 3 }],
      },
    }} />);
  expect(screen.getByText(/accepted estimate covers a mixed plate/)).toBeVisible();
  expect(screen.getByLabelText('Estimated time (minutes)')).toHaveValue(36);
  expect(screen.getByLabelText('Total grams')).toHaveValue(10);
  expect(screen.getByLabelText('Included waste grams')).toHaveValue(null);
  await user.click(screen.getByRole('button', { name: 'Save production' }));
  await waitFor(() => expect(savePlan).toHaveBeenCalledWith(expect.objectContaining({
    runs: [expect.objectContaining({ estimated_time_minutes: 36, print_time_minutes: null, labor_hours: 0,
      materials: [expect.objectContaining({ weight_used: 10, waste_weight_g: null, measurement_state: 'estimated' })] })],
  })));
});

it('asks for review before carrying a quoted printer estimate to a different printer', async () => {
  const savePlan = vi.fn().mockResolvedValue({});
  const user = userEvent.setup();
  const otherPrinter = { id: 'printer-2', name: 'Second workshop printer' };
  render(<ProductionModal models={models} printers={[...printers, otherPrinter]}
    filaments={[{ id: 'f1', brand: 'Workshop', type: 'PLA', color: 'Black' }]}
    onClose={vi.fn()} onSaved={vi.fn()} savePlan={savePlan} plan={{
      modelName: 'Bracket', model_id: 'm1', units_to_plan: 2, revision: 0,
      assumptions: {
        printer_id: 'printer-1', print_time_minutes: 20, materials: [{ filament_id: 'f1', weight_g: 6, waste_g: 0 }],
      },
    }} />);
  const printer = screen.getByRole('combobox', { name: 'Printer' });
  await user.click(printer);
  await user.click(screen.getByRole('option', { name: 'Second workshop printer' }));
  expect(screen.getByText(/planned printer changed/)).toBeVisible();
  expect(screen.getByLabelText('Estimated time (minutes)')).toHaveValue(40);
  const save = screen.getByRole('button', { name: 'Save production' });
  expect(save).toBeDisabled();
  expect(savePlan).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Keep current estimates' }));
  await user.click(save);
  await waitFor(() => expect(savePlan).toHaveBeenCalledWith(expect.objectContaining({
    printer_id: 'printer-2',
    runs: [expect.objectContaining({ estimated_time_minutes: 40,
      materials: [expect.objectContaining({ weight_used: 12, waste_weight_g: 0 })] })],
  })));
});
