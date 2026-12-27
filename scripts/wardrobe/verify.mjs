/* global window, document */
// Run after building the desktop app. Uses a fresh profile and no AI service.
import { _electron as electron } from 'playwright';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = resolve('apps/desktop');
const require = createRequire(resolve(root, 'package.json'));
const recipes = JSON.parse(await readFile(new URL('./recipes.json', import.meta.url), 'utf8'));
await mkdir('test-results', { recursive: true });
const profile = await mkdtemp(resolve('test-results/outfits-'));
const app = await electron.launch({
  executablePath: require('electron'),
  args: ['--user-data-dir=' + profile, root],
  env: { ...process.env, MAHORO_DEV_SERVER: '' },
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (route) => route.fulfill({ json: [] }));
  const ready = () => page.waitForSelector('.pet-stage[data-ready="true"]', { timeout: 30000 });
  await ready();
  await page.locator('.floating-menu-button').click();
  const selector = page.getByRole('combobox', { name: '换装' });
  await selector.waitFor();
  const cards = [];
  for (const { id, base, displayName } of recipes) {
    await selector.selectOption(id);
    await page.waitForSelector('.pet-canvas[aria-label^="' + displayName + '"]');
    await ready();
    const child = base === 'child_casual_spring';
    await page.waitForFunction(() => window.__mahoroDebug?.().model.headTop > 0);
    const form = await page.evaluate(() => window.__mahoroDebug().model.form);
    assert.equal(form, child ? 'child' : 'adult');
    const canvas = page.locator('.pet-canvas');
    const box = await canvas.boundingBox();
    const cx = box.x + box.width / 2;
    await page.mouse.move(cx, box.y + box.height * 0.45);
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => window.__mahoroDebug().parameters.eyeLOpen > 0.6, null, {
      timeout: 6500,
    });
    if (['iris_yukata', 'plum_kimono', 'moon_pajamas', 'child_maid'].includes(id)) {
      const hidden = await page.addStyleTag({
        content: '.bubble-slot,.toast,.topbar,.floating-menu-button {opacity:0!important;}',
      });
      const png = await page.screenshot({
        path: 'test-results/' + id + '.png',
        omitBackground: true,
      });
      cards.push({
        name: displayName.replace('Mahoro - ', ''),
        url: 'data:image/png;base64,' + png.toString('base64'),
      });
      await hidden.evaluate((style) => style.remove());
    }
    const top = await page.evaluate(() => window.__mahoroDebug().model.headTop);
    await page.mouse.click(cx, box.y + box.height * (top + 0.045));
    await page.waitForFunction(() => window.__mahoroDebug().state === 'react', null, {
      timeout: 3000,
    });
    console.info(id, form, 'OK');
  }
  assert.deepEqual(errors, []);
  assert.equal(cards.length, 4);
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1200, 680),
  );
  await page.setContent(
    `<style>
body{margin:0;background:#f4f6e9;font-family:"Microsoft YaHei",sans-serif;color:#17554f;padding:30px 38px}
header{font:italic bold 32px Georgia;margin-bottom:18px}
header span{font:14px sans-serif;letter-spacing:4px;margin-left:16px}
main{display:flex;gap:16px}
article{border:1px solid #fff;border-radius:22px;width:267px;height:556px;position:relative;overflow:hidden;background:linear-gradient(#deeef4,#eef5f4)}
article:nth-child(2){background:linear-gradient(#f1dedc,#fff7ea)}
article:nth-child(3){background:linear-gradient(#e5e1f6,#fff2f6)}
article:nth-child(4){background:linear-gradient(#cfe8e6,#edf4e5)}
img{height:696px;position:absolute;bottom:47px;left:50%;transform:translateX(-50%)}
b{position:absolute;inset:auto 0 0;background:#fffdf4;text-align:center;line-height:58px;font-size:19px;letter-spacing:2px}
</style><header>Mahoro<span>四季衣橱</span></header><main>` +
      cards
        .map((c) => '<article><img src="' + c.url + '"><b>' + c.name + '</b></article>')
        .join('') +
      '</main>',
  );
  await page.evaluate(() => Promise.all(Array.from(document.images, (im) => im.decode())));
  await page.screenshot({ path: 'test-results/wardrobe.png' });
} finally {
  await app.close();
}
