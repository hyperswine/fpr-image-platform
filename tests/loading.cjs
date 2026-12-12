// Read-only smoke test. Requires Playwright Chromium and a gallery with an album.
// node tests/loading.cjs http://127.0.0.1:6721
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.argv[2];
assert(base, 'Pass an image platform URL with a public album');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(30000);

  // Hold image responses and live updates independently so fast loopback runs
  // also exercise the transition between the two loading states.
  let releaseImages, releaseFrames;
  let imageGate = new Promise(resolve => { releaseImages = resolve; });
  let frameGate = Promise.resolve();
  let failImages = false;
  await page.route('**/o/**', async route => {
    await imageGate;
    if (failImages) await route.abort();
    else await route.continue();
  });
  let connected;
  const ready = new Promise(resolve => { connected = resolve; });
  await page.routeWebSocket('**/ws?*', socket => {
    const upstream = socket.connectToServer();
    upstream.onMessage(async frame => {
      await frameGate;
      socket.send(frame);
      connected();
    });
  });

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const photo = page.locator('[data-photo]:has(img)').first();
  const animation = () => photo.evaluate(el => getComputedStyle(el, '::before').animationName);
  await photo.waitFor();
  await photo.scrollIntoViewIfNeeded();
  assert.equal(await animation(), 'ip-sweep');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await animation(), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  releaseImages();
  await photo.locator('img[data-ready=ok]').waitFor();
  assert.equal(await animation(), 'none');
  await Promise.race([ready, page.waitForTimeout(10000).then(() => { throw Error('live socket timeout'); })]);

  await page.getByRole('button', {name: 'Diagnostics'}).click();
  await page.locator('[data-diagnostics=on]').waitFor();
  const notice = page.locator('#ip-loading');
  const album = page.locator('a[href^="/a/"]').first();
  const albumPath = await album.getAttribute('href');
  frameGate = new Promise(resolve => { releaseFrames = resolve; });
  imageGate = new Promise(resolve => { releaseImages = resolve; });
  await album.click();
  await notice.waitFor();
  assert.match(await notice.textContent(), /Server response · [0-9.]+ s/);
  releaseFrames();
  await page.locator('[data-screen="' + albumPath + '"]').waitFor();
  await notice.waitFor({ state: 'hidden' });
  assert.equal(await animation(), 'ip-sweep');
  await page.waitForFunction(() => document.querySelector('[data-photo][data-detail]'));
  releaseImages();
  await photo.locator('img[data-ready=ok]').waitFor();

  failImages = true;
  await page.locator('[data-preview-src]').first().click();
  const stage = page.locator('dialog[open] [data-preview-stage]');
  await stage.locator('img[data-ready=error]').waitFor();
  assert.match(await stage.evaluate(el => getComputedStyle(el, '::after').content), /failed to load/);
  await page.keyboard.press('Escape');
  failImages = false;
  await page.locator('a[href^="/i/"]').first().click();
  await page.locator('[data-viewer-stage] img[data-ready=ok]').waitFor();
  await notice.waitFor({ state: 'hidden' });
  await page.goBack();
  await page.locator('[data-screen="' + albumPath + '"]').waitFor();
  await notice.waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('Gallery, reduced motion, delayed navigation, album, failed preview, viewer and back passed');
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
