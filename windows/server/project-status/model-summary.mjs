import { backgroundTaskRoute } from "../tasks/model-policy.mjs";

const parseJsonObject = (text) => {
  const stripped = String(text ?? "").trim().slice(0,20_000).replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("整理模型没有返回有效 JSON");
  return JSON.parse(stripped.slice(start, end + 1));
};

export const createModelSummarizer = (modelProviders, signal) => async ({
  dayKey, previousProgress, previousEvents, messages, managementCandidates,
}) => {
  const prompt = [
    "你只整理项目进度，不新增需求，不替用户做决定。",
    `当前项目日：${dayKey}（Asia/Shanghai 04:00 至次日 03:59）。`,
    "返回 JSON，不要 Markdown。todayProgress 是 2-6 个简短中文短语；events 必须覆盖本轮触及的每个 sourceId。",
    "一个 sourceId 可以有多个事件，按发生顺序返回。每个事件由一条用户指令开始；同一天若仍在处理上一事件，mode 用 continue，否则用 new。事件只写短标题和一段简短结论。",
    "格式：{\"todayProgress\":[\"短语\"],\"events\":[{\"sourceId\":\"conversation:...\",\"mode\":\"continue|new\",\"title\":\"短标题\",\"summary\":\"简短结论\",\"startMessageId\":\"用户消息ID\",\"projectItemId\":\"可选条目ID\"}]}。",
    `上一版今日进度：${JSON.stringify(previousProgress || [])}`,
    `各会话上一事件：${JSON.stringify(previousEvents || [])}`,
    `项目管理候选（只允许关联，不修改）：${JSON.stringify(managementCandidates || [])}`,
    `本轮新增消息：${JSON.stringify(messages || [])}`,
  ].join("\n\n");

  const route = await backgroundTaskRoute(modelProviders);
  const { text, model } = await modelProviders.complete({ ...route, reasoningEffort: "low" }, {
    input: prompt, maxOutputTokens: 2048, timeoutMs: 90000, signal,
  });
  return { ...parseJsonObject(text), model };
};
