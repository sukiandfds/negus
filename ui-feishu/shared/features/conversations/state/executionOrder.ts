import { terminalPhases } from "../../../../../windows/server/execution/turn-phases.mjs";
import type { ExecutionStatus } from "../../execution/model/types";

// FEAT-002: body revisions are not evidence that execution is newer.
type ExecutionEvidence = { phase?: string; active?: boolean; turnId?: string | null;
  eventEpoch?: string; eventSeq?: number; updatedAt?: string | null; startedAt?: string | null };
export const terminalExecution = (status?: ExecutionEvidence) => Boolean(status && !status.active
  && terminalPhases.has(status.phase || ''));
export const executionOrder = (candidate: ExecutionEvidence, baseline: ExecutionEvidence): number | null => {
  if (candidate.eventEpoch && candidate.eventEpoch === baseline.eventEpoch
    && candidate.eventSeq != null && baseline.eventSeq != null) return candidate.eventSeq - baseline.eventSeq;
  const before = Date.parse(baseline.updatedAt || '');
  const after = Date.parse(candidate.updatedAt || candidate.startedAt || '');
  return Number.isFinite(before) && Number.isFinite(after) ? after - before : null;
};
export const newerExecution = (candidate: ExecutionEvidence, baseline: ExecutionEvidence) => (executionOrder(candidate, baseline) ?? 0) > 0;
export const withStreamingStatus = (status: ExecutionStatus, live?: ExecutionStatus) =>
  status.active && status.turnId && live?.turnId === status.turnId ? { ...status,
    streamingItemId: live.streamingItemId ?? status.streamingItemId, streamingText: live.streamingText ?? status.streamingText,
    commentary: live.commentary ?? status.commentary } : status;
