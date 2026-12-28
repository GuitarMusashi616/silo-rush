import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

/**
 * Online matches run the same simulation in both browsers, so both need the
 * same rules: a fingerprint of everything the simulation and its messages are made of.
 */
function simVersion(): string {
  const hash = createHash('sha256');
  for (const dir of ['src/core', 'src/data', 'src/net']) {
    const files = readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort();
    for (const f of files) hash.update(f).update(readFileSync(new URL(`${dir}/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  }
  return hash.digest('hex').slice(0, 10);
}

// `base: './'` keeps asset URLs relative, so the build works from any
// GitHub Pages path (https://<user>.github.io/<repo>/) without configuration.
export default defineConfig({
  base: './',
  define: { __SIM_VERSION__: JSON.stringify(simVersion()) },
  plugins: [preact()],
  test: {
    environment: 'node',
  },
});
