// Keep mutable information at the end of the native transcript. Commit its revision
// only after Codex accepts the turn; a failed submission must be able to retry.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { profileForContext } from "../settings/profile-service.mjs";

const profileRevision = content => createHash("sha256").update(content).digest("hex");
const changesHistory = new Set([
  "thread/unsubscribe", "thread/compact/start", "thread/rollback", "thread/revert",
  "thread/archive", "thread/unarchive", "turn/interrupt",
]);
const sessionIdentity = thread => {
  if (typeof thread?.sessionId === "string" && thread.sessionId
    && ["idle", "active"].includes(thread.status?.type)) return thread.sessionId;
};

// The topic writer sends both fields as one application message. Keep its full
// message on cold turns and leave unfamiliar payloads untouched.
function topicFields(context) {
  if (context?.kind !== "application" || typeof context.value !== "string") return;
  try {
    const fields = JSON.parse(context.value);
    if (fields && Object.keys(fields).length === 2
      && typeof fields.本轮话题草稿路径 === "string" && fields.本轮话题草稿路径
      && typeof fields.记录要求 === "string" && fields.记录要求) return fields;
  } catch { /* The original value still goes through. */ }
}

export function conversationContext(root) {
  const revisions = new Map();
  let latestProfile = { content: "", revision: profileRevision("") };
  const remember = (id, value) => {
    revisions.delete(id);
    revisions.set(id, value);
    if (revisions.size > 4096) revisions.delete(revisions.keys().next().value);
  };
  return {
    reset(id) { if (id) revisions.delete(id); else revisions.clear(); },
    observe({ method, params }) {
      const id = params?.threadId;
      if (id && (method === "thread/compacted" || method === "thread/closed"
        || (method === "thread/status/changed" && params.status?.type === "notLoaded")
        || ((method === "item/started" || method === "item/completed") && params.item?.type === "contextCompaction")
        || (method === "turn/completed" && params.turn?.status !== "completed"))) revisions.delete(id);
    },
    async send(method, params, submit) {
      const id = params.threadId;
      if (method === "thread/resume" && !id) {
        revisions.clear();
        try { return await submit(method, params); }
        finally { revisions.clear(); }
      }
      if (method === "thread/start") {
        const result = await submit(method, params);
        const sessionId = sessionIdentity(result?.thread);
        if (result?.thread?.id) {
          revisions.delete(result.thread.id);
          if (sessionId) remember(result.thread.id, { sessionId });
        }
        return result;
      }
      if (method === "thread/resume") {
        const last = revisions.get(id), pending = { pending: true };
        remember(id, pending);
        try {
          // The transport reports continuity for the actual RPCs, including
          // retries hidden inside the identity wrapper. One successful by-ID
          // resume is required; a native session ID alone can survive reload.
          let continuity = false;
          const result = await submit(method, params, last?.profile && last.sessionId
            ? retained => { continuity = retained === true; }
            : undefined);
          const thread = result?.thread, sessionId = sessionIdentity(thread);
          if (revisions.get(id) === pending && thread?.id === id && sessionId) {
            const sameRuntime = continuity && last.sessionId === sessionId;
            remember(id, sameRuntime ? last : { sessionId });
          }
          return result;
        } finally {
          if (revisions.get(id) === pending) revisions.delete(id);
        }
      }
      if (changesHistory.has(method)) {
        if (id) revisions.delete(id);
        try { return await submit(method, params); }
        finally { if (id) revisions.delete(id); }
      }
      if (method !== "turn/start" || !id) return submit(method, params);
      const { developerInstructions, cwd } = params;
      if (!developerInstructions) {
        revisions.delete(id);
        return submit(method, params);
      }
      const last = revisions.get(id);
      const pending = { pending: true };
      remember(id, pending);
      try {
        const profile = await fs.readFile(path.join(root, "USER_PROFILE.md"), "utf8")
          .catch(error => { if (error.code === "ENOENT") return ""; throw error; });
        const content = profileForContext(profile);
        if (latestProfile.content !== content) latestProfile = { content, revision: profileRevision(content) };
        const version = latestProfile.revision;
        const previous = revisions.get(id) === pending && last?.developerInstructions === developerInstructions
          && last.cwd === cwd ? last : undefined;
        const additionalContext = { ...params.additionalContext };
        if (previous?.profile !== version) {
          const length = previous?.profileLength || 0;
          const suffix = length && content.slice(length).match(/^\r?\n([\s\S]*)$/u)?.[1];
          const appended = suffix && profileRevision(content.slice(0, length)) === previous.profile;
          additionalContext["negus.profile"] = { kind: "application",
            value: appended ? "用户画像新增内容（本会话此前有效的用户偏好继续适用）：\n" + suffix
              : content ? "当前用户偏好（替代本会话先前的用户画像）：\n" + content : "用户画像已清空，不再沿用此前的画像。" };
        }
        const employee = additionalContext["negus.employee"]?.value;
        if (employee !== undefined) {
          if ((previous?.employee || "") === employee) delete additionalContext["negus.employee"];
          else if (!employee) additionalContext["negus.employee"] = { kind:"application", value:"此前的员工补充上下文已清空。" };
        }
        const topicRecall = additionalContext["negus.topicRecall"]?.value;
        const topic = topicFields(additionalContext["negus.topics"]);
        if (topic && topic.记录要求 === previous?.topicGuidance && topicRecall === previous.topicRecall) {
          additionalContext["negus.topics"] = { kind: "application", value: JSON.stringify({
            本轮话题草稿路径: topic.本轮话题草稿路径,
            记录要求: "沿用本会话此前的完整话题记录要求；本轮使用上面的草稿路径。",
          }) };
        }
        if (topicRecall && topicRecall === previous?.topicRecall) delete additionalContext["negus.topicRecall"];
        const model = additionalContext["negus.model"]?.value;
        if (model && previous?.model === model) delete additionalContext["negus.model"];
        const { additionalContext: _, ...rest } = params;
        const result = await submit(method, Object.keys(additionalContext).length ? { ...rest, additionalContext } : rest);
        if (revisions.get(id) === pending && !last?.pending) {
          remember(id, { sessionId:last?.sessionId, developerInstructions, cwd, profile: version, profileLength: content.length,
            employee, model, topicRecall, topicGuidance: topic?.记录要求 });
        }
        return result;
      } finally {
        // A failure, overlap or invalidation during submission leaves no trusted revision.
        if (revisions.get(id) === pending) revisions.delete(id);
      }
    },
  };
}
