import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { deals } from '../black-friday-deal-finder-01-kit/starter/app/data.js';

assert.equal(process.platform, 'linux');
const osRelease = await readFile('/etc/os-release', 'utf8');
assert.match(osRelease, /^ID=ubuntu$/m);
const output = new URL('./output/', import.meta.url);
await mkdir(output);
const origin = 'http://127.0.0.1:8765';
const server = spawn(process.execPath, ['black-friday-deal-finder-01-kit/starter/serve.ts', '--port', '8765'], { stdio: 'inherit' });
const report = {
  site: 'Official starter, tested on loopback',
  commit: process.env.GITHUB_SHA,
  run: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT,
  utc: new Date().toISOString(),
  ubuntu: osRelease.match(/^PRETTY_NAME="(.+)"/m)[1],
  node: process.version,
  playwright: createRequire(import.meta.url)('playwright/package.json').version,
  display: 'Headed desktop Chromium on Xvfb. Phone uses viewport and touch emulation.',
  captures: [], notices: []
};
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    assert.equal(server.exitCode, null, 'Local server stopped');
    if (await fetch(origin).then(r => r.ok).catch(() => false)) { ready = true; break; }
    await delay(100);
  }
  assert(ready);
  browser = await chromium.launch({ headless: false });
  report.chromium = browser.version();
  report.executable = basename(chromium.executablePath());
  const failures = [];
  for (const [width, height, phone] of [[1280, 800, false], [390, 844, true]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone,
      serviceWorkers: 'block'
    });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      failures.push('Non-local request');
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', () => failures.push('Uncaught script error'));
    page.on('console', message => {
      if (!['error', 'assert'].includes(message.type())) return;
      if (message.location().url === origin + '/favicon.ico' && message.text().includes('404')) {
        report.notices.push('Browser requested optional favicon, returned 404');
      } else failures.push('Console error');
    });
    page.on('requestfailed', () => failures.push('Request failed'));
    page.on('response', r => { if (r.status() >= 400 && r.url() !== origin + '/favicon.ico') failures.push('HTTP ' + r.status()); });
    await page.goto(origin);
    const identity = await page.evaluate(() => ({ platform: navigator.platform, userAgent: navigator.userAgent }));
    assert.match(identity.platform, /^Linux/);
    assert.doesNotMatch(identity.userAgent, /Android|HeadlessChrome/);
    report.browserIdentity = identity;
    const rows = page.locator('.deals a');
    const search = page.getByRole('searchbox');
    async function layout() {
      assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollWidth]), [width, height, width]);
    }
    async function capture(name) {
      await layout();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const bytes = await page.screenshot({ type: 'png' });
      assert.equal(bytes.readUInt32BE(16), width);
      assert.equal(bytes.readUInt32BE(20), height);
      assert(bytes.length <= 256 * 1024);
      await writeFile(new URL(name, output), bytes, { flag: 'wx' });
      report.captures.push({ name, width, height, phoneEmulation: phone, url: page.url(),
        bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
    assert.equal(await rows.count(), deals.length);
    if (!phone) await capture('1-list.png');
    for (const query of [deals[0].title, deals[0].store, deals[0].category, 'no such listing', '']) {
      await search.fill(query.toUpperCase());
      const matches = deals.filter(d => [d.title, d.store, d.category].join(' ').toLowerCase().includes(query.toLowerCase()));
      assert.deepEqual(await rows.allTextContents(), matches.map(d => d.title));
      if (!matches.length) assert.equal(await page.locator('.deals').innerText(), 'No deal matches.');
    }
    for (const deal of deals) {
      await page.getByRole('link', { name: deal.title, exact: true }).click();
      await page.getByRole('heading', { name: deal.title, exact: true }).waitFor();
      assert.equal(await page.getByRole('link', { name: 'Find it at ' + deal.store }).getAttribute('href'), deal.url);
      const details = await page.locator('dd').allTextContents();
      assert.deepEqual(details.slice(0, 2), [deal.store, deal.category]);
      assert.equal(details[2], '$' + deal.price + ', usually $' + deal.was + ' (' + Math.round((1 - deal.price / deal.was) * 100) + '% off)');
      assert(details[3].endsWith(' UTC'));
      assert.equal(details[4], deal.source);
      await layout();
      if (deal === deals[0] && phone) await capture('3-phone-detail.png');
      if (deal === deals[2] && !phone) await capture('2-desktop-detail.png');
      await page.getByRole('link', { name: 'All deals' }).click();
      await search.waitFor();
    }
    await page.goto(origin + '/#/deal/nonexistent-id');
    await page.getByRole('heading', { name: 'Not found' }).waitFor();
    await page.getByRole('link', { name: 'See all deals' }).click();
    await search.waitFor();
    assert.equal(await rows.count(), deals.length);
    await context.close();
  }
  assert.deepEqual(failures, []);
  const verifier = await browser.newPage();
  for (const capture of report.captures) {
    const file = await readFile(new URL(capture.name, output));
    assert.equal(createHash('sha256').update(file).digest('hex'), capture.sha256);
    const decoded = await verifier.evaluate(async data => {
      const blob = await (await fetch('data:image/png;base64,' + data)).blob();
      const image = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      let dark = 0;
      let light = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] < 120 && pixels[i + 1] < 120 && pixels[i + 2] < 120) dark++;
        if (pixels[i] > 230 && pixels[i + 1] > 230 && pixels[i + 2] > 230) light++;
      }
      return { width: image.width, height: image.height, dark, light };
    }, file.toString('base64'));
    assert.equal(decoded.width, capture.width);
    assert.equal(decoded.height, capture.height);
    assert(decoded.dark > 1000 && decoded.light > 1000, 'Blank or unreadable capture');
  }
  report.dealsTestedPerViewport = deals.length;
  console.log(JSON.stringify(report));
  await writeFile(new URL('environment.json', output), JSON.stringify(report, null, 2) + '\n');
} finally {
  server.kill();
  await browser?.close();
}
