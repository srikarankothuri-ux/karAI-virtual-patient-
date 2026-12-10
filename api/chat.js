import { proxyRequest } from './_lib/proxy.js';

export async function POST(request) {
    return proxyRequest({
        request,
        targetUrl: 'https://api.openai.com/v1/chat/completions',
        envVarName: 'OPENAI_API_KEY',
        authHeaderBuilder: (key) => ({ Authorization: `Bearer ${key}` }),
        responseContentType: 'text/event-stream; charset=utf-8',
        extraResponseHeaders: { 'Cache-Control': 'no-cache, no-transform' },
    });
}
