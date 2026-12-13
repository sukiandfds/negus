import fs from "node:fs/promises";
import path from "node:path";
import { readProjectPageDrafts } from "./page-drafts.mjs";
import { indexSections, parseTable, readDocument } from "../project-entries/markdown.mjs";

const STATUS_LABELS = {
  planned: "待处理",
  queued: "待处理",
  discovery: "调研中",
  in_progress: "进行中",
  waiting_input: "等待输入",
  waiting_approval: "等待确认",
  implemented_uncommitted: "已实现，未提交",
  implemented_pending_review: "待体验",
  implemented: "已实现",
  implementation_in_progress: "进行中",
  code_ready_pending_user_review: "待体验",
  direction_updated: "方向已更新",
  ready_for_technical_handoff: "待技术交接",
  accepted: "已确认",
  completed: "已完成",
  active: "正常",
  blocked: "已阻塞",
  paused: "已暂停",
  paused_experiment: "试验暂停",
  cancelled: "已取消",
  retired: "已替代",
  pending_review: "待体验",
  handoff_pending: "待交接",
  docs_synced: "已完成",
};

const TYPE_LABELS = {
  feature: "功能",
  bug: "缺陷",
  maintenance: "维护",
  research: "调研",
  decision: "决策",
  delivery: "交付",
};

const CATEGORY_LABELS = {
  development: "开发任务",
  research: "调研任务",
  maintenance: "Bug 与维护",
  decision: "产品决策",
  delivery: "验证与交付",
  platform: "平台能力",
  documentation: "项目资料与历史记录",
};

const CATEGORY_ORDER = [
  "调研任务",
  "开发任务",
  "Bug 与维护",
  "产品决策",
  "验证与交付",
  "平台能力",
  "项目资料与历史记录",
];

const stripQuotes = (value) => {
  const text = String(value || "").trim();
  return text.replace(/^(?:"([\s\S]*)"|'([\s\S]*)')$/u, (_match, doubleQuoted, singleQuoted) => doubleQuoted ?? singleQuoted);
};

const parseScalar = (value) => {
  const text = stripQuotes(value);
  if (/^\[.*\]$/u.test(text)) {
    return text.slice(1, -1).split(",").map((item) => stripQuotes(item)).filter(Boolean);
  }
  if (text === "null" || text === "~") return null;
  return text;
};

const parseFrontMatter = (markdown) => {
  if (!markdown.startsWith("---")) return {};
  const lines = markdown.split(/\r?\n/u);
  const closingIndex = lines.findIndex((line, index) => index > 0 && /^---\s*$/u.test(line));
  if (closingIndex < 0) return {};
  return Object.fromEntries(lines.slice(1, closingIndex)
    .map((line) => line.match(/^([A-Za-z][\w-]*):\s*(.*)$/u))
    .filter(Boolean)
    .map(([, key, value]) => [key, parseScalar(value)]));
};

const cleanMarkdown = (value = "") => String(value)
  .replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
  .replace(/`([^`]+)`/gu, "$1")
  .replace(/^[#>*-]\s*/gmu, "")
  .replace(/[\*_~]/gu, "")
  .replace(/\s+/gu, " ")
  .trim();

const firstUsefulLine = (section) => section
  .split(/\r?\n/u)
  .map((line) => cleanMarkdown(line))
  .filter(Boolean)
  .find((line) => !line.startsWith("|") && !/^```/u.test(line)) || "";

const valueFrom = (row, names) => {
  const key = Object.keys(row).find((candidate) => names.includes(candidate));
  return key ? row[key] : "";
};

const normalizeDate = (value) => {
  const text = String(value || "").trim();
  if (!text) return null;
  const normalized = text.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)(?:\s*)([+-]\d{2}:?\d{2})?$/u, "$1T$2$3");
  const candidate = /(?:Z|[+-]\d{2}:?\d{2})$/u.test(normalized) ? normalized : `${normalized}+08:00`;
  const timestamp = Date.parse(candidate);
  return Number.isNaN(timestamp) ? null : timestamp;
};

const timestamp = (value) => {
  const parsed = normalizeDate(value);
  return parsed === null ? String(value || "").trim() || null : new Date(parsed).toISOString();
};

const timestampFromHeading = (heading) => {
  const match = String(heading || "").match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?(?:\s*([+-]\d{2}:?\d{2}))?/u);
  if (!match) return null;
  const time = match[2] || "00:00";
  const value = `${match[1]}T${time}${match[3] || "+08:00"}`;
  return normalizeDate(value) === null ? null : new Date(Date.parse(value)).toISOString();
};

const idsFrom = (value) => [...String(value || "").matchAll(/\b([A-Z][A-Z0-9]+-\d{3})\b/gu)].map((match) => match[1]);

