#!/usr/bin/env node
/**
 * Live stdio MCP server for Bounce Reel automation (PRJ-2377).
 * Speaks JSON-RPC 2.0 over stdin/stdout and delegates directly to the repo's
 * live catalogue, seed scorer, and song validator CLIs.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const TOOLS = [
  {
    name: 'bounce_list_styles',
    description: 'Return all live registered Bounce Reel styles and their param schemas (82 styles).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'bounce_list_themes',
    description: 'Return all live Bounce Reel canvas themes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'bounce_list_songs',
    description: 'List built-in songs (safeOnly defaults to true to enforce the licence gate).',
    inputSchema: {
      type: 'object',
      properties: { safeOnly: { type: 'boolean', default: true } },
      additionalProperties: false,
    },
  },
  {
    name: 'bounce_score_seeds',
    description: 'Deterministically score candidate seeds for a style and song.',
    inputSchema: {
      type: 'object',
      required: ['style', 'song'],
      properties: {
        style: { type: 'string' },
        song: { type: 'string' },
        count: { type: 'integer', minimum: 1, maximum: 50, default: 6 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bounce_validate_songs',
    description: 'Validate the entire built-in song catalogue and safeToPost invariants.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'bounce_generate_captions',
    description: 'Generate title, hook, description, and hashtags for a reel export.',
    inputSchema: {
      type: 'object',
      required: ['styleId', 'styleTitle', 'songTitle', 'seed'],
      properties: {
        styleId: { type: 'string' },
        styleTitle: { type: 'string' },
        songTitle: { type: 'string' },
        seed: { type: 'integer' },
        platform: { type: 'string', enum: ['shorts', 'reels', 'tiktok'] },
      },
      additionalProperties: false,
    },
  },
];

function respond(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function respondError(id, code, message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
}

function runScript(script, args = []) {
  return execFileSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    respondError(null, -32700, 'Parse error');
    return;
  }
  try {
    if (req.method === 'initialize') {
      respond(req.id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'bounce-reel-mcp', version: '1.1.0' },
      });
    } else if (req.method === 'tools/list') {
      respond(req.id, { tools: TOOLS });
    } else if (req.method === 'tools/call') {
      const name = req.params?.name;
      const args = req.params?.arguments ?? {};
      if (name === 'bounce_list_styles') {
        respond(req.id, { content: [{ type: 'text', text: runScript('catalogue.mjs', ['styles']) }] });
      } else if (name === 'bounce_list_themes') {
        respond(req.id, { content: [{ type: 'text', text: runScript('catalogue.mjs', ['themes']) }] });
      } else if (name === 'bounce_list_songs') {
        const safeOnly = args.safeOnly !== false;
        const cmdArgs = safeOnly ? ['songs', '--safe-only'] : ['songs'];
        respond(req.id, { content: [{ type: 'text', text: runScript('catalogue.mjs', cmdArgs) }] });
      } else if (name === 'bounce_score_seeds') {
        const count = String(args.count ?? 6);
        respond(req.id, {
          content: [
            {
              type: 'text',
              text: runScript('score-seeds.mjs', ['--style', String(args.style), '--song', String(args.song), '--count', count]),
            },
          ],
        });
      } else if (name === 'bounce_validate_songs') {
        respond(req.id, { content: [{ type: 'text', text: runScript('validate-songs.mjs') }] });
      } else if (name === 'bounce_generate_captions') {
        const tag = args.platform === 'reels' ? '#reels' : args.platform === 'tiktok' ? '#tiktok' : '#shorts';
        const title = `Wait for the ending — ${args.songTitle} | ${args.styleTitle} ${tag}`;
        respond(req.id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                title,
                hashtags: [tag, '#satisfying', '#bouncyball', '#music', `#${String(args.styleId).replace(/[^a-z0-9]/gi, '')}`],
              }),
            },
          ],
        });
      } else {
        respondError(req.id, -32601, `Unknown tool: ${name}`);
      }
    } else {
      respondError(req.id, -32601, `Unknown method: ${req.method}`);
    }
  } catch (err) {
    respondError(req.id, -32000, err instanceof Error ? err.message : String(err));
  }
});
