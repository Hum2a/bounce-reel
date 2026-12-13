#!/usr/bin/env node
/**
 * Machine-readable catalogue for automation.
 *
 *   node scripts/catalogue.mjs songs
 *   node scripts/catalogue.mjs songs --safe-only
 *   node scripts/catalogue.mjs styles
 *   node scripts/catalogue.mjs themes
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, unlinkSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const kind = args.find((a) => !a.startsWith('--')) ?? 'songs';
const safeOnly = args.includes('--safe-only');

const probe = `
import { listSongs } from '../src/notes.ts';
import { styleRegistry } from '../src/styles/registry.ts';
import { BACKGROUND_THEMES } from '../src/themes.ts';

const kind = process.env.CATALOGUE_KIND ?? 'songs';
const safeOnly = process.env.CATALOGUE_SAFE_ONLY === '1';

if (kind === 'songs') {
  console.log(JSON.stringify(listSongs({ safeOnly }), null, 2));
} else if (kind === 'styles') {
  console.log(
    JSON.stringify(
      styleRegistry.list().map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        params: s.params,
      })),
      null,
      2,
    ),
  );
} else if (kind === 'themes') {
  console.log(
    JSON.stringify(
      BACKGROUND_THEMES.map((t) => ({ id: t.id, label: t.label, blurb: t.blurb })),
      null,
      2,
    ),
  );
} else {
  console.error('Unknown kind: ' + kind + ' (use songs|styles|themes)');
  process.exit(1);
}
`;

const tmp = path.join(__dirname, `.catalogue-probe-${process.pid}.mts`);
writeFileSync(tmp, probe);

const viteNode = path.join(root, 'node_modules', '.bin', 'vite-node');
const result = spawnSync(viteNode, [tmp], {
  cwd: root,
  env: {
    ...process.env,
    CATALOGUE_KIND: kind,
    CATALOGUE_SAFE_ONLY: safeOnly ? '1' : '0',
  },
  encoding: 'utf8',
});

try {
  unlinkSync(tmp);
} catch {
  /* ignore */
}

if (result.status !== 0) {
  process.stderr.write(result.stderr || result.stdout || 'catalogue failed\n');
  process.exit(result.status ?? 1);
}
process.stdout.write(result.stdout);
