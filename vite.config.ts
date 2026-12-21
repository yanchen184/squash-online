import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CRAZYGAMES_SDK = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

/** CrazyGames 建置：入口換成 boot-crazygames.ts，並在它之前載入 CrazyGames SDK */
function crazyGamesEntry(): Plugin {
  return {
    name: 'crazygames-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const entry = '<script type="module" src="/src/main.ts"></script>';
        if (!html.includes(entry)) throw new Error('index.html entry script not found');
        return html.replace(entry, `<script src="${CRAZYGAMES_SDK}"></script>\n  <script type="module" src="/src/boot-crazygames.ts"></script>`);
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const crazy = mode === 'crazygames';
  const input: Record<string, string> = { main: resolve(import.meta.dirname, 'index.html') };
  if (!crazy) input.artPreview = resolve(import.meta.dirname, 'art-preview/index.html');
  return {
    base: crazy ? './' : '/',
    plugins: crazy ? [crazyGamesEntry()] : [],
    build: {
      target: 'es2022',
      outDir: crazy ? 'dist-crazygames' : 'dist',
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        input,
      },
    },
    server: { port: 4417, strictPort: true },
    test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 },
  };
});
