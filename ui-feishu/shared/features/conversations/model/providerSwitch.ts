import type { SessionMessage } from "./types";

export const switchingTo = (model: string) => ({ modelSwitch: model, modelSwitchState: "switching" as const });
export const selectedForSend = (model: string) => ({ modelSwitch: model, modelSwitchState: "selected" as const });
export const settleSwitch = (message: Pick<SessionMessage, "modelSwitchState"> | undefined, failed: boolean) =>
  message?.modelSwitchState === "switching" || message?.modelSwitchState === "selected"
    ? { modelSwitchState: failed ? "failed" as const : "selected" as const } : {};
