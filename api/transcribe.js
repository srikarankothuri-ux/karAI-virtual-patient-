import { proxyRequest } from './_lib/proxy.js';

export async function POST(request) {
    return proxyRequest({
        request,
        targetUrl: 'https://api.openai.com/v1/audio/transcriptions',
        envVarName: 'OPENAI_API_KEY',
        authHeaderBuilder: (key) => ({ Authorization: `Bearer ${key}` }),
        responseContentType: 'application/json',
        binaryBody: true,
    });
}
