#!/usr/bin/env node
/**
 * Deterministic seed auto-scorer CLI — PRJ-2381.
 *
 *   npm run score:seeds -- --style classic --song twinkle --count 8
 */
import { spawnSync } from 'node:child_process';
import { unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const style = getArg('--style', 'classic');
const song = getArg('--song', 'twinkle');
const count = getArg('--count', '8');

const probe = `
import { requireSongById } from '../src/notes.ts';
import { searchBestSeed } from '../src/export/seedScorer.ts';

const styleId = process.env.SCORE_STYLE ?? 'classic';
const songId = process.env.SCORE_SONG ?? 'twinkle';
const count = Math.max(1, Math.min(50, Number(process.env.SCORE_COUNT ?? '8')));
const song = requireSongById(songId);
const result = searchBestSeed({ styleId, song, count });
console.log(JSON.stringify(result, null, 2));
`;

const tmp = path.join(__dirname, `.score-seeds-${process.pid}.mts`);
writeFileSync(tmp, probe);
const viteNode = path.join(root, 'node_modules', '.bin', 'vite-node');
const res = spawnSync(viteNode, [tmp], {
  cwd: root,
  env: { ...process.env, SCORE_STYLE: style, SCORE_SONG: song, SCORE_COUNT: String(count) },
  encoding: 'utf8',
});
try {
  unlinkSync(tmp);
} catch {
  /* ignore */
}
if (res.status !== 0) {
  process.stderr.write(res.stderr || res.stdout || 'seed scoring failed\n');
  process.exit(res.status ?? 1);
}
process.stdout.write(res.stdout);
