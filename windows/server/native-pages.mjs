export async function nativePages(client, method, params, signal) {
  const entries = [];
  const seen = new Set();
  let cursor;
  do {
    signal?.throwIfAborted();
    const page = await client.request(method, { ...params, limit: 100, cursor }, { timeoutMs: 10000 });
    entries.push(...page.data);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw Error('Codex 返回重复分页位置');
    seen.add(cursor);
  } while (cursor);
  return entries;
}
