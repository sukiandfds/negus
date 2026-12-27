import type { SessionMessage } from "../../conversations/model/types";
import type { RealtimeConnectedEvent } from "../../../shared/model/realtime";
import type { MediaFile } from "../../../shared/model/media";
import type { ContextStatus } from "../../context-management/model/types";
import type { FollowUpQueueItem } from "../../conversations/model/followUpQueue";
import type { ThreadGoal } from "../../goals/model/types";

export type ExecutionPhase =
  | "idle"
  | "submitted"
  | "working"
  | "command"
  | "fileChange"
  | "tool"
  | "responding"
  | "finalizing"
  | "waitingOnApproval"
  | "waitingOnUserInput"
  | "completed"
  | "failed"
  | "interrupted"
  | "stopping"
  | "systemError"
  | "recovering"
  | "unknown";

export interface ExecutionActivity {
  command?: string;
  capabilities?: {kind:string; label:string}[];
  id: string;
  phase: ExecutionPhase;
  label: string;
  detail: string;
  completed: boolean;
  updatedAt: string;
}

export interface ExecutionStatus {
  type: "execution_status";
  threadId: string;
  turnId: string;
  phase: ExecutionPhase;
  label: string;
  detail: string;
  commentary: string;
  restoredFromCompaction?: string;
  interruptionReason?: string;
  notices?: string[];
  hasFinalAnswer?: boolean;
  streamingItemId?: string;
  streamingText?: string;
  activities: ExecutionActivity[];
  active: boolean;
  startedAt: string | null;
  updatedAt: string | null;
  durationMs?: number | null;
  lastEventAt?: string | null;
  lastProbeAt?: string | null;
  eventEpoch?: string;
  eventSeq?: number;
}

export interface AssistantDeltaEvent {
  type: "assistant_delta";
  threadId: string;
  turnId: string;
  itemId: string;
  delta: string;
  eventEpoch?: string;
  eventSeq?: number;
}

export interface AssistantCommentaryEvent {
  type: "assistant_commentary";
  threadId: string;
  turnId?: string;
  itemId: string;
  text: string;
  eventEpoch?: string;
  eventSeq?: number;
}

export interface SessionsChangedEvent {
  type: "sessions_changed";
  threadId?: string;
  eventEpoch?: string;
  eventSeq?: number;
}

export interface UserMessageSubmittedEvent {
  type: "user_message_submitted";
  threadId: string;
  submissionId: string;
  queueSubmissionId?: string;
  sequence?: number;
  messageId: string;
  text: string;
  attachments?: MediaFile[];
  createdAt: string;
  authorId?: string;
  authorName?: string;
  displaySourceAgentId?: string;
}

export interface QueueChangedEvent {
  type: "queue_changed";
  threadId: string;
  reason: string;
  items: FollowUpQueueItem[];
  eventEpoch?: string;
  eventSeq?: number;
}

export interface GoalStatusEvent {
  type: "goal_status";
  threadId: string;
  conversationId?: string;
  goal: ThreadGoal | null;
}

export interface UserInputOption {
  label: string;
  description: string;
}

export interface UserInputQuestion {
  id: string;
  header: string;
  question: string;
  isOther: boolean;
  isSecret: boolean;
  options: UserInputOption[] | null;
}

export interface UserInputRequest {
  requestId: string | number;
  threadId: string;
  turnId: string;
  itemId: string;
  isBlocking: boolean;
  required?: boolean;
  expiresAt?: number;
  questions: UserInputQuestion[];
}

export interface UserInputRequestedEvent {
  type: "user_input_requested";
  threadId: string;
  request: UserInputRequest;
}

export interface UserInputResolvedEvent {
  type: "user_input_resolved";
  turnId?: string;
  threadId: string;
  requestId: string | number;
}

export interface HeartbeatEvent {
  type: "heartbeat";
  active: boolean;
  at: string;
}

export type ProjectEvent =
  | { type: "assistant_message_completed"; threadId: string; message: SessionMessage; latency?: { attempt:string; browserAttempt?:string }; eventEpoch?: string; eventSeq?: number }
  | { type: "user_message_accepted"; threadId: string; turnId: string; submissionId: string; modelSwitch?: string }
  | { type: "employee_model_switched"; threadId: string; submissionId: string; model: string; modelProviderId: string }
  | ExecutionStatus
  | AssistantDeltaEvent
  | AssistantCommentaryEvent
  | SessionsChangedEvent
  | UserMessageSubmittedEvent
  | QueueChangedEvent
  | GoalStatusEvent
  | UserInputRequestedEvent
  | UserInputResolvedEvent
  | ContextStatus
  | HeartbeatEvent
  | RealtimeConnectedEvent;
