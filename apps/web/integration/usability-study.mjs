import { chromium, expect } from '@playwright/test';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const { origin, password, certificatePin, study } = JSON.parse(input);
const locale = process.env.UX02_LOCALE ?? 'en';
const theme = process.env.UX02_THEME ?? 'dark';
const size = process.env.UX02_VIEWPORT ?? '1440x960';
if (!['en', 'pt-PT'].includes(locale) || !['dark', 'light'].includes(theme)
    || !['1440x960', '900x900', '390x844'].includes(size)) {
  throw new Error('See the UX-02 environment guide for supported locale, theme and viewport values');
}
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({
  headless: study === 'smoke',
  args: [`--ignore-certificate-errors-spki-list=${certificatePin}`],
});
try {
  const context = await browser.newContext({
    locale: locale === 'en' ? 'en-US' : locale,
    viewport: { width, height },
    httpCredentials: { username: 'maker', password, origin },
  });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    return route.abort();
  });
  // Set preferences once so participants can change them during the session.
  await context.addInitScript(({ origin, locale, theme }) => {
    if (window.location.origin !== origin || localStorage.getItem('maker-track-studio-locale')) return;
    localStorage.setItem('maker-track-studio-locale', locale);
    localStorage.setItem('maker-track-studio-theme', theme);
  }, { origin, locale, theme });
  const page = await context.newPage();
  await page.goto(`${origin}/#/dashboard`);
  const settings = page.getByRole('link', { name: locale === 'en' ? 'Settings' : 'Definições', exact: true });
  await expect(settings).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  const printers = await page.evaluate(async () => {
    const response = await fetch('/api/printers');
    if (!response.ok) throw new Error(`Printer list returned ${response.status}`);
    return response.json();
  });
  expect(printers).toEqual([]);
  console.log(`Fresh workspace · Chromium ${browser.version()} · ${locale} · ${theme} · ${size}`);
  if (study === 'headed') {
    await page.waitForEvent('close', { timeout: 0 });
  } else {
    await settings.click();
    await expect(page).toHaveURL(/#\/settings/);
    await expect(page.getByRole('tab', { name: /Software Updates|Atualizações de software/i })).toHaveCount(0);
    const created = await page.evaluate(async () => (await fetch('/api/printers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'UX-02 reset marker', manufacturer: 'Synthetic', model: 'Fixture' }),
    })).status);
    expect(created).toBe(201);
  }
} finally {
  await browser.close();
}
