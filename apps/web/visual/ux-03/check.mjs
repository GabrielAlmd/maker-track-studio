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
    if (update) {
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
  for (const direction of ['a', 'b']) {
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
  console.log('Passed 24 capture variants, 12 additional 900px and 320px layouts, four state fixtures and contrast, keyboard, navigation, localization and asset checks.');
} finally {
  await browser?.close();
  await rm(output, { recursive: true, force: true });
}
