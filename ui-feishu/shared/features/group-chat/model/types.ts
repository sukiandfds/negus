import type { BodyPreview } from "../../conversations/model/types";
import type { MediaFile } from "../../../shared/model/media";

export interface GroupMember {
  id: string;
  name: string;
  lastSeenAt: string;
}

export interface GroupAgent {
  id: string;
  name: string;
  shortName: string;
  aliases?: string[];
  responsibility: string;
  modelProviderId?: string;
  model?: string;
  reasoningEffort?: string;
  threadId: string | null;
  phase: string;
  label: string;
  detail: string;
  active: boolean;
  updatedAt: string | null;
}

export interface GroupMessage {
  id: string;
  clientMessageId?: string | null;
  itemId?: string;
  phase?: "commentary";
  workId?: string | null;
  sequence?: number;
  pending?: boolean;
  type: "human" | "agent" | "system";
  authorId: string;
  authorName: string;
  agentId: string | null;
  targetAgentIds?: string[];
  replyTo?: { id: string; authorName: string; text: string; sequence?: number } | null;
  failure?: boolean;
  deliveryError?: string;
  text: string;
  editedAt?: string | null;
  editHistory?: Array<{ text: string; editedAt: string }>;
  attachments?: MediaFile[];
  artifactIds?: string[];
  createdAt: string;
}

export interface GroupStreamingMessage {
  workId: string;
  agentId: string;
  agentName?: string;
  itemId: string;
  text: string;
  startedAt: string;
}

export interface GroupActiveWork {
  workId: string;
  agentId: string;
  agentName: string;
  startedAt: string;
  phase: "working";
}

export interface GroupRoom {
  id: string;
  name: string;
  projectId: string;
  createdBy?: "user" | "assistant";
  creatorName?: string;
  messageCount?: number;
  archived?: boolean;
  lastActivityAt?: string;
  latestMessage?: Pick<GroupMessage, "id" | "sequence"> & BodyPreview;
}

export interface GroupGoal {
  id: string;
  title: string;
  constraints: string;
  ended: boolean;
  inferred: boolean;
  sourceMessageId: string | null;
  sourceSequence: number;
  sourceQuote: string;
  createdAt: string;
  updatedAt: string;
  actor: { id: string; name: string };
}

export interface GroupDecision {
  id: string;
  text: string;
  sourceMessageId: string;
  sourceSequence: number;
  confirmedBy: { id: string; name: string };
  recordedBy: { id: string; name: string };
  status: "active" | "superseded" | "withdrawn";
  supersedesId?: string | null;
  supersededById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GroupRisk {
  id: string;
  text: string;
  kind: "risk" | "blocker" | "question";
  status: "open" | "resolved";
  sourceMessageId?: string | null;
  sourceSequence?: number;
  recordedBy: { id: string; name: string };
  createdAt: string;
}

export interface GroupHold {
  id: string;
  goalId: string;
  active: boolean;
  reason: string;
  sourceMessageId?: string | null;
  sourceSequence?: number;
  createdBy: { id: string; name: string };
  createdAt: string;
  interrupted: Array<{ taskId: string; agentId: string; agentName: string; state: string; title: string; detail: string; stopVerified?: boolean | null; stopDetail?: string }>;
}

export interface GroupTaskOutcome {
  taskId: string;
  agentId: string;
  agentName: string;
  state: string;
  title: string;
  summary: string;
  messageId?: string | null;
  updatedAt: string;
}

export interface GroupSharedState {
  revision: number;
  updatedAt: string;
  currentGoalId: string;
  goal: GroupGoal | null;
  goals: GroupGoal[];
  decisions: GroupDecision[];
  activeDecisions: GroupDecision[];
  risks: GroupRisk[];
  openRisks: GroupRisk[];
  hold: GroupHold | null;
  holds: GroupHold[];
  taskOutcomes: GroupTaskOutcome[];
}

export interface GroupReadProgress {
  agentId: string;
  name: string;
  readSequence: number;
  latestSequence: number;
  pendingCount: number;
  nextSequence: number | null;
}

export interface GroupSnapshot {
  project: string;
  projectId: string;
  room: GroupRoom;
  messages: GroupMessage[];
  agents: GroupAgent[];
  members: GroupMember[];
  activeWorks?: GroupActiveWork[];
  shared?: GroupSharedState;
  readProgress?: GroupReadProgress[];
  history?: GroupMessageHistory;
}

export interface GroupMessagePage {
  messages: GroupMessage[];
  date: string;
  found: boolean;
  hasOlder: boolean;
  hasNewer: boolean;
  oldestSequence: number;
  newestSequence: number;
}

export type GroupMessageHistory = Omit<GroupMessagePage, "messages">;

export interface GroupRoomListResponse {
  rooms: GroupRoom[];
}

export interface StoredMember {
  id: string;
  name: string;
}

export interface GroupSendResponse {
  message: GroupMessage;
  execution: {
    jobId: string;
    agentIds: string[];
    agentNames?: string[];
    status: string;
    queuedBehind?: number;
    mode?: "broadcast" | "targeted";
    assignmentId?: string;
    targets?: Array<{ id: string; state: string }>;
  } | null;
  deduplicated?: boolean;
  listening?: boolean;
  mode?: "broadcast" | "targeted" | "listening";
  notice?: string;
}

export interface GroupInterruptResponse {
  status: "interrupting" | "interrupted";
  unresolvedCount?: number;
  interruptedAgentIds: string[];
  cancelledDiscussionCount: number;
}

export interface GroupSharedUpdateResponse {
  result: unknown;
  shared: GroupSharedState;
  readProgress: GroupReadProgress[];
}

export type GroupEvent =
  | { type: "connected"; roomId?: string }
  | { type: "group_room_updated"; roomId: string; room: GroupRoom; agents: GroupAgent[] }
  | { type: "group_message_created"; roomId?: string; message: GroupMessage; messageCount?: number }
  | { type: "group_message_updated"; roomId?: string; message: GroupMessage }
  | { type: "group_agent_updated"; roomId?: string; agent: GroupAgent }
  | { type: "group_members_changed"; roomId?: string; members: GroupMember[] }
  | { type: "group_shared_updated"; roomId?: string; shared: GroupSharedState; readProgress: GroupReadProgress[] }
  | { type: "group_agent_started"; roomId?: string; agentId: string; agentName: string; workId: string; startedAt: string }
  | { type: "group_agent_delta"; roomId?: string; agentId: string; workId?: string; itemId: string; delta: string };
