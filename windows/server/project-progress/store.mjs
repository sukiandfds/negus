import { indexSections, parseTable, readDocument } from "../project-entries/markdown.mjs";
import fs from "node:fs/promises";
import path from "node:path";

const statusLabels = {
  discovery: "调研中",
  planned: "待处理",
  in_progress: "进行中",
  implemented_uncommitted: "已实现，未提交",
  implemented_pending_review: "待体验",
  accepted: "已确认",
  paused: "已暂停",
  blocked: "已阻塞",
  retired: "已替代",
};

const categoryById = {
  "FEAT-001": "开发任务",
  "FEAT-002": "开发任务",
  "FEAT-003": "开发任务",
  "FEAT-004": "验证与交付",
  "FEAT-005": "调研任务",
  "FEAT-006": "Bug 与维护",
  "FEAT-007": "验证与交付",
  "FEAT-008": "验证与交付",
  "FEAT-009": "开发任务",
};

const categoryOrder = ["调研任务", "开发任务", "Bug 与维护", "产品决策", "验证与交付", "项目资料与历史记录"];

const cleanMarkdown = (value = "") => value
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
  .replace(/`([^`]+)`/g, "$1")
  .replace(/[\*~]/g, "")
  .replace(/\s+/g, " ")
  .trim();

const truncate = (value, max = 180) => value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;

const firstUsefulLines = (section, maxLines = 3) => section
  .split(/\r?\n/)
  .map((line) => cleanMarkdown(line.replace(/^[-*]\s+/, "")))
  .filter((line) => line && !line.startsWith("|") && !line.startsWith("```"))
  .slice(0, maxLines)
  .join(" ");

const parseFrontMatter = (markdown) => {
  if (!markdown.startsWith("---")) return {};
  const end = markdown.indexOf("\n---", 3);
  if (end < 0) return {};
  return Object.fromEntries(markdown.slice(3, end)
    .split(/\r?\n/)
    .map((line) => line.match(/^([^:]+):\s*(.*)$/))
    .filter(Boolean)
    .map(([, key, value]) => [key.trim(), value.trim()]));
};

const normalizeDate = (value) => {
  const cleaned = String(value || "").trim();
  if (!cleaned) return null;
  const withT = cleaned.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)/, "$1T$2");
  const candidate = /[zZ]|[+-]\d{2}:?\d{2}$/.test(withT) ? withT : `${withT}+08:00`;
  const time = Date.parse(candidate);
  return Number.isNaN(time) ? null : time;
};

const normalizeTimestampText = (value) => {
  const cleaned = String(value || "").trim();
  if (!cleaned) return "未记录";
  const withoutStatus = cleaned.split("|")[0].trim();
  const time = normalizeDate(withoutStatus);
  if (!time) return withoutStatus;
  return new Date(time).toISOString();
};

const extractIds = (value) => [...String(value || "").matchAll(/(?:FEAT|BUG|RESEARCH|PROC)-\d{3}(?:-I\d+)?/g)].map((match) => match[0]);

