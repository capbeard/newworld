import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://newworld.example.com',
  output: 'static',
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()]
  }
});
