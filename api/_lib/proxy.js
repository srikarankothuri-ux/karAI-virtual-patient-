/**
 * Shared proxy helper for Vercel serverless API routes.
 * Forwards requests upstream with server-side API keys and streams responses back.
 */

export function jsonError(message, status = 500) {
    return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

export async function proxyRequest({
    request,
    targetUrl,
    envVarName,
    authHeaderBuilder,
    responseContentType,
    extraResponseHeaders = {},
    binaryBody = false,
}) {
    const apiKey = process.env[envVarName];
    if (!apiKey) {
        return jsonError(`Server misconfiguration: ${envVarName} is not set.`, 500);
    }

    try {
        const headers = { ...authHeaderBuilder(apiKey) };
        const incomingContentType = request.headers.get('content-type');
        if (incomingContentType) {
            headers['Content-Type'] = incomingContentType;
        }

        const body = binaryBody
            ? await request.arrayBuffer()
            : await request.text();

        const upstream = await fetch(targetUrl, {
            method: 'POST',
            headers,
            body,
        });

        const outHeaders = new Headers();
        const contentType = upstream.ok && responseContentType
            ? responseContentType
            : (upstream.headers.get('content-type') || 'application/json');
        outHeaders.set('Content-Type', contentType);

        for (const [key, value] of Object.entries(extraResponseHeaders)) {
            outHeaders.set(key, value);
        }

        return new Response(upstream.body, {
            status: upstream.status,
            headers: outHeaders,
        });
    } catch (error) {
        console.error(`Proxy error for ${targetUrl}:`, error);
        return jsonError('Upstream API request failed.', 502);
    }
}
