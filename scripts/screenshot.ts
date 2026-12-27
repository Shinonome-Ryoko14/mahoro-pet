/**
 * Headless visual smoke test: loads the web preview, waits for the Live2D canvas, and captures
 * screenshots of idle, pointer-follow and a skin switch.
 *
 * Usage: pnpm screenshot [url] [outDir]
 * Requires: pnpm exec playwright install chromium
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const outDir = resolve(process.argv[3] ?? 'test-results/screenshots');

async function main(): Promise<void> {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--disable-gpu-sandbox',
      '--no-sandbox',
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });

  const logs: string[] = [];
  page.on('console', (message) => {
    const line = `[${message.type()}] ${message.text()}`;
    logs.push(line);
    if (message.type() === 'error' || message.type() === 'warning') console.info(line);
  });
  page.on('pageerror', (error) => {
    logs.push(`[pageerror] ${error.message}`);
    console.error('[pageerror]', error.message);
  });

  console.info(`opening ${url}`);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.pet-canvas', { timeout: 20_000 });
  await page.waitForFunction(() => !document.querySelector('.pet-loading'), null, {
    timeout: 60_000,
  });
  await page.waitForTimeout(2500);

  const canvas = page.locator('.pet-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no bounding box');

  await page.screenshot({ path: resolve(outDir, '01-idle.png') });

  // Move the pointer towards the upper-right of the canvas to trigger eye/head follow.
  await page.mouse.move(box.x + box.width * 0.82, box.y + box.height * 0.22, { steps: 20 });
  await page.waitForTimeout(1200);
  const follow = (await page.evaluate(() => window.__mahoroDebug?.())) as
    { look?: { eyeX?: number }; state?: string } | null | undefined;
  if (!follow?.look || (follow.look.eyeX ?? 0) < 0.1) {
    throw new Error(`pointer follow did not move the model: ${JSON.stringify(follow)}`);
  }
  await page.screenshot({ path: resolve(outDir, '02-follow.png') });

  // Tap the head, then wait for the reaction motion.
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.16);
  await page.waitForTimeout(500);
  const tap = (await page.evaluate(() => window.__mahoroDebug?.())) as
    { state?: string; expression?: string } | null | undefined;
  if (tap?.state !== 'react') {
    throw new Error(`tap did not enter react state: ${JSON.stringify(tap)}`);
  }
  await page.screenshot({ path: resolve(outDir, '03-tap-head.png') });

  // Right-click menu.
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45, { button: 'right' });
  await page.waitForSelector('.context-menu', { timeout: 5_000 });
  await page.screenshot({ path: resolve(outDir, '04-context-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.context-menu', { state: 'detached', timeout: 5_000 });

  // Wheel skin switching.
  const activeBefore = await page.locator('.skin-picker select').inputValue();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(800);
  const activeAfter = await page.locator('.skin-picker select').inputValue();
  if (activeAfter === activeBefore) {
    throw new Error(`wheel did not switch skins (${activeBefore})`);
  }
  await page.locator('.skin-picker select').selectOption('casual_spring');
  await page.waitForSelector('.pet-stage[data-ready="true"]', { timeout: 60_000 });
  await page.waitForTimeout(800);

  // Optional full-stack chat check when the AI service is running.
  const aiText = (await page.locator('.ai-status').innerText()).toLowerCase();
  if (!aiText.includes('离线')) {
    const input = page.locator('.chat-input textarea');
    await input.fill('你好');
    await input.press('Enter');
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.chat-message.role-assistant p')].some(
          (element) =>
            !element.classList.contains('thinking') &&
            (element.textContent ?? '').trim().length > 0,
        ),
      null,
      { timeout: 30_000 },
    );
    const reply = await page
      .locator('.chat-message.role-assistant p:not(.thinking)')
      .last()
      .innerText();
    if (!reply.trim()) throw new Error('empty assistant reply');
    console.info(`chat reply: ${reply.slice(0, 80)}`);
    await page.screenshot({ path: resolve(outDir, '05-chat.png') });
  }

  // Switch to the winter uniform skin and wait for the new model.
  const skinButton = page.locator('.skin-picker option[value=school_winter_hs_2nd]');
  if (await skinButton.count()) {
    await page.locator('.skin-picker select').selectOption('school_winter_hs_2nd');
    await page.waitForSelector('.pet-loading', { timeout: 15_000 }).catch(() => undefined);
    await page.waitForFunction(() => !document.querySelector('.pet-loading'), null, {
      timeout: 60_000,
    });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: resolve(outDir, '06-winter.png') });
  }

  const state = await page.evaluate(() => ({
    ai: document.querySelector('.ai-status')?.textContent,
    state: document.querySelector('.state-badge')?.textContent,
    fps: document.querySelector('.fps-badge')?.textContent,
    warnings: document.querySelectorAll('.warning-list li').length,
  }));
  console.info('status:', JSON.stringify(state));
  console.info(`screenshots written to ${outDir}`);
  console.info(`console lines: ${logs.length}`);

  await browser.close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
