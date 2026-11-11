/**
 * Browser-level smoke test for the Electron shell UI (no native window required).
 *
 * It injects a mock `window.mahoroDesktop` bridge, then verifies:
 * - the small floating menu button and hidden-by-default toolbar
 * - settings close button
 * - scale -> `window.setSize` IPC with bottom-center anchoring
 * - right-click menu skin switching
 * - wheel skin switching
 *
 * Usage: pnpm test:ui:mock [url]   (requires a running preview, default :5173)
 */
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';

async function main(): Promise<void> {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 460, height: 820 } });

  await page.addInitScript(`
    window.__cmds = [];
    window.mahoroDesktop = {
      platform: ${JSON.stringify({
        platform: 'win32',
        sessionType: 'unknown',
        transparentWindow: true,
        alwaysOnTop: true,
        clickThrough: true,
        globalMouse: true,
        tray: true,
        notes: [],
      })},
      send: function (command) { window.__cmds.push(command); },
      onEvent: function () { return function () {}; },
      getGlobalMouse: function () { return Promise.resolve(null); },
      saveSetting: function () { return Promise.resolve(); },
      loadSetting: function () { return Promise.resolve(null); }
    };
  `);

  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pet-stage[data-ready="true"]', { timeout: 60_000 });
  await page.waitForTimeout(800);

  if ((await page.locator('.app.is-electron').count()) !== 1)
    throw new Error('not in electron mode');
  if ((await page.locator('.floating-menu-button').count()) !== 1)
    throw new Error('no floating button');
  if ((await page.locator('.topbar').evaluate((el) => getComputedStyle(el).opacity)) !== '0') {
    throw new Error('toolbar should start hidden');
  }

  await page.locator('.floating-menu-button').click();
  await page.waitForTimeout(250);
  if (!(await page.locator('.app').getAttribute('class'))?.includes('toolbar-open')) {
    throw new Error('floating button did not open the toolbar');
  }

  await page.locator('.topbar .icon-button').last().click();
  await page.waitForSelector('.settings-panel');
  await page.locator('input[type="range"]').fill('1.2');
  await page.waitForTimeout(150);
  const commands = (await page.evaluate(
    () => (window as unknown as { __cmds: unknown[] }).__cmds,
  )) as {
    type?: string;
    anchor?: string;
  }[];
  const resize = commands.find((command) => command.type === 'window.setSize');
  if (!resize || resize.anchor !== 'bottom-center')
    throw new Error('scale did not request window resize');

  await page.locator('.settings-panel header .icon-button').click();
  await page.waitForTimeout(200);
  if ((await page.locator('.settings-panel').count()) !== 0)
    throw new Error('settings × did not close');

  const canvas = await page.locator('.pet-canvas').boundingBox();
  if (!canvas) throw new Error('no canvas');
  await page.mouse.click(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.4, {
    button: 'right',
  });
  await page.waitForSelector('.context-menu');
  await page.locator('.context-menu-item', { hasText: 'Little Mahoro' }).click();
  await page.waitForTimeout(2000);
  const label = await page.locator('.pet-canvas').getAttribute('aria-label');
  if (!label?.includes('Little Mahoro'))
    throw new Error(`context menu did not switch skin: ${label}`);

  await page.mouse.move(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(2000);
  const label2 = await page.locator('.pet-canvas').getAttribute('aria-label');
  if (label2 === label) throw new Error('wheel did not switch skin');

  // Reload: the last skin and the 1.2× scale must be restored from the web storage cache, and
  // restoring the scale must not send another resize command on startup.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pet-stage[data-ready="true"]', { timeout: 60_000 });
  await page.waitForTimeout(500);
  const restoredLabel = await page.locator('.pet-canvas').getAttribute('aria-label');
  if (restoredLabel !== label2) throw new Error(`skin was not persisted: ${restoredLabel}`);
  const startupCommands = (await page.evaluate(
    () => (window as unknown as { __cmds: unknown[] }).__cmds,
  )) as { type?: string }[];
  if (startupCommands.some((command) => command.type === 'window.setSize')) {
    throw new Error('startup restore should not resize the window again');
  }

  await page.locator('.floating-menu-button').click();
  await page.waitForTimeout(150);
  await page.locator('.topbar .icon-button').last().click();
  await page.waitForSelector('.settings-panel');
  const restoredScale = Number(await page.locator('input[type="range"]').inputValue());
  if (Math.abs(restoredScale - 1.2) > 0.001) {
    throw new Error(`scale was not persisted: ${restoredScale}`);
  }

  if (pageErrors.length > 0) throw new Error(`page errors: ${pageErrors.join('; ')}`);
  console.info('electron UI mock smoke: OK');
  await browser.close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
