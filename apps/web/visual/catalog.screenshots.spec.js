import { Buffer } from 'node:buffer';
import { expect, test } from '@playwright/test';
import { filaments, installApiFixtures, models, printers, printJobs, salesOrders } from './catalog-fixtures';

async function expandScrollableAppForScreenshot(page) {
  await page.addStyleTag({
    content: `
      html, body, #root { height: auto !important; min-height: 100vh; }
      .app-shell { height: auto !important; min-height: 100vh; }
      .app-shell > .min-w-0 { overflow: visible !important; }
      .app-shell main { flex: none !important; overflow: visible !important; }
    `,
  });
}

async function waitForBundledFonts(page) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
    if (document.fonts?.status !== 'loaded') throw new Error('Interface fonts did not finish loading.');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function expectEqualColumns(first, second) {
  const [left, right] = await Promise.all([first.boundingBox(), second.boundingBox()]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1);
  expect(left.x + left.width).toBeLessThan(right.x);
}

async function expectStackedFields(first, second) {
  const [top, bottom] = await Promise.all([first.boundingBox(), second.boundingBox()]);
  expect(top).not.toBeNull();
  expect(bottom).not.toBeNull();
  expect(Math.abs(top.x - bottom.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(top.width - bottom.width)).toBeLessThanOrEqual(1);
  expect(top.y + top.height).toBeLessThan(bottom.y);
}

async function expectAlignedDashboardTracks(page) {
  for (const title of [/Cost Breakdown|Discriminação de custos/i, /^Expenses$|^Despesas$/i]) {
    const tracks = page.getByRole('region', { name: title }).locator('.comparison-track');
    await expect(tracks.first()).toBeVisible();
    const boxes = await tracks.evaluateAll(nodes => nodes.map(node => {
      const { x, width } = node.getBoundingClientRect();
      return { x, width };
    }));
    expect(boxes.length).toBeGreaterThan(1);
    expect(boxes.every(box => Math.abs(box.x - boxes[0].x) < 1 && Math.abs(box.width - boxes[0].width) < 1)).toBe(true);
  }
}

const ready = {
  dashboard: async (page) => {
    await expect(page.getByText('Modular Enclosure')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Business', exact: true })).toBeVisible();
    await expect(page.getByText('Frozen cost available for 2 of 3 orders')).toBeVisible();
  },
  models: (page) => expect(page.getByText('Workshop Bracket')).toBeVisible(),
  filaments: (page) => expect(page.getByText('Galaxy Silver')).toBeVisible(),
  printJobs: async (page) => {
    await expect(page.getByRole('article', { name: /Modular Enclosure print job/i })).toBeVisible();
    await expect(page.getByText('Loading allocation capacity…')).toHaveCount(0);
    await expect(page.getByText('Units allocated').first()).toBeVisible();
  },
  printers: (page) => expect(page.getByText('A1 – Workshop')).toBeVisible(),
  purchases: (page) => expect(page.getByText('Galaxy Silver')).toBeVisible(),
  sales: (page) => expect(page.getByRole('link', { name: 'WEB-1042' })).toBeVisible(),
};

const emptySetupSummary = {
  total_models: 0, total_filaments: 0, total_purchases: 0, total_print_jobs: 0,
  cost_stats: { total_units_printed: 0, total_filament_weight_g: 0, calculated_jobs: 0, total_filament_cost: 0, total_electricity_cost: 0, total_wear_cost: 0, total_labor_cost: 0, total_cost: 0 },
  expenses: { printer_cost: 0, filament_cost: 0, spare_parts_cost: 0, additional_cost: 0, other_cost: 0, total_expenses: 0 },
  recent_print_jobs: [],
};

const scenarios = [
  ...['en', 'pt-PT'].map(locale => ({
    slug: `help-center-${locale}`, route: 'help/material-consumption/overview', locale,
    ...(locale === 'pt-PT' ? { viewport: { width: 390, height: 844 } } : {}),
    prepare: async page => {
      await page.getByRole('searchbox').fill(locale === 'en' ? 'material' : 'consumo');
      await expect(page.getByRole('heading', { name: locale === 'en' ? 'Material consumption' : 'Consumo de material' })).toBeVisible();
      await expect(page.getByRole('heading', { name: locale === 'en' ? 'Steps' : 'Passos', exact: true })).toBeVisible();
    },
  })),
  ...['en', 'pt-PT'].map(locale => ({
    slug: locale === 'en' ? 'software-updates' : 'software-updates-pt',
    route: 'settings?section=updates', desktop: true, locale, fullPage: true,
    setup: async page => {
      await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ json: { sales_orders: false } }));
      await page.addInitScript(() => {
      window.go = { main: { App: {
        GetVersion: async () => '1.1.0',
        GetRuntimeStatus: async () => ({ api_ready: true, logs_available: true }),
        GetUpdateStatus: async () => ({
          installed: '1.1.0', latest: 'v1.2.0-rc.2', distribution: 'linux',
          phase: 'available', size: 41943040, lastCheck: 1795258800,
          notes: 'Improved desktop backup verification.',
          preferences: { channel: 'rc', mode: 'notify', frequency: 'daily' },
        }),
      } } };
      });
    },
    prepare: page => expect(page.getByRole('button', { name: locale === 'en' ? 'Download package' : 'Descarregar pacote' })).toBeVisible(),
  })),
  ...['en', 'pt-PT'].map(locale => ({
    slug: locale === 'en' ? 'software-updates-nsis-verified' : 'software-updates-nsis-verified-pt',
    route: 'settings?section=updates', desktop: true, locale, fullPage: true, verifiedUpdate: true,
    setup: async page => {
      await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ json: { sales_orders: false } }));
      await page.addInitScript(() => {
        const name = 'maker-track-studio-windows-amd64-1.2.0-rc.2-installer.exe';
        window.go = { main: { App: {
          GetVersion: async () => '1.1.0',
          GetRuntimeStatus: async () => ({ api_ready: true, logs_available: true }),
          GetUpdateStatus: async () => ({
            installed: '1.1.0', latest: 'v1.2.0-rc.2', distribution: 'nsis',
            phase: 'verified', size: 41943040, lastCheck: 1795258800,
            path: 'C:/Synthetic/Updates/' + name,
            notes: 'Improved desktop backup verification.',
            preferences: { channel: 'rc', mode: 'notify', frequency: 'daily' },
          }),
          ExportUpdateInstaller: async () => 'C:/Synthetic/Downloads/' + name,
        } } };
      });
    },
    prepare: async page => {
      await page.getByRole('button', { name: locale === 'en' ? 'Save installer copy…' : 'Guardar cópia do instalador…' }).click();
      await expect(page.getByText(/C:\/Synthetic\/Downloads\/maker-track-studio/)).toBeVisible();
    },
  })),
  ...[false, true].map(mobile => ({
    slug: mobile ? 'inventory-mobile' : 'inventory',
    route: 'inventory',
    ...(mobile ? { locale: 'pt-PT', viewport: { width: 390, height: 844 } } : {}),
    fullPage: !mobile,
    setup: async page => {
      await page.route('**/api/v2/inventory/movements/filament/f2*', route => route.fulfill({ json: [
        { sequence: 1, created_at: '2026-09-18T08:00:00Z', kind: 'count', quantity: 125500, reason: 'Contagem de prateleira', actor: 'Operador de teste' },
        { sequence: 2, created_at: '2026-09-18T09:00:00Z', kind: 'tracking_paused', quantity: 0, reason: 'tracking_paused', actor: 'local operator' },
      ] }));
      await page.route('**/api/v2/inventory/materials?*', route => route.fulfill({ json: {
        items: [
          { id: 'f1', brand: 'Bambu Lab', type: 'PLA', color: 'Matte Black', threshold_mg: 100000, balance: { verified: true, on_hand: 45000, reserved: 0, available: 45000, revision: 1 } },
          { id: 'f2', brand: 'Prusament', type: 'PLA', color: 'Galaxy Silver', product_url: 'https://catalog.example.test/galaxy-silver', tracking_enabled: false, archived: true, threshold_mg: 0, balance: { verified: false, revision: 2 } },
          { id: 'f3', brand: 'Polymaker', type: 'PETG', color: 'Forest Green', warnings_enabled: false, threshold_mg: 20000, balance: { verified: false, on_hand: 17000, revision: 0 } },
        ],
        total: 3, page: 1, page_size: 25,
      } }));
      await page.route('**/api/features', (route) => route.fulfill({ json: { sales_orders: false } }));
    },
    prepare: async page => {
      await expect(page.getByText(mobile ? 'Limite de stock baixo 100 g' : 'Low-stock threshold 100 g')).toBeVisible();
      await expect(page.getByText(mobile ? 'Stock baixo' : 'Low stock', { exact: true })).toBeVisible();
      if (mobile) {
        await page.getByRole('button', { name: 'Detalhes de Prusament PLA — Galaxy Silver' }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('button', { name: 'Retomar controlo' })).toBeVisible();
        await expect(dialog.getByRole('link', { name: 'Voltar a encomendar' })).toHaveAttribute('href', 'https://catalog.example.test/galaxy-silver');
        await expect(dialog.getByText('Operador local', { exact: true })).toBeVisible();
      } else {
        await expect(page.getByText('Stock not tracked', { exact: true }).first()).toBeVisible();
        await expect(page.getByText('Unverified', { exact: true })).toBeVisible();
      }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(mobile ? 390 : 1440);
    },
  })),
  ...[false, true].map(mobile => ({
    slug: mobile ? 'inventory-purchase-history-mobile-pt' : 'inventory-purchase-history', route: 'inventory',
    ...(mobile ? { locale: 'pt-PT', viewport: { width: 390, height: 844 } } : {}),
    setup: async page => {
      await page.route('**/api/filaments', route => route.fulfill({
        json: filaments.map(filament => filament.id === 'f1'
          ? { ...filament, purchases: [{ ...filament.purchases[0], amount: 0.1255, price: 24.995 }] }
          : filament),
      }));
    },
    prepare: async page => {
      await page.getByRole('button', { name: mobile ? 'Registar nova compra de Bambu Lab PLA — Matte Black' : 'Record new purchase for Bambu Lab PLA — Matte Black' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('combobox', { name: mobile ? 'Filamento' : 'Filament', exact: true })).toHaveValue('Bambu Lab PLA — Matte Black');
      await expect(dialog.getByText('Workshop Supply · PLA-MB-1')).toBeVisible();
      const details = dialog.getByRole('button', { name: mobile ? 'Preencher dados e quantidade em branco' : 'Fill blank details and quantity' });
      const previousPrice = dialog.getByRole('button', { name: mobile ? 'Usar o preço total anterior' : 'Use previous total price' });
      await details.click();
      await previousPrice.click();
      const price = dialog.getByLabel(mobile ? 'Preço (€)' : 'Price (€)');
      const amount = dialog.getByLabel(mobile ? 'Quantidade (kg)' : 'Amount (kg)');
      await expect(price).toHaveValue('24.995');
      await expect(price).toBeFocused();
      await expect(amount).toHaveValue('0.1255');
      for (const field of [price, amount]) {
        expect(await field.evaluate(input => input.validity.valid)).toBe(true);
      }
      await expect(dialog.getByLabel(mobile ? 'Data da compra' : 'Purchase Date')).toHaveValue('');
      if (mobile) {
        const history = dialog.getByText(/Última compra em .*24,995.*0,1255 kg/);
        await history.scrollIntoViewIfNeeded();
        await expect(history).toBeInViewport();
        await expect(price).toBeInViewport();
        expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);
      }
    },
  })),
  {
    slug: 'inventory-count-operator', route: 'inventory',
    prepare: async page => {
      await page.evaluate(() => localStorage.setItem('maker-track-studio-count-operator', 'Workshop operator'));
      await page.getByRole('button', { name: 'Details for Bambu Lab PLA — Matte Black' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByLabel('Operator', { exact: true })).toHaveValue('Workshop operator');
      await expect(dialog.getByLabel('Reason', { exact: true })).toHaveValue('');
      await expect(dialog.getByRole('button', { name: 'Clear remembered operator' })).toBeVisible();
    },
  },
  {
    slug: 'inventory-finished-goods', route: 'inventory', fullPage: true,
    prepare: async page => {
      await page.getByRole('button', { name: 'Finished goods', exact: true }).click();
      await expect(page.getByRole('row', { name: /Cable bracket 10 3 7/ })).toBeVisible();
    },
  },
  ...['empty', 'pending', 'error'].map((state) => ({
    slug: `purchases-first-run-${state}`, route: 'purchases',
    setup: async (page) => {
      await page.route('**/api/filament-purchases*', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 25 } }));
      await page.route('**/api/filaments', (route) => {
        if (state === 'pending') return;
        return route.fulfill({ status: state === 'error' ? 500 : 200, json: state === 'error' ? { error: 'Fixture lookup unavailable' } : [] });
      });
    },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Record first purchase' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      if (state === 'pending') await expect(page.getByRole('dialog').getByRole('status')).toBeVisible();
      if (state === 'error') await expect(page.getByRole('button', { name: /try again/i })).toBeVisible();
    },
  })),
  {
    slug: 'print-jobs-search-empty', route: 'print-jobs',
    setup: async (page) => {
      await page.route('**/api/print-jobs?*', async (route) => {
        if (new URL(route.request().url()).searchParams.get('search')) {
          await route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 25 } });
        } else await route.fallback();
      });
    },
    prepare: async (page) => {
      await ready.printJobs(page);
      await page.getByRole('searchbox').fill('No matching fixture');
      await expect(page.getByText('No results match your search')).toBeVisible();
      await expect(page.getByRole('button', { name: /clear search/i })).toBeVisible();
    },
  },
  { slug: 'dashboard', route: 'dashboard', fullPage: true, prepare: async page => {
    await ready.dashboard(page);
    const breakdown = page.getByRole('region', { name: 'Cost Breakdown' });
    await expect(breakdown.getByText('€428.65')).toBeVisible();
    await expect(breakdown.getByText('32.5%')).toBeVisible();
    await expect(page.getByText('Captured for a run')).toBeVisible();
    await expect(page.getByText('Saved job assignment')).toBeVisible();
    await expectAlignedDashboardTracks(page);
  } },
  { slug: 'dashboard-narrow', route: 'dashboard', viewport: { width: 390, height: 844 }, fullPage: true, prepare: ready.dashboard },
  {
    slug: 'dashboard-costs-narrow-pt', route: 'dashboard', locale: 'pt-PT',
    viewport: { width: 390, height: 844 }, fullPage: true,
    setup: async page => {
      await page.route('**/api/features', route => route.fulfill({ json: { sales_orders: false } }));
    },
    prepare: async page => {
      await expect(page.getByText('428,65 €', { exact: true })).toBeVisible();
      await expect(page.getByText('32,5%', { exact: true })).toBeVisible();
      await expect(page.getByText('Registada numa execução')).toBeVisible();
      await expectAlignedDashboardTracks(page);
      await expect(page.locator('nav a[href="#/business"]')).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    },
  },
  {
    slug: 'dashboard-first-run', route: 'dashboard', fullPage: true,
    setup: async (page) => {
      await page.route('http://127.0.0.1:4173/api/printers?*', (route) => route.fulfill({ status: 200, json: [] }));
      await page.route('**/api/v2/inventory/materials', route => route.fulfill({ json: [] }));
      await page.route('http://127.0.0.1:4173/api/features', (route) => route.fulfill({ status: 200, json: { sales_orders: false } }));
      await page.route('http://127.0.0.1:4173/api/print-jobs/dashboard-summary', route => route.fulfill({ json: emptySetupSummary }));
    },
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Already have spreadsheet records?' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Set up your first print' })).toBeVisible();
      await expect(page.getByText('0 of 5 setup steps complete')).toBeVisible();
      await expect(page.getByText('Remaining', { exact: true })).toHaveCount(5);
    },
  },
  {
    slug: 'dashboard-setup-partial-pt', route: 'dashboard', locale: 'pt-PT',
    viewport: { width: 390, height: 844 }, fullPage: true,
    setup: async page => {
      await page.route('**/api/features', route => route.fulfill({ json: { sales_orders: false } }));
      await page.route('**/api/print-jobs/dashboard-summary', route => route.fulfill({ json: { ...emptySetupSummary, total_models: 1, total_filaments: 1, total_purchases: 1 } }));
      await page.route('**/api/v2/inventory/materials', route => route.fulfill({ json: [] }));
    },
    prepare: async page => {
      await expect(page.getByRole('heading', { name: 'Prepare a primeira impressão' })).toBeVisible();
      await expect(page.getByText('3 de 5 passos concluídos')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    },
  },
  { slug: 'models', route: 'models', prepare: ready.models },
  {
    slug: 'models-bulk-selection', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.getByRole('checkbox', { name: 'Select Modular Enclosure' }).check();
      await page.getByRole('checkbox', { name: 'Select Workshop Bracket' }).check();
      await expect(page.getByText('2 records selected')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Delete selected' })).toBeVisible();
    },
  },
  {
    slug: 'models-add', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.getByRole('button', { name: 'Add New Model' }).click();
      await expect(page.getByRole('heading', { name: 'Add New Model' })).toBeVisible();
      await expect(page.getByText(/The material split is unknown/)).toBeVisible();
    },
  },
  {
    slug: 'models-material-details', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.getByRole('button', { name: 'Modular Enclosure' }).click();
      await expect(page.getByText('Known waste (total incomplete)')).toBeVisible();
      await expect(page.getByText(/Bambu Lab · PLA · Matte Black/)).toBeVisible();
    },
  },
  {
    slug: 'models-material-review', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.getByRole('button', { name: 'Add New Model' }).click();
      await page.getByLabel('Inspect slicer files (optional)').setInputFiles({
        name: 'synthetic-plate.gcode', mimeType: 'text/plain', buffer: Buffer.from('; filament used [g] = 20.5, 0, 6.25'),
      });
      await expect(page.getByText('Slicer review')).toBeVisible();
      await expect(page.getByText(/Tool 3.*6.25 g/)).toBeVisible();
    },
  },
  {
    slug: 'models-material-suggestions', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.getByRole('button', { name: 'Add New Model' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add New Model' });
      await dialog.getByRole('button', { name: 'Add material requirement' }).click();
      await dialog.getByRole('combobox', { name: 'Material type' }).fill('pla');
      await dialog.getByRole('option', { name: 'PLA', exact: true }).click();
      await dialog.getByRole('combobox', { name: 'Color (optional)' }).click();
      await expect(dialog.getByRole('option', { name: 'Matte Black' })).toBeVisible();
      await expect(dialog.getByRole('option', { name: 'Ocean Blue' })).toHaveCount(0);
    },
  },
  {
    slug: 'models-filters', route: 'models', prepare: async (page) => {
      await ready.models(page);
      await page.locator('summary').filter({ hasText: 'Filters' }).click();
      await expect(page.getByLabel('Minimum print time')).toBeVisible();
    },
  },
  { slug: 'filaments', route: 'filaments', prepare: ready.filaments },
  {
    slug: 'filaments-low-stock', route: 'filaments', prepare: async (page) => {
      await ready.filaments(page);
      await page.locator('summary').filter({ hasText: 'Filters' }).click();
      await page.getByRole('checkbox', { name: 'Low stock' }).check();
      await expect(page.getByText('Ocean Blue')).toBeVisible();
      await expect(page.getByText('Galaxy Silver')).toHaveCount(0);
      await expect(page.getByText('Matte Black')).toHaveCount(0);
    },
  },
  {
    slug: 'filaments-add', route: 'filaments', prepare: async (page) => {
      await ready.filaments(page);
      await page.getByRole('button', { name: 'Add New Filament' }).click();
      await expect(page.getByRole('heading', { name: 'Add New Filament' })).toBeVisible();
      await page.getByLabel('Product URL (optional)').fill('https://catalog.example.test/sample');
      const scores = page.getByRole('dialog').getByRole('spinbutton');
      await expectEqualColumns(scores.nth(0), scores.nth(1));
    },
  },
  {
    slug: 'filament-types', route: 'filaments', prepare: async (page) => {
      await ready.filaments(page);
      await page.getByRole('button', { name: 'Manage types' }).first().click();
      await expect(page.getByRole('heading', { name: 'Manage filament types' })).toBeVisible();
    },
  },
  { slug: 'print-jobs-slicer-review', route: 'print-jobs', prepare: async (page) => {
    await ready.printJobs(page);
    await page.getByRole('button', { name: 'Plan production' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Date', { exact: true }).fill('2026-09-18');
    await dialog.getByLabel('Import slicer estimates').setInputFiles(['visual/fixtures/plate-a.gcode', 'visual/fixtures/plate-b.gcode']);
    await expect(dialog.getByText('plate-a.gcode', { exact: true })).toBeVisible();
    await expect(dialog.getByText('plate-b.gcode', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('planned', { exact: true })).toHaveCount(2);
    await expect(dialog.getByLabel('accepted', { exact: true })).toHaveCount(0);
    const firstPlate = dialog.getByRole('group', { name: 'Run 1', exact: true });
    const model = firstPlate.getByRole('combobox', { name: 'Model', exact: true });
    await model.fill('Modular Enclosure');
    await dialog.getByRole('option', { name: 'Modular Enclosure' }).click();
    await firstPlate.getByLabel('planned', { exact: true }).fill('2');
    await expect(firstPlate.getByText('Imported tool 3 — map to a filament')).toBeVisible();
    await expect(firstPlate.getByRole('status')).toContainText('Material rows were kept.');
    await expect(firstPlate.getByText('Slicer time applies to this plate. Quantity changes do not resize it.')).toBeVisible();
    const additional = firstPlate.locator('details').filter({ hasText: 'Additional materials' });
    await expect(additional.getByRole('button', { name: 'Add material' })).toBeHidden();
  } },
  { slug: 'print-jobs-plan', route: 'print-jobs', prepare: async (page) => {
    await ready.printJobs(page);
    await page.getByRole('button', { name: 'Plan production' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Date', { exact: true }).fill('2026-09-18');
    const model = dialog.getByRole('combobox', { name: 'Model', exact: true });
    await model.fill('Modular Enclosure');
    await dialog.getByRole('option', { name: 'Modular Enclosure' }).click();
    await expect(dialog.getByText('Modular Enclosure × 1 · PETG / Ocean Blue')).toBeVisible();
    await expect(dialog.getByLabel('Estimated time (minutes)')).toHaveValue('245');
    const filament = dialog.getByRole('combobox', { name: 'Filament', exact: true }).nth(1);
    await expect(filament).toHaveValue('Bambu Lab PETG — Ocean Blue');
    await filament.fill('Ocean Blue');
    await filament.press('Enter');
    await expect(filament).toHaveValue('Bambu Lab PETG — Ocean Blue');
    await expect(filament).toBeFocused();
    await expect(filament).toBeInViewport();
    await expect(dialog.getByText('Estimates do not represent recorded consumption.', { exact: false })).toBeVisible();
  } },
  { slug: 'print-jobs', route: 'print-jobs', prepare: ready.printJobs },
  { slug: 'print-jobs-narrow', route: 'print-jobs', viewport: { width: 390, height: 844 }, fullPage: true, prepare: ready.printJobs },
  {
    slug: 'print-jobs-production-pt', route: 'print-jobs', locale: 'pt-PT',
    viewport: { width: 390, height: 844 }, fullPage: true,
    setup: page => page.route('**/api/print-jobs?*', route => route.fulfill({ json: {
      items: [{
        ...printJobs[0], workflow_version: 2, model_id: null,
        model: { state: 'production_runs', name: 'Production runs' },
        units_printed: 0, print_time_minutes: null, labor_hours: 0, estimated_cost: null,
        cost: { state: 'not_calculated' },
        filaments: [{ ...printJobs[0].filaments[0], measurement_state: 'estimated', weight_used: 12.5 }],
      }, printJobs[1]],
      total: 2, page: 1, page_size: 25,
    } })),
    prepare: async page => {
      const card = page.getByRole('article', { name: 'Impressão de Execuções de produção' });
      await expect(card.getByText('Unidades aceites: 0')).toBeVisible();
      await expect(card.getByText(/12,5 g \(estimativa\)/)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Cable Clip Set' })).toBeVisible();
    },
  },
  ...['en', 'pt-PT'].map(locale => ({
    slug: locale === 'en' ? 'print-jobs-slicer-error' : 'print-jobs-slicer-error-pt',
    route: 'print-jobs', locale,
    ...(locale === 'pt-PT' ? { viewport: { width: 390, height: 844 } } : {}),
    setup: page => page.route('**/api/v2/production/slicer/inspect', route => route.fulfill({
      status: 400, json: { error: 'Unsupported or invalid Bambu 3MF layout' },
    })),
    prepare: async page => {
      const portuguese = locale === 'pt-PT';
      const trigger = page.getByRole('button', { name: portuguese ? 'Planear produção' : 'Plan production' });
      await trigger.focus();
      await trigger.press('Enter');
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(portuguese ? 'Importar estimativas do slicer' : 'Import slicer estimates').setInputFiles({
        name: 'invalid.3mf', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid layout'),
      });
      const alert = dialog.getByRole('alert');
      await expect(alert).toContainText(portuguese ? 'Não foram adicionadas execuções.' : 'No runs were added.');
      await expect(alert).toContainText('Bambu .3mf');
      await expect(page.getByText(/Unsupported or invalid Bambu/)).toHaveCount(0);
      await expect(dialog.getByRole('spinbutton', { name: portuguese ? 'planeado' : 'planned', exact: true })).toHaveCount(1);
      await alert.scrollIntoViewIfNeeded();
      await expect(alert).toBeInViewport();
    },
  })),
  {
    slug: 'print-jobs-model-filter', route: 'print-jobs', prepare: async (page) => {
      await ready.printJobs(page);
      await page.locator('summary').filter({ hasText: 'Filters' }).click();
      const model = page.getByRole('combobox', { name: 'Model' });
      await model.fill('bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
      await model.press('Escape');
      await expect(model).toBeFocused();
      await expect(model).toHaveAttribute('aria-expanded', 'false');
      await expect(model).toHaveValue('');
      await model.fill('bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
    },
  },
  {
    slug: 'print-jobs-add', route: 'print-jobs', prepare: async (page) => {
      await ready.printJobs(page);
      await page.getByRole('button', { name: 'Add Print Job' }).click();
      const modal = page.getByRole('heading', { name: 'Add New Print Job' }).locator('../..');
      const model = modal.getByRole('combobox', { name: 'Model' });
      await model.fill('modular');
      await model.press('Enter');
      await expect(model).toHaveValue('Modular Enclosure');
      await expect(model).toBeFocused();
      await modal.locator('input[name="print_date"]').fill('2026-09-18');
      await modal.locator('input[name="labor_hours"]').fill('0.25');
      await expect(modal.getByLabel('Filament 1')).toHaveValue('Bambu Lab PLA — Matte Black');
      await expect(modal.getByLabel('Filament 2')).toHaveValue('Bambu Lab PETG — Ocean Blue');
      await expect(modal.getByText(/Total material: .* g/)).toBeVisible();
      const denied = page.waitForEvent('dialog').then(prompt => prompt.dismiss());
      await page.keyboard.press('Escape');
      await denied;
      await expect(modal.locator('input[name="labor_hours"]')).toHaveValue('0.25');
      await expect(modal).toBeVisible();
    },
  },
  {
    slug: 'print-jobs-add-narrow', route: 'print-jobs', viewport: { width: 390, height: 844 }, prepare: async (page) => {
      await ready.printJobs(page);
      await page.getByRole('button', { name: 'Add Print Job' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add New Print Job' });
      await dialog.getByRole('combobox', { name: 'Model' }).fill('modular');
      await dialog.getByRole('option', { name: 'Modular Enclosure' }).click();
      await expect(dialog.getByLabel('Filament 2')).toHaveValue('Bambu Lab PETG — Ocean Blue');
      await dialog.getByLabel('Filament 1').scrollIntoViewIfNeeded();
      await expect(dialog.getByText(/Total material: .* g/)).toBeVisible();
    },
  },
  {
    slug: 'workflow-draft-recovery', route: 'print-jobs', viewport: { width: 390, height: 844 },
    prepare: async (page) => {
      const writes = [];
      page.on('request', request => {
        if (new URL(request.url()).pathname.endsWith('/v2/production/jobs') && request.method() !== 'GET') writes.push(request);
      });
      const open = page.getByRole('button', { name: 'Plan production' });
      await open.click();
      const dialog = page.getByRole('dialog', { name: 'Plan production' });
      const date = dialog.locator('input[name="print_date"]');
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
      await page.reload();
      await open.click();
      await expect(date).not.toHaveValue('2026-09-22');
      await expect(dialog.getByRole('button', { name: 'Restore draft' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Restore draft' }).click();
      await expect(date).toHaveValue('2026-09-22');
      page.once('dialog', prompt => prompt.accept());
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await open.click();
      await expect(dialog.getByRole('button', { name: 'Restore draft' })).toBeVisible();
      expect(writes).toHaveLength(0);
    },
  },
  { slug: 'printers', route: 'printers', prepare: async page => {
    await ready.printers(page);
    const enclosure = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'P1S – Enclosure' }) });
    await expect(enclosure.getByText('€699.00')).toBeVisible();
    await expect(enclosure.getByText('Simple', { exact: true })).toBeVisible();
  } },
  {
    slug: 'printers-add', route: 'printers', prepare: async (page) => {
      await ready.printers(page);
      await page.getByRole('button', { name: 'Add Printer' }).click();
      await expect(page.getByRole('heading', { name: 'Add Printer' })).toBeVisible();
    },
  },
  {
    slug: 'printers-add-preset', route: 'printers', prepare: async (page) => {
      await ready.printers(page);
      await page.getByRole('button', { name: 'Add Printer' }).click();
      await page.getByLabel('Choose a printer preset').fill('Bambu Lab A1');
      await page.getByLabel('Choose a printer preset').press('Enter');
      await page.getByRole('button', { name: 'Apply preset values' }).click();
      await expect(page.getByRole('combobox', { name: 'Machine cost calculation' })).toHaveValue('1');
      await expect(page.getByLabel('Review and edit preset values')).toBeVisible();
    },
  },
  {
    slug: 'printers-costs', route: 'printers', fullPage: true, prepare: async (page) => {
      await ready.printers(page);
      await page.getByRole('button', { name: 'Edit costs' }).first().click();
      await expect(page.getByRole('heading', { name: 'Costs for A1 – Workshop' })).toBeVisible();
    },
  },
  {
    slug: 'print-job-costs', route: 'print-jobs', prepare: async (page) => {
      await ready.printJobs(page);
      await page.getByRole('button', { name: 'Cost breakdown' }).first().click();
      await expect(page.getByText('€18.40').first()).toBeVisible();
    },
  },
  {
    slug: 'print-job-actual-costs', route: 'print-jobs', fullPage: true,
    setup: async (page) => {
      const actual = { state: 'calculated', basis: 'actual', total_cents: 1842 };
      await page.route('**/api/print-jobs?*', route => route.fulfill({ json: {
        items: [{ ...printJobs[0], workflow_version: 2, actual_printer_id: 'p2', actual_printer_name: 'P1S – Enclosure', cost: actual }, printJobs[1]],
        total: 2, page: 1, page_size: 25,
      } }));
      await page.route('**/api/print-jobs/j1/cost', route => route.fulfill({ json: {
        ...actual, components_cents: { material_cents: 245, energy_cents: 27, wear_cents: 70, labor_cents: 1500, total_cents: 1842 },
      } }));
    },
    prepare: async (page) => {
      const card = page.getByRole('article', { name: /Modular Enclosure print job/i });
      await expect(card.getByText('Accepted units: 4')).toBeVisible();
      await expect(card.getByText(/Actual printer: P1S/)).toBeVisible();
      await card.getByRole('button', { name: 'Cost breakdown' }).click();
      await expect(card.getByRole('heading', { name: 'Actual production cost' })).toBeVisible();
    },
  },
  {
    slug: 'production-run-cost-provenance', route: 'print-jobs',
    setup: async page => {
      const actual = { state: 'calculated', basis: 'actual', calculator_version: 1, total_cents: 1842 };
      await page.route('**/api/print-jobs?*', route => route.fulfill({ json: {
        items: [{ ...printJobs[0], workflow_version: 2, actual_printer_id: 'p1', actual_printer_name: 'A1 – Workshop', cost: actual }, printJobs[1]],
        total: 2, page: 1, page_size: 25,
      } }));
      await page.route('**/api/v2/production/jobs/j1', route => route.fulfill({ json: {
        id: 'j1', revision: 3, printer_id: 'p1', print_date: printJobs[0].print_date,
        runs: [{
          id: 'r1', status: 'completed', revision: 3, provenance: 'verified', estimated_time_minutes: 240,
          print_time_minutes: 245, labor_hours: 1.5,
          items: [{ id: 'ri1', model_id: 'm1', model_name: 'Modular Enclosure', planned: 5, attempted: 5, accepted: 4, rejected: 1 }],
          materials: [{ id: 'pjf1', filament_id: 'f1', weight_used: 86.4, waste_weight_g: 10, measurement_state: 'verified' }],
          cost_snapshot: { version: 1, printer_id: 'p1', printer: {
            version: 1, printer_name: 'A1 – Workshop', captured_at: '2026-09-17T10:00:00Z',
            config: { ...printers[0].cost_config, machine_cost_mode: 0, electricity_cost_kwh: 0.066, printer_wear_cost_hour: 0.1714, labor_cost_hour: 10, filament_waste_factor: 1 },
          }, valued_at: '2026-09-17T14:05:00Z', equal_attempted: true, labor_recorded: true, materials_complete: true,
          material_rates: [{ material_id: 'pjf1', filament_id: 'f1', eur_per_kg: 28.36 }] },
          actual_cost: { components: { material_cents: 245, energy_cents: 27, wear_cents: 70, labor_cents: 1500,
            post_process_cents: 0, other_cents: 0, total_cents: 1842 }, items: { ri1: { cents: 1842, accepted: 4 } }, zero_output_expense_cents: 0 },
        }],
      } }));
    },
    prepare: async page => {
      await page.getByRole('article', { name: /Modular Enclosure print job/i }).getByRole('button', { name: 'Edit' }).click();
      const dialog = page.getByRole('dialog');
      const detail = dialog.getByText('Inspect cost basis', { exact: true });
      await detail.click();
      await expect(dialog.getByText('Captured material consumption')).toBeVisible();
      await expect(dialog.getByText('86.4 g', { exact: true })).toBeVisible();
      await expect(dialog.getByText('Allocation uses equal cost per attempted piece.')).toBeVisible();
      await detail.evaluate(element => element.scrollIntoView({ block: 'start' }));
    },
  },
  {
    slug: 'print-jobs-production-only', route: 'print-jobs',
    setup: async (page) => {
      await page.route('http://127.0.0.1:4173/api/features', (route) => route.fulfill({ status: 200, json: { sales_orders: false } }));
    },
    prepare: async (page) => {
      await expect(page.getByRole('article', { name: /Modular Enclosure print job/i })).toBeVisible();
      await expect(page.getByText('Units allocated')).toHaveCount(0);
    },
  },
  { slug: 'purchases', route: 'purchases', prepare: async (page) => {
    await ready.purchases(page);
    await expect(page.getByText('Workshop Supply · PLA-MB-1')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Reorder' })).toHaveAttribute('href', 'https://shop.example.test/pla-mb-1');
  } },
  { slug: 'reports', route: 'reports', fullPage: true, prepare: async (page) => {
    await expect(page.getByRole('heading', { name: 'Reports & Data Export' })).toBeVisible();
    await page.getByRole('radio', { name: 'Period report' }).check();
    await expect(page.getByRole('checkbox', { name: 'Materials' })).toBeChecked();
  } },
  { slug: 'reports-pdf', route: 'reports', fullPage: true, prepare: async (page) => {
    await page.getByRole('radio', { name: 'Period report' }).check();
    await page.getByRole('radio', { name: 'PDF report' }).check();
    await expect(page.getByRole('button', { name: 'Generate PDF' })).toBeVisible();
  } },
  {
    slug: 'business-overview', route: 'business', fullPage: true,
    prepare: async (page) => {
      await expect(page.getByRole('link', { name: 'Quick Sale', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Business Operations' })).toBeVisible();
      await expect(page.getByText('Frozen cost available for 2 of 3 orders')).toBeVisible();
      await expect(page.getByText('66.7%', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Review production' }).and(page.locator('a[href="#/business/orders/so1?section=production"]'))).toBeVisible();
    },
  },
  {
    slug: 'business-quick-sale', route: 'business/orders/quick-sale', fullPage: true,
    prepare: async (page) => {
      await page.getByLabel('Sale reference').fill('Workshop counter sale');
      await page.getByLabel('Model', { exact: true }).fill('Workshop Bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
      await page.getByLabel('Model', { exact: true }).press('Enter');
      await page.getByLabel('Quantity', { exact: true }).fill('2');
      await page.getByLabel('Unit price (EUR)').fill('12.99');
      await page.getByLabel('Fulfilment', { exact: true }).selectOption('stock');
      await page.getByLabel('Finished stock lot').fill('55555555');
      await page.getByLabel('Finished stock lot').press('Enter');
      const confirm = page.getByRole('button', { name: 'Confirm and dispatch' });
      await expect(confirm).toBeEnabled();
      await page.getByLabel('Quantity', { exact: true }).fill('3');
      const lot = page.getByRole('combobox', { name: 'Finished stock lot' });
      await expect(lot).toHaveValue(/55555555/);
      await expect(confirm).toBeEnabled();
      await page.getByLabel('Quantity', { exact: true }).fill('9');
      await expect(confirm).toBeDisabled();
      const model = page.getByRole('combobox', { name: 'Model', exact: true });
      await model.fill('Modular Enclosure');
      await expect(page.getByRole('option', { name: 'Modular Enclosure' })).toBeVisible();
      await model.press('Enter');
      await expect(confirm).toBeDisabled();
      await model.fill('bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
      await model.press('Enter');
      await page.getByLabel('Quantity', { exact: true }).fill('2');
      await expect(confirm).toBeDisabled();
      await lot.fill('55555555');
      await lot.press('Enter');
      await expect(page.getByText('Sale total €25.98', { exact: true })).toBeVisible();
      await page.route('**/api/v2/business/quick-sales/estimate', async route => {
        expect(route.request().postDataJSON()).toMatchObject({
          quantity: 2, cost: { source: 'manual', manual_unit_cents: 500, target: { mode: 'margin', value: 4000 } },
        });
        await route.fulfill({ json: { token: 'synthetic-estimate', source: 'manual', unit_cost_cents: 500,
          total_cost_cents: 1000, suggested_unit_price_cents: 833 } });
      });
      await page.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }).check();
      await page.getByLabel('Cost per unit (EUR)').fill('5.00');
      await page.getByLabel('Target (%)').fill('40');
      await page.getByRole('button', { name: 'Calculate estimate' }).click();
      await page.getByRole('button', { name: 'Apply suggested price' }).click();
      await expect(page.getByText('Sale total €16.66', { exact: true })).toBeVisible();
      await expect(page.getByText(/Estimated profit at final price €6.66/)).toBeVisible();
      await expect(confirm).toBeEnabled();
      await page.getByLabel('Quantity', { exact: true }).fill('3');
      await expect(page.getByLabel('Cost per unit (EUR)')).toHaveValue('5.00');
      await expect(page.getByLabel('Target (%)')).toHaveValue('40');
      await expect(page.getByText(/applied price came from an earlier estimate/)).toBeVisible();
      await expect(confirm).toBeDisabled();
    },
  },
  {
    slug: 'business-budget-model-defaults', route: 'business/budgets/new', fullPage: true,
    prepare: async page => {
      await page.getByLabel('Title', { exact: true }).fill('Workshop enclosure estimate');
      await page.getByRole('combobox', { name: 'Model', exact: true }).fill('enclosure');
      await page.getByRole('option', { name: 'Modular Enclosure' }).click();
      await page.getByLabel('Quantity').fill('3');
      await expect(page.getByLabel('Print minutes per unit')).toHaveValue('245');
      await expect(page.getByLabel('Grams per unit').first()).toHaveValue('74.6');
      await expect(page.getByLabel('Grams per unit').last()).toHaveValue('16');
      await page.getByLabel('Printer cost basis').selectOption('machine');
      await page.getByRole('button', { name: 'Use default printer · A1 – Workshop' }).click();
      await expect(page.getByRole('combobox', { name: 'Printer profile' })).toHaveValue('A1 – Workshop');
      await page.getByLabel('Post-processing per unit (EUR)').fill('2.50');
    },
  },
  {
    slug: 'business-quick-sale-model-pricing', route: 'business/orders/quick-sale', fullPage: true,
    prepare: async (page) => {
      await page.route('**/api/models/m1', route => route.fulfill({ json: models[0] }));
      await page.route('**/api/filaments', route => route.fulfill({
        json: [filaments[0], { ...filaments[1], color: 'Midnight Blue' }],
      }));
      let estimates = 0;
      await page.route('**/api/v2/business/quick-sales/estimate', async route => {
        expect(route.request().postDataJSON()).toMatchObject({
          model_id: 'm1', quantity: 3, cost: {
            source: 'model', printer_basis: 'global', minutes_per_unit: 245, filament_mapping: { req1: 'f1', req2: 'f2' }, allow_color_substitution: true,
            target: { mode: 'markup', value: 4000 },
          },
        });
        if (estimates++ === 0) {
          await route.fulfill({ status: 409, json: { error: { code: 'cost_settings_unavailable' } } });
          return;
        }
        await route.fulfill({ json: { token: 'sample-model-estimate', source: 'model', unit_cost_cents: 294,
          total_cost_cents: 883, suggested_unit_price_cents: 412,
          production: { sources: { calculator_version: 2 } } } });
      });
      await page.getByLabel('Sale reference').fill('Workshop enclosure');
      await page.getByRole('combobox', { name: 'Model', exact: true }).fill('enclosure');
      await page.getByRole('option', { name: 'Modular Enclosure' }).click();
      await page.getByLabel('Quantity').fill('3');
      await page.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }).check();
      await expect(page.getByText(/saved print time of 245 min per unit/)).toBeVisible();
      await page.getByLabel('Printer cost basis').selectOption('global');
      await expect(page.getByLabel('Print minutes per unit')).toBeHidden();
      const calculate = page.getByRole('button', { name: 'Calculate estimate' });
      await expect(calculate).toBeDisabled();
      await page.getByRole('combobox', { name: 'Filament for PETG — Ocean Blue' }).fill('Midnight');
      await page.getByRole('option', { name: /Midnight Blue.*€29.50/ }).click();
      await expect(page.getByText('Uses the price of the selected color for this estimate.')).toBeVisible();
      await page.getByRole('combobox', { name: 'Pricing method', exact: true }).selectOption('markup');
      await page.getByLabel('Target (%)').fill('40');
      const helpTrigger = page.getByRole('button', { name: 'Help for Pricing method' });
      await helpTrigger.focus();
      await helpTrigger.press('Enter');
      const help = page.getByRole('dialog', { name: 'Margin and markup' });
      await expect(help).toContainText('20% margin or a 25% markup');
      await expect(help.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(help).toBeHidden();
      await expect(helpTrigger).toBeFocused();
      await expect(page.getByLabel('Target (%)')).toHaveValue('40');
      await expect(page.getByRole('combobox', { name: 'Pricing method', exact: true })).toHaveValue('markup');
      expect(estimates).toBe(0);
      await calculate.click();
      await expect(page.getByRole('alert')).toContainText('Set the applicable rates in workspace settings');
      await calculate.click();
      await page.getByRole('button', { name: 'Apply suggested price' }).click();
      await expect(page.getByText('Sale total €12.36', { exact: true })).toBeVisible();
      await expect(page.getByText('Estimated cost €2.94 per unit (rounded) · €8.83 total')).toBeVisible();
      await page.getByLabel('Quantity').fill('4');
      await expect(page.getByLabel('Target (%)')).toHaveValue('40');
      await expect(page.getByRole('combobox', { name: 'Filament for PETG — Ocean Blue' })).toHaveValue(/Midnight Blue/);
      await expect(page.getByRole('button', { name: 'Confirm sale' })).toBeDisabled();
      await page.getByLabel('Quantity').fill('3');
      await calculate.click();
      await expect(page.getByText('Estimated cost €2.94 per unit (rounded) · €8.83 total')).toBeVisible();
      await expect(page.getByText('Error: Error 409')).toHaveCount(0);
    },
  },
  {
    slug: 'business-quick-sale-weighted-printers', route: 'business/orders/quick-sale', fullPage: true,
    prepare: async (page) => {
      await page.route('**/api/models/m1', route => route.fulfill({ json: models[0] }));
      await page.route('**/api/v2/business/quick-sales/estimate', async route => {
        const { cost, quantity } = route.request().postDataJSON();
        expect(quantity).toBe(100);
        expect(cost).toMatchObject({ source: 'model', printer_basis: 'planned_mix', printer_mix: [
          { printer_id: 'p1', compatible: true, mix_units: 60, minutes_per_attempt: 245, attempted: 1, accepted: 1 },
          { printer_id: 'p2', compatible: true, mix_units: 40, minutes_per_attempt: 245, attempted: 1, accepted: 1 },
        ] });
        await route.fulfill({ json: { token: 'weighted-sample', source: 'model', unit_cost_cents: 142,
          total_cost_cents: 14200, production: {
            quantity, assumptions: { printer_basis: 'planned_mix', printer_mix: cost.printer_mix },
            estimate: { unit_cents: 142, total_cents: 14200, line_components: {
              material_cents: 4000, energy_cents: 200, wear_cents: 10000, labor_cents: 0,
              post_process_cents: 0, other_cents: 0, total_cents: 14200,
            } }, sources: { calculator_version: 3, printers: [
              { printer_id: 'p1', printer_name: 'A1 – Workshop', config: { machine_cost_mode: 0 } },
              { printer_id: 'p2', printer_name: 'P1S – Enclosure', config: { machine_cost_mode: 0 } },
            ] },
          } } });
      });
      await page.getByLabel('Sale reference').fill('Enclosure production quote');
      await page.getByRole('combobox', { name: 'Model', exact: true }).fill('enclosure');
      await page.getByRole('option', { name: 'Modular Enclosure' }).click();
      await page.getByLabel('Quantity').fill('100');
      await page.getByRole('checkbox', { name: 'Estimate cost and price (optional)' }).check();
      await page.getByLabel('Printer cost basis').selectOption('planned_mix');
      await page.getByRole('combobox', { name: 'Pricing method', exact: true }).selectOption('');
      const mix = page.getByRole('group', { name: 'Weighted printer reference', exact: true });
      for (const [index, name, units] of [[0, 'A1 – Workshop', '60'], [1, 'P1S – Enclosure', '40']]) {
        await mix.getByRole('button', { name: 'Add printer to mix' }).click();
        await mix.getByRole('combobox', { name: 'Printer profile', exact: true }).nth(index).click();
        await page.getByRole('option', { name }).click();
        await mix.getByLabel('Expected accepted output in the mix').nth(index).fill(units);
        await mix.getByRole('checkbox', { name: /verified that this printer/ }).nth(index).check();
      }
      await page.getByRole('button', { name: 'Calculate estimate' }).click();
      await expect(page.getByText('Estimated cost €1.42 per unit (rounded) · €142.00 total')).toBeVisible();
      const details = page.getByText('Inspect cost basis', { exact: true });
      await details.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByText('Line cost components')).toBeVisible();
      await expect(page.getByLabel('Sale reference')).toHaveValue('Enclosure production quote');
    },
  },
  {
    slug: 'business-quick-sale-search-pt', route: 'business/orders/quick-sale', locale: 'pt-PT',
    viewport: { width: 390, height: 844 }, fullPage: true,
    prepare: async page => {
      const model = page.getByRole('combobox', { name: 'Modelo', exact: true });
      await model.fill('bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
      await model.press('Escape');
      await expect(model).toBeFocused();
      await expect(model).toHaveAttribute('aria-expanded', 'false');
      await expect(model).toHaveValue('');
      await model.fill('bracket');
      await expect(page.getByRole('option', { name: 'Workshop Bracket' })).toBeVisible();
    },
  },
  {
    slug: 'business-proposals-mobile', route: 'business/proposals', viewport: { width: 390, height: 844 }, fullPage: true,
    prepare: async (page) => await expect(page.getByRole('link', { name: 'Prototype batch' })).toBeVisible(),
  },
  {
    slug: 'business-proposal-draft-pt', route: 'business/proposals/new?budget=sample-budget',
    locale: 'pt-PT', fullPage: true, viewport: { width: 390, height: 844 },
    setup: page => page.route('**/api/v2/business/budgets/sample-budget', route => route.fulfill({ json: {
      id: 'sample-budget', revision: 1, title: 'Série de teste', customer_id: '88888888-8888-4888-8888-888888888888',
      items: [{ id: 'sample-line', name: 'Suporte', estimate: { unit_cents: 1200 } }],
    } })),
    prepare: async page => {
      await expect(page.getByLabel('Montante (EUR)', { exact: true })).toHaveValue('12,00');
      await page.getByLabel('Válida até').fill('2026-12-15');
      const discount = page.getByRole('group', { name: 'Desconto da encomenda' });
      await discount.getByLabel('Desconto', { exact: true }).selectOption('percent');
      await discount.getByLabel('Taxa (%)').fill('12,5');
      await expect(discount.getByLabel('Taxa (%)')).toHaveValue('12,5');
    },
  },
  {
    slug: 'business-order-summary', route: 'business/orders/formal', fullPage: true,
    prepare: async page => {
      await expect(page.getByText('2 planned · 1 of 2 accepted · 1 allocated')).toBeVisible();
      const progress = page.getByRole('progressbar', { name: /1.*2.*accepted/i });
      await expect(progress).toHaveAttribute('value', '1');
      await expect(progress).toHaveAttribute('max', '2');
      await expect(page.getByRole('link', { name: 'Review stock to reserve' })).toBeVisible();
      const productionLink = page.getByRole('link', { name: 'Review production and allocations' });
      await productionLink.focus();
      await productionLink.press('Enter');
      await expect(page.getByRole('region', { name: 'Production plan' })).toBeFocused();
      await page.goBack();
      await page.getByRole('link', { name: 'Review outstanding balance' }).click();
      await expect(page.getByRole('region', { name: 'Invoices and payments' })).toBeFocused();
      await page.goBack();
      await expect(page.getByRole('link', { name: 'Review outstanding balance' })).toBeVisible();
    },
  },
  {
    slug: 'business-order-fulfilment', route: 'business/orders/formal', fullPage: true,
    setup: async page => {
      await page.route('**/api/v2/business/orders/formal/production', route => route.fulfill({ json: {
        status: 'complete', revision: 2, editable: true,
        items: [{
          status: 'complete', sales_order_item_id: 'soi1', model_name: 'Modular Enclosure', can_link: true,
          units_required: 2, units_planned: 2, units_accepted: 2, units_allocated: 2, units_outstanding: 0, units_to_plan: 0,
          links: ['dfea6aa9', 'f031cd77'].map((lot, index) => ({
            sales_order_item_id: 'soi1', print_run_item_id: lot, units_planned: 1, units_allocated: 1,
            source: { print_job_id: `synthetic-job-${index + 1}`, print_run_id: ['cc9ab041', '2d8e0b12'][index], print_run_item_id: lot,
              print_date: `2026-09-${18 + index}T09:30:00Z`, status: 'completed', units_planned: 1, units_accepted: 1, units_available: 0 },
          })),
        }],
      } }));
      await page.route('**/api/v2/business/orders/formal/fulfilment', route => route.fulfill({ json: {
      status: 'unfulfilled', cancelled: false, can_cancel: true,
      lines: [
        { allocation_id: 'ax-1', run_item_id: 'dfea6aa9', name: 'Modular Enclosure', revision: 3, reservable: 0,
          reserved: 1, shipped: 0, returned: 0, production: { printer_name: 'A1 – Workshop', print_date: '2026-09-18T09:30:00Z' },
          events: [{ kind: 'reserve', operation_id: 'hold-1', units: 1, remaining: 1, reason: 'PO-104' }] },
        { allocation_id: 'ax-2', run_item_id: 'f031cd77', name: 'Modular Enclosure', revision: 4, reservable: 0,
          reserved: 1, shipped: 0, returned: 0, production: { printer_name: 'P1S – Enclosure', print_date: '2026-09-19T09:30:00Z' },
          events: [{ kind: 'reserve', operation_id: 'hold-2', units: 1, remaining: 1, reason: 'PO-104' }] },
      ],
      } }));
    },
    prepare: async page => {
      await page.getByRole('link', { name: 'Review stock to ship' }).click();
      const region = page.getByRole('region', { name: 'Order fulfilment' });
      await expect(region).toBeFocused();
      const picker = region.getByRole('combobox', { name: 'Action' });
      await picker.fill('Ship · Modular Enclosure · P1S');
      await expect(page.getByRole('option', { name: /Ship .*P1S .*Lot f031cd77 \(1 eligible\)/ })).toBeVisible();
      await picker.press('Enter');
      await expect(picker).toHaveValue(/Ship .*P1S .*Lot f031cd77/);
    },
  },
  {
    slug: 'business-order-finance', route: 'business/orders/formal?section=financials', fullPage: true,
    prepare: async (page) => {
      await expect(page.getByLabel('Payment status: Partially paid')).toBeVisible();
      await expect(page.getByText('Workshop deposit', { exact: false })).toBeVisible();
      await expect(page.getByText('Actual cost at dispatch', { exact: true })).toBeVisible();
      await expect(page.getByText('Returned stock cost', { exact: true })).toBeVisible();
      await page.getByLabel('Entry date', { exact: true }).fill('2026-09-19');
      const finance = page.getByRole('heading', { name: 'Invoices and payments', exact: true }).locator('..');
      await finance.getByText('Inspect cost basis', { exact: true }).click();
      await expect(finance.getByText(/Cost variance compares/)).toBeVisible();
      await expect(page.getByLabel('Entry date', { exact: true })).toHaveValue('2026-09-19');
    },
  },
  {
    slug: 'business-order-partial-refund', route: 'business/orders/refund-sample?section=financials', fullPage: true,
    setup: async page => {
      const base = salesOrders[0];
      await page.route('**/api/sales-orders/refund-sample', route => route.fulfill({ json: {
        ...base, id: 'refund-sample', reference: 'Synthetic finance sample', workflow_version: 2, legacy_write_supported: false,
        source: 'quick_sale', fulfilment_status: 'confirmed', payment_status: 'unpaid',
        packaging_cost_cents: 0, shipping_cost_cents: 0, platform_fee_cents: 0, other_cost_cents: 0,
        items: [{ ...base.items[0], quantity: 2, unit_price_cents: 1200, net_cents: 2400 }],
        profitability: { state: 'not_calculated', revenue_cents: 2400, additional_costs_cents: 0, margin: { state: 'not_calculated' } },
      } }));
      await page.route(/\/api\/v2\/business\/orders\/refund-sample(?:[/?]|$)/, async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/production')) return route.fulfill({ json: { status: 'not_started', revision: 0, editable: true, items: [] } });
        if (path.endsWith('/fulfilment')) return route.fulfill({ json: { status: 'unfulfilled', cancelled: false, can_cancel: true, lines: [] } });
        if (!path.endsWith('/finance')) return route.fulfill({ json: { id: 'refund-sample', revision: 1, confirmed_at: '2026-09-18T09:30:00Z' } });
        return route.fulfill({ json: {
          payable_cents: 2400, invoiced_cents: 2400, net_paid_cents: 1900, balance_cents: 500,
          invoice_status: 'recorded', payment_status: 'partially_refunded', overdue: false,
          entries: [
            { revision: 1, kind: 'invoice', amount_cents: 2400, reference: 'SYNTH-INV-24', date: '2026-09-18' },
            { revision: 2, kind: 'payment', amount_cents: 2400, reference: 'SYNTH-RECEIPT-24', date: '2026-09-18' },
            { revision: 3, kind: 'refund', amount_cents: 500, reference: 'SYNTH-REFUND-5', original_revision: 2, date: '2026-09-19' },
          ],
        } });
      });
    },
    prepare: async page => {
      await expect(page.getByLabel('Payment status: Partially refunded')).toBeVisible();
      await expect(page.getByText('Fully invoiced · Partially refunded')).toBeVisible();
      for (const [label, amount] of [['Revenue', '€24.00'], ['Invoiced', '€24.00'], ['Net received', '€19.00'], ['Outstanding balance', '€5.00']]) {
        await expect(page.getByText(label, { exact: true }).locator('..').getByRole('definition')).toHaveText(amount);
      }
    },
  },
  {
    slug: 'business-order-documents', route: 'business/orders/formal?section=documents', fullPage: true,
    prepare: async (page) => {
      await expect(page.getByRole('link', { name: 'View accepted proposal' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download Sample purchase order.pdf' })).toBeVisible();
      await page.getByLabel('Attachment file').setInputFiles({
        name: 'Workshop collection.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n%%EOF\n'),
      });
      await page.getByRole('button', { name: 'Add attachment' }).click();
      await expect(page.getByRole('button', { name: 'Download Workshop collection.pdf' })).toBeVisible();
      await expect(page.getByText('Attachment added.', { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Download Workshop collection.pdf' })).toBeVisible();
    },
  },
  {
    slug: 'business-order-history', route: 'business/orders/formal?section=history', fullPage: true,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Order activity' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Issued proposal, revision 2' })).toBeVisible();
    },
  },
  {
    slug: 'business-issued-proposal', route: 'business/proposals/quote?document=2', fullPage: true,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Prototype batch' })).toBeVisible();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download proposal PDF' }).click();
      expect((await download).suggestedFilename()).toBe('proposal-quote-r2.pdf');
      await expect(page.getByRole('button', { name: 'Confirm customer acceptance' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Decline proposal' })).toBeVisible();
    },
  },
  {
    slug: 'business-declined-proposal-pt', route: 'business/proposals/quote?document=2', locale: 'pt-PT',
    viewport: { width: 390, height: 844 }, fullPage: true,
    prepare: async page => {
      const open = page.getByRole('button', { name: 'Recusar proposta' });
      await open.click();
      const dialog = page.getByRole('dialog', { name: 'Recusar proposta' });
      const reason = dialog.getByLabel('Motivo da recusa');
      await expect(reason).toBeFocused();
      await reason.press('Escape');
      await expect(open).toBeFocused();
      await open.click();
      await dialog.getByRole('button', { name: 'Registar recusa' }).click();
      await expect(reason).toHaveAttribute('aria-invalid', 'true');
      await reason.fill('O cliente cancelou o projeto.');
      await dialog.getByRole('button', { name: 'Registar recusa' }).click();
      const declined = page.getByRole('heading', { name: 'Esta revisão da proposta foi recusada.' });
      await expect(declined).toBeFocused();
      await page.reload();
      await expect(declined).toBeVisible();
      await expect(page.getByText('O cliente cancelou o projeto.')).toBeVisible();
      await expect(page.locator('time[datetime="2026-11-21T11:30:00Z"]')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Confirmar aceitação do cliente' })).toHaveCount(0);
    },
  },
  { slug: 'sales', route: 'sales', fullPage: true, prepare: ready.sales },
  { slug: 'sales-compact', route: 'sales', viewport: { width: 900, height: 900 }, fullPage: true, prepare: ready.sales },
  {
    slug: 'sales-filters', route: 'sales', fullPage: true, prepare: async (page) => {
      await ready.sales(page);
      await page.locator('summary').filter({ hasText: 'Filters' }).click();
      await page.getByRole('combobox', { name: 'Fulfilment status', exact: true }).selectOption('preparing');
      await expect(page.locator('summary').filter({ hasText: 'Filters (1)' })).toBeVisible();
    },
  },
  {
    slug: 'sales-new', route: 'sales/new', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'New order' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Order details' })).toBeVisible();
      await page.getByLabel('Model').fill('Modular Enclosure');
      await page.getByLabel('Model').press('Enter');
      await page.getByRole('spinbutton', { name: 'Target profit (%)' }).fill('150');
      await expect(page.getByText('Suggested unit price: €11.50')).toBeVisible();
      await page.getByRole('button', { name: 'Help for Target profit (%)' }).hover();
      await expect(page.getByRole('tooltip')).toBeVisible();
    },
  },
  {
    slug: 'sales-new-compact', route: 'sales/new', viewport: { width: 900, height: 900 }, fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'New order' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Order details' })).toBeVisible();
    },
  },
  {
    slug: 'sales-new-narrow', route: 'sales/new', viewport: { width: 390, height: 844 }, fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'New order' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Order details' })).toBeVisible();
    },
  },
  {
    slug: 'sales-detail', route: 'sales/so1?section=production', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'WEB-1042' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Production allocations' })).toBeVisible();
    },
  },
  {
    slug: 'sales-order-confirmed-proposal', route: 'sales/formal', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Prototype batch' })).toBeVisible();
      await expect(page.getByText('PO-104')).toBeVisible();
      await expect(page.getByText(/78[.,]99/).first()).toBeVisible();
      await page.getByRole('link', { name: 'Production', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Production plan' })).toBeVisible();
      await expect(page.getByText('Order production: In progress')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Record event' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Refresh production' })).toBeEnabled();
      await expect(page.getByText('Outstanding', { exact: true })).toBeVisible();
      const progress = page.getByRole('progressbar', { name: /1 of 2 required units accepted/ });
      await expect(progress).toHaveAttribute('value', '1');
      await expect(progress).toHaveAttribute('max', '2');
      await expect(page.getByText(/Run cc9ab041/)).toBeVisible();
      await expect(page.getByText(/Run 2d8e0b12/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save production plan' })).toBeDisabled();
    },
  },
  ...[false, true].map(portuguese => ({
    slug: portuguese ? 'sales-order-production-conflict-pt' : 'sales-order-create-production',
    locale: portuguese ? 'pt-PT' : 'en', route: 'sales/formal?section=production', fullPage: true,
    setup: async page => {
      await page.route('**/api/v2/business/orders/formal/fulfilment', route => route.fulfill({ json: {
        status: 'unfulfilled', cancelled: false, can_cancel: true, lines: [],
      } }));
      await page.route('**/api/v2/business/orders/formal/production', route => route.fulfill({ json: {
        status: 'not_started', revision: 0, editable: true, items: [{
          status: 'not_started', sales_order_item_id: 'soi1', model_name: 'Modular Enclosure', can_link: true,
          units_required: 2, units_planned: 0, units_accepted: 0, units_allocated: 0, units_outstanding: 2, units_to_plan: 2, links: [],
        }],
      } }));
      await page.route('**/api/v2/business/orders/formal/production/lines/soi1/plan', route => route.fulfill({ json: {
        order_id: 'formal', line_id: 'soi1', model_id: 'm1', revision: 0, units_to_plan: 2,
        assumptions: { printer_id: 'p2', print_time_minutes: 40, materials: [{ filament_id: 'f1', weight_g: 14, waste_g: 0 }] },
      } }));
    },
    prepare: async page => {
      if (portuguese) {
        await page.route('**/production/lines/soi1/jobs', route => route.fulfill({
          status: 409, json: { error: 'The production plan has changed' },
        }));
        await page.getByRole('button', { name: 'Criar produção' }).click();
        const editor = page.getByRole('dialog', { name: 'Criar produção' });
        await editor.getByRole('button', { name: 'Guardar produção' }).click();
        await expect(editor.getByRole('alert')).toContainText('A encomenda ou uma referência de produção mudou.');
        await expect(editor.getByRole('button', { name: 'Rever quantidade por planear' })).toBeVisible();
        await expect(page.getByText('The production plan has changed')).toHaveCount(0);
        await expect(editor.locator('[name="runs.0.items.0.planned"]')).toHaveValue('2');
        return;
      }
      await page.getByRole('button', { name: 'Create production' }).click();
      const editor = page.getByRole('dialog', { name: 'Create production' });
      await expect(editor.getByText(/Modular Enclosure · 2 units to plan/)).toBeVisible();
      await expect(editor.getByRole('combobox', { name: 'Printer' })).toHaveValue('P1S – Enclosure');
      await expect(editor.locator('[name="runs.0.items.0.planned"]')).toHaveValue('2');
      await expect(editor.locator('[name="runs.0.estimated_time_minutes"]')).toHaveValue('80');
      await expect(editor.getByLabel('Total grams')).toHaveValue('28');
      await editor.locator('[name="runs.0.items.0.planned"]').fill('1');
      await editor.getByRole('button', { name: 'Add run' }).click();
      await expect(editor.getByLabel('Total grams').first()).toHaveValue('14');
      await expect(editor.getByLabel('Total grams').last()).toHaveValue('14');
      await expect(editor.getByLabel('Included waste grams').last()).toHaveValue('0');
      await expect(editor.locator('[name="runs.1.estimated_time_minutes"]')).toHaveValue('40');
      await editor.getByRole('heading', { name: 'Create production' }).focus();
      await editor.getByText(/Modular Enclosure · 2 units to plan/).scrollIntoViewIfNeeded();
    },
  })),
  {
    slug: 'sales-order-completed', route: 'sales/so2?section=financials', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'DIRECT-031' })).toBeVisible();
      await expect(page.getByText('Historical financial values are frozen.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
    },
  },
  {
    slug: 'sales-order-production-allocation', route: 'sales/so1?section=production', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'WEB-1042' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Production allocations' })).toBeVisible();
      await expect(page.getByLabel('Units assigned to Print Job j1')).toHaveValue('1');
    },
  },
  {
    slug: 'sales-channel-add', route: 'sales/new', fullPage: true, prepare: async (page) => {
      await expect(page.getByLabel('Sales channel')).toHaveValue('');
      await page.getByRole('button', { name: 'Add Sales Channel' }).click();
      await expect(page.getByRole('heading', { name: 'Add Sales Channel' })).toBeVisible();
      await expect(page.getByLabel('Channel name')).toBeVisible();
    },
  },
  {
    slug: 'sales-new-pt', route: 'sales/new', locale: 'pt-PT', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Nova encomenda' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Detalhes da encomenda' })).toBeVisible();
      await expect(page.getByLabel('Canal de venda')).toHaveValue('');
      await expect(page.getByLabel('Canal de venda')).toHaveAttribute('placeholder', 'Sem canal de venda');
    },
  },
  ...[false, true].map(mobile => ({
    slug: mobile ? 'purchases-add-mobile' : 'purchases-add',
    route: 'purchases',
    ...(mobile ? { viewport: { width: 390, height: 844 } } : {}),
    prepare: async (page) => {
      await ready.purchases(page);
      await page.getByRole('button', { name: 'Record Purchase' }).click();
      await page.getByLabel('Purchase Date').fill('2026-09-18');
      await page.getByRole('button', { name: 'Create new filament' }).click();
      const brand = page.getByRole('combobox', { name: 'Brand', exact: true });
      await brand.fill('bambu');
      await page.getByRole('option', { name: 'Bambu Lab' }).click();
      await page.getByLabel('Type').fill('PLA');
      await page.getByLabel('Type').press('Enter');
      await page.getByLabel('Color').fill('Jade White');
      await page.getByLabel('Price (€)').fill('24.99');
      await page.getByLabel('Amount (kg)').fill('1');
      await page.getByLabel('Product URL (optional)').fill('https://catalog.example.test/jade');
      await page.getByLabel('Supplier', { exact: true }).fill('Workshop Supply');
      await page.getByLabel('Supplier reference', { exact: true }).fill('PLA-JW-1');
      await page.getByLabel('Purchase URL', { exact: true }).fill('https://shop.example.test/pla-jw-1');
      const dialog = page.getByRole('dialog');
      const supplier = dialog.getByLabel('Supplier', { exact: true });
      const reference = dialog.getByLabel('Supplier reference', { exact: true });
      await expectEqualColumns(dialog.getByLabel('Price (€)'), dialog.getByLabel('Amount (kg)'));
      if (mobile) {
        await expectStackedFields(supplier, reference);
      } else {
        await expectEqualColumns(brand, dialog.getByLabel('Color'));
        await expectEqualColumns(supplier, reference);
      }
      await expect(dialog.getByText('Total: €24.99')).toBeVisible();
      const submit = dialog.getByRole('button', { name: 'Record Purchase' });
      await submit.scrollIntoViewIfNeeded();
      await expect(submit).toBeInViewport();
      if (!mobile) await expect(dialog.getByLabel('Purchase Date')).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(mobile ? 390 : 576);
    },
  })),
  {
    slug: 'purchases-validation-pt', route: 'purchases', locale: 'pt-PT', viewport: { width: 390, height: 844 },
    prepare: async (page) => {
      await ready.purchases(page);
      await page.getByRole('button', { name: 'Registar compra' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Data da compra').fill('2026-09-18');
      const filament = dialog.getByRole('combobox', { name: 'Filamento', exact: true });
      await filament.fill('matte black');
      await filament.press('Enter');
      await expect(filament).toHaveValue('Bambu Lab PLA — Matte Black');
      await expect(filament).toBeFocused();
      await expect(dialog.getByText(/Última compra em .*24,99/)).toBeVisible();
      await dialog.getByLabel('Quantidade (kg)').fill('1.125');
      const submit = dialog.getByRole('button', { name: 'Registar compra' });
      await submit.click();
      const price = dialog.getByLabel('Preço (€)');
      await expect(price).toBeFocused();
      await expect(price).toHaveAttribute('placeholder', 'p. ex. 24,99');
      await expect(price).toHaveAccessibleDescription('O preço tem de ser um número');
      await expect(dialog.getByLabel('Quantidade (kg)')).toHaveValue('1.125');
      await submit.scrollIntoViewIfNeeded();
      await expect(price).toBeInViewport();
      await expect(submit).toBeInViewport();
    },
  },
  {
    slug: 'purchases-edit', route: 'purchases', prepare: async (page) => {
      await ready.purchases(page);
      const row = page.getByRole('row').filter({ hasText: 'Workshop Supply' });
      await row.getByRole('button', { name: 'Edit' }).click();
      const dialog = page.getByRole('dialog');
      const supplier = dialog.getByLabel('Supplier', { exact: true });
      const reference = dialog.getByLabel('Supplier reference', { exact: true });
      await expect(supplier).toHaveValue('Workshop Supply');
      await expect(reference).toHaveValue('PLA-MB-1');
      await expectEqualColumns(supplier, reference);
      await expectEqualColumns(dialog.getByLabel('Price (€)'), dialog.getByLabel('Amount (kg)'));
      await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeInViewport();
    },
  },
  {
    slug: 'settings-appearance', route: 'settings', fullPage: true, prepare: (page) => expect(page.getByRole('radiogroup', { name: 'App theme' })).toBeVisible(),
  },
  {
    slug: 'settings-appearance-pt', route: 'settings', locale: 'pt-PT', fullPage: true, prepare: (page) => expect(page.getByRole('heading', { name: 'Definições' })).toBeVisible(),
  },
  {
    slug: 'settings-calculations', route: 'settings?section=calculations', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('radio', { name: /Simple/ })).toBeVisible();
      await expect(page.getByText(/legacy jobs without saved printer inputs/)).toBeVisible();
    },
  },
  {
    slug: 'settings-calculations-pt', route: 'settings?section=calculations', locale: 'pt-PT', fullPage: true, prepare: async (page) => {
      await expect(page.getByText(/as antigas sem esses valores usam estas predefinições/)).toBeVisible();
    },
  },
  {
    slug: 'settings-features', route: 'settings?section=features', fullPage: true, prepare: (page) => expect(page.getByText('Track orders, selling prices, production allocation, revenue and profit.')).toBeVisible(),
  },
  {
    slug: 'settings-calculations-advanced', route: 'settings?section=calculations', fullPage: true, prepare: async (page) => {
      await page.getByRole('radio', { name: /Advanced/ }).click();
      await expect(page.getByText('Total investment')).toBeVisible();
      await expect(page.getByText(/legacy jobs without saved printer inputs/)).toBeVisible();
    },
  },
  ...['en', 'pt-PT'].map(locale => ({
    slug: `settings-backups-confirmation${locale === 'en' ? '' : '-pt'}`, route: 'settings?section=backups', locale,
    ...(locale === 'pt-PT' ? { viewport: { width: 390, height: 844 } } : {}),
    prepare: async (page) => {
      const input = page.getByLabel(locale === 'en' ? 'Desktop backup file' : 'Ficheiro da cópia de segurança');
      const trigger = page.getByRole('button', { name: locale === 'en' ? 'Import Backup' : 'Importar cópia' });
      await input.setInputFiles({ name: 'makertrack-backup.zip', mimeType: 'application/zip', buffer: Buffer.from('fixture') });
      await trigger.click();
      await expect(page.getByRole('dialog')).toContainText('makertrack-backup.zip');
      await expect(page.getByRole('button', { name: locale === 'en' ? 'Cancel' : 'Cancelar', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await expect(input).not.toHaveValue('');
      await trigger.click();
    },
  })),
  {
    slug: 'settings-backups-desktop-confirmation', route: 'settings?section=backups', desktop: true,
    setup: async page => {
      await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ json: { sales_orders: false } }));
      await page.addInitScript(() => {
        window.go = { main: { App: {
          GetVersion: async () => '1.1.0',
          GetRuntimeStatus: async () => ({ api_ready: true, logs_available: true }),
        } } };
      });
    },
    prepare: async page => {
      const input = page.getByLabel('Desktop backup file');
      const trigger = page.getByRole('button', { name: 'Import Backup' });
      const dialog = page.getByRole('dialog');
      await input.setInputFiles({ name: 'fixture.zip', mimeType: 'application/zip', buffer: Buffer.from('fixture') });
      await trigger.click();
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Restore Backup' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await expect(input).not.toHaveValue('');
      await trigger.click();
    },
  },
  {
    slug: 'settings-backups-restored', route: 'settings?section=backups',
    setup: async (page) => {
      await page.route('**/api/desktop-data/import', (route) => route.fulfill({ json: { ok: true } }));
    },
    prepare: async (page) => {
      const input = page.getByLabel('Desktop backup file');
      await input.setInputFiles({ name: 'fixture.zip', mimeType: 'application/zip', buffer: Buffer.from('synthetic fixture') });
      await page.getByRole('button', { name: 'Import Backup' }).click();
      await page.getByRole('button', { name: 'Restore Backup' }).click();
      await expect(input).toHaveValue('');
      await expect(page.getByRole('button', { name: 'Import Backup' })).toBeDisabled();
    },
  },
  {
    slug: 'settings-backups', route: 'settings?section=backups',
    setup: async (page) => {
      await page.route('**/api/desktop-data/import', (route) => route.fulfill({ status: 500, json: { code: 'BACKUP_SIZE_LIMIT' } }));
    },
    prepare: async (page) => {
      await expect(page.getByText('Restore desktop backup')).toBeVisible();
      await page.getByLabel('Desktop backup file').setInputFiles({ name: 'makertrack-backup.zip', mimeType: 'application/zip', buffer: Buffer.from('fixture') });
      await page.getByRole('button', { name: 'Import Backup' }).click();
      await page.getByRole('button', { name: 'Restore Backup' }).click();
      await expect(page.getByRole('alert')).toContainText('offline copy');
    },
  },
  {
    slug: 'settings-migration', route: 'settings?section=migration', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Import spreadsheet data' })).toBeVisible();
      await page.getByLabel('2. Choose a CSV or XLSX file').setInputFiles({ name: 'printers.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Manufacturer,Model,Notes\nWorkshop A1,Bambu Lab,A1,Primary printer\nEnclosed P1S,Bambu Lab,P1S,Engineering materials') });
      await page.getByRole('button', { name: 'Inspect file' }).click();
      await page.getByRole('button', { name: 'Validate and preview' }).click();
      await expect(page.getByRole('heading', { name: '4. Review preview' })).toBeVisible();
    },
  },
  {
    slug: 'settings-migration-purchases', route: 'settings?section=migration', fullPage: true, prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Import spreadsheet data' })).toBeVisible();
      await page.getByRole('checkbox', { name: 'Printers' }).uncheck();
      await page.getByRole('checkbox', { name: 'Purchases' }).check();
      await expect(page.getByLabel('Before importing purchases')).toContainText('Brand | Type | Color');
    },
  },
  {
    slug: 'navigation-focus', route: 'dashboard', prepare: async (page) => {
      await ready.dashboard(page);
      await page.getByRole('link', { name: 'Print Jobs', exact: true }).focus();
      await expect(page.getByRole('link', { name: 'Print Jobs', exact: true })).toBeFocused();
    },
  },
  {
    slug: 'navigation-sections-narrow-pt', route: 'dashboard', locale: 'pt-PT', viewport: { width: 390, height: 844 },
    prepare: async page => {
      const nav = page.getByRole('navigation', { name: 'Navegação principal' });
      const settings = nav.getByRole('link', { name: 'Definições' });
      const reports = nav.getByRole('link', { name: 'Relatórios e exportação' });
      const business = nav.getByRole('link', { name: 'Operações comerciais' });
      await expect(business).toBeVisible();
      await waitForBundledFonts(page);
      await settings.focus();
      await expect(settings).toBeFocused();
      await expect(settings).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press('Shift+Tab');
      await expect(business).toBeFocused();
      await expect(business).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press('Shift+Tab');
      await expect(reports).toBeFocused();
      await expect(reports).toBeInViewport({ ratio: 0.99 });
      const toggle = page.getByRole('button', { name: 'Todas as secções' });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      for (const link of [reports, business, settings]) await expect(link).toBeInViewport({ ratio: 0.99 });
    },
  },
  {
    slug: 'navigation-hover', route: 'dashboard', prepare: async (page) => {
      await ready.dashboard(page);
      await page.getByRole('link', { name: 'Models', exact: true }).hover();
    },
  },
];

test.beforeEach(async ({ page }) => {
  await installApiFixtures(page);
});

for (const desktop of [false, true]) {
  test(`setup guidance lifecycle in ${desktop ? 'Desktop' : 'Self-Hosted'} renderer`, async ({ page }) => {
    let summary = emptySetupSummary;
    let printers = [];
    let scope = 'a16e8539-bbc1-43d0-a5c1-cbcc92132ea3';
    const writes = [];
    const origin = desktop ? 'http://127.0.0.1:4174' : 'http://127.0.0.1:4173';
    const api = desktop ? 'http://127.0.0.1:8080' : `${origin}/api`;
    await page.addInitScript(() => {
      localStorage.setItem('maker-track-studio-locale', 'en');
      window.go = { main: { App: {
        GetVersion: async () => '1.2.0',
        GetRuntimeStatus: async () => ({ api_ready: true, logs_available: true }),
      } } };
    });
    page.on('request', request => {
      if (request.url().startsWith(`${api}/`) && !['GET', 'OPTIONS'].includes(request.method())) writes.push(request.method());
    });
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
    await page.route(`${api}/**`, async route => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const path = new URL(request.url()).pathname.replace(/^\/api/, '');
      const responses = {
        '/features': { sales_orders: false }, '/workflow-draft-scope': { scope },
        '/print-jobs/dashboard-summary': summary, '/printers': printers, '/health/ready': { status: 'ready' },
      };
      if (Object.hasOwn(responses, path)) return route.fulfill({ headers, json: responses[path] });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`${origin}/#/dashboard`);
    const checklist = page.getByRole('region', { name: 'Set up your first print' });
    await expect(checklist.getByText('Remaining', { exact: true })).toHaveCount(5);
    await expect(page.getByRole('link', { name: 'Start data migration' })).toBeVisible();
    const help = checklist.getByRole('link', { name: 'Help: Calculate a print job' });
    await help.focus();
    await help.press('Enter');
    await expect(page.getByRole('heading', { name: 'Record your first print' })).toBeVisible();
    await page.goBack();
    await expect(checklist).toBeVisible();
    await checklist.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByRole('button', { name: 'Open setup guidance' })).toBeFocused();
    await page.reload();
    await page.getByRole('button', { name: 'Open setup guidance' }).click();
    await expect(checklist).toBeVisible();
    await checklist.getByRole('button', { name: 'Reset setup preference' }).click();
    expect(await page.evaluate(() => localStorage.getItem('maker-track-studio-onboarding'))).toBeNull();
    // Synthetic response changes represent imported records and a replacement workspace.
    summary = { ...emptySetupSummary, total_models: 1, total_purchases: 1 };
    printers = [{ id: 'synthetic-printer' }];
    await page.reload();
    await expect(checklist.getByText('3 of 5 setup steps complete')).toBeVisible();
    await checklist.getByRole('button', { name: 'Skip for now' }).click();
    scope = 'b16e8539-bbc1-43d0-a5c1-cbcc92132ea3';
    await page.reload();
    await expect(checklist.getByText('3 of 5 setup steps complete')).toBeVisible();
    summary = { ...summary, total_print_jobs: 1, cost_stats: { ...summary.cost_stats, calculated_jobs: 1 } };
    await page.reload();
    await page.getByRole('button', { name: 'Open setup guidance' }).click();
    await expect(checklist.getByText('5 of 5 setup steps complete')).toBeVisible();
    expect(writes).toEqual([]);
  });
}

for (const locale of ['en', 'pt-PT']) {
  test(`calculation settings guard navigation and save in ${locale}`, async ({ page }) => {
    const pt = locale === 'pt-PT';
    const settingsURL = '/#/settings?section=calculations&onboarding=1';
    const configs = Object.entries(printers[0].cost_config).map(([key, value]) => ({ key, value: String(value), type: 'number' }));
    const writes = [];
    await page.route('**/api/app-config', route => route.fulfill({ json: configs }));
    await page.route('**/api/app-config/labor_cost_hour', async route => {
      const payload = route.request().postDataJSON();
      configs.find(config => config.key === 'labor_cost_hour').value = payload.value;
      await route.fulfill({ json: payload });
    });
    page.on('request', request => {
      if (request.url().includes('/api/') && !['GET', 'OPTIONS'].includes(request.method())) {
        writes.push({ path: new URL(request.url()).pathname, method: request.method(), body: request.postDataJSON() });
      }
    });
    await page.addInitScript(language => localStorage.setItem('maker-track-studio-locale', language), locale);
    await page.goto(settingsURL);
    const labor = page.getByRole('textbox', { name: pt ? 'Custo de mão de obra (por hora)' : 'Labor Cost (per hour)', exact: true });
    const save = page.getByRole('button', { name: pt ? 'Guardar alterações' : 'Save changes', exact: true });
    const dashboard = page.getByRole('link', { name: pt ? 'Voltar ao Painel' : 'Return to Dashboard', exact: true });
    const help = page.getByRole('link', { name: pt ? 'Centro de ajuda' : 'Help Center', exact: true });
    const prompts = [];
    let discard = false;
    page.on('dialog', async dialog => {
      prompts.push(dialog.message());
      if (discard) await dialog.accept();
      else await dialog.dismiss();
    });
    await expect(labor).toHaveValue('18');
    await labor.fill(pt ? '37,89' : '37.89');
    await expect(save).toBeEnabled();
    for (const link of [dashboard, help]) {
      await link.focus();
      await link.press('Enter');
      await expect.poll(() => prompts.length).toBe(link === dashboard ? 1 : 2);
      await expect(labor).toHaveValue(pt ? '37,89' : '37.89');
      await expect(link).toBeFocused();
      await expect(page).toHaveURL(/section=calculations&onboarding=1$/);
    }
    expect(prompts).toEqual(Array(2).fill(pt ? 'Sair deste editor? As alterações sem rascunho local serão perdidas.' : 'Leave this editor? Changes without a local draft will be lost.'));
    expect(writes).toEqual([]);
    await save.click();
    // The button is also disabled during submission. Wait for the save to finish before navigating.
    await expect(page.getByText(pt ? 'Todas as alterações estão guardadas' : 'All changes saved', { exact: true })).toBeVisible();
    expect(writes).toEqual([{ path: '/api/app-config/labor_cost_hour', method: 'PUT', body: { value: '37.89', type: 'number' } }]);
    await dashboard.focus();
    await dashboard.press('Enter');
    await expect(page).toHaveURL(/dashboard$/);
    await expect(labor).toHaveCount(0);
    await page.goto(settingsURL);
    await expect(labor).toHaveValue('37.89');
    await help.focus();
    await help.press('Enter');
    await expect(page).toHaveURL(/#\/help/);
    await expect(labor).toHaveCount(0);
    expect(prompts).toHaveLength(2);
    await page.goto(settingsURL);
    await expect(labor).toHaveValue('37.89');
    await labor.fill('40');
    discard = true;
    await dashboard.focus();
    await dashboard.press('Enter');
    await expect(page).toHaveURL(/dashboard$/);
    await expect(labor).toHaveCount(0);
    await page.goto(settingsURL);
    await expect(labor).toHaveValue('37.89');
    expect(prompts).toHaveLength(3);
    expect(writes).toHaveLength(1);
  });
}

test('help search is local and keyboard accessible with stable links', async ({ page }) => {
  await page.route('**/api/features', route => route.fulfill({ json: { sales_orders: false } }));
  await page.addInitScript(() => localStorage.setItem('maker-track-studio-locale', 'pt-PT'));
  const external = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://127.0.0.1:4173/')) external.push(request.url());
  });
  await page.goto('/#/help');
  await expect(page.getByRole('searchbox')).toBeVisible();
  await page.context().setOffline(true);
  const search = page.getByRole('searchbox');
  await search.fill('CONTAGEM FISICA');
  await search.press('ArrowDown');
  const result = page.getByRole('link', { name: /Saldos e confirmação de stock/ });
  await expect(result).toBeFocused();
  await result.press('Enter');
  await expect(page).toHaveURL(/help\/inventory-stock-state\/overview/);
  await expect(page.getByRole('heading', { name: 'Saldos e confirmação de stock' })).toBeFocused();
  await page.getByRole('link', { name: 'Preparar modelos e materiais', exact: true }).click();
  await expect(page).toHaveURL(/help\/models-filaments\/overview/);
  await search.fill('xyz-unknown');
  await expect(page.getByRole('status')).toContainText('0 artigos');
  await search.fill('cliente');
  await expect(page.getByRole('link', { name: /Gerir encomendas de clientes/ })).toContainText('Atualmente desativado');
  await page.goto('/#/help/material-consumption/practice');
  await expect(page.getByRole('heading', { name: 'Na prática' })).toBeFocused();
  await page.goto('/#/help/backups/troubleshooting');
  await expect(page.getByRole('heading', { name: 'Resolução de problemas' })).toBeFocused();
  await expect(page.getByText(/64 MiB/)).toBeVisible();
  expect(external).toEqual([]);
});

