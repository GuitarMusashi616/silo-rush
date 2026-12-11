import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// `base: './'` keeps asset URLs relative, so the build works from any
// GitHub Pages path (https://<user>.github.io/<repo>/) without configuration.
export default defineConfig({
  base: './',
  plugins: [preact()],
  test: {
    environment: 'node',
  },
});
