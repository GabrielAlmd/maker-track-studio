import { Buffer } from 'node:buffer';
import { chromium, expect } from '@playwright/test';

// Test-only generated credentials arrive over stdin, never command arguments.
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { origin, password, certificatePin } = JSON.parse(input);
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

async function exerciseModelMaterials(page) {
  const created = await page.evaluate(async () => (await fetch('/api/filaments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: 'Synthetic', type: 'PETG', color: 'Blue', avg_price: 20 }),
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
  await page.getByRole('button', { name: 'Plan production' }).click();
  const dialog = page.getByRole('dialog', { name: 'Plan production' });
  await expect(dialog.getByLabel('Model', { exact: true })).toBeDisabled();
  releaseCatalogue();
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

async function exerciseBusinessOperations(page) {
  await page.goto(`${origin}/#/settings?section=features`);
  const feature = page.getByRole('checkbox', { name: 'Business Operations' });
  await feature.click();
  await expect(feature).toBeChecked();
  await page.goto(`${origin}/#/business/customers/new`);
  await page.getByLabel('Name', { exact: true }).fill('Synthetic workshop');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic workshop' })).toBeVisible();

  await page.goto(`${origin}/#/business/budgets/new`);
  await page.getByLabel('Title', { exact: true }).fill('Synthetic housing');
  await page.getByLabel('Customer', { exact: true }).fill('Synthetic workshop');
  await page.getByLabel('Customer', { exact: true }).press('Enter');
  await page.getByLabel('Name', { exact: true }).fill('Housing');
  const quantity = page.getByLabel('Quantity', { exact: true });
  await quantity.fill('0');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(quantity).toHaveAttribute('aria-invalid', 'true');
  await quantity.fill('2');
  await page.getByLabel('Printer cost basis').selectOption('global');
  await page.getByLabel('Post-processing per unit (EUR cents)').fill('250');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Internal estimate €5.00')).toBeVisible();
  await page.getByRole('link', { name: 'Create proposal from budget' }).click();

  await page.getByLabel('Valid until').fill('2099-12-31');
  await page.getByLabel('Amount (EUR cents)', { exact: true }).fill('1200');
  await page.getByRole('button', { name: 'Save draft revision' }).click();
  await page.getByRole('button', { name: 'Issue proposal' }).click();
  await page.getByRole('link', { name: 'View issued document' }).click();
  await expect(page.getByText('Proposal total €24.00')).toBeVisible();
  await expect(page.getByText('Internal estimate', { exact: true })).toHaveCount(0);
  const proposalFile = await downloadFile(page, page.getByRole('button', { name: 'Download proposal PDF' }));
  expect(proposalFile.name).toMatch(/^proposal-[a-f0-9-]+-r2\.pdf$/);
  expect(proposalFile.content.subarray(0, 5).toString()).toBe('%PDF-');
  await page.getByLabel('Customer PO').fill('SYNTH-PO-1');
  await page.getByRole('button', { name: 'Confirm customer acceptance' }).click();
  await expect(page).toHaveURL(/#\/business\/orders\/[a-f0-9-]+$/);
  const orderId = new URL(page.url()).hash.split('/').at(-1);
  await expect(page.getByText('SYNTH-PO-1', { exact: true })).toBeVisible();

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

  // SQLite must reject repeat acceptance while retaining the original order.
  const conflict = page.waitForResponse((response) =>
    response.url().endsWith('/api/v2/business/orders') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Confirm customer acceptance' }).click();
  expect((await conflict).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('this action is no longer available');
  await page.goto(`${origin}/#/business/orders`);
  await expect(page.getByRole('link', { name: 'Synthetic housing' })).toHaveCount(1);
  const saleId = await exerciseQuickSale(page);
  await exerciseCommercialProduction(page, saleId);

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
  await exerciseMaterialLifecycle(page);
  await exercisePurchaseSuppliers(page);
  await exerciseModelMaterials(page);
  await exerciseProductionEstimate(page);
  await exerciseBusinessOperations(page);
  expect(errors).toEqual([]);
  await context.close();
  console.log('PASS: Chromium authenticated UI, readiness, API writes, Inventory reconciliation, purchase suppliers, Model materials, production estimates, commercial handoff and Business Operations');
} finally {
  await browser.close();
}
