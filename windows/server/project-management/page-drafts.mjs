import path from "node:path";
import { randomUUID } from "node:crypto";
import { readJsonFile, writeJsonFileAtomic } from "../persistence/json-file.mjs";

const pageDraftStateFile = (projectRoot) => path.resolve(projectRoot, "runtime", "project-page-drafts.json");

const readPageDraftState = async projectRoot => {
  const rows = await readJsonFile(pageDraftStateFile(projectRoot), []);
  if (!Array.isArray(rows)) throw Error('页面草稿格式错误');
  return rows;
};
const writes = new Map();

const inferPageComponents = (request) => {
  const text = String(request || "").toLowerCase();
  const components = [{ type: "heading", label: "页面标题", description: "用于说明这个工作页面的目的" }];
  if (/上传|附件|发票|文件|图片|upload|file/u.test(text)) {
    components.push({ type: "file-upload", label: "文件上传", description: "选择文件并保留待处理记录" });
  }
  if (/表格|列表|记录|进度|table|list|status/u.test(text)) {
    components.push({ type: "table", label: "记录列表", description: "展示后续接入的数据记录" });
  }
  if (/预约|会议|日期|时间|calendar|schedule/u.test(text)) {
    components.push({ type: "date-time", label: "日期与时间", description: "为预约或排期预留输入" });
  }
  if (/按钮|提交|申请|审批|button|submit/u.test(text)) {
    components.push({ type: "action", label: "提交操作", description: "提交前需要接入真实业务处理" });
  }
  if (components.length === 1) components.push({ type: "content", label: "说明内容", description: "根据需求补充的工作说明区域" });
  components.push({ type: "empty-state", label: "空状态", description: "暂无真实数据时显示清晰提示" });
  return components.map((component, index) => ({ id: `component-${index + 1}`, ...component }));
};

const pageDraft = (cleanRequest, cleanLocation) => {
  const now = new Date().toISOString();
  const title = cleanRequest.split(/[。.!！?？\n]/u)[0].slice(0, 80) || "未命名工作页面";
  return {
    id: `PAGE-${now.replace(/\D/g, "").slice(0, 14)}-${randomUUID().slice(0, 8).toUpperCase()}`,
    type: "page_draft",
    title,
    request: cleanRequest,
    location: cleanLocation,
    status: "draft",
    statusLabel: "待发布",
    createdAt: now,
    updatedAt: now,
    components: inferPageComponents(cleanRequest),
    dataBinding: {
      status: "not_connected",
      statusLabel: "未连接真实业务数据",
      message: "这是结构化页面草稿；发布前需要确认数据来源、权限和业务动作。",
    },
    publication: { status: "draft", statusLabel: "待确认发布", canPublish: false },
    source: "runtime/project-page-drafts.json",
  };
};

export const readProjectPageDrafts = async ({ projectRoot }) => (await readPageDraftState(projectRoot))
  .filter((draft) => draft && typeof draft === "object" && draft.id)
  .sort((left, right) => String(right.updatedAt || "").localeCompare(String(left.updatedAt || "")));

export const readProjectPageDraft = async ({ projectRoot, draftId }) => {
  const draft = (await readProjectPageDrafts({ projectRoot })).find((candidate) => candidate.id === draftId);
  if (!draft) throw Object.assign(new Error("页面草稿不存在"), { statusCode: 404 });
  return draft;
};

export const createProjectPageDraft = async ({ projectRoot, request, location, title, creatorName = "我" }) => {
  const cleanRequest = String(request || "").trim();
  const cleanLocation = String(location || "").trim();
  if (cleanRequest.length < 4) throw Object.assign(new Error("请至少描述需要什么页面或功能"), { statusCode: 400 });
  if (cleanRequest.length > 2000 || cleanLocation.length > 300) throw Object.assign(new Error("页面需求或位置描述过长"), { statusCode: 413 });
  const draft = pageDraft(cleanRequest, cleanLocation || "项目工作区");
  if (title) draft.title = title;
  draft.creatorName = creatorName;
  const file = pageDraftStateFile(projectRoot);
  const operation = (writes.get(file) || Promise.resolve()).then(async () => {
    const drafts = await readPageDraftState(projectRoot);
    await writeJsonFileAtomic(file, [draft, ...drafts].slice(0, 200));
    return draft;
  });
  const tail = operation.catch(() => {});
  writes.set(file, tail);
  try { return await operation; }
  finally { if (writes.get(file) === tail) writes.delete(file); }
};
