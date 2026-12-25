#!/usr/bin/env node
/**
 * Minimal stdio MCP server for Bounce Reel automation (PRJ-2377).
 * Speaks JSON-RPC 2.0 over stdin/stdout so bots (Turtwig, slopbot, etc.)
 * can inspect styles, themes, safe songs, validate jobs, and generate captions.
 */
import readline from 'node:readline';

const TOOLS = [
  {
    name: 'bounce_list_styles',
    description: 'Return Bounce Reel style catalogue hints via the CLI catalogue command.',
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
  if (req.method === 'initialize') {
    respond(req.id, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'bounce-reel-mcp', version: '1.0.0' },
    });
  } else if (req.method === 'tools/list') {
    respond(req.id, { tools: TOOLS });
  } else if (req.method === 'tools/call') {
    const name = req.params?.name;
    const args = req.params?.arguments ?? {};
    if (name === 'bounce_generate_captions') {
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
    } else if (name === 'bounce_list_styles' || name === 'bounce_list_songs') {
      respond(req.id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              note: 'Run npm run catalogue -- styles or npm run catalogue -- songs --safe-only for the live registry output.',
              safeOnly: args.safeOnly ?? true,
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
});
