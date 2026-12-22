import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { loadLocalEnv } from './server/devEnv';

/**
 * Runs the exact same Vercel function handlers (api/*.ts) inside the Vite dev
 * server, so local development matches production behaviour 1:1.
 */
function karaiApiDevPlugin(): Plugin {
  return {
    name: 'karai-api-dev',
    configureServer(server: ViteDevServer) {
      loadLocalEnv(server.config.root);

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const match = url.pathname.match(/^\/api\/([a-z0-9-]+)\/?$/);
        if (!match) return next();

        const file = path.join(server.config.root, 'api', `${match[1]}.ts`);
        if (!fs.existsSync(file)) {
          sendJson(res, 404, { error: { code: 'not_found', message: 'Unknown API route.' } });
          return;
        }

        try {
          const mod = (await server.ssrLoadModule(file)) as Record<string, unknown>;
          const handler = mod[req.method ?? 'GET'];
          if (typeof handler !== 'function') {
            sendJson(res, 405, { error: { code: 'method_not_allowed', message: 'Method not allowed.' } });
            return;
          }

          const controller = new AbortController();
          res.on('close', () => {
            if (!res.writableEnded) controller.abort();
          });

          const request = await toWebRequest(req, url, controller.signal);
          const response = (await (handler as (r: Request) => Promise<Response>)(request)) as Response;

          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          if (!response.body) {
            res.end();
            return;
          }
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(value);
          }
          res.end();
        } catch (error) {
          server.config.logger.error(`[karai-api] ${String(error)}`);
          if (!res.headersSent) sendJson(res, 500, { error: { code: 'internal_error', message: 'Dev API handler crashed.' } });
          else res.end();
        }
      });
    },
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function toWebRequest(req: IncomingMessage, url: URL, signal: AbortSignal): Promise<Request> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress ?? '127.0.0.1');

  const method = req.method ?? 'GET';
  let body: Buffer | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    body = Buffer.concat(chunks);
  }
  return new Request(url.toString(), { method, headers, body, signal });
}

export default defineConfig({
  plugins: [react(), karaiApiDevPlugin()],
  server: { port: 5000 },
  build: {
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
});
