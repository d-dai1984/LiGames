import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

const runtimeEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
const enableHttps =
  runtimeEnv?.VITE_HTTPS === 'true' || runtimeEnv?.VITE_HTTPS === '1';

export default defineConfig({
  base: './',
  plugins: enableHttps ? [react(), basicSsl()] : [react()],
  server: {
    host: true,
    port: enableHttps ? 5174 : 5173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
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
