#!/usr/bin/env node
/**
 * Validate the entire built-in song catalogue (duplicates, titles, empty notes,
 * MIDI range 0..127, and copyrighted => safeToPost=false) — PRJ-2505.
 */
import { spawnSync } from 'node:child_process';
import { unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const probe = `
import { BUILT_IN_SONGS } from '../src/notes.ts';
import { validateSongCatalogue } from '../src/ops/opsHelpers.ts';

const issues = validateSongCatalogue(BUILT_IN_SONGS);
console.log(JSON.stringify({ totalSongs: BUILT_IN_SONGS.length, safeSongs: BUILT_IN_SONGS.filter(s => s.safeToPost).length, issues }, null, 2));
if (issues.length > 0) process.exit(1);
`;

const tmp = path.join(__dirname, `.validate-songs-${process.pid}.mts`);
writeFileSync(tmp, probe);
const viteNode = path.join(root, 'node_modules', '.bin', 'vite-node');
const res = spawnSync(viteNode, [tmp], { cwd: root, encoding: 'utf8' });
try {
  unlinkSync(tmp);
} catch {
  /* ignore */
}
if (res.status !== 0) {
  process.stderr.write(res.stderr || res.stdout || 'song validation failed\n');
  process.exit(res.status ?? 1);
}
process.stdout.write(res.stdout);