const parseTimeline = (section, fallback) => {
  const headings = [...section.matchAll(/^###\s+(.+)$/gm)];
  const updates = headings.map((match, index) => {
    const bodyStart = match.index + match[0].length;
    const bodyEnd = headings[index + 1]?.index ?? section.length;
    const headingParts = match[1].split("|").map((part) => part.trim());
    const atText = headingParts[0] || "";
    const status = headingParts[2] || "";
    const body = firstUsefulLines(section.slice(bodyStart, bodyEnd), 5);
    return {
      at: normalizeTimestampText(atText),
      status,
      statusLabel: statusLabels[status] || status || "未记录",
      change: body || "版本记录未提供变更摘要",
    };
  });
  if (updates.length) return updates;
  return [{
    at: normalizeTimestampText(fallback.updatedAt),
    status: fallback.status,
    statusLabel: statusLabels[fallback.status] || fallback.status,
    change: fallback.summary || "功能索引已更新",
  }];
};

const parsePriorityMap = rows => {
  const result = new Map();
  for (const row of rows) {
    const priority = row["顺序"] || "";
    if (!/^P\d+$/u.test(priority)) continue;
    for (const id of extractIds(row["功能项目"])) {
      const featureId = id.match(/^FEAT-\d{3}/)?.[0];
      if (!featureId) continue;
      const previous = result.get(featureId);
      if (!previous || priority.localeCompare(previous, undefined, { numeric: true }) < 0) result.set(featureId, priority);
    }
  }
  return result;
};

const readFeature = async (projectRoot, row, indexMarkdown, priorityMap) => {
  const id = row["功能编号"] || row["编号"];
  const indexStatus = row["当前状态"] || row["既有记录状态"];
  const indexSummary = row["当前结论"] || row["边界与结论"];
  const recordValue = row["记录"] || row["详细来源"] || "";
  const link = recordValue.match(/\]\((feature-records\/[^/)]+\.md)\)/i);
  const recordLabel = cleanMarkdown(recordValue);
  const relativeRecordPath = link?.[1] || `feature-records/${/^[^/\\]+\.md$/i.test(recordLabel) ? recordLabel : `${id}.md`}`;
  const featurePath = path.resolve(projectRoot, "docs", "negus-knowledge", "features", relativeRecordPath);
  const featureRoot = path.resolve(projectRoot, "docs", "negus-knowledge", "features");
  const safePath = featurePath.toLowerCase().startsWith(`${featureRoot.toLowerCase()}${path.sep}`) ? featurePath : null;
  let markdown = "";
  if (safePath) {
    try { markdown = await fs.readFile(safePath, "utf8"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  const frontMatter = parseFrontMatter(markdown);
  const { exact, matching } = indexSections(markdown);
  const currentSnapshot = firstUsefulLines(exact("当前快照"), 5);
  const headings = ["用户可见结果", "用户实际需要", "产品目标", "当前目标"];
  const userVisible = firstUsefulLines(headings.map(exact).find(Boolean) || matching(headings), 5);
  const goal = firstUsefulLines(exact("目标与边界"), 5);
  const nextStep = firstUsefulLines(exact("下一步"), 3);
  const summary = truncate(indexSummary || currentSnapshot || userVisible || row["功能"] || "未记录摘要");
  const status = frontMatter.status || indexStatus || "planned";
  const updatedAt = row["最近更新"] || frontMatter.last_updated || "";
  const updates = parseTimeline(exact("版本时间线"), { updatedAt, status, summary });
  const relatedItems = [...new Set([
    ...extractIds(markdown),
    ...extractIds(indexSummary),
  ])].filter((relatedId) => relatedId !== id);
  const userQuote = firstUsefulLines(exact("用户原话"), 5);
  const initialAnalysis = firstUsefulLines(exact("助手初步理解"), 5);
  return {
    id,
    type: id.startsWith("FEAT-") ? "功能" : id.startsWith("BUG-") ? "Bug" : "事项",
    category: categoryById[id] || "项目资料与历史记录",
    title: row["功能"] || frontMatter.title || id,
    summary,
    level: priorityMap.get(id) || null,
    status,
    statusLabel: statusLabels[status] || status,
    updatedAt,
    updateSummary: updates.at(-1)?.change || summary,
    userQuote: userQuote || "当前功能文档未记录原始用户原话",
    initialAnalysis: initialAnalysis || "当前功能文档未记录助手对用户字面意思的初步理解，待补录。",
    concreteContent: [currentSnapshot ? `当前体验：${currentSnapshot}` : "当前体验：未记录", goal ? `本次范围：${goal}` : nextStep ? `本次范围：${nextStep}` : "本次范围：未记录"].join("\n\n"),
    expectedEffect: userVisible ? `修改后体验：${userVisible}` : "修改后体验：功能文档未记录用户可见效果。",
    relatedItems,
    sourcePath: relativeRecordPath,
    updates,
    evidence: [relativeRecordPath, "FEATURE_STATUS_INDEX.md"],
    sourceStatus: frontMatter.status || indexStatus || "未记录",
    indexExcerpt: indexMarkdown.includes(id) ? indexSummary || "" : "",
  };
};

export const readProjectProgress = async ({ project, projectRoot, progressFile = path.join(projectRoot, "docs/negus-knowledge/features/FEATURE_STATUS_INDEX.md") }) => {
  const { markdown, updatedAt } = await readDocument(progressFile);
  const { exact } = indexSections(markdown);
  const table = name => parseTable(exact(name), cleanMarkdown, { firstOnly: true });
  const rows = parseTable(exact("当前功能"), value => value.trim(), { firstOnly: true })
    .map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [
      cleanMarkdown(key), ['记录', '详细来源'].includes(key) ? value : cleanMarkdown(value),
    ])))
    .filter(row => /^[A-Z][A-Z0-9]+-\d{3}$/u.test(row["功能编号"] || row["编号"] || ""));
  const todoRows = table("当前待办开发顺序");
  const priorityMap = parsePriorityMap(todoRows);
  const entries = await Promise.all(rows.map((row) => readFeature(projectRoot, row, markdown, priorityMap)));
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const plannedIds = todoRows.flatMap((row) => extractIds(row["功能项目"]))
    .map((id) => id.match(/^FEAT-\d{3}/)?.[0] || id);
  const plan = [...new Set(plannedIds)].map((id) => entryById.get(id)).filter(Boolean);
  const inProgress = entries.filter((entry) => entry.status === "in_progress");
  const logs = entries.flatMap((entry) => entry.updates.map((update) => ({
    ...update,
    entryId: entry.id,
    title: entry.title,
    category: entry.category,
    level: entry.level,
  })))
    .sort((a, b) => (normalizeDate(b.at) || 0) - (normalizeDate(a.at) || 0));
  const categories = categoryOrder.map((name) => ({
    name,
    entries: entries.filter((entry) => entry.category === name),
  })).filter((category) => category.entries.length);
  return {
    project,
    markdown,
    updatedAt,
    source: "docs/negus-knowledge/features/FEATURE_STATUS_INDEX.md",
    plan,
    inProgress,
    categories,
    entries,
    logs,
  };
};
