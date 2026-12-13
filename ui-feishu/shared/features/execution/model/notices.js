export function executionNotices(status) {
  if (!status) return [];
  if (status.phase === "interrupted" && status.interruptionReason === "serviceRestart") return [];
  const notices = new Set(status.notices || []);
  if (["failed", "systemError", "interrupted"].includes(status.phase) && status.detail)
    notices.add(status.detail);
  return [...notices];
}
