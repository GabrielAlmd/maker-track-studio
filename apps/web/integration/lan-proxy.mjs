import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

// Test-only generated credentials arrive over stdin, never command arguments.
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { origin, password, certificatePin, recoveryDir } = JSON.parse(input);
const browser = await chromium.launch({
  // Trust only this disposable server's public key. Never disable TLS validation
  // globally; the Python client separately verifies its private CA chain.
  args: [`--ignore-certificate-errors-spki-list=${certificatePin}`],
});
async function downloadFile(page, button) {
  const pending = page.waitForEvent('download');
  await button.click();
  const download = await pending;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return { name: download.suggestedFilename(), content: Buffer.concat(chunks) };
}

async function exerciseBackupRestore(page) {
  const readWorkspace = () => page.evaluate(async () => ({
    printers: await (await fetch('/api/printers')).json(),
    scope: (await (await fetch('/api/workflow-draft-scope')).json()).scope,
  }));
  await page.goto(`${origin}/#/settings?section=backups`);
  const baseline = await readWorkspace();
  const backup = await downloadFile(page, page.getByRole('button', { name: 'Export Data' }));
  const marker = await page.evaluate(async () => {
    const response = await fetch('/api/printers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Post-export marker', manufacturer: 'Synthetic', model: 'Fixture' }),
    });
    if (response.status !== 201) throw new Error('Could not create restore marker');
    return response.json();
  });
  const current = await readWorkspace();
  expect(current.printers).toContainEqual(expect.objectContaining({ id: marker.id }));
  const input = page.getByLabel('Desktop backup file');
  const trigger = page.getByRole('button', { name: 'Import Backup' });
  const dialog = page.getByRole('dialog');
  let imports = 0;
  const countImport = request => {
    if (request.method() === 'POST' && request.url() === `${origin}/api/desktop-data/import`) imports++;
  };
  page.on('request', countImport);
  await input.setInputFiles({ name: backup.name, mimeType: 'application/zip', buffer: backup.content });
  for (const action of ['Cancel', 'Escape']) {
    await trigger.click();
    await expect(dialog).toContainText(backup.name);
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    if (action === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(input).not.toHaveValue('');
    expect(await readWorkspace()).toEqual(current);
    expect(imports).toBe(0);
  }
  const before = await readdir(recoveryDir);
  async function restore(expectedStatus) {
    await trigger.click();
    const result = page.waitForResponse(response => response.url() === `${origin}/api/desktop-data/import`);
    await dialog.getByRole('button', { name: 'Restore Backup' }).click();
    expect((await result).status()).toBe(expectedStatus);
    await expect(dialog).toHaveCount(0);
  }
  await restore(200);
  expect(imports).toBe(1);
  const restored = await readWorkspace();
  expect(restored.printers).toEqual(baseline.printers);
  expect(restored.scope).not.toBe(current.scope);
  const retained = (await readdir(recoveryDir)).filter(name => name.endsWith('.zip') && !before.includes(name));
  expect(retained).toHaveLength(1);
  await input.setInputFiles({ name: retained[0], mimeType: 'application/zip', buffer: await readFile(join(recoveryDir, retained[0])) });
  await restore(200);
  const recovered = await readWorkspace();
  expect(recovered.printers).toEqual(current.printers);
  expect(recovered.scope).not.toBe(restored.scope);
  await input.setInputFiles({ name: 'invalid.zip', mimeType: 'application/zip', buffer: Buffer.from('invalid') });
  await restore(400);
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await readWorkspace()).toEqual(recovered);
  expect(imports).toBe(3);
  page.off('request', countImport);

  // Return the shared browser fixture to its original set of printers before
  // running the existing commercial and production scenarios.
  await input.setInputFiles({ name: backup.name, mimeType: 'application/zip', buffer: backup.content });
  await restore(200);
  expect((await readWorkspace()).printers).toEqual(baseline.printers);
  await page.reload();
  console.log('PASS: confirmed backup restore, cancellation, recovery and invalid archive');
}

