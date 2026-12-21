import { defineConfig } from 'tsup';

// The overlay is a static site: one script for the browser, served from site/ by GitHub Pages.
export default defineConfig({
  entry: { overlay: 'src/main.ts' },
  outDir: 'site',
  format: ['iife'],
  target: 'es2020',
  platform: 'browser',
  minify: true,
  sourcemap: false,
  clean: false,
  outExtension: () => ({ js: '.js' }),
});
