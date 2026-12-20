import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';

export async function dispatchMcpHttp(server, headers, body) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    const forwarded = new Headers();
    for (const key of ['accept', 'content-type', 'mcp-protocol-version'])
      if (headers[key]) forwarded.set(key, headers[key]);
    const request = new Request('https://negus.invalid/mcp', {
      method: 'POST', headers: forwarded, body: JSON.stringify(body),
    });
    const result = await transport.handleRequest(request, { parsedBody: body });
    return { status: result.status, ok: result.ok, type: result.headers.get('content-type'),
      body: Buffer.from(await result.arrayBuffer()) };
  } finally {
    await server.close();
  }
}
