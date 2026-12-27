/* global document, window, localStorage */
// Run after pnpm build:desktop. Use a fresh Electron profile, never the user's data.
import { _electron as electron } from 'playwright';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdtemp, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = resolve('apps/desktop');
const require = createRequire(resolve(root, 'package.json'));
await mkdir('test-results', { recursive: true });
const profile = await mkdtemp(resolve('test-results/bench-'));
const app = await electron.launch({
  executablePath: require('electron'),
  args: ['--user-data-dir=' + profile, root],
  env: { ...process.env, MAHORO_DEV_SERVER: '' },
});
try {
  const page = await app.firstWindow();
  const errors = [];
  // Never send test turns or delete data on a developer's running AI service.
  const requests = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/chat/stream')) {
      requests.push(request.postDataJSON());
      const control = { emotion: 'happy', gesture: 'wave', intensity: 0.7 };
      const events = [
        { type: 'meta', turnId: 'bench', fallback: true, ...control },
        { type: 'delta', text: 'test reply' },
        { type: 'done', text: 'test reply', ...control },
      ];
      await route.fulfill({
        contentType: 'text/event-stream',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''),
      });
      return;
    }
    await route.fulfill({
      json: url.pathname.endsWith('/health') ? { provider: 'mock', mock: true } : [],
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const ready = async () => {
    await page.waitForSelector('.pet-stage[data-ready="true"]', { timeout: 30000 });
  };
  const snapshot = () => page.evaluate(() => window.__mahoroDebug?.());
  const metrics = () =>
    app.evaluate(({ app }) =>
      app.getAppMetrics().map((m) => ({
        type: m.type,
        cpu: m.cpu.percentCPUUsage,
        workingMiB: Math.round(m.memory.workingSetSize / 1024),
      })),
    );
  await ready();
  await page.waitForTimeout(2700);
  await metrics();
  async function sample(label) {
    await page.waitForTimeout(2600);
    const { state, fps, targetFps, model } = await snapshot();
    const processes = await metrics();
    console.info(
      JSON.stringify({ label, state, fps, targetFps, motion: model.motionGroup, processes }),
    );
  }
  await sample('initial');
  const measureAnchor = async () => {
    await page.waitForSelector('.speech-bubble');
    await page.waitForTimeout(500);
    const position = await page.evaluate(() => {
      const canvas = document.querySelector('.pet-canvas').getBoundingClientRect();
      const bubble = document.querySelector('.speech-bubble').getBoundingClientRect();
      const head = window.__mahoroDebug().model.headTop;
      return { head, gap: canvas.top + canvas.height * head - bubble.bottom, top: bubble.top };
    });
    assert.ok(
      position.head > 0 && position.top > 0 && position.gap >= 7 && position.gap <= 29,
      JSON.stringify(position),
    );
    return position.head;
  };
  const adultTop = await measureAnchor();
  await page.waitForFunction(() => window.__mahoroDebug?.()?.model?.overlapCount > 0, null, {
    timeout: 25000,
  });
  const original = await page.evaluate(() => localStorage.getItem('mahoro.session.mahoro'));
  assert.ok(original);
  await page.reload();
  await ready();
  assert.equal(await page.evaluate(() => localStorage.getItem('mahoro.session.mahoro')), original);
  await page.locator('.floating-menu-button').click();
  await page.locator('.topbar .icon-button').last().click();
  await page.getByText('打开动作实验室').click();
  await page.locator('#lab-motion').selectOption({ index: 0 });
  await page.getByText('播放', { exact: true }).click();
  await page.locator('#lab-face').selectOption({ index: 1 });
  await page.locator('#lab-weight').fill('0.42');
  await page.locator('#lab-parameter').selectOption({ label: 'ParamAngleX' });
  await page.getByLabel('参数值').fill('12');
  await page.waitForFunction(
    () => {
      const d = window.__mahoroDebug?.();
      return d?.model?.moodWeight === 0.42 && Math.abs(d.parameters.headX - 12) < 0.25;
    },
    null,
    { timeout: 5000 },
  );
  await page.screenshot({ path: resolve('test-results/motion-lab.png') });
  await page.getByLabel('关闭预览').click();
  await page.waitForFunction(
    () => Math.abs(window.__mahoroDebug?.()?.parameters.headX - 12) > 0.25,
  );
  await page.getByLabel('Show chat').click();
  for (const question of ['first message', 'second message']) {
    const input = page.locator('.chat-input textarea');
    await input.fill(question);
    await input.press('Enter');
    await page.waitForFunction(
      (count) => document.querySelectorAll('.role-assistant .chat-role').length === count,
      question === 'first message' ? 1 : 2,
      { timeout: 5000 },
    );
  }
  assert.equal(requests.length, 2);
  assert.equal(requests[0].sessionId, original);
  assert.ok(requests[0].skinId);
  assert.deepEqual(requests[0].history, []);
  assert.deepEqual(
    requests[1].history.map((m) => m.content),
    ['first message', 'test reply'],
  );
  await page.getByText('AI 连接失败 · 本次为模拟回复').waitFor();
  await page.getByLabel('Hide chat').click();
  await page.locator('.topbar .icon-button').last().click();
  await page.getByText('新建会话', { exact: true }).click();
  assert.notEqual(
    await page.evaluate(() => localStorage.getItem('mahoro.session.mahoro')),
    original,
  );
  await page.getByLabel('Close settings').click();
  await page.locator('.floating-menu-button').click();
  console.info('Chat history, fallback, new session passed');
  console.info('Overlap, session persistence and motion lab passed');
  const box = await page.locator('.pet-canvas').boundingBox();
  assert.ok(box);
  const x = box.x + box.width / 2,
    y = box.y + box.height * 0.4;
  await page.mouse.click(x, y, { button: 'right' });
  await page.waitForSelector('.context-menu');
  await page.waitForTimeout(200);
  assert.notEqual((await snapshot()).state, 'react', 'right click caused tap');
  await page.locator('.context-menu-item[title*="Little Mahoro"]').click();
  await page.waitForSelector('.pet-canvas[aria-label*="Little Mahoro"]');
  await ready();
  const childTop = await measureAnchor();
  assert.ok(childTop > adultTop + 0.035, 'bubble did not move to the shorter character');
  await page.waitForFunction(
    () => {
      const d = window.__mahoroDebug().parameters;
      return d.eyeLOpen < 0.01 && d.eyeROpen < 0.01;
    },
    null,
    { timeout: 14000 },
  );
  await page.waitForFunction(
    () => {
      const d = window.__mahoroDebug().parameters;
      return (
        d.eyeLOpen > 0.55 && d.eyeROpen > 0.55 && Math.abs(d.mouthForm) < 0.01 && d.mouthOpen < 0.01
      );
    },
    null,
    { timeout: 6000 },
  );
  console.info('Child blink, recovery and speech anchors passed', { adultTop, childTop });
  await page.mouse.move(x, y);
  const count = Number(process.env.MAHORO_BENCH_SWITCHES || 10);
  for (let i = 0; i < count; i++) {
    const label = await page.locator('.pet-canvas').getAttribute('aria-label');
    await page.waitForTimeout(350);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(
      (previous) => document.querySelector('.pet-canvas')?.getAttribute('aria-label') !== previous,
      label,
      { timeout: 6000 },
    );
    await ready();
    if ((i + 1) % 10 === 0) await sample('switch ' + (i + 1));
  }
  await page.waitForTimeout(1800);
  await metrics();
  await sample('after ' + (count + 1) + ' changes');
  await page.mouse.click(x, y);
  await page.waitForFunction(() => window.__mahoroDebug?.()?.state === 'react', null, {
    timeout: 3000,
  });
  const seconds = Number(process.env.MAHORO_BENCH_SECONDS || 0);
  if (seconds > 0) {
    // Leave the final outfit loaded through long quiet periods and sample native memory.
    const start = Date.now();
    const end = start + 1000 * seconds;
    while (Date.now() < end) {
      await page.waitForTimeout(Math.min(30000, Math.max(0, end - Date.now())));
      const before = (await snapshot()).model.lookCalls;
      await sample('elapsed ' + Math.round((Date.now() - start) / 1000) + 's');
      const debug = await snapshot();
      assert.ok(debug.model.loaded && debug.model.lookCalls > before, 'animation stalled');
      assert.ok(Number.isFinite(debug.model.headTop), 'invalid model projection');
      assert.equal(await page.locator('.pet-canvas').count(), 1);
      assert.deepEqual(errors, []);
    }
  }
  if (process.env.MAHORO_BENCH_IDLE) {
    await page.waitForTimeout(Number(process.env.MAHORO_BENCH_IDLE) * 1000);
    await sample('quiet');
  }
  assert.deepEqual(errors, []);
  console.info('Desktop checks passed');
} finally {
  await app.close();
}
