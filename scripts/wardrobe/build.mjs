import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const character = path.join(root, 'characters/mahoro');
const manifest = path.join(character, 'character.json');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const check = process.argv.includes('--check');

function install({ id, base, displayName, layers, textures }, images) {
  const src = path.join(character, 'skins', base);
  const dest = path.join(character, 'skins', id);
  const pack = read(path.join(src, 'pack.json'));
  const model = read(path.join(src, pack.model));
  const caps = read(path.join(src, 'capabilities.json'));
  const originalTextures = model.FileReferences.Textures.map((name) =>
    path.resolve(src, 'runtime', name),
  );
  const files = textures.map((name) => 'Textures/' + name + '.png');
  model.FileReferences.Textures = files;
  model.MahoroLayers = layers;
  pack.id = 'mahoro.' + id;
  pack.displayName = displayName;
  pack.model = 'runtime/' + id + '.model3.json';
  pack.source = 'Local wardrobe variant of ' + base + '. Personal use only.';
  caps.warnings = caps.warnings.filter((s) => !s.startsWith('texture.webp:'));
  caps.generatedAt = new Date().toISOString();
  const pngs = textures.map((name) => Buffer.from(images[name], 'base64'));
  if (check || fs.existsSync(dest)) {
    const current = read(path.join(dest, 'pack.json'));
    assert.equal(current.id, pack.id);
    assert.equal(current.model, pack.model);
    const existing = read(path.join(dest, pack.model));
    assert.deepEqual(existing.MahoroLayers, layers);
    assert.deepEqual(existing.FileReferences.Textures, files);
    files.forEach((file, i) => {
      const actual = fs.readFileSync(path.join(dest, 'runtime', file));
      assert(actual.equals(pngs[i]), id + ' differs at ' + file + ' (left unchanged)');
    });
    console.info('Verified', id, files.length, 'textures and layer settings');
  } else {
    const temp = fs.mkdtempSync(dest + '-');
    fs.cpSync(path.join(src, 'runtime'), path.join(temp, 'runtime'), {
      recursive: true,
      filter: (file) =>
        !file.endsWith('.model3.json') && !originalTextures.includes(path.resolve(file)),
    });
    files.forEach((file, i) => fs.writeFileSync(path.join(temp, 'runtime', file), pngs[i]));
    write(path.join(temp, pack.model), model);
    write(path.join(temp, 'capabilities.json'), caps);
    write(path.join(temp, 'pack.json'), pack);
    fs.renameSync(temp, dest);
    console.info('Installed', id);
  }
  const data = read(manifest);
  const entry = { id, path: 'skins/' + id + '/pack.json', displayName, default: false };
  if (!data.skins.some((s) => s.id === id)) {
    assert(!check, 'Missing skin registration for ' + id);
    data.skins.push(entry);
    write(manifest, data);
  }
}

if (!process.versions.electron) {
  const desktop = createRequire(path.join(root, 'apps/desktop/package.json'));
  const profile = path.join(root, 'test-results/wardrobe-profile');
  const result = spawnSync(
    desktop('electron'),
    ['--user-data-dir=' + profile, fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    { stdio: 'inherit', windowsHide: true },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow } = await import('electron');
  app.whenReady().then(async () => {
    try {
      const win = new BrowserWindow({
        show: false,
        webPreferences: { backgroundThrottling: false },
      });
      await win.loadFile(path.join(here, 'render.html'));
      for (const recipe of read(path.join(here, 'recipes.json'))) {
        const images = await win.webContents.executeJavaScript(
          'window.render(' + JSON.stringify(recipe) + ')',
        );
        install(recipe, images);
      }
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
}