test('desktop renderer searches bundled help with networking offline', async ({ page }) => {
  await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ json: { sales_orders: true } }));
  await page.addInitScript(() => {
    localStorage.setItem('maker-track-studio-locale', 'en');
    window.go = { main: { App: {
      GetVersion: async () => '1.2.0',
      GetRuntimeStatus: async () => ({ api_ready: true, logs_available: true }),
    } } };
  });
  await page.goto('http://127.0.0.1:4174/#/help');
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(navigation.getByRole('link', { name: 'Business Operations', exact: true })).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('searchbox').fill('customer orders');
  await page.getByRole('link', { name: /Manage customer orders/ }).click();
  await expect(page.getByRole('heading', { name: 'Manage customer orders' })).toBeVisible();
  await expect(page.getByText('Business module', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Margin and markup', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Margin and markup' })).toBeVisible();
});

test('contextual article preserves real Print Job form inputs and focus', async ({ page }) => {
  await page.goto('/#/print-jobs');
  await ready.printJobs(page);
  await page.getByRole('button', { name: 'Add Print Job' }).click();
  const form = page.getByRole('dialog', { name: 'Add New Print Job' });
  const labor = form.locator('input[name="labor_hours"]');
  await labor.fill('0.25');
  const trigger = form.locator('[data-help-topic="material-consumption"] button');
  await trigger.focus();
  await trigger.press('Enter');
  const help = page.getByRole('dialog', { name: 'Help Center' });
  await help.getByRole('heading', { name: 'Material consumption' }).hover();
  await page.mouse.move(0, 0);
  await help.getByRole('heading', { name: 'Material consumption' }).hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await help.getByRole('button', { name: 'Prepare models and materials' }).click();
  await expect(help.getByRole('heading', { name: 'Prepare models and materials' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(labor).toHaveValue('0.25');
  await expect(form).toBeVisible();
});

test('contextual help can be hovered in a scrolled Print Job dialog', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.addInitScript(() => localStorage.setItem('maker-track-studio-locale', 'en'));
  await page.goto('/#/print-jobs');
  await ready.printJobs(page);
  await page.getByRole('button', { name: 'Add Print Job' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add New Print Job' });
  const trigger = dialog.locator('[data-help-topic="material-consumption"] button');
  await trigger.scrollIntoViewIfNeeded();
  await trigger.hover();
  const help = dialog.getByRole('tooltip');
  await expect(help).toContainText('including supports, purge and other waste');
  const box = await help.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  // Hit testing checks that the modal scroll container has not clipped the help.
  await expect.poll(() => help.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) === element;
  })).toBe(true);
  await help.hover();
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(dialog).toBeVisible();
});

test.describe('touch help with Business disabled', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 640 } });

  test('taps open inventory stock help and dismisses outside', async ({ page }) => {
    await page.route('**/api/features', route => route.fulfill({ json: { sales_orders: false } }));
    await page.addInitScript(() => localStorage.setItem('maker-track-studio-locale', 'pt-PT'));
    await page.goto('/#/inventory');
    const trigger = page.locator('[data-help-topic="inventory-stock-state"] button');
    await trigger.tap();
    const help = page.getByRole('dialog', { name: 'Centro de ajuda' });
    await expect(help).toContainText('contagem física');
    await help.getByRole('button', { name: 'Fechar' }).tap();
    await expect(help).toBeHidden();
    await expect(page.locator('nav a[href="#/business"]')).toHaveCount(0);
  });
});

