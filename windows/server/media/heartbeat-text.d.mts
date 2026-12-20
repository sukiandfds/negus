export const QUIET_HEARTBEAT_TEXT: string;
export interface HeartbeatUser {
  automationId: string | null;
  currentTimeIso: string;
  instructions: string;
}

export function parseHeartbeatUser(text: string): HeartbeatUser | null;
export function heartbeatAssistantText(text: string): string | null;

export function presentConversationMessage<T extends {role: string; text: string}>(message: T): {
  message: T;
  user: HeartbeatUser | null;
  assistantText: string | null;
};
