const { chromium } = require('playwright');
const zlib = require('node:zlib');
(async () => {
  const [port, label, touch] = [process.argv[2], process.argv[3], process.argv[4] !== 'no-touch'];
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ hasTouch: touch, viewport: { width: 1280, height: 800 }, locale: 'en-US', serviceWorkers: 'block' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/activity#token=throwaway-proof`);
  await page.waitForTimeout(8000);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('openclaw:command-palette-open')));
  await page.getByRole('option', { name: 'Desktop', exact: true }).click();
  const panel = page.locator('openclaw-desktop-panel');
  await panel.locator("section[aria-label='Desktop']").waitFor();
  await page.waitForTimeout(3000);
  const connect = panel.getByRole('button', { name: 'Connect', exact: true });
  if (await connect.count()) await connect.first().click();
  const screen = panel.locator('.desktop-surface canvas');
  await screen.waitFor({ timeout: 20000 }).catch(async (e) => { await page.screenshot({ path: `${label}-fail.png` }); throw e; });
  await page.waitForTimeout(2000);
  const take = panel.getByRole('button', { name: 'Take control', exact: true });
  if (await take.count()) { await take.click(); await page.waitForTimeout(3000); }
  const measure = async (name) => {
    await page.waitForTimeout(800);
    const box = await screen.boundingBox();
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
    const clip = { x: x - 40, y: y - 40, width: 80, height: 80 };
    // The pointer is what differs in the patch under the mouse once the mouse has left it.
    await page.mouse.move(x + 120, y + 120); await page.waitForTimeout(700);
    const away = await page.screenshot({ clip });
    await page.mouse.move(x, y); await page.waitForTimeout(700);
    const here = await page.screenshot({ clip });
    await page.screenshot({ path: `${label}-${name}.png` });
    const diff = await page.evaluate(async ([a, b]) => {
      const load = async (s) => { const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); c.drawImage(bmp, 0, 0); return c.getImageData(0, 0, bmp.width, bmp.height).data; };
      const [p, q] = [await load(a), await load(b)];
      let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i+1] - q[i+1]) + Math.abs(p[i+2] - q[i+2]) > 30) n++;
      return n;
    }, [away.toString('base64'), here.toString('base64')]).catch((e) => e.message);
    require('node:fs').writeFileSync(`${label}-${name}-patch.png`, here);
    console.log(`${label} touch=${touch} view=${name} pointerPixels=${diff}`);
  };
  await measure('normal');
  await panel.locator('.desktop-fullscreen-button').click();
  await page.waitForFunction(() => document.fullscreenElement !== null);
  await measure('fullscreen');
  await panel.locator('.desktop-fullscreen-button').click();
  await page.waitForFunction(() => document.fullscreenElement === null);
  await measure('after-fullscreen');
  await panel.locator('.desktop-fullscreen-button').click();
  await page.waitForFunction(() => document.fullscreenElement !== null);
  await panel.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.waitForTimeout(1500);
  console.log(`${label} after disconnect in full screen: pointerCanvases=${await page.locator('body > canvas').count()} pageErrors=${errors.length} ${errors.join(' | ')}`);
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
