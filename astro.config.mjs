import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const resolvedAppVersion = String(process.env.POLARIS_APP_VERSION || pkg.version || '0.3.0')
  .trim()
  .replace(/^v/i, '');

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://polaris.finn199502.workers.dev',
  output: 'static',
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    define: {
      __APP_VERSION__: JSON.stringify(resolvedAppVersion)
    }
  }
});
