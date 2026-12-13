import { createClientId } from "../../../shared/id/clientId";
import { readStorage, writeStorage } from "../../../shared/state/storage";
import type { StoredMember } from "../model/types";

const memberKey = "negus-group-member";

export const getOrCreateMember = (): StoredMember => {
  const saved = readStorage<StoredMember>(memberKey) || readStorage<StoredMember>("codex-collab-group-member");
  const id = typeof saved?.id === "string" && saved.id.trim() && !saved.id.trim().startsWith("external:")
    ? saved.id.trim() : createClientId("member");
  const member = { id, name: "我" };
  writeStorage(memberKey, member);
  return member;
};
