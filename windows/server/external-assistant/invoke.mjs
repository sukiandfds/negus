import { Readable } from 'node:stream';

// Invoke a specific business handler in process. Tool definitions own all paths,
// methods and field mappings. The transport has no host, cookies or user identity.
export async function invoke(handler, path, { query = {}, body, creationCallId, binary = false, externalActor = true, submitAnswer, answerTurnId, modelChange, method = body ? 'POST' : 'GET' } = {}) {
  const url = new URL(path, 'http://local.invalid');
  for (const [key, value] of Object.entries(query)) if (value != null) url.searchParams.set(key, value);
  const payload = Buffer.isBuffer(body) || !body ? body : Buffer.from(JSON.stringify(body));
  const request = Readable.from(payload ? [payload] : []);
  Object.assign(request, { method, creationCallId, externalActor, submitAnswer, answerTurnId, modelChange, headers: {}, url: url.pathname + url.search });
  let status = 0, result;
  const response = {
    setHeader() {},
    writeHead(code) { status = code; },
    end(data) { result = binary ? data : data && JSON.parse(data); },
  };
  if (!await handler(request, response, url) || status < 200 || status >= 300) {
    throw Object.assign(Error(result?.error || '业务操作失败'), { statusCode: status || 503, publicWorkError: typeof result?.error === 'string' && status < 500 });
  }
  return result;
}