async function exerciseMaterialLifecycle(page) {
  const status = await page.evaluate(async () => (await fetch('/api/filaments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: 'Synthetic', type: 'PLA', color: 'Copper', avg_price: 20 }),
  })).status);
  expect(status).toBe(201);
  await page.goto(`${origin}/#/inventory`);
  await page.getByRole('button', { name: 'Details for Synthetic PLA — Copper' }).click();
  await page.getByRole('button', { name: 'Pause tracking' }).click();
  await page.getByRole('button', { name: 'Confirm tracking change' }).click();
  await expect(page.getByRole('row', { name: /Synthetic PLA.*Copper/ }).getByText('Stock not tracked', { exact: true }).first()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Details for Synthetic PLA — Copper' }).click();
  await expect(page.getByText('Tracking paused', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume tracking' }).click();
  await page.getByRole('button', { name: 'Confirm tracking change' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Details for Synthetic PLA — Copper' }).click();
  const details = page.getByRole('dialog');
  await expect(details.getByText('Tracking resumed', { exact: true })).toBeVisible();
  await details.getByLabel('Counted grams').fill('12.5');
  await details.getByLabel('Reason', { exact: true }).fill('Synthetic shelf count');
  await details.getByLabel('Operator', { exact: true }).fill('Test operator');
  await details.getByRole('button', { name: 'Record count' }).click();
  await expect(details).toHaveCount(0);
  await page.getByRole('button', { name: 'Details for Synthetic PLA — Copper' }).click();
  await expect(page.getByRole('dialog').getByText('Synthetic shelf count')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
}

async function exercisePurchaseSuppliers(page) {
  await page.getByRole('link', { name: 'Purchases', exact: true }).click();
  await page.getByRole('button', { name: /record (first )?purchase/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Purchase Date').fill('2026-11-20');
  await dialog.getByLabel('Filament', { exact: true }).fill('Copper');
  await dialog.getByRole('option', { name: 'Synthetic PLA — Copper' }).click();
  await dialog.getByLabel('Price (€)').fill('22.50');
  await dialog.getByLabel('Amount (kg)').fill('1');
  await dialog.getByLabel('Supplier', { exact: true }).fill('Synthetic supplier');
  await dialog.getByLabel('Supplier reference').fill('COPPER-1');
  const purchaseURL = 'https://shop.example.test/copper';
  await dialog.getByLabel('Purchase URL').fill(purchaseURL);
  const recorded = page.waitForResponse(response => response.url() === `${origin}/api/filament-purchases/batch`
    && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Record Purchase' }).click();
  const response = await recorded;
  expect(response.status()).toBe(201);
  const [purchase] = await response.json();
  expect(purchase).toMatchObject({ supplier: 'Synthetic supplier', supplier_reference: 'COPPER-1', purchase_url: purchaseURL });

  const row = page.getByRole('row').filter({ hasText: 'Synthetic supplier · COPPER-1' });
  const reorder = row.getByRole('link', { name: 'Reorder' });
  await expect(reorder).toBeVisible();
  await page.context().route(purchaseURL, route => route.fulfill({ body: '<title>Synthetic supplier</title>', contentType: 'text/html' }));
  const [supplierTab] = await Promise.all([page.waitForEvent('popup'), reorder.click()]);
  await expect(supplierTab).toHaveTitle('Synthetic supplier');
  expect(await supplierTab.evaluate(() => ({ referrer: document.referrer, opener: window.opener }))).toEqual({ referrer: '', opener: null });
  await supplierTab.close();

  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByLabel('Purchase URL')).toHaveValue(purchaseURL);
  await dialog.getByLabel('Supplier reference').fill('COPPER-2');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Synthetic supplier · COPPER-2' })).toBeVisible();
  const balance = await page.evaluate(async id => (await fetch(`/api/v2/inventory/balances/filament/${id}`)).json(), purchase.filament_id);
  expect(balance).toMatchObject({ verified: true, on_hand: 1012500 });
}

async function exercisePurchaseReuse(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Record Purchase', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const filament = dialog.getByRole('combobox', { name: 'Filament', exact: true });
  await filament.fill('Copper');
  await expect(dialog.getByRole('option', { name: 'Synthetic PLA — Copper' })).toBeVisible();
  await filament.press('Enter');
  await expect(filament).toBeFocused();
  await expect(dialog.getByText('Synthetic supplier · COPPER-2')).toBeVisible();
  const supplier = dialog.getByLabel('Supplier', { exact: true });
  const price = dialog.getByLabel('Price (€)');
  await expect(supplier).toHaveValue('');
  await expect(price).toHaveValue('');
  await dialog.getByRole('button', { name: 'Fill blank details and quantity' }).click();
  await expect(supplier).toHaveValue('Synthetic supplier');
  await expect(dialog.getByLabel('Supplier reference')).toHaveValue('COPPER-2');
  await expect(dialog.getByLabel('Amount (kg)')).toHaveValue('1');
  await expect(price).toHaveValue('');
  await dialog.getByRole('button', { name: 'Use previous date for this batch' }).click();
  await expect(dialog.getByLabel('Purchase Date')).toHaveValue('2026-11-20');
  await dialog.getByRole('button', { name: 'Use previous total price' }).click();
  await expect(price).toHaveValue('22.5');
  await price.fill('23.75');
  const saved = page.waitForResponse(response => response.url().endsWith('/filament-purchases/batch')
    && response.request().method() === 'POST');
  const submit = dialog.getByRole('button', { name: 'Record Purchase', exact: true });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  await submit.click();
  const response = await saved;
  expect(response.status()).toBe(201);
  const [purchase] = await response.json();
  expect(purchase).toMatchObject({ amount: 1, price: 23.75, supplier_reference: 'COPPER-2' });
  expect(purchase.purchase_date.slice(0, 10)).toBe('2026-11-20');
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText('€23.75', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 960 });
}

async function exerciseModelMaterials(page) {
  const created = await page.evaluate(async () => (await fetch('/api/filament-purchases/batch', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation_id: crypto.randomUUID(), purchase_date: '2026-09-01T12:00:00Z', items: [
      { new_filament: { brand: 'Synthetic', type: 'PETG', color: 'Blue' }, amount: 0.1, price: 2 },
    ] }),
  })).status);
  expect(created).toBe(201);
  await page.getByRole('link', { name: 'Models', exact: true }).click();
  await page.getByRole('button', { name: 'Add New Model' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Model' });
  await dialog.getByLabel('Name', { exact: true }).fill('Synthetic housing shell');
  await dialog.getByLabel('Print Time (min)').fill('25');
  await dialog.getByRole('button', { name: 'Add material requirement' }).click();
  const part = dialog.getByLabel('Part weight (g)');
  await dialog.getByRole('combobox', { name: 'Material type' }).fill('petg');
  await dialog.getByRole('option', { name: 'PETG', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Color (optional)' }).click();
  await dialog.getByRole('option', { name: 'Blue', exact: true }).click();
  await part.fill('-2');
  await dialog.getByRole('button', { name: 'Create Model' }).click();
  await expect(part).toHaveAttribute('aria-invalid', 'true');
  await part.fill('21.5');
  await dialog.getByRole('button', { name: 'Create Model' }).click();

  const name = page.getByRole('button', { name: 'Synthetic housing shell', exact: true });
  await name.click();
  const details = page.getByRole('dialog', { name: 'Synthetic housing shell' });
  await expect(details.getByText('PETG · Blue')).toBeVisible();
  await expect(details.getByText('Known waste (total incomplete)')).toBeVisible();
  await details.getByRole('button', { name: 'Close' }).click();
}

async function exerciseProductionEstimate(page) {
  let releaseCatalogue;
  const catalogue = new Promise(resolve => { releaseCatalogue = resolve; });
  const delayCatalogue = async route => {
    await catalogue;
    await route.continue();
  };
  await page.route('**/api/filaments', delayCatalogue);
  await page.getByRole('link', { name: 'Print Jobs', exact: true }).click();
  const open = page.getByRole('button', { name: 'Plan production' });
  await expect(open).toBeEnabled();
  await open.focus();
  await open.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Plan production' });
  const title = dialog.getByRole('heading', { name: 'Plan production' });
  try {
    await expect(title).toBeFocused();
    await expect(dialog.getByLabel('Model', { exact: true })).toBeDisabled();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: 'Save production' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await open.press('Enter');
    await expect(title).toBeFocused();
  } finally {
    releaseCatalogue();
  }
  await dialog.getByLabel('Printer', { exact: true }).fill('Browser fixture');
  await dialog.getByRole('option', { name: 'Browser fixture' }).click();
  await dialog.getByLabel('Model', { exact: true }).fill('Synthetic housing shell');
  await dialog.getByRole('option', { name: 'Synthetic housing shell' }).click();
  await dialog.getByLabel('planned', { exact: true }).fill('2');
  await expect(dialog.getByLabel('Filament', { exact: true })).toHaveValue('Synthetic PETG — Blue');
  await page.unroute('**/api/filaments', delayCatalogue);
  await expect(dialog.getByLabel('Total grams')).toHaveValue('43');
  const saved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v2/production/jobs'
    && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Save production' }).click();
  const response = await saved;
  expect(response.status()).toBe(201);
  const production = await response.json();
  expect(production.runs[0].materials[0]).toMatchObject({
    estimated_weight_g: 43, weight_used: 43, measurement_state: 'estimated',
  });
  return production;
}

async function exerciseModelJobHistory(page, production) {
  const modelName = 'Synthetic housing shell';
  const unusedName = 'Synthetic unused history model';
  const modelId = production.runs[0].items[0].model_id;
  const waitForList = (path, key, value) => page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === `/api/${path}` && url.searchParams.get(key) === value;
  });
  const checkJob = async pending => {
    const response = await pending;
    expect(response.status()).toBe(200);
    const { items, total } = await response.json();
    expect(items.map(job => job.id)).toEqual([production.id]);
    expect(total).toBe(1);
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article').getByRole('heading', { name: 'Production runs' })).toBeVisible();
  };
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByText('Filters', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Model', exact: true }).fill(modelName);
  const filtered = waitForList('print-jobs', 'model_id', modelId);
  await page.getByRole('option', { name: modelName }).click();
  await checkJob(filtered);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  const searched = waitForList('print-jobs', 'search', modelName);
  await page.getByRole('searchbox', { name: 'Search records' }).fill(modelName);
  await checkJob(searched);

  const created = await page.evaluate(async name => {
    const response = await fetch('/api/models', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, print_time: 30, material_weight: 10 }),
    });
    return response.status;
  }, unusedName);
  expect(created).toBe(201);
  await page.getByRole('link', { name: 'Models', exact: true }).click();
  await page.getByText('Filters', { exact: true }).click();
  const usage = page.getByRole('search').locator('select').filter({ has: page.locator('option[value="has"]') });
  const modelRow = page.getByRole('row').filter({ has: page.getByRole('button', { name: modelName, exact: true }) });
  const unusedRow = page.getByRole('row').filter({ has: page.getByRole('button', { name: unusedName, exact: true }) });
  await usage.selectOption('has');
  await expect(modelRow.getByRole('cell', { name: '1', exact: true })).toBeVisible();
  await expect(unusedRow).toHaveCount(0);
  await usage.selectOption('none');
  await expect(unusedRow.getByRole('cell', { name: '0', exact: true })).toBeVisible();
  await expect(modelRow).toHaveCount(0);
}

async function exerciseLegacySalesJobPicker(page, production) {
  const modelId = production.runs[0].items[0].model_id;
  const { status, job } = await page.evaluate(async ({ modelId, printerId }) => {
    const response = await fetch('/api/print-jobs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_id: modelId, printer_id: printerId, print_date: '2026-09-10T12:00:00Z',
        units_printed: 3, labor_hours: 0, print_time_minutes: 60,
      }),
    });
    return { status: response.status, job: await response.json() };
  }, { modelId, printerId: production.printer_id });
  expect(status).toBe(201);

  await page.goto(`${origin}/#/business/orders/new`);
  await page.getByRole('combobox', { name: 'Model', exact: true }).fill('Synthetic housing shell');
  const lookup = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/print-jobs' && url.searchParams.get('legacy_model_id') === modelId;
  });
  await page.getByRole('option', { name: 'Synthetic housing shell' }).click();
  const response = await lookup;
  expect(response.status()).toBe(200);
  const { items, total } = await response.json();
  expect(items.map(item => item.id)).toEqual([job.id]);
  expect(total).toBe(1);
  await page.getByRole('heading', { name: 'Production allocations' }).click();
  await expect(page.getByRole('spinbutton', { name: `Units assigned to Print Job ${job.id.slice(0, 8)}` })).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: `Units assigned to Print Job ${production.id.slice(0, 8)}` })).toHaveCount(0);
}

