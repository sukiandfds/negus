import { Agent, ProxyAgent } from "undici";
import { defaultBaseUrl } from "./image-settings.mjs";

const direct = { name: "直连", timeout: 15000, dispatcher: new Agent({ connectTimeout: 15000 }) };
const proxy = { name: "代理", timeout: 5000, dispatcher: new ProxyAgent("http://127.0.0.1:7890") };
const provider = new URL(defaultBaseUrl).origin;
const failure = (message, terminal = false) => Object.assign(new Error(message), { statusCode: 502, publicWorkError: true, terminal });

async function firstAvailable(routes, request, parent) {
  const cancel = new AbortController();
  try {
    return await Promise.any(routes.map(async ({ name, timeout, dispatcher }) => {
      const limit = AbortSignal.timeout(timeout);
      const signal = AbortSignal.any([cancel.signal, limit, ...(parent ? [parent] : [])]);
      try {
        return await request(dispatcher, signal);
      } catch (error) {
        if (error.terminal) cancel.abort(error);
        cancel.signal.throwIfAborted();
        const code = error.cause?.code;
        const reason = limit.aborted ? `${timeout / 1000} 秒超时` :
          code === "ECONNREFUSED" ? "连接被拒绝" : code || (error.publicWorkError ? error.message : "连接失败");
        throw failure(name + "：" + reason);
      }
    }));
  } catch (error) {
    parent?.throwIfAborted();
    cancel.signal.throwIfAborted();
    throw failure(error.errors.map(item => item.message).join("；"));
  } finally {
    cancel.abort();
  }
}

export async function imageModels({ baseUrl, apiKey }, fetchImpl) {
  if (!apiKey.trim()) throw failure("请先配置图片 API 密钥");
  const routes = new URL(baseUrl).origin === provider ? [proxy, direct] : [direct];
  return firstAvailable(routes, async (dispatcher, signal) => {
    const response = await fetchImpl(baseUrl + "/models", {
      headers: { Authorization: "Bearer " + apiKey }, redirect: "error", dispatcher, signal,
    });
    if (!response.ok) {
      if (response.status === 429) {
        const body = await response.json().catch(() => null);
        const quota = body?.error?.code === "insufficient_quota";
        throw failure(quota ? "供应商额度不足 HTTP 429，请检查余额" : "供应商限流 HTTP 429，请稍后再试", true);
      }
      await response.body?.cancel();
      if (response.status === 401) throw failure("供应商返回 HTTP 401，请检查图片 API 密钥", true);
      throw failure("供应商返回 HTTP " + response.status);
    }
    const payload = await response.json().catch(() => null);
    if (!Array.isArray(payload?.data)) throw failure("供应商未返回兼容的模型目录");
    return [...new Set(payload.data.map(item => item?.id).filter(id =>
      typeof id === "string" && id.length <= 200 && id.trim() && !/[\r\n]/u.test(id)))];
  });
}

export async function imageFetch(url, init) {
  const origin = new URL(url).origin;
  if (init.method !== "POST" || origin !== provider) return fetch(url, init);
  // Race only an unauthenticated HEAD. The billable POST is dispatched once.
  let dispatcher;
  try {
    dispatcher = await firstAvailable([proxy, direct], async (dispatcher, signal) => {
      const response = await fetch(origin, { method: "HEAD", dispatcher, signal });
      if (!response.ok) throw failure("供应商返回 HTTP " + response.status);
      return dispatcher;
    }, init.signal);
  } catch (error) {
    error.code = "transport_failed";
    error.stage = "prepare";
    error.submissionState = "not_submitted";
    error.nextAction = "检查本机网络和图片供应商连接后再提交。";
    throw error;
  }
  try {
    return await fetch(url, { ...init, dispatcher, redirect: "error" });
  } catch (error) {
    init.signal?.throwIfAborted();
    const failed = failure(`图片请求中断（${error.cause?.code || "连接异常"}），请先核对提交结果，避免重复计费`);
    failed.code = "result_unknown";
    failed.stage = "provider";
    failed.submissionState = "unknown";
    failed.nextAction = "先核对供应商记录；确认需要重试时创建新的请求。";
    throw failed;
  }
}
