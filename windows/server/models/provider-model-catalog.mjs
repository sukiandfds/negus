import { Agent } from "undici";

const failure = message => Object.assign(new Error(message), { statusCode: 502 });

// Node's 250 ms address rotation can discard both IPv4 connections before
// either completes when the IPv6 routes are unreachable. Keep the total deadline.
const directAgent = new Agent({ autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 2500 });

export const openKodoDirect = url => new URL(url).origin === "https://api.openkodo.ai" ? directAgent : undefined;

export async function fetchProviderModels(fetchImpl, url, key, timeout = 10000) {
  const dispatcher = new URL(url).origin === "https://fushengyunsuan.cn" ? directAgent : openKodoDirect(url);
  try {
    const response = await fetchImpl(url, {
      method: "GET", headers: { Authorization: `Bearer ${key}` }, redirect: "error",
      signal: AbortSignal.timeout(timeout), ...(dispatcher && { dispatcher }),
    });
    return await readProviderModels(response);
  } catch (error) {
    if (["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(error.cause?.code))
      throw failure("配置模型目录连接超时，请重试");
    throw error;
  }
}

export const readProviderModels = async response => {
  if (!response.ok) {
    const detail = response.status === 401 ? "密钥失效（HTTP 401），请更新 API Key"
      : response.status === 403 ? "HTTP 403，当前 Key 无权访问此分组" : `供应商返回 HTTP ${response.status}`;
    throw failure(`配置模型目录读取失败：${detail}`);
  }
  let payload;
  try { payload = await response.json(); }
  catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") throw error;
    throw failure("配置模型目录响应格式错误");
  }
  if (payload && ((Object.hasOwn(payload, "success") && payload.success !== true) || payload.error
    || ["error", "failed", "failure"].includes(String(payload.status).toLowerCase()))) {
    throw failure("供应商未成功返回模型目录，请检查配置或稍后重试");
  }
  if (!Array.isArray(payload?.data) || payload.data.some(entry => typeof entry?.id !== "string"
    || !entry.id.trim() || entry.id.length > 120 || entry.id.includes("::") || /[\r\n]/u.test(entry.id))) {
    throw failure("配置模型目录响应格式错误");
  }
  return [...new Set(payload.data.map(entry => entry.id))];
};
