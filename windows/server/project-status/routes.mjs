import { sendJson } from "../http/request-utils.mjs";

export async function readProjectDay(activityIndex, events, query) {
  const day = await activityIndex.read(query);
  const eventsForDay = events && day.window ? (await events.history(query.projectId))
    .filter(e => e.at >= day.window.start && e.at < day.window.end).map(events.currentState) : [];
  if (!eventsForDay.length) return { day, events: eventsForDay };
  const external = eventsForDay.map(e => ({
    id: e.id, kind: "external_activity", source: "external-assistant", projectId: query.projectId,
    occurredAt: e.at, authorName: e.actor === "owner" ? "本人" : e.actor, text: e.tool + " · " + e.state,
    callId: e.callId, objectId: e.objectId,
  }));
  const activities = [...day.activities, ...external].sort((a,b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id));
  const counts = { ...day.counts, total: day.counts.total + external.length, external_activity: external.length };
  return { day: { ...day, activities, counts }, events: eventsForDay };
}

export const createProjectReviewRoutes = ({ activityIndex, projectStatus, events }) => async (request, response, url) => {
  if (projectStatus && url.pathname === "/api/project-status" && request.method === "GET") {
    const projectId = String(url.searchParams.get("projectId") || "").trim();
    const projectRoot = String(url.searchParams.get("projectRoot") || "").trim();
    if (!projectId && !projectRoot) {
      sendJson(response, { error: "projectId or projectRoot is required" }, 400);
      return true;
    }
    sendJson(response, projectStatus.get({
      projectId,
      projectRoot,
      timeZoneOffsetMinutes: Number(url.searchParams.get("timeZoneOffsetMinutes") || -new Date().getTimezoneOffset()),
    }));
    return true;
  }
  if (url.pathname !== "/api/project-review/activity" || request.method !== "GET") return false;
  const projectId = String(url.searchParams.get("projectId") || "").trim();
  const date = String(url.searchParams.get("date") || "").trim();
  if (!projectId || !date) {
    sendJson(response, { error: "projectId and date are required" }, 400);
    return true;
  }
  const requestedOffset = url.searchParams.get("timeZoneOffsetMinutes");
  const { day } = await readProjectDay(activityIndex, events, {
    projectId,
    date,
    ...(requestedOffset === null ? {} : { timeZoneOffsetMinutes: Number(requestedOffset) }),
  });
  sendJson(response, day);
  return true;
};