async function exerciseDraftRecovery(page) {
  await page.getByRole('link', { name: 'Print Jobs', exact: true }).click();
  const readJobs = () => page.evaluate(async () => {
    const response = await fetch('/api/print-jobs');
    if (!response.ok) throw new Error(`Reading print jobs failed (${response.status})`);
    return response.json();
  });
  const before = await readJobs();
  const open = page.getByRole('button', { name: 'Plan production' });
  const dialog = page.getByRole('dialog', { name: 'Plan production' });
  const date = dialog.locator('input[name="print_date"]');
  await open.click();
  await date.fill('2026-09-22');
  await dialog.getByRole('button', { name: 'Keep a local draft' }).click();
  await dialog.getByRole('button', { name: 'Keep on this device' }).click();
  await expect(dialog.getByText('Local draft kept on this device.')).toBeVisible();
  page.once('dialog', prompt => prompt.dismiss());
  await page.keyboard.press('Escape');
  await expect(date).toHaveValue('2026-09-22');
  page.once('dialog', prompt => prompt.accept());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await page.reload();
  await expect(open).toBeEnabled();
  await open.focus();
  await open.press('Enter');
  await expect(dialog.getByRole('heading', { name: 'Plan production' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Discard draft' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Discard draft' })).toBeFocused();
  await expect(date).not.toHaveValue('2026-09-22');
  await dialog.getByRole('button', { name: 'Restore draft' }).click();
  await expect(date).toHaveValue('2026-09-22');
  expect(await readJobs()).toEqual(before);
  const plates = ['plate-a.gcode', 'plate-b.gcode'].map(name => fileURLToPath(new URL(`../visual/fixtures/${name}`, import.meta.url)));
  const file = dialog.getByLabel('Import slicer estimates');
  const stockBefore = await page.evaluate(async () => (await fetch('/api/v2/inventory/materials')).json());
  await file.setInputFiles(plates);
  const quantities = dialog.getByLabel('planned', { exact: true });
  await expect(quantities).toHaveCount(2);
  await expect(date).toHaveValue('2026-09-22');
  await quantities.nth(0).fill('2');
  await quantities.nth(1).fill('1');
  const materials = dialog.getByRole('combobox', { name: 'Filament', exact: true });
  for (const [index, color] of ['Blue', 'Copper', 'Blue'].entries()) {
    await materials.nth(index).fill(color);
    await expect(dialog.getByRole('option', { name: new RegExp(`Synthetic .* — ${color}`) })).toBeVisible();
    await materials.nth(index).press('Enter');
  }
  const saved = page.waitForResponse(response => response.url().endsWith('/api/v2/production/jobs') && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Save production' }).click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(201);
  const result = await response.json();
  const savedPlates = result.runs.toSorted((a, b) => a.source_label.localeCompare(b.source_label));
  expect(savedPlates.map(run => [run.source_label, run.estimated_time_minutes, run.items[0].planned,
    run.materials.toSorted((a, b) => a.source_tool - b.source_tool)
      .map(material => [material.source_tool, material.estimated_weight_g])])).toEqual([
    ['plate-a.gcode', 63, 2, [[1, 12.5], [3, 4.25]]],
    ['plate-b.gcode', 25, 1, [[1, 8.75]]],
  ]);
  expect(await page.evaluate(async () => (await fetch('/api/v2/inventory/materials')).json())).toEqual(stockBefore);
  await expect(dialog).toBeHidden();
}

async function exerciseQuickSale(page) {
  const created = await page.evaluate(async () => {
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json' } };
    const filament = await fetch('/api/filaments', {
      ...options, body: JSON.stringify({ brand: 'Synthetic', type: 'PLA', color: 'Forest', avg_price: 50 }),
    });
    const model = await fetch('/api/models', {
      ...options,
      body: JSON.stringify({
        name: 'Synthetic clamp', print_time: 30,
        material_requirements: [{ material_type: 'PLA', color: 'Deep Green', part_weight_g: 100, waste_weight_g: 0 }],
      }),
    });
    return { filament: filament.status, model: model.status };
  });
  expect(created).toEqual({ filament: 201, model: 201 });
  await page.getByRole('link', { name: 'Quick Sale', exact: true }).click();
  await page.getByLabel('Sale reference').fill('Synthetic counter sale');
  await page.getByLabel('Model', { exact: true }).fill('Synthetic clamp');
  await expect(page.getByRole('option', { name: 'Synthetic clamp' })).toBeVisible();
  await page.getByLabel('Model', { exact: true }).press('Enter');
  await page.getByLabel('Unit price (EUR)').fill('12.99');
  await page.getByLabel('Quantity', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'Confirm sale' }).click();
  await expect(page.getByLabel('Quantity', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Quantity', { exact: true }).fill('2');
  await page.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }).check();
  await expect(page.getByText(/saved print time of 30 min per unit/)).toBeVisible();
  await expect(page.getByLabel('Print minutes per unit')).toBeHidden();
  await page.getByLabel('Printer cost basis').selectOption('planned_mix');
  const mix = page.getByRole('group', { name: 'Weighted printer reference', exact: true });
  for (const [index, name, weight, minutes] of [[0, 'Proxy fixture', '60', '30'], [1, 'Browser fixture', '40', '60']]) {
    await mix.getByRole('button', { name: 'Add printer to mix' }).click();
    await mix.getByRole('combobox', { name: 'Printer profile', exact: true }).nth(index).fill(name);
    await page.getByRole('option', { name, exact: true }).click();
    await mix.getByLabel('Expected accepted output in the mix').nth(index).fill(weight);
    await mix.getByLabel('Minutes per attempted piece').nth(index).fill(minutes);
    await mix.getByRole('checkbox', { name: /verified that this printer/ }).nth(index).check();
  }
  const picker = page.getByRole('combobox', { name: 'Filament for PLA — Deep Green' });
  await picker.fill('Forest');
  await page.getByRole('option', { name: /Forest.*€50.00/ }).click();
  await page.getByLabel('Target (%)').fill('40');
  const preview = page.waitForResponse(response => response.url().endsWith('/quick-sales/estimate'));
  await page.getByRole('button', { name: 'Calculate estimate' }).click();
  const response = await preview;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON().cost).toMatchObject({
    source: 'model', printer_basis: 'planned_mix', target: { mode: 'margin', value: 4000 }, allow_color_substitution: true,
    printer_mix: [{ mix_units: 60, minutes_per_attempt: 30 }, { mix_units: 40, minutes_per_attempt: 60 }],
  });
  const quote = await response.json();
  // The clean workspace seeds €0.28/h in Simple mode and a 1.10 waste factor.
  // Material is €5.50. Machine time is 60% × €0.14 + 40% × €0.28 = €0.196.
  // The exact unit cost is €5.696, the two-unit line is €11.39, and a
  // 40% target margin suggests €9.49 per unit.
  expect(quote.production.sources.calculator_version).toBe(3);
  expect(quote).toMatchObject({ unit_cost_cents: 570, total_cost_cents: 1139, suggested_unit_price_cents: 949 });
  const costBasis = page.getByText('Inspect cost basis', { exact: true });
  await costBasis.focus();
  await page.keyboard.press('Enter');
  const details = costBasis.locator('..');
  await expect(details.getByText('Line cost components')).toBeVisible();
  await expect(details.getByText('€11.39', { exact: true })).toBeVisible();
  await expect(page.getByText('Estimated cost €5.70 per unit (rounded) · €11.39 total')).toBeVisible();
  await expect(details.getByText('Proxy fixture', { exact: true })).toBeVisible();
  await expect(details.getByText('Browser fixture', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Sale reference')).toHaveValue('Synthetic counter sale');
  await expect(page.getByLabel('Unit price (EUR)')).toHaveValue('12.99');
  await costBasis.click();

  await page.getByRole('button', { name: 'Apply suggested price' }).click();
  await expect(page.getByLabel('Unit price (EUR)')).toHaveValue('9.49');
  await page.getByLabel('Unit price (EUR)').fill('12.99');
  await page.getByRole('button', { name: 'Confirm sale' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic counter sale' })).toBeVisible();
  await expect(page.getByText('Walk-in customer')).toBeVisible();
  const saleId = new URL(page.url()).hash.split('/').at(-1);
  await page.getByRole('link', { name: 'Financials', exact: true }).click();
  await expect(page.getByText('€25.98', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Estimated Quick Sale profit', { exact: true })).toBeVisible();
  await expect(page.getByText('€14.59', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('€14.59', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page.getByText('Quick Sale confirmed', { exact: true })).toBeVisible();
  return saleId;
}

async function exerciseCommercialProduction(page, saleId) {
  const path = `/api/v2/business/orders/${saleId}`;
  const jobs = `**${path}/production/lines/*/jobs`;
  const readProduction = async () => page.evaluate(async path => (await fetch(path + '/production')).json(), path);
  await page.getByRole('link', { name: 'Production', exact: true }).click();
  const create = page.getByRole('button', { name: 'Create production', exact: true });
  await create.click();
  const editor = page.getByRole('dialog', { name: 'Create production' });
  const planned = editor.locator('[name="runs.0.items.0.planned"]');
  const time = editor.locator('[name="runs.0.estimated_time_minutes"]');
  const printer = editor.getByRole('combobox', { name: 'Printer', exact: true });
  const save = editor.getByRole('button', { name: 'Save production', exact: true });
  await expect(planned).toHaveValue('2');
  await expect(time).toHaveValue('60');
  await expect(editor.getByLabel('Total grams')).toHaveValue('200');
  await expect(printer).toHaveValue('Proxy fixture');
  await planned.fill('1');
  await expect(time).toHaveValue('30');
  await expect(editor.getByLabel('Total grams')).toHaveValue('100');

  let committed;
  let request;
  await page.route(jobs, async route => {
    request = route.request().postDataJSON();
    // Send the same command in Chromium so this request uses the same
    // certificate pin and authenticated origin as the operator's request.
    const saved = await page.evaluate(async ({ url, body }) => {
      const response = await fetch(url + '?fixture=commit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: response.status, result: await response.json() };
    }, { url: route.request().url(), body: request });
    expect(saved.status).toBe(201);
    committed = saved.result;
    await route.abort();
  }, { times: 1 });
  await save.click();
  await expect(editor.getByText(/Could not save the production job/)).toBeVisible();
  await expect(planned).toHaveValue('1');
  const retry = page.waitForResponse(response => response.url().endsWith('/jobs') && response.request().method() === 'POST');
  await save.click();
  const replay = await retry;
  expect(replay.status()).toBe(201);
  expect(replay.request().postDataJSON()).toEqual(request);
  expect(await replay.json()).toEqual(committed);
  await expect(editor).toHaveCount(0);

  await page.reload();
  const reopened = page.getByRole('button', { name: 'Open production job', exact: true });
  await expect(reopened).toHaveCount(1);
  await reopened.click();
  const runEditor = page.getByRole('dialog', { name: 'Production runs' });
  await expect(runEditor.locator('[name="runs.0.estimated_time_minutes"]')).toHaveValue('30');
  await runEditor.getByRole('combobox', { name: 'Printer', exact: true }).fill('Browser fixture');
  await runEditor.getByRole('option', { name: 'Browser fixture', exact: true }).click();
  const saveChanges = runEditor.getByRole('button', { name: 'Save production', exact: true });
  await expect(runEditor.getByText(/planned printer changed/)).toBeVisible();
  await expect(saveChanges).toBeDisabled();
  await runEditor.locator('[name="runs.0.estimated_time_minutes"]').fill('60');
  await runEditor.getByRole('button', { name: 'Keep current estimates' }).click();
  const reassigned = page.waitForResponse(response => response.url().endsWith('/jobs/' + committed.id)
    && response.request().method() === 'PUT');
  await saveChanges.click();
  const reassignment = await reassigned;
  expect(reassignment.status()).toBe(200);
  const updatedFirst = await reassignment.json();
  expect(updatedFirst.printer_id).not.toEqual(committed.printer_id);
  expect(updatedFirst.runs[0].estimated_time_minutes).toBe(60);
  await expect(runEditor).toHaveCount(0);
  await create.click();
  await expect(planned).toHaveValue('1');
  await printer.fill('Browser fixture');
  await editor.getByRole('option', { name: 'Browser fixture', exact: true }).click();
  await expect(time).toHaveValue('60');
  await printer.fill('Proxy fixture');
  await editor.getByRole('option', { name: 'Proxy fixture', exact: true }).click();
  await expect(time).toHaveValue('30');
  await page.route(jobs, route => route.continue({
    postData: { ...route.request().postDataJSON(), expected_revision: 0 },
  }), { times: 1 });
  await save.click();
  await expect(editor.getByText(/Review current demand and check your inputs/)).toBeVisible();
  await expect(save).toBeDisabled();
  await editor.getByRole('button', { name: 'Review current demand' }).click();
  await expect(editor.getByText(/Demand was refreshed and your inputs were kept/)).toBeVisible();
  await expect(printer).toHaveValue('Proxy fixture');
  await expect(time).toHaveValue('30');
  const secondSave = page.waitForResponse(response => response.url().endsWith('/jobs') && response.request().method() === 'POST');
  await save.click();
  const second = await secondSave;
  expect(second.status()).toBe(201);
  expect((await second.json()).printer_id).not.toEqual(updatedFirst.printer_id);
  await expect(editor).toHaveCount(0);
  await expect(reopened).toHaveCount(2);
  await expect(create).toHaveCount(0);

  const production = await readProduction();
  expect(production.items[0]).toMatchObject({
    units_to_plan: 0, units_planned: 2, units_accepted: 0, units_allocated: 0, units_outstanding: 2,
  });
  const fulfilment = await page.evaluate(async path => (await fetch(path + '/fulfilment')).json(), path);
  expect(fulfilment.lines).toEqual([]);
  const finance = await page.evaluate(async path => (await fetch(path + '/finance')).json(), path);
  expect(finance.payable_cents).toBe(2598);
}

async function saveRun(page, editor) {
  const saved = page.waitForResponse(response => /\/api\/v2\/production\/jobs\/[^/]+$/.test(new URL(response.url()).pathname)
    && response.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Save production', exact: true }).click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(200);
  await expect(editor).toBeHidden();
  return response.json();
}

async function executeOrderRun(page, open, printerName, minutes, cents) {
  const editor = page.getByRole('dialog', { name: 'Production runs' });
  const status = editor.locator('select[name="runs.0.status"]');
  await open.click();
  await status.selectOption('in_progress');
  const printer = editor.getByRole('combobox', { name: 'Actual printer', exact: true });
  await printer.click();
  await printer.fill(printerName);
  await editor.getByRole('option', { name: printerName, exact: true }).click();
  await editor.getByRole('checkbox', { name: /confirm the actual printer/ }).check();
  const started = await saveRun(page, editor);
  expect(started.runs[0].cost_snapshot.printer.printer_name).toBe(printerName);

  await open.click();
  await status.selectOption('completed');
  await editor.getByLabel('attempted', { exact: true }).fill('1');
  await editor.getByLabel('accepted', { exact: true }).fill('1');
  await editor.getByLabel('rejected', { exact: true }).fill('0');
  await editor.getByLabel('Actual minutes').fill(String(minutes));
  await editor.getByLabel('Actual labor hours').fill('0');
  await editor.getByRole('checkbox', { name: /Labor is recorded/ }).check();
  await editor.getByRole('checkbox', { name: /All physical material use is recorded/ }).check();
  await editor.locator('select[name="runs.0.materials.0.measurement_state"]').selectOption('verified');
  await editor.getByLabel('Total grams').fill('21.5');
  await editor.getByLabel('Included waste grams').fill('0');
  const completed = await saveRun(page, editor);
  const [run] = completed.runs;
  expect(run.actual_cost, JSON.stringify(run)).toBeDefined();
  expect(run.actual_cost.components).toMatchObject({ material_cents: 43, labor_cents: 0, total_cents: cents });
  return { runItemId: run.items[0].id, modelId: run.items[0].model_id, materialId: run.materials[0].filament_id };
}

async function exerciseAcceptedOrder(page, orderId) {
  const path = `/api/v2/business/orders/${orderId}`;
  const read = url => page.evaluate(async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} reading ${url}`);
    return response.json();
  }, url);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(`**${path}/production`, async route => {
    await held;
    await route.abort();
  }, { times: 1 });
  try {
    await page.goto(`${origin}/#/business/orders/${orderId}?section=production`);
    const production = page.getByRole('region', { name: 'Production plan' });
    await expect(production.getByRole('status').filter({ hasText: 'Loading' })).toBeVisible();
    await expect(page.getByText('No allocated stock actions available.')).toBeVisible();
  } finally {
    release();
  }
  const loadError = page.getByRole('alert').filter({ hasText: 'Could not load the production plan' });
  await expect(loadError).toBeVisible();
  await loadError.getByRole('button', { name: 'Try again', exact: true }).click();

  const create = page.getByRole('button', { name: 'Create production', exact: true });
  const editor = page.getByRole('dialog', { name: 'Create production' });
  const planned = editor.getByLabel('planned', { exact: true });
  const time = editor.locator('[name="runs.0.estimated_time_minutes"]');
  const printerNames = ['Proxy fixture', 'Browser fixture'];
  const runItemIds = [];
  for (const [index, printerName] of printerNames.entries()) {
    await create.click();
    await expect(editor.getByLabel('Model', { exact: true })).toHaveValue('Synthetic housing shell');
    await expect(planned).toHaveValue(String(2 - index));
    await expect(time).toHaveValue(String(25 * (2 - index)));
    await expect(editor.getByLabel('Total grams')).toHaveValue(String(21.5 * (2 - index)));
    if (index === 0) await planned.fill('1');
    const printer = editor.getByRole('combobox', { name: 'Printer', exact: true });
    await printer.click();
    await printer.fill(printerName);
    await editor.getByRole('option', { name: printerName, exact: true }).click();
    await expect(time).toHaveValue('25');
    await expect(editor.getByLabel('Total grams')).toHaveValue('21.5');
    const saved = page.waitForResponse(response => response.url().includes(`${path}/production/lines/`)
      && response.url().endsWith('/jobs') && response.request().method() === 'POST');
    await editor.getByRole('button', { name: 'Save production' }).click();
    const response = await saved;
    expect(response.status(), await response.text()).toBe(201);
    runItemIds.push((await response.json()).runs[0].items[0].id);
    await expect(editor).toBeHidden();
  }
  const jobs = page.getByRole('button', { name: 'Open production job' });
  await expect(jobs).toHaveCount(2);
  await expect(create).toHaveCount(0);
  const plan = await read(path + '/production');
  expect(plan.items[0].links.map(link => link.print_run_item_id).sort()).toEqual([...runItemIds].sort());
  const open = id => page.getByText(new RegExp(`Item ${id.slice(0, 8)}`))
    .locator('..').getByRole('button', { name: 'Open production job' });
  // 21.5 g at €20/kg plus 30 or 60 minutes at €0.28/h, with zero recorded labor.
  const first = await executeOrderRun(page, open(runItemIds[0]), printerNames[0], 30, 57);
  const second = await executeOrderRun(page, open(runItemIds[1]), printerNames[1], 60, 71);
  expect([first.runItemId, second.runItemId]).toEqual(runItemIds);
  expect(second.materialId).toBe(first.materialId);
  expect(await read(`/api/v2/inventory/balances/filament/${first.materialId}`))
    .toMatchObject({ verified: false, on_hand: 57000 });
  const readOutputStock = () => read(`/api/v2/inventory/balances/model/${first.modelId}`);
  expect(await readOutputStock()).toMatchObject({ on_hand: 2, reserved: 0 });

  const allocated = page.getByLabel('Allocated', { exact: true });
  await expect(allocated).toHaveCount(2);
  for (const field of await allocated.all()) await field.fill('1');
  await page.getByRole('button', { name: 'Save production plan' }).click();
  await expect(page.getByText('Order production: Complete')).toBeVisible();
  const action = page.getByRole('combobox', { name: 'Action', exact: true });
  const reservations = new Map();
  for (const { kind, index, tally, count } of [
    { kind: 'Reserve', index: 0, tally: 'Reserved 1 · Shipped 0 · Returned 0', count: 1 },
    { kind: 'Reserve', index: 1, tally: 'Reserved 1 · Shipped 0 · Returned 0', count: 2 },
    { kind: 'Ship', index: 1, tally: 'Reserved 0 · Shipped 1 · Returned 0', count: 1 },
    { kind: 'Ship', index: 0, tally: 'Reserved 0 · Shipped 1 · Returned 0', count: 2 },
  ]) {
    const lot = runItemIds[index];
    const printer = printerNames[index];
    const allocation = (await read(path + '/fulfilment')).lines.find(line => line.run_item_id === lot);
    expect(allocation.production.printer_name).toBe(printer);
    const row = page.getByRole('heading', { name: new RegExp(`Housing · ${printer} .*Lot ${lot.slice(0, 8)}`) });
    await action.click();
    await action.fill(`${kind} · Housing · ${printer}`);
    const option = page.getByRole('option', { name: new RegExp(`^${kind} · .* ${printer} .*Lot ${lot.slice(0, 8)} \\(1 eligible\\)`) });
    await expect(option).toBeVisible();
    expect(await option.textContent()).toContain(await row.textContent());
    await action.press('Enter');
    await page.getByLabel('Reason or shipment reference', { exact: true }).fill('Synthetic order qualification');
    const saved = page.waitForResponse(response => response.url().endsWith(path + '/fulfilment')
      && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Record event' }).click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    expect(response.request().postDataJSON()).toMatchObject({
      allocation_id: allocation.allocation_id,
      reference: kind === 'Reserve' ? allocation.allocation_id : reservations.get(lot),
      kind: kind === 'Reserve' ? 'reserve' : 'dispatch',
      units: 1,
    });
    if (kind === 'Reserve') reservations.set(lot, (await response.json()).operation_id);
    await expect(page.getByText(tally, { exact: true })).toHaveCount(count);
    if (kind === 'Ship' && index === 1) {
      const byLot = new Map((await read(path + '/fulfilment')).lines.map(line => [line.run_item_id, line]));
      expect(byLot.get(runItemIds[0])).toMatchObject({ reserved: 1, shipped: 0 });
      expect(byLot.get(runItemIds[1])).toMatchObject({ reserved: 0, shipped: 1 });
      expect(await readOutputStock()).toMatchObject({ on_hand: 1, reserved: 1 });
    }
  }
  await page.getByRole('link', { name: 'Financials', exact: true }).click();
  const financialSummary = page.getByRole('region', { name: 'Financial summary' });
  await expect(financialSummary.getByText('€1.28', { exact: true })).toHaveCount(2);
  await expect(financialSummary.getByText('€22.72', { exact: true })).toBeVisible();
  const dispatched = page.getByRole('heading', { name: 'Invoices and payments' }).locator('..')
    .getByText('Actual cost at dispatch', { exact: true }).locator('..');
  await expect(dispatched.getByText('€1.28', { exact: true })).toBeVisible();
  expect(await read(path + '/finance')).toMatchObject({ payable_cents: 2400, actual_production_cents: 128, actual_frozen: true });
  const fulfilment = await read(path + '/fulfilment');
  expect(fulfilment.lines.map(line => ({ reserved: line.reserved, shipped: line.shipped })))
    .toEqual([{ reserved: 0, shipped: 1 }, { reserved: 0, shipped: 1 }]);
  expect(await readOutputStock()).toMatchObject({ on_hand: 0, reserved: 0 });
}

async function exerciseProposalDecline(page, budgetURL) {
  await page.goto(budgetURL);
  await page.getByRole('link', { name: 'Create proposal from budget' }).click();
  await page.getByLabel('Valid until').fill('2099-12-31');
  await page.getByLabel('Amount (EUR)', { exact: true }).fill('12.00');
  const discount = page.getByRole('group', { name: 'Order discount' });
  await discount.getByLabel('Discount', { exact: true }).selectOption('percent');
  await discount.getByLabel('Rate (%)').fill('12.5');
  await page.getByRole('button', { name: 'Save draft revision' }).click();
  const netPrice = page.locator('dt').filter({ hasText: /^Net price$/ }).locator('..').getByRole('definition');
  await expect(netPrice).toHaveText('€21.00');
  await expect(discount.getByLabel('Rate (%)')).toHaveValue('12.50');
  await page.getByRole('button', { name: 'Issue proposal' }).click();
  await expect(page.getByText('Proposal total €21.00')).toBeVisible();
  const download = page.getByRole('button', { name: 'Download proposal PDF' });
  const before = await downloadFile(page, download);
  const stalePage = await page.context().newPage();
  try {
    await stalePage.goto(page.url());
    const accept = stalePage.getByRole('button', { name: 'Confirm customer acceptance' });
    await expect(accept).toBeVisible();
    const decline = page.getByRole('button', { name: 'Decline proposal' });
    await decline.focus();
    await decline.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Decline proposal' });
    const reason = dialog.getByLabel('Decline reason');
    await expect(reason).toBeFocused();
    await reason.press('Escape');
    await expect(decline).toBeFocused();
    await decline.press('Enter');
    const record = dialog.getByRole('button', { name: 'Record decline' });
    await record.click();
    await expect(reason).toHaveAttribute('aria-invalid', 'true');
    const sampleReason = 'Synthetic customer chose a different option';
    await reason.fill(sampleReason);
    await record.click();
    const declinedHeading = page.getByRole('heading', { name: 'This proposal revision was declined.' });
    await expect(declinedHeading).toBeFocused();
    await expect(page.getByText(sampleReason)).toBeVisible();
    expect((await downloadFile(page, download)).content.equals(before.content)).toBe(true);

    const rejected = stalePage.waitForResponse(response => response.url().endsWith('/api/v2/business/orders')
      && response.request().method() === 'POST');
    await accept.click();
    expect((await rejected).status()).toBe(409);
    await expect(stalePage.getByRole('alert')).toHaveText('This proposal revision was declined.');
    await stalePage.getByRole('button', { name: 'Reload proposal status' }).click();
    await expect(accept).toHaveCount(0);
    await expect(stalePage.getByText(sampleReason)).toBeVisible();
    await page.reload();
    await expect(declinedHeading).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm customer acceptance' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to proposal', exact: true }).click();
    await expect(page.getByRole('listitem').filter({ hasText: sampleReason }).getByText('Declined', { exact: true })).toBeVisible();
  } finally {
    await stalePage.close();
  }
}

async function exercisePartialRefund(page) {
  await page.goto(`${origin}/#/business/orders`);
  await page.getByRole('link', { name: 'Quick Sale', exact: true }).click();
  await page.getByLabel('Sale reference').fill('Synthetic finance sample');
  const model = page.getByLabel('Model', { exact: true });
  await model.fill('Synthetic clamp');
  await expect(page.getByRole('option', { name: 'Synthetic clamp' })).toBeVisible();
  await model.press('Enter');
  await page.getByLabel('Quantity', { exact: true }).fill('2');
  await page.getByLabel('Unit price (EUR)').fill('12.00');
  await page.getByRole('button', { name: 'Confirm sale' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic finance sample' })).toBeVisible();
  const id = new URL(page.url()).hash.split('/').at(-1);
  const path = `/api/v2/business/orders/${id}/finance`;
  await page.getByRole('link', { name: 'Financials', exact: true }).click();
  for (const [kind, amount, reference] of [
    ['invoice', '24.00', 'SYNTH-INV-24'],
    ['payment', '24.00', 'SYNTH-RECEIPT-24'],
    ['refund', '5,00', 'SYNTH-REFUND-5'],
  ]) {
    await page.getByLabel('Entry type').selectOption(kind);
    if (kind === 'refund') {
      const original = page.getByRole('combobox', { name: 'Original entry' });
      await original.fill('SYNTH-RECEIPT-24');
      await expect(page.getByRole('option', { name: /SYNTH-RECEIPT-24/ })).toBeVisible();
      await original.press('Enter');
    }
    await page.getByLabel('Reference or reason').fill(reference);
    await page.getByLabel('Amount (EUR)').fill(amount);
    const saved = page.waitForResponse(response => response.url().endsWith(path) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Record entry' }).click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
    await expect(page.getByRole('listitem').filter({ hasText: reference })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByLabel('Payment status: Partially refunded')).toBeVisible();
  await expect(page.getByText('Fully invoiced · Partially refunded')).toBeVisible();
  for (const [label, value] of [['Invoiced', '€24.00'], ['Net received', '€19.00'], ['Outstanding balance', '€5.00']]) {
    await expect(page.getByText(label, { exact: true }).locator('..').getByRole('definition')).toHaveText(value);
  }
  const ledger = await page.evaluate(async path => (await fetch(path)).json(), path);
  expect(ledger).toMatchObject({
    invoiced_cents: 2400, net_paid_cents: 1900, balance_cents: 500, payment_status: 'partially_refunded',
    entries: [
      { kind: 'invoice', amount_cents: 2400 },
      { kind: 'payment', amount_cents: 2400 },
      { kind: 'refund', amount_cents: 500, original_revision: 2 },
    ],
  });
  await page.getByRole('link', { name: 'Summary', exact: true }).click();
  await expect(page.getByLabel('Payment status: Partially refunded')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review outstanding balance' })).toBeVisible();
}

async function exercisePortugueseQuote(page, budgetURL) {
  await page.goto(`${origin}/#/settings`);
  await page.locator('#application-language').selectOption('pt-PT');
  await expect(page.getByRole('heading', { name: 'Definições', exact: true })).toBeVisible();
  await page.goto(budgetURL);
  const postProcess = page.getByLabel('Pós-processamento por unidade (EUR)');
  await expect(postProcess).toHaveValue('2,50');
  await postProcess.fill('2,505');
  const saveBudget = page.getByRole('button', { name: 'Guardar alterações' });
  await saveBudget.click();
  await expect(postProcess).toHaveAttribute('aria-invalid', 'true');
  await postProcess.fill('2,50');
  const savedBudget = page.waitForResponse(response => response.url().includes('/business/budgets/') && response.request().method() === 'PUT');
  await saveBudget.click();
  expect((await savedBudget).request().postDataJSON().items[0].assumptions.post_process_cents).toBe(250);
  await page.getByRole('link', { name: 'Criar proposta a partir do orçamento' }).click();

  await page.getByLabel('Válida até').fill('2099-12-31');
  await page.getByLabel('Montante (EUR)', { exact: true }).fill('12,00');
  const discount = page.getByRole('group', { name: 'Desconto da encomenda' });
  await discount.getByLabel('Desconto', { exact: true }).selectOption('percent');
  await discount.getByLabel('Taxa (%)').fill('12,5');
  const saved = page.waitForResponse(response => response.url().endsWith('/api/v2/business/proposals') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Guardar revisão do rascunho' }).click();
  const result = await saved;
  expect(result.ok(), await result.text()).toBe(true);
  expect(result.request().postDataJSON()).toMatchObject({
    lines: [{ price: { mode: 'manual', value: 1200 } }],
    order_discount: { mode: 'percent', value: 1250 },
  });
  const record = await result.json();
  expect(record.net_cents).toBe(2100);
  await expect(discount.getByLabel('Taxa (%)')).toHaveValue('12,50');
  await page.getByRole('button', { name: 'Emitir proposta' }).click();
  await expect(page.getByText(/Total da proposta 21,00/)).toBeVisible();
  const pdfRequest = page.waitForResponse(response => response.url().includes('/document/pdf?'));
  const pdf = await downloadFile(page, page.getByRole('button', { name: 'Transferir PDF da proposta' }));
  const pdfURL = new URL((await pdfRequest).url());
  expect(pdfURL.searchParams.get('language')).toBe('pt-PT');
  expect(pdfURL.searchParams.get('revision')).toBe('2');
  expect(pdf.content.subarray(0, 5).toString()).toBe('%PDF-');
}

async function exerciseBusinessOperations(page, production) {
  await page.goto(`${origin}/#/settings?section=features`);
  const feature = page.getByRole('checkbox', { name: 'Business Operations' });
  await feature.click();
  await expect(feature).toBeChecked();
  console.log('Chromium: Business legacy sales job picker');
  await exerciseLegacySalesJobPicker(page, production);
  console.log('Chromium: Customer, budget and proposal acceptance');
  await page.goto(`${origin}/#/business/customers/new`);
  await page.getByLabel('Name', { exact: true }).fill('Synthetic workshop');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic workshop' })).toBeVisible();

  await page.goto(`${origin}/#/business/budgets/new`);
  await page.getByLabel('Title', { exact: true }).fill('Synthetic housing');
  await page.getByLabel('Customer', { exact: true }).fill('Synthetic workshop');
  await expect(page.getByRole('option', { name: 'Synthetic workshop' })).toBeVisible();
  await page.getByLabel('Customer', { exact: true }).press('Enter');
  const model = page.getByRole('combobox', { name: 'Model', exact: true });
  await model.fill('Synthetic housing shell');
  await expect(page.getByRole('option', { name: 'Synthetic housing shell' })).toBeVisible();
  await model.press('Enter');
  await expect(model).toBeFocused();
  await expect(page.getByLabel('Print minutes per unit')).toHaveValue('25');
  await expect(page.getByLabel('Grams per unit')).toHaveValue('21.5');
  await page.getByLabel('Name', { exact: true }).fill('Housing');
  const quantity = page.getByLabel('Quantity', { exact: true });
  await quantity.fill('0');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(quantity).toHaveAttribute('aria-invalid', 'true');
  await quantity.fill('2');
  await page.getByLabel('Printer cost basis').selectOption('global');
  await page.getByLabel('Post-processing per unit (EUR)').fill('2.50');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Internal estimate €6.18')).toBeVisible();
  const budgetURL = page.url();
  await page.getByRole('link', { name: 'Create proposal from budget' }).click();

  await page.getByLabel('Valid until').fill('2099-12-31');
  await page.getByLabel('Amount (EUR)', { exact: true }).fill('12.00');
  await page.getByRole('button', { name: 'Save draft revision' }).click();
  await page.getByRole('button', { name: 'Issue proposal' }).click();
  await expect(page.getByText('Proposal total €24.00')).toBeVisible();
  await expect(page.getByText('Internal estimate', { exact: true })).toHaveCount(0);
  const proposalFile = await downloadFile(page, page.getByRole('button', { name: 'Download proposal PDF' }));
  expect(proposalFile.name).toMatch(/^proposal-[a-f0-9-]+-r2\.pdf$/);
  expect(proposalFile.content.subarray(0, 5).toString()).toBe('%PDF-');
  const staleAcceptance = await page.context().newPage();
  await staleAcceptance.goto(page.url());
  await expect(staleAcceptance.getByRole('button', { name: 'Confirm customer acceptance' })).toBeVisible();
  await page.getByLabel('Customer PO').fill('SYNTH-PO-1');
  await page.getByRole('button', { name: 'Confirm customer acceptance' }).click();
  await expect(page).toHaveURL(/#\/business\/orders\/[a-f0-9-]+$/);
  const orderId = new URL(page.url()).hash.split('/').at(-1);
  await expect(page.getByText('SYNTH-PO-1', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open production plan' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review outstanding balance' })).toBeVisible();

  await page.getByText('Correct order terms', { exact: true }).click();
  await page.locator('details').getByLabel('Customer PO').fill('SYNTH-PO-2');
  await page.getByLabel('Reason').fill('Synthetic correction');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('SYNTH-PO-2', { exact: true })).toBeVisible();

  await page.goto(`${origin}/#/sales/${orderId}?section=history`);
  await expect(page).toHaveURL(/#\/business\/orders\/[a-f0-9-]+\?section=history$/);
  const amendment = page.getByRole('listitem').filter({ hasText: 'Order amended · revision 2' });
  await expect(amendment.getByText('Synthetic correction', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous revision' }).click();
  await expect(page.getByText('SYNTH-PO-1', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await page.getByLabel('Attachment file').setInputFiles({
    name: 'Synthetic issued proposal.pdf', mimeType: 'application/pdf', buffer: proposalFile.content,
  });
  await page.getByRole('button', { name: 'Add attachment' }).click();
  const attachmentFile = await downloadFile(page, page.getByRole('button', { name: 'Download Synthetic issued proposal.pdf' }));
  expect(attachmentFile.name).toBe('Synthetic issued proposal.pdf');
  expect(attachmentFile.content.equals(proposalFile.content)).toBe(true);
  await page.getByRole('link', { name: 'History', exact: true }).click();
  const attachmentEvent = page.getByRole('listitem').filter({ hasText: 'Attachment added' });
  await expect(attachmentEvent.getByText('Synthetic issued proposal.pdf', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await page.getByRole('link', { name: 'View accepted proposal' }).click();
  await expect(page.getByText('Proposal total €24.00')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This proposal revision was accepted.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm customer acceptance' })).toHaveCount(0);

  // SQLite must reject repeat acceptance while retaining the original order.
  try {
    const conflict = staleAcceptance.waitForResponse((response) =>
      response.url().endsWith('/api/v2/business/orders') && response.request().method() === 'POST');
    await staleAcceptance.getByRole('button', { name: 'Confirm customer acceptance' }).click();
    expect((await conflict).status()).toBe(409);
    await expect(staleAcceptance.getByRole('alert')).toContainText('this action is no longer available');
  } finally {
    await staleAcceptance.close();
  }
  await page.goto(`${origin}/#/business/orders`);
  await expect(page.getByRole('link', { name: 'Synthetic housing' })).toHaveCount(1);
  console.log('Chromium: Accepted order production, fulfilment and finance');
  await exerciseAcceptedOrder(page, orderId);
  await page.goto(`${origin}/#/business/orders`);
  console.log('Chromium: Quick Sale');
  const saleId = await exerciseQuickSale(page);
  console.log('Chromium: Commercial production');
  await exerciseCommercialProduction(page, saleId);

  console.log('Chromium: Business feature toggle and navigation');
  await page.goto(`${origin}/#/settings?section=features`);
  await feature.click();
  await expect(feature).not.toBeChecked();
  await expect(page.getByRole('link', { name: 'Business Operations' })).toHaveCount(0);
  await page.goto(`${origin}/#/sales/${orderId}`);
  await expect(page).toHaveURL(/#\/dashboard$/);
  await page.getByRole('link', { name: 'Inventory', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Inventory', exact: true })).toBeVisible();

  await page.goto(`${origin}/#/settings?section=features`);
  await feature.click();
  await expect(feature).toBeChecked();
  await page.goto(`${origin}/#/business/orders/${saleId}`);
  await expect(page.getByRole('heading', { name: 'Synthetic counter sale' })).toBeVisible();
  console.log('Chromium: Proposal decline');
  await exerciseProposalDecline(page, budgetURL);
  console.log('Chromium: Partial refund');
  await exercisePartialRefund(page);
  console.log('Chromium: Portuguese proposal PDF');
  await exercisePortugueseQuote(page, budgetURL);
}

try {
  const context = await browser.newContext({
    httpCredentials: { username: 'maker', password },
    locale: 'en-US',
  });
  await context.addInitScript(() => {
    localStorage.setItem('maker-track-studio-locale', 'en');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const ready = page.waitForResponse((response) => (
    response.url() === `${origin}/api/health/ready` && response.status() === 200
  ));
  await page.goto(`${origin}/#/printers`);
  await ready;
  await expect(page.getByText('Proxy fixture', { exact: true })).toBeVisible();

  // Browser-generated Origin and cached HTTP credentials must support writes.
  const created = await page.evaluate(async () => {
    const response = await fetch('/api/printers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Browser fixture', manufacturer: 'Test', model: 'Fixture' }),
    });
    return response.status;
  });
  expect(created).toBe(201);
  await page.reload();
  await expect(page.getByText('Browser fixture', { exact: true })).toBeVisible();
  let production;
  for (const [label, exercise] of [
    ['Backup restore consent and recovery round trip', exerciseBackupRestore],
    ['Inventory reconciliation', exerciseMaterialLifecycle],
    ['Purchase supplier and reorder details', exercisePurchaseSuppliers],
    ['Responsive keyboard selection and purchase reuse', exercisePurchaseReuse],
    ['Model material requirements', exerciseModelMaterials],
    ['Standalone production estimates and model history', async page => {
      production = await exerciseProductionEstimate(page);
      await exerciseModelJobHistory(page, production);
    }],
    ['Draft recovery after reload', exerciseDraftRecovery],
    ['Legacy job picker, proposals, multi-printer production, fulfilment, finance and Quick Sale',
      page => exerciseBusinessOperations(page, production)],
  ]) {
    console.log(`Chromium: ${label}`);
    await exercise(page);
  }
  expect(errors).toEqual([]);
  await context.close();
  console.log('PASS: authenticated Chromium workflows against disposable SQLite');
} finally {
  await browser.close();
}
