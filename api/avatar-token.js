import { proxyRequest } from './_lib/proxy.js';

export async function POST(request) {
    return proxyRequest({
        request,
        targetUrl: 'https://api.liveavatar.com/v1/sessions/token',
        envVarName: 'LIVEAVATAR_API_KEY',
        authHeaderBuilder: (key) => ({ 'X-Api-Key': key }),
        responseContentType: 'application/json',
    });
}
