import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createReadStream, cpSync, existsSync, statSync } from 'node:fs';
import { extname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const charactersRoot = resolve(repoRoot, 'characters');

const MIME: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.moc3': 'application/octet-stream',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

function contentType(file: string): string {
  if (
    file.endsWith('.model3.json') ||
    file.endsWith('.motion3.json') ||
    file.endsWith('.exp3.json')
  ) {
    return 'application/json; charset=utf-8';
  }
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** Serve the local characters directory in dev and copy it into dist on build. */
function charactersPlugin(): Plugin {
  return {
    name: 'mahoro-characters',
    configureServer(server) {
      server.middlewares.use('/characters', (req, res, next) => {
        try {
          const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
          const filePath = normalize(resolve(charactersRoot, `.${urlPath}`));
          if (!filePath.startsWith(charactersRoot)) {
            res.statusCode = 403;
            res.end('forbidden');
            return;
          }
          if (!existsSync(filePath) || !statSync(filePath).isFile()) {
            next();
            return;
          }
          res.setHeader('Content-Type', contentType(filePath));
          res.setHeader('Cache-Control', 'no-cache');
          createReadStream(filePath).pipe(res);
        } catch (error) {
          next(error as Error);
        }
      });
    },
    closeBundle() {
      if (!existsSync(charactersRoot)) {
        console.warn('[mahoro] characters/ is missing; run pnpm import:models before building');
        return;
      }
      cpSync(charactersRoot, resolve(here, 'dist/characters'), { recursive: true });
    },
  };
}

export default defineConfig({
  base: './',
  envDir: repoRoot,
  plugins: [react(), charactersPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    fs: { allow: [repoRoot] },
  },
  build: {
    target: 'chrome120',
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
  },
  esbuild: {
    // The vendored Cubism framework relies on TypeScript's import elision (its official tsconfig
    // does not enable verbatimModuleSyntax). Keep that behavior for the vendor sources.
    tsconfigRaw: {
      compilerOptions: {
        verbatimModuleSyntax: false,
        useDefineForClassFields: true,
      },
    },
  },
});
