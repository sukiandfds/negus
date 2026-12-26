export const createRealtimeHub = ({ latency } = {}) => {
  const historyLimit = 200;
  const clients = new Set();
  const activeThreads = new Set();
  const history = [];
  let nextEventId = 1;
  let lastIdleKeepAlive = 0;

  // A client that stops reading (phone asleep behind a tunnel) would otherwise
  // make this process buffer every event for it without limit. Dropping the
  // connection is safe: the browser reconnects and replays from its last id.
  const maxBufferedBytes = 4 * 1024 * 1024;

  const drop = (client) => {
    clients.delete(client);
    client.destroy?.();
  };

  const write = (client, chunk) => {
    try {
      client.write(chunk);
      if (client.writableLength > maxBufferedBytes) drop(client);
    } catch {
      drop(client);
    }
  };

  const frame = (value, id) => {
    const eventId = id ? `id: ${id}\n` : "";
    return `${eventId}data: ${JSON.stringify(value)}\n\n`;
  };

  const writeEvent = (client, value) => write(client, frame(value));

  const keepAliveTimer = setInterval(() => {
    const now = Date.now();
    if (activeThreads.size) {
      const heartbeat = { type: "heartbeat", active: true, at: new Date(now).toISOString() };
      for (const client of clients) writeEvent(client, heartbeat);
      return;
    }
    if (now - lastIdleKeepAlive < 30000) return;
    lastIdleKeepAlive = now;
    for (const client of clients) write(client, ": keep-alive\n\n");
  }, 10000);
  keepAliveTimer.unref?.();

  const connect = (request, response) => {
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Content-Encoding": "identity",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    response.socket?.setNoDelay?.(true);
    response.flushHeaders?.();
    clients.add(response);
    // A small initial body can be buffered by mobile and tunnel proxies.
    write(response, `: ${" ".repeat(4096)}\n\nretry: 2000\n\n`);
    const requestUrl = new URL(request.url || "/events", "http://127.0.0.1");
    const requestedValue = request.headers?.["last-event-id"]
      || requestUrl.searchParams.get("lastEventId")
      || "0";
    const parsedEventId = Number(requestedValue);
    const lastEventId = Number.isSafeInteger(parsedEventId) && parsedEventId > 0 ? parsedEventId : 0;
    const latestEventId = nextEventId - 1;
    const oldestEventId = history[0]?.id ?? nextEventId;
    let gap = lastEventId > 0
      && (lastEventId > latestEventId || lastEventId < oldestEventId - 1);
    // Reserve room for the handshake before writing any replay bytes.
    const replay = lastEventId && !gap ? history.filter(event => event.id > lastEventId) : [];
    let remaining = maxBufferedBytes - (response.writableLength || 0) - 4096;
    for (const event of replay) {
      remaining -= event.bytes;
      if (remaining < 0) { gap = true; break; }
    }
    if (!gap) for (const event of replay) write(response, event.chunk);
    writeEvent(response, {
      type: "connected",
      eventId: latestEventId,
      requestedEventId: lastEventId,
      oldestEventId,
      replayed: gap ? 0 : replay.length,
      gap,
    });
    request.on("close", () => clients.delete(response));
  };

  const broadcast = (value) => {
    if (value?.type === "execution_status" && value.threadId) {
      if (value.active) activeThreads.add(value.threadId);
      else activeThreads.delete(value.threadId);
    }
    const event = { id: nextEventId++, value };
    if (latency && value?.type === 'assistant_message_completed' && value.message?.itemId
      && (String(value.message.text || '').trim() || value.message.blocks?.length)) {
      const stamp = latency.body?.(value.threadId,value.message.turnId,value.message.itemId,event.id,latency.now());
      if (stamp) event.value = { ...value, latency:stamp };
    }
    const chunk = frame(event.value, event.id);
    history.push({ id: event.id, chunk, bytes: Buffer.byteLength(chunk) });
    if (history.length > historyLimit) history.shift();
    for (const client of clients) write(client, chunk);
  };

  const close = () => {
    clearInterval(keepAliveTimer);
    for (const client of clients) client.end();
    clients.clear();
  };

  return { connect, broadcast, close };
};