test('narrow purchase notices leave the next dialog heading and dismissal visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('maker-track-studio-locale', 'en'));
  let writes = 0;
  await page.route('**/api/filament-purchases/batch', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    writes += 1;
    return route.fulfill({ json: { id: 'synthetic-purchase-' + writes } });
  });
  await page.goto('/#/purchases');
  await ready.purchases(page);
  const dialog = page.getByRole('dialog');
  for (let index = 0; index < 3; index += 1) {
    await page.getByRole('button', { name: 'Record Purchase' }).click();
    const filament = dialog.getByRole('combobox', { name: 'Filament', exact: true });
    await filament.fill('matte black');
    await filament.press('Enter');
    await dialog.getByLabel('Purchase Date').fill('2026-09-18');
    await dialog.getByLabel('Price (€)').fill('24.99');
    await dialog.getByLabel('Amount (kg)').fill('1');
    await dialog.getByRole('button', { name: 'Record Purchase' }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(writes).toBe(3);
  const notice = page.locator('.purchase-success-notice').last();
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Record Purchase' }).click();
  await expect(dialog.getByRole('heading')).toBeInViewport();
  await expect(notice).toHaveCSS('opacity', '0');
  await expect(notice.getByRole('status')).toHaveText('Purchase recorded successfully');
  const close = dialog.getByRole('button', { name: 'Close' });
  await close.click({ trial: true });
  await close.focus();
  await expect(close).toBeFocused();
  await close.press('Enter');
  await expect(dialog).toHaveCount(0);
});

