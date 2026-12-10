/**
 * Local development server for KarAI.
 * Serves static frontend assets and executes the Vercel /api/* handlers locally.
 * Usage: node dev_server.mjs
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { POST as chatPost } from './api/chat.js';
import { POST as ttsPost } from './api/tts.js';
import { POST as transcribePost } from './api/transcribe.js';
import { POST as avatarTokenPost } from './api/avatar-token.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5000);

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
};

const API_ROUTES = {
    '/api/chat': chatPost,
    '/api/tts': ttsPost,
    '/api/transcribe': transcribePost,
    '/api/avatar-token': avatarTokenPost,
};

async function loadLocalEnv() {
    // 1. Load .env if present
    try {
        const envText = await fs.readFile(path.join(__dirname, '.env'), 'utf8');
        for (const rawLine of envText.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const eqIdx = line.indexOf('=');
            if (eqIdx === -1) continue;
            const key = line.slice(0, eqIdx).trim();
            let val = line.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (!process.env[key]) process.env[key] = val;
        }
    } catch {
        // .env is optional locally
    }

    // 2. Fallback to existing local api_keys.js if env vars are still unset
    if (!process.env.OPENAI_API_KEY || !process.env.LIVEAVATAR_API_KEY) {
        try {
            const keysText = await fs.readFile(path.join(__dirname, 'api_keys.js'), 'utf8');
            const openaiMatch = keysText.match(/OPENAI_API_KEY\s*=\s*["']([^"']+)["']/);
            const avatarMatch = keysText.match(/LIVEAVATAR_API_KEY\s*=\s*["']([^"']+)["']/);
            if (!process.env.OPENAI_API_KEY && openaiMatch) {
                process.env.OPENAI_API_KEY = openaiMatch[1];
            }
            if (!process.env.LIVEAVATAR_API_KEY && avatarMatch) {
                process.env.LIVEAVATAR_API_KEY = avatarMatch[1];
            }
        } catch {
            // api_keys.js is optional
        }
    }
}

async function handleApi(req, res, handler) {
    if (req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
    }

    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyBuffer = Buffer.concat(chunks);

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) {
            headers.set(key, Array.isArray(value) ? value.join(', ') : value);
        }
    }

    const webRequest = new Request(`http://localhost:${PORT}${req.url}`, {
        method: 'POST',
        headers,
        body: bodyBuffer,
    });

    const webResponse = await handler(webRequest);
    const responseHeaders = Object.fromEntries(webResponse.headers.entries());
    res.writeHead(webResponse.status, responseHeaders);

    if (webResponse.body) {
        Readable.fromWeb(webResponse.body).pipe(res);
    } else {
        res.end();
    }
}

const PUBLIC_DIR = path.join(__dirname, 'public');

async function handleStatic(req, res, pathname) {
    const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(PUBLIC_DIR, relativePath);

    if (!resolved.startsWith(PUBLIC_DIR + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }

    try {
        const data = await fs.readFile(resolved);
        const ext = path.extname(resolved).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(data);
    } catch {
        res.writeHead(404);
        res.end('Not Found');
    }
}

await loadLocalEnv();

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const apiHandler = API_ROUTES[url.pathname];

    try {
        if (apiHandler) {
            await handleApi(req, res, apiHandler);
        } else {
            await handleStatic(req, res, url.pathname);
        }
    } catch (error) {
        console.error('Local dev server error:', error);
        if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
        }
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
    }
});

server.listen(PORT, () => {
    console.log(`KarAI local server running at http://localhost:${PORT}`);
});