const statusLabel = (status) => STATUS_LABELS[status] || status || "未记录";
const typeLabel = (type) => TYPE_LABELS[type] || type || "事项";
const categoryLabel = (category) => CATEGORY_LABELS[category] || category || "项目资料与历史记录";

const within = (root, target) => {
  const normalizedRoot = path.resolve(root).toLowerCase();
  const normalizedTarget = path.resolve(target).toLowerCase();
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}${path.sep}`);
};

const readText = async (file) => {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return "";
  }
};

const parseUpdates = (markdown, fallback) => {
  const headings = [...markdown.matchAll(/^#{2,3}\s+(.+?)\s*$/gmu)];
  const updates = headings.map((heading, index) => {
    const bodyStart = heading.index + heading[0].length;
    const bodyEnd = headings[index + 1]?.index ?? markdown.length;
    const body = markdown.slice(bodyStart, bodyEnd);
    const fields = {};
    for (const line of body.split(/\r?\n/u)) {
      const match = line.match(/^[-*]\s*([^：:]+)[：:]\s*(.*)$/u);
      if (match) {
        const key = match[1].trim();
        fields[key] = key === "状态" ? String(match[2] || "").trim() : cleanMarkdown(match[2]);
      }
    }
    const change = fields["本次更新"] || firstUsefulLine(body) || "未记录本次更新";
    const recordedStatus = String(fields["状态"] || "").match(/^[a-z][a-z_]*/iu)?.[0]?.toLowerCase() || fallback.status || "";
    return {
      at: timestampFromHeading(heading[1]),
      status: recordedStatus,
      statusLabel: statusLabel(recordedStatus),
      change,
      userImpact: fields["用户影响"] || "未记录用户影响",
      evidence: fields["证据"] || "",
    };
  });
  if (updates.length) return updates;
  return [{
    at: timestamp(fallback.updatedAt),
    status: fallback.status || "",
    statusLabel: statusLabel(fallback.status),
    change: fallback.summary || "未记录更新",
    userImpact: "未记录用户影响",
    evidence: fallback.source || "",
  }];
};

const readEntry = async ({ dataRoot, row, details = false }) => {
  const id = valueFrom(row, ["条目编号", "项目编号", "ID"]);
  if (!/^([A-Z][A-Z0-9]+-\d{3})$/u.test(id)) return null;
  const folderValue = valueFrom(row, ["文件夹", "目录"]) || `items/${id}/`;
  const entryRoot = path.resolve(dataRoot, folderValue.replace(/[\\/]$/u, ""));
  if (!within(dataRoot, entryRoot)) return null;
  const itemPath = path.join(entryRoot, "item.md");
  const updatesPath = path.join(entryRoot, "updates.md");
  const [itemMarkdown, updatesMarkdown] = await Promise.all([readText(itemPath), readText(updatesPath)]);
  if (!itemMarkdown) return null;
  const frontMatter = parseFrontMatter(itemMarkdown);
  const status = String(frontMatter.status || "planned");
  const priority = frontMatter.priority || frontMatter.severity || valueFrom(row, ["优先级", "级别"]) || null;
  const title = String(frontMatter.title || valueFrom(row, ["名称", "条目", "功能"]) || id);
  const { matching } = indexSections(itemMarkdown);
  const summary = firstUsefulLine(matching(["简短摘要", "摘要"])) || title;
  const updatedAt = timestamp(frontMatter.updated_at || frontMatter.last_updated || valueFrom(row, ["更新时间", "最近更新"]));
  const updates = parseUpdates(updatesMarkdown, { updatedAt, status, summary, source: frontMatter.source });
  const category = categoryLabel(String(frontMatter.category || valueFrom(row, ["分类", "类别"]) || "documentation"));
  const latest = updates.reduce((best, update) =>
    (normalizeDate(update.at) || 0) > (normalizeDate(best.at) || 0) ? update : best);
  const entry = {
    id,
    type: String(frontMatter.type || "feature"),
    typeLabel: typeLabel(String(frontMatter.type || "feature")),
    category,
    title,
    summary,
    priority: priority ? String(priority) : null,
    status,
    statusLabel: statusLabel(status),
    updatedAt: latest?.at || updatedAt,
    updateSummary: latest?.change || summary,
  };
  if (!details) return { ...entry, updates: [latest] };

  const relatedItems = Array.isArray(frontMatter.related) ? frontMatter.related : idsFrom(frontMatter.related);
  const evidenceSection = matching(["当前证据", "证据", "文件与证据"]);
  const evidence = evidenceSection.split(/\r?\n/u).map((line) => cleanMarkdown(line)).filter(Boolean);
  if (frontMatter.source && !evidence.includes(frontMatter.source)) evidence.unshift(frontMatter.source);
  return {
    ...entry,
    userQuote: matching(["用户原话"]) || "当前条目未记录原始用户原话。",
    initialAnalysis: matching(["助手初步理解", "初步理解"]) || "当前条目未记录助手对用户字面意思的初步理解。",
    concreteContent: matching(["具体内容"]) || "当前条目未记录具体内容。",
    expectedEffect: matching(["预计效果", "用户可见结果"]) || "当前条目未记录预计效果。",
    relatedItems: [...new Set(relatedItems.filter((relatedId) => relatedId !== id))],
    sourcePath: path.relative(dataRoot, itemPath).replaceAll(path.sep, "/"),
    updatesPath: path.relative(dataRoot, updatesPath).replaceAll(path.sep, "/"),
    updates,
    evidence,
  };
};

const readProject = (markdown, project, modified) => {
  const { matching } = indexSections(markdown);
  const frontMatter = parseFrontMatter(markdown);
  const status = String(frontMatter.status || "active");
  return {
    id: String(frontMatter.project_id || project),
    title: String(frontMatter.title || project),
    status,
    statusLabel: statusLabel(status),
    health: status === "blocked" ? "blocked" : status === "active" ? "normal" : status,
    goal: firstUsefulLine(matching(["项目目标", "目标"])) || "未记录项目目标。",
    phase: firstUsefulLine(matching(["当前阶段", "阶段"])) || "未记录当前阶段。",
    lead: String(frontMatter.owner || frontMatter.lead || "未记录"),
    updatedAt: timestamp(frontMatter.last_updated || frontMatter.updated_at) || modified,
    source: "PROJECT.md",
  };
};

const readIndex = async dataRoot => {
  const { markdown, updatedAt } = await readDocument(path.join(dataRoot, "INDEX.md"));
  const { matching } = indexSections(markdown);
  const rows = parseTable(matching(["条目目录", "项目条目", "工作项目录"]), cleanMarkdown);
  return { rows, matching, updatedAt };
};

export const readProjectManagementEntry = async ({ projectRoot, entryId }) => {
  const dataRoot = path.resolve(projectRoot, "docs", "project-management");
  const { rows } = await readIndex(dataRoot);
  const row = rows.find(candidate => valueFrom(candidate, ["条目编号", "项目编号", "ID"]) === entryId);
  const entry = row ? await readEntry({ dataRoot, row, details: true }) : null;
  if (!entry) {
    const error = new Error("项目管理条目不存在");
    error.statusCode = 404;
    throw error;
  }
  return entry;
};

export const readProjectManagement = async ({ project, projectRoot }) => {
  const dataRoot = path.resolve(projectRoot, "docs", "project-management");
  const projectPath = path.join(dataRoot, "PROJECT.md");
  const [document, { rows, matching, updatedAt: indexUpdated }, pageDrafts] = await Promise.all([
    readDocument(projectPath),
    readIndex(dataRoot),
    readProjectPageDrafts({ projectRoot }),
  ]);
  const entries = (await Promise.all(rows.map((row) => readEntry({ dataRoot, row })))).filter(Boolean);
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const planIds = idsFrom(matching(["当前计划", "计划"]));
  const inProgressIds = idsFrom(matching(["当前进行中", "进行中"]));
  const plan = [...new Set(planIds)].map((id) => entryById.get(id)).filter(Boolean);
  const inProgress = [...new Set(inProgressIds)].map((id) => entryById.get(id)).filter(Boolean);
  const recentUpdates = entries.flatMap((entry) => entry.updates.map((update) => ({
    ...update,
    entryId: entry.id,
    title: entry.title,
    category: entry.category,
    priority: entry.priority,
  }))).sort((left, right) => (normalizeDate(right.at) || 0) - (normalizeDate(left.at) || 0));
  const grouped = Map.groupBy(entries, entry => entry.category);
  const categories = [...new Set([...CATEGORY_ORDER, ...grouped.keys()])]
    .map((name) => ({ name, entries: grouped.get(name) || [] }))
    .filter((category) => category.entries.length);
  const metadata = readProject(document.markdown, project, document.updatedAt);
  const updatedAt = [metadata.updatedAt, indexUpdated, ...entries.map((entry) => entry.updatedAt)]
    .map(normalizeDate).filter((value) => value !== null).sort((left, right) => right - left)[0];
  return {
    project: metadata,
    plan,
    inProgress,
    categories,
    entries,
    recentUpdates,
    stats: {
      total: entries.length,
      inProgress: inProgress.length,
      blocked: entries.filter((entry) => entry.status === "blocked").length,
      completed: entries.filter((entry) => ["completed", "accepted"].includes(entry.status)).length,
    },
    pageDrafts,
    updatedAt: updatedAt === undefined ? indexUpdated : new Date(updatedAt).toISOString(),
    source: "docs/project-management",
  };
};
