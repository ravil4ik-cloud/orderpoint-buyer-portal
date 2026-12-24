const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');

const root = join(__dirname, '..');
const mime = {
  'index.html': 'text/html; charset=utf-8',
  'src/style.css': 'text/css',
  'src/main.js': 'text/javascript',
  'src/order.js': 'text/javascript',
  'originals/order.json': 'application/json',
  'originals/invoice-demo.pdf': 'application/pdf',
  'favicon.svg': 'image/svg+xml',
};
const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0].replace(/^\/(orderpoint\/)?/, '') || 'index.html';
  if (!Object.hasOwn(mime, path)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': mime[path] }).end(await readFile(join(root, path)));
});
let browser;
let origin;
const normalized = async locator => (await locator.innerText()).replace(/\s+/g, ' ');

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const systemBrowser = '/usr/bin/chromium';
  browser = await chromium.launch({
    executablePath: process.env.ORDERPOINT_CHROMIUM || (existsSync(systemBrowser) ? systemBrowser : undefined),
  });
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
});

test('default order, search, filters, keyboard and empty results', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (!response.ok()) errors.push(response.url()); });
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Заявка №853933', exact: true }).waitFor();
    assert.equal(await normalized(page.locator('#total')), '131 786 ₽');
    const rows = page.locator('#rows tr');
    assert.equal(await rows.count(), 10);
    assert.match(await rows.last().innerText(), /Ожидает подбора/);
    assert.doesNotMatch(await rows.last().innerText(), /\b0\s*₽|undefined|null|NaN/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
    if (process.env.ORDERPOINT_SCREENSHOTS) await page.screenshot({ path: join(root, 'screenshots/desktop.png'), fullPage: true });

    const search = page.getByRole('searchbox');
    for (const [query, count] of [['Sinikon', 1], ['DEMO-009', 1], ['тройник', 2], ['без результатов', 0]]) {
      await search.fill(query);
      assert.equal(await rows.count(), count);
    }
    assert.equal(await page.locator('#empty').isVisible(), true);
    await search.fill('');
    await page.selectOption('#filter', 'matched');
    assert.equal(await rows.count(), 9);
    await page.selectOption('#filter', 'pending');
    assert.equal(await rows.count(), 1);
    assert.equal(await normalized(page.locator('#table-total')), '131 786 ₽');
    const reset = page.getByRole('button', { name: 'Сбросить' });
    await reset.focus();
    await page.keyboard.press('Enter');
    assert.equal(await rows.count(), 10);
    assert.equal(await search.evaluate(element => element === document.activeElement), true);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('scenarios, payer and PDF download in a repository subdirectory', async () => {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (!response.ok()) errors.push(response.url()); });
    await page.goto(origin + '/orderpoint/');
    await page.getByRole('heading', { name: 'Заявка №853933', exact: true }).waitFor();
    assert.deepEqual(await page.locator('#payer-details dd').allTextContents(), [
      'ООО Учебный покупатель', '0000000000', '000000000', 'Учебный адрес, дом 0', 'buyer@example.com',
    ]);
    await page.getByRole('button', { name: 'Копировать реквизиты' }).click();
    await page.getByText('Реквизиты скопированы.').waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /КПП: 000000000/);

    await page.selectOption('#scenario', 'received');
    assert.equal(await normalized(page.locator('#matched')), '0 из 10 · 0%');
    assert.equal(await normalized(page.locator('#total')), 'Пока неизвестна');
    assert.equal(await page.locator('#payment').textContent(), 'Счёт не выставлен');
    assert.equal(await page.getByRole('link', { name: 'Скачать счёт PDF' }).count(), 0);

    await page.selectOption('#scenario', 'paid');
    assert.equal(await page.locator('#payment').textContent(), 'Оплачено');
    assert.equal(await page.locator('[aria-current=step] strong').textContent(), 'Подбираем товары');
    assert.equal(await normalized(page.locator('#matched')), '9 из 10 · 90%');
    assert.match(await page.locator('#rows tr').last().innerText(), /Ожидает подбора/);

    await page.selectOption('#scenario', 'original');
    assert.equal(await page.locator('#payment').textContent(), 'Не оплачено');
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Скачать счёт PDF' }).click(),
    ]);
    assert.equal(download.suggestedFilename(), 'invoice-demo.pdf');
    assert.deepEqual(await readFile(await download.path()), await readFile(join(root, 'originals/invoice-demo.pdf')));
    await page.reload();
    await page.getByRole('heading', { name: 'Заявка №853933', exact: true }).waitFor();
    assert.equal(await page.locator('#scenario').inputValue(), 'original');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('mobile layout at 390 and 320 px retains all positions', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(origin);
    await page.locator('#rows tr').last().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const row = page.locator('#rows tr').first();
    const card = await row.boundingBox();
    for (const selector of ['.client-cell', '.offer-cell', '.shipping']) {
      const field = await row.locator(selector).boundingBox();
      assert.ok(field.width >= card.width - 28, selector + ' should span the card');
    }
    if (process.env.ORDERPOINT_SCREENSHOTS) await page.screenshot({ path: join(root, 'screenshots/mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    assert.equal(await page.locator('#rows tr').count(), 10);
    assert.equal(await page.locator('#rows tr').first().getByText('Труба ПВХ Sinikon', { exact: false }).isVisible(), true);
  } finally { await page.close(); }
});

test('recovers from JSON failure and reports a non-PDF response', async () => {
  const page = await browser.newPage();
  try {
    await page.route('**/order.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Не удалось открыть заявку' }).waitFor();
    await page.getByRole('button', { name: 'Повторить загрузку' }).click();
    await page.getByRole('heading', { name: 'Заявка №853933', exact: true }).waitFor();
    await page.route('**/invoice-demo.pdf', route => route.fulfill({ body: '<html>Ошибка</html>' }), { times: 1 });
    await page.getByRole('link', { name: 'Скачать счёт PDF' }).click();
    await page.getByText('Счёт недоступен. Попробуйте скачать его ещё раз.').waitFor();
  } finally { await page.close(); }
});
