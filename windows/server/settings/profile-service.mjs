import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readJsonFile, writeJsonFileAtomic, writeTextFileAtomic } from "../persistence/json-file.mjs";

const profileFile = (root) => path.join(root, "USER_PROFILE.md");
const candidatesFile = (root) => path.join(root, "runtime", "profile-candidates.json");

// Serialize operations per root so a topic publish and a candidate write
// cannot interleave reads and writes of the profile or the candidate queue.
const chains = new Map();
const withLock = (root, task) => {
  const previous = chains.get(root) || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  chains.set(root, current);
  return current.finally(() => { if (chains.get(root) === current) chains.delete(root); });
};

// The budget covers the rendered profile (including Markdown), not audit metadata.
const size = text => Array.from(text).length;
const header = "# 用户画像\n\n## 纠正沉淀\n\n";
const key = text => text.normalize("NFC").replace(/[，。：；！？]/gu,
  ch => ",.:;!?"["，。：；！？".indexOf(ch)]).replace(/\s+/gu, " ").trim().replace(/\.+$/, "");
const linesOf = text => text.split(/\r?\n/u).map(s => s.trim().replace(/^-\s+/u, "")).filter(Boolean);
const render = lines => lines.length ? header + lines.map(line => "- " + line).join("\n") : "";
const citation = /(?:（\d{4}-\d{2}-\d{2}(?:[，、,]\s*[A-Z][A-Z0-9]*-[A-Z0-9-]+)*）)+$/u;
const temporary = /^(?:临时偏好|临时规则|仅本轮|仅本次|仅限本次|只在本轮|只在本次|本次任务|本轮任务)/u;
const readProfile = async root => fs.readFile(profileFile(root), "utf8").catch(error => {
  if (error.code === "ENOENT") return "";
  throw error;
});

function unpack(source) {
  return linesOf(source).filter(s => !/^#{1,6}\s|^<!--/u.test(s)).map(s => s.replace(citation, "").trim()).filter(Boolean);
}

function exceeds(lines) {
  if (lines.some(s => size(s) > 25)) return "单条超过25字，请提炼或按完整意思拆成多行";
  if (lines.length > 20 || size(render(lines)) > 500) return "画像最多20条、500字，请合并相近偏好后再提交";
  return "";
}

// Legacy/manual content: keep complete entries only. Never rewrite a file
// during projection or infer replacements from similarity alone.
export function profileForContext(source) {
  const kept = [];
  for (const line of unpack(source)) {
    if (!exceeds([...kept, line])) kept.push(line);
    if (kept.length === 20) break;
  }
  return render(kept);
}

export async function activeProfileRules(root) {
  return new Set(unpack(profileForContext(await readProfile(root))).map(key));
}
export const isActiveRule = (keys, rule) => linesOf(rule).every(line => keys.has(key(line)));

async function internalAppend(root, { rule, replaces = [] }) {
  const original = await readProfile(root);
  const old = unpack(original);
  const incoming = linesOf(rule);
  const pending = note => ({status:"overflow", note});
  if (!incoming.length || incoming.some(line => /^(?:#|<!--|-\s)|[\r\u2028\u2029]/u.test(line) || citation.test(line)))
    return pending("请用纯文本逐行填写偏好，来源单独记录");
  const existing = new Map(old.map(line => [key(line), line]));
  const remove = new Set(replaces.map(key));
  const next = new Map([...existing].filter(([k]) => !remove.has(k)));
  for (const line of incoming) if (!next.has(key(line))) next.set(key(line), line);
  const result = [...next.values()];
  if (replaces.some(line => !old.includes(line))) {
    if (replaces.every(line => !old.includes(line)) && incoming.every(line => existing.has(key(line))))
      return {status:"merged"};
    return pending("待替换偏好已变化，请按最新画像重新提炼");
  }
  const note = exceeds(result);
  if (note) return pending(note);
  if (!remove.size && next.size === existing.size) return {status:"merged"};
  if (original.trim() && original.trim() !== render(old))
    return pending("原文件包含旧格式或额外内容，请保留原文后整理画像");
  await writeTextFileAtomic(profileFile(root), render(result) + "\n");
  return {status:remove.size ? "merged" : "added", line:rule};
}

const readCandidates = async (root) => readJsonFile(candidatesFile(root), []);
const saveCandidates = (root, rows) => writeJsonFileAtomic(candidatesFile(root), rows, { mode: 0o600 });

export const listProfileCandidates = async (root, { status } = {}) => {
  const rows = await readCandidates(root);
  return (status ? rows.filter((row) => row.status === status) : rows).map((row) => ({ ...row }));
};

export const addProfileCandidate = (root, { rule, replaces = [], ref = "", anger = false, topicId = "", turnId = "" } = {}) =>
  withLock(root, async () => {
    const text = String(rule || "").trim();
    if (!text) throw Object.assign(new Error("画像候选规则不能为空"), { statusCode: 400 });
    if (!Array.isArray(replaces) || replaces.some(item => typeof item !== "string" || !item.trim()))
      throw Object.assign(new Error("替换项须为原画像条目列表"), {statusCode:400});
    if (linesOf(text).some(line => temporary.test(line))) {
      return { candidate: { status: "skipped", note: "临时偏好仅在当前对话使用" } };
    }
    const candidate = {
      id: randomUUID(),
      rule: text, replaces,
      ref: String(ref || "").trim(),
      anger: anger === true,
      topicId: String(topicId || ""),
      turnId: String(turnId || ""),
      status: "pending",
      at: new Date().toISOString(),
    };
    const rows = await readCandidates(root);
    const previous = turnId && rows.find(row => row.turnId === turnId && row.topicId === topicId &&
      row.rule === text && row.ref === candidate.ref && JSON.stringify(row.replaces || []) === JSON.stringify(replaces));
    if (previous) return {candidate:{...previous}};
    const profile = await internalAppend(root, candidate);
    if (profile.status === "overflow") {
      candidate.note = profile.note;
    } else {
      candidate.status = "approved";
      candidate.resolution = profile.status;
      candidate.resolvedAt = new Date().toISOString();
    }
    rows.push(candidate);
    await saveCandidates(root, rows);
    return { candidate: { ...candidate }, profile };
  });

export const approveProfileCandidate = (root, id) => withLock(root, async () => {
  const rows = await readCandidates(root);
  const candidate = rows.find((row) => row.id === id);
  if (!candidate) throw Object.assign(new Error("画像候选不存在"), { statusCode: 404 });
  if (candidate.status !== "pending") throw Object.assign(new Error("该候选已处理"), { statusCode: 409 });
  const profile = await internalAppend(root, candidate);
  if (profile.status === "overflow") return { status: "overflow", candidate: { ...candidate }, profile };
  delete candidate.note;
  candidate.status = "approved";
  candidate.resolution = profile.status;
  candidate.resolvedAt = new Date().toISOString();
  await saveCandidates(root, rows);
  return { status: profile.status, candidate: { ...candidate }, profile };
});

export const rejectProfileCandidate = (root, id) => withLock(root, async () => {
  const rows = await readCandidates(root);
  const candidate = rows.find((row) => row.id === id);
  if (!candidate) throw Object.assign(new Error("画像候选不存在"), { statusCode: 404 });
  if (candidate.status !== "pending") throw Object.assign(new Error("该候选已处理"), { statusCode: 409 });
  candidate.status = "rejected";
  candidate.resolvedAt = new Date().toISOString();
  await saveCandidates(root, rows);
  return { status: "rejected", candidate: { ...candidate } };
});