for (const theme of ['light', 'dark']) {
  for (const scenario of scenarios) {
    test(`${scenario.slug} documentation screenshot in ${theme} mode`, async ({ page }) => {
      await page.addInitScript(({ selectedTheme, selectedLocale }) => {
        window.localStorage.setItem('maker-track-studio-theme', selectedTheme);
        window.localStorage.setItem('maker-track-studio-locale', selectedLocale);
        // Set the fixture theme before React mounts, so native controls never
        // paint in the default dark theme during a light-theme capture.
        const applyTheme = () => {
          if (!document.documentElement) return false;
          document.documentElement.dataset.theme = selectedTheme;
          return true;
        };
        if (!applyTheme()) {
          const observer = new MutationObserver(() => {
            if (applyTheme()) observer.disconnect();
          });
          observer.observe(document, { childList: true });
        }
      }, { selectedTheme: theme, selectedLocale: scenario.locale ?? 'en' });

      // Keep browser date defaults independent of the runner's clock.
      const fixtureTime = ['reports', 'reports-pdf'].includes(scenario.slug)
        ? '2026-10-15T12:00:00Z'
        : '2026-11-21T12:00:00Z';
      await page.clock.setFixedTime(new Date(fixtureTime));
      if (scenario.viewport) await page.setViewportSize(scenario.viewport);
      if (scenario.setup) await scenario.setup(page);
      await page.goto(`${scenario.desktop ? "http://127.0.0.1:4174" : ""}/#/${scenario.route}`);
      await scenario.prepare(page);
      if (scenario.locale === 'pt-PT') {
        await expect(page.locator('nav a[href="#/inventory"]')).toHaveText('Inventário');
      }
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (scenario.fullPage) await expandScrollableAppForScreenshot(page);
      await waitForBundledFonts(page);
      if (scenario.desktop) {
        // Recreate native select layout with the bundled font already loaded.
        // Chromium can retain a one-pixel baseline offset from its initial paint.
        await page.locator('select').evaluateAll(selects => {
          for (const select of selects) select.hidden = true;
          document.body.getBoundingClientRect();
          for (const select of selects) select.hidden = false;
        });
      }

      const screenshotOptions = {
        fullPage: Boolean(scenario.fullPage),
      };
      // Small type and native controls on this screen vary slightly between
      // Chromium rasterizers; CI observed 602 differing pixels with otherwise
      // visually identical output. Keep the allowance local to this capture.
      if (scenario.slug === 'purchases' && theme === 'dark') {
        screenshotOptions.maxDiffPixels = 650;
      }
      await expect(page).toHaveScreenshot(`${scenario.slug}-${theme}.png`, screenshotOptions);
      if (scenario.desktop && scenario.route === 'settings?section=updates' && !scenario.verifiedUpdate) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator('[data-help-topic="update-channels"] button').click();
        const help = page.getByRole('dialog');
        await expect(help).toContainText(scenario.locale === 'en' ? 'earliest, least tested builds' : 'versões mais iniciais');
        await expect(help.getByRole('button', { name: scenario.locale === 'en' ? 'Close' : 'Fechar' })).toBeFocused();
        await expect(page).toHaveScreenshot(`${scenario.slug}-help-narrow-${theme}.png`);
      }
    });
  }
}
