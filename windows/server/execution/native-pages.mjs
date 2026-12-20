export async function nativePages(client, method, params, { signal, timeoutMs = 10000 } = {}) {
  const entries = [];
  const seen = new Set();
  let cursor = params.cursor;
  do {
    signal?.throwIfAborted();
    const page = await client.request(method, { ...params, limit: 100, cursor }, timeoutMs ? { timeoutMs } : undefined);
    entries.push(...page.data);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw Error(`${method} returned a repeated pagination cursor`);
    seen.add(cursor);
  } while (cursor);
  return entries;
}
