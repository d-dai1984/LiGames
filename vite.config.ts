import { defineConfig } from 'vitest/config';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

const runtimeEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
const enableHttps =
  runtimeEnv?.VITE_HTTPS === 'true' || runtimeEnv?.VITE_HTTPS === '1';

const appBuildId = Date.now().toString(36);

const versionManifestPlugin = {
  name: 'version-manifest',
  generateBundle(this: {
    emitFile: (asset: {
      type: 'asset';
      fileName: string;
      source: string;
    }) => void;
  }) {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ buildId: appBuildId }),
    });
  },
};

export default defineConfig({
  base: './',
  define: {
    __APP_BUILD_ID__: JSON.stringify(appBuildId),
  },
  plugins: enableHttps
    ? [react(), versionManifestPlugin, basicSsl()]
    : [react(), versionManifestPlugin],
  server: {
    host: true,
    port: enableHttps ? 5174 : 5173,
    proxy: {
      '/api': {
        target: runtimeEnv?.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        admin: path.resolve(import.meta.dirname, 'admin.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-core';
          }
          if (id.includes('node_modules/@react-three')) {
            return 'r3f-ecosystem';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/._*'],
  },
});
