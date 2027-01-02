import { providerFetch } from '../models/provider-network.mjs';
import { fetchProviderModels } from "./provider-model-catalog.mjs";
import { withVerifiedReasoning } from './model-capabilities.mjs';

export const responseText = (payload) => (payload?.output || [])
  .flatMap((item) => item?.content || [])
  .map((item) => item?.text || "")
  .filter(Boolean)
  .join("\n")
  .trim();

const failure = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

export async function readProviderReply(response) {
  if (!response.headers?.get("content-type")?.toLowerCase().includes("text/event-stream")) return response.json();
  // Only the terminal response verifies completion. A text delta alone can precede a failure.
  for (const frame of (await response.text()).split(/\r?\n\r?\n/u)) {
    const data = frame.split(/\r?\n/u).filter(line => line.startsWith("data:"))
      .map(line => line.slice(5).trimStart()).join("\n");
    if (!data || data === "[DONE]") continue;
    const event = JSON.parse(data);
    if (event.type === "response.completed") return event.response;
    if (event.type === "error" || event.type === "response.failed") return event.response || { error: event.error || event, status: "failed" };
  }
  throw failure("模型响应流提前结束，请重试", 502);
}

export const createProviderProbe = ({ resolveDraft, fetchImpl = globalThis.fetch }) => async (input) => {
  const { baseUrl, key } = await resolveDraft(input);
  const testing = input.action === "test";
  const model = String(input.model || "").trim();
  if (testing && (!model || model.length > 120 || model.includes("::"))) throw failure("请选择有效模型");
  let response, payload;
  try {
    if (!testing) {
      const hints = new Map();
      const models = (await fetchProviderModels(fetchImpl, baseUrl + "/models", key, 10000, input.id ? 'ccswitch_'+input.id : undefined, hints)).sort();
      if (!models.length) throw failure("这个 Key 未查询到模型", 502);
      return { models, capabilities: models.map(model => withVerifiedReasoning({ model, ...hints.get(model) })) };
    }
    const sendRequest = (url, options) => providerFetch(input.id ? 'ccswitch_'+input.id : undefined, fetchImpl, url, options, "模型");
    response = await sendRequest(baseUrl + "/responses", {
      method: "POST",  redirect: "error",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ model, input: "Reply only OK.", max_output_tokens: 128, store: false, stream: true }),
    });
    if (response.status === 503) throw failure(`供应商返回 HTTP 503，${model} 当前服务不可用，请稍后重试或换模型测试`, 502);
    if (!response.ok) throw failure("供应商返回 HTTP " + response.status + (response.status === 403 ? "，当前 Key 无权访问此分组" : response.status === 401 ? "，请检查 API Key" : "，请检查地址、模型权限及接口支持"), 502);
    payload = await readProviderReply(response);
    if (payload?.status === "failed") throw failure("供应商返回模型测试失败，请稍后重试", 502);
  } catch (error) {
    if (error.statusCode) throw error;
    throw failure(testing ? "模型测试超时或接口异常，未确认可用" : (error.name === "TimeoutError" ? "模型目录查询超时，请重试" : "模型目录查询失败，请检查地址和 Key"), 502);
  }
  const replied = Array.isArray(payload.output) && payload.output.some(item =>
    item.type === "message" && item.role === "assistant" && Array.isArray(item.content) && item.content.some(part =>
      part.type === "output_text" && typeof part.text === "string" && part.text.trim()));
  if (payload.status !== "completed" || !replied || payload.error) throw failure("请求未完成有效回复，暂不能确认模型可用", 502);
  return { usable: true, model, notice: "测试成功：模型已通过 Responses 接口回复。此测试不代表所有工具能力均已验证。" };
};
