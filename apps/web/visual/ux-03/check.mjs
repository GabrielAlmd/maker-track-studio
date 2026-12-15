import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { expect, chromium } from '@playwright/test';
import { build } from 'vite';

const web = fileURLToPath(new URL('../..', import.meta.url));
const gallery = fileURLToPath(new URL('../../../../docs/development/ux-design-v1.2.0/screenshots', import.meta.url));
const entry = 'visual/ux-03/index.html';
const origin = 'http://ux-03.test';
const update = process.argv.includes('--update');
const output = await mkdtemp(join(tmpdir(), 'mts-ux03-'));
const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
};

let browser;
try {
  await build({
    root: web,
    build: { outDir: output, emptyOutDir: true, rollupOptions: { input: resolve(web, entry) } },
  });
  browser = await chromium.launch();
  const context = await browser.newContext({ reducedMotion: 'reduce', timezoneId: 'Europe/Lisbon' });
  const errors = [];
  const blocked = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = resolve(output, '.' + url.pathname);
    if (url.origin !== origin || relative(output, file).startsWith('..') || !mime[extname(file)]) {
      blocked.push(url.href);
      await route.abort();
      return;
    }
    await route.fulfill({ path: file, contentType: mime[extname(file)] });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(request.url() + ' ' + request.failure()?.errorText));

  async function open({ direction = 'a', screen = 'dashboard', theme = 'light', language = 'en', scenario = 'populated', module = 'enabled', width = 1440 } = {}) {
    await page.setViewportSize({ width, height: width <= 680 ? 844 : 900 });
    const params = new URLSearchParams({ direction, screen, theme, language, scenario, module });
    await page.goto(origin + '/' + entry + '?' + params);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.fonts.check('16px Inter') && document.fonts.check('600 16px Sora')));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Page overflow at ${width}px, ${direction}/${screen}/${language}/${theme}`);
  }

  async function capture(name) {
    if (update && name.startsWith('c-')) {
      // Capture the app only. Theme, locale and scenario controls belong to the review harness.
      await page.locator('.preview-app').screenshot({ path: join(gallery, name + '.png'), animations: 'disabled' });
    }
  }

  async function checkContrast() {
    const failures = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const luminance = (pixel) => [0.2126, 0.7152, 0.0722].reduce((result, weight, index) => {
        const channel = pixel[index] / 255;
        const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        return result + weight * linear;
      }, 0);
      return [...document.querySelectorAll([
        '.preview-content > header .ui-text-muted', '.preview-breadcrumb', '.preview-next-label',
        '.dashboard-kpi-note', '.preview-section-heading p', '.preview-link', '.preview-job-link',
        '.preview-stock-value .status-badge', '.preview-money dt', '.preview-app .page-action',
        '.preview-cost-summary dt', '.preview-domain-label', '.preview-cost-unavailable',
      ].join(','))].flatMap(element => {
        ctx.clearRect(0, 0, 1, 1);
        const backgrounds = [];
        for (let node = element; node; node = node.parentElement) {
          backgrounds.unshift(getComputedStyle(node).backgroundColor);
        }
        for (const color of backgrounds) {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
        }
        const background = luminance(ctx.getImageData(0, 0, 1, 1).data);
        ctx.fillStyle = getComputedStyle(element).color;
        ctx.fillRect(0, 0, 1, 1);
        const foreground = luminance(ctx.getImageData(0, 0, 1, 1).data);
        const ratio = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        return ratio >= 4.5 ? [] : [`${element.textContent.trim()} (${ratio.toFixed(2)}:1)`];
      });
    });
    assert.deepEqual(failures, [], 'Sampled text below 4.5:1 contrast');
  }

  const titles = {
    en: { dashboard: 'Dashboard', production: 'Print jobs', business: 'Mounting brackets' },
    'pt-PT': { dashboard: 'Painel', production: 'Trabalhos de impressão', business: 'Suportes de fixação' },
  };
  const measurements = [];
  for (const direction of ['a', 'b', 'c']) {
    for (const screen of ['dashboard', 'production', 'business']) {
      for (const theme of ['light', 'dark']) {
        for (const [width, language] of [[1440, 'en'], [390, 'pt-PT']]) {
          await open({ direction, screen, theme, width, language });
          await expect(page.getByRole('heading', { level: 1, name: titles[language][screen] })).toBeVisible();
          await checkContrast();
          if (screen === 'business') {
            await expect(page.getByText(language === 'en' ? 'Partially paid' : 'Parcialmente paga')).toBeVisible();
            await expect(page.getByText(language === 'en' ? '€144.00' : /144,00\s*€/)).toBeVisible();
          }
          if (theme === 'light') {
            measurements.push(await page.locator('.preview-app').evaluate((app, direction) => {
              const rows = [...app.querySelectorAll('tbody tr, .preview-job-list li')];
              const completeRows = rows.filter(row => {
                const { top, bottom } = row.getBoundingClientRect();
                return top >= 0 && bottom <= innerHeight;
              });
              return { direction, width: innerWidth, screen: new URLSearchParams(location.search).get('screen'),
                appHeight: Math.round(app.getBoundingClientRect().height),
                contentHeight: Math.round(app.querySelector('.preview-content').getBoundingClientRect().height), fullyVisibleRows: completeRows.length };
            }, direction));
          }
          await capture(`${direction}-${screen}-${theme}-${language}`);
        }
      }
      await open({ direction, screen, width: 900, language: 'pt-PT' });
      await open({ direction, screen, width: 320, language: 'pt-PT' });
    }
    await open({ direction, scenario: 'empty', width: 390, theme: 'light', language: 'pt-PT' });
    await expect(page.getByRole('heading', { name: 'Prepare a primeira impressão' })).toBeVisible();
    await expect(page.getByText('Avançado', { exact: true })).toBeVisible();
    await capture(`${direction}-empty-light-pt-PT`);
    await open({ direction, screen: 'production', scenario: 'loading', theme: 'dark' });
    await expect(page.getByRole('status')).toHaveText('Loading workspace records…');
    assert.equal(await page.locator('.page-loading svg').evaluate(svg => getComputedStyle(svg).animationName), 'none');
    await capture(`${direction}-loading-dark-en`);
  }

  console.table(measurements);
  const productionRows = direction => measurements.find(row => row.width === 1440 && row.direction === direction && row.screen === 'production').fullyVisibleRows;
  assert.equal(productionRows('c'), productionRows('a'));
  assert.equal(productionRows('c'), 5);

  await open({ direction: 'c', screen: 'production' });
  await expect(page.getByRole('progressbar', { name: 'Job PJ-1047, 36 of 40 units accepted' })).toHaveAttribute('max', '40');
  await expect(page.getByRole('progressbar', { name: 'Job PJ-1046, 0 of 24 units accepted' })).toHaveAttribute('value', '0');
  await expect(page.getByRole('progressbar', { name: /PJ-1048/ })).toHaveCount(0);
  await open({ direction: 'c', screen: 'production', scenario: 'unavailable', theme: 'dark', language: 'pt-PT', width: 390 });
  const unknownRow = page.getByRole('row').filter({ hasText: 'PJ-1047' });
  await expect(unknownRow).toContainText('Por registar / 40');
  await expect(unknownRow.getByRole('progressbar')).toHaveCount(0);
  await capture('c-unavailable-production-dark-pt-PT');

  await open({ direction: 'c', screen: 'business', scenario: 'unavailable' });
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('Not recorded', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review remaining run' })).toHaveCount(0);
  await capture('c-unavailable-business-light-en');

  await open({ direction: 'c', screen: 'dashboard', scenario: 'unavailable' });
  await expect(page.locator('.preview-cost-unavailable')).toHaveText('Data unavailable');
  await expect(page.locator('.preview-cost-summary')).toHaveCount(0);
  await capture('c-unavailable-dashboard-light-en');

  await open({ direction: 'c' });
  await page.getByRole('link', { name: /Recorded cost/ }).click();
  await expect(page.getByRole('heading', { name: 'Recorded cost breakdown' })).toBeFocused();
  await expect(page.getByText('€75.14', { exact: true })).toBeVisible();
  await page.getByText('Cost basis', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('4 jobs with recorded costs. Planned jobs have no recorded cost.')).toBeVisible();
  await open({ direction: 'c', screen: 'business' });
  await expect(page.getByRole('progressbar', { name: 'Order SO-0216, 36 of 60 ordered units accepted' })).toHaveAttribute('max', '60');
  await page.getByRole('link', { name: 'Review remaining run' }).click();
  await expect(page.getByRole('heading', { name: 'Mounting brackets', exact: true })).toBeFocused();

  for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width: 1040, height: 620 });
    await page.goto(origin + '/' + entry + '?direction=c&screen=icons&theme=' + theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('.preview-icon-sizes svg[width="16"]')).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Unavailable material' })).toBeDisabled();
    await page.evaluate(() => document.fonts.ready);
    if (update) await page.locator('.preview-icon-sheet').screenshot({ path: join(gallery, 'c-icons-' + theme + '.png') });
  }

  await open({ direction: 'b', width: 390, module: 'disabled', screen: 'business', language: 'pt-PT' });
  await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();
  const menu = page.getByText('Menu', { exact: true });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(2);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Painel', exact: true })).toBeFocused();
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Trabalhos de impressão' })).toBeVisible();
  await expect(page.getByRole('navigation')).toBeHidden();
  await expect(page.getByRole('main')).toBeFocused();
  await open({ direction: 'b', screen: 'business' });
  const help = page.getByRole('button', { name: /Fulfilment progress/i });
  await help.focus();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(help).toBeFocused();
  await expect(page.getByRole('progressbar', { name: '36 of 60 units accepted' })).toBeVisible();

  await open({ screen: 'dashboard' });
  await page.getByRole('link', { name: /Recorded cost/ }).click();
  await expect(page.getByText('View cost breakdown', { exact: true })).toBeFocused();
  await expect(page.getByText('4 jobs with recorded costs. Planned jobs have no recorded cost.')).toBeVisible();
  await page.getByRole('link', { name: /Mounting brackets PJ-1046/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mounting brackets', exact: true })).toBeFocused();
  await expect(page.getByRole('progressbar', { name: '0 of 24 units accepted' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Direction' }).selectOption('b');
  await expect(page.getByRole('heading', { name: 'Job register' })).toBeVisible();
  await page.getByRole('link', { name: 'Needs review', exact: true }).click();
  await expect(page.locator('.preview-job-list li')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Language' }).selectOption('pt-PT');
  await expect(page.getByRole('heading', { name: 'Registo de trabalhos' })).toBeVisible();

  assert.deepEqual(blocked, [], 'Unsupported or external requests');
  assert.deepEqual(errors, [], 'Browser errors');
  console.log('Passed 36 screen variants, 18 additional reflow checks, nine state fixtures, two icon sheets and data semantics, contrast, keyboard, localization and asset checks.');
} finally {
  await browser?.close();
  await rm(output, { recursive: true, force: true });
}
