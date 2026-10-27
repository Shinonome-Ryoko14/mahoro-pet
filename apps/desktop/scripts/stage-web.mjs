// Copy the built web app into apps/desktop/webdist so Electron can load it from disk.
import { cp, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const from = resolve(here, '../../web/dist');
const to = resolve(here, '../webdist');

await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });
console.info(`Copied ${from} -> ${to}`);
