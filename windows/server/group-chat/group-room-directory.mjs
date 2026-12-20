import { contentPreview } from "../conversations/content-preview.mjs";

const summarize = store => {
  const room = store.info();
  const last = store.latestMessage();
  if (!last) return room;
  return {
    ...room,
    lastActivityAt: last.createdAt,
    latestMessage: { id: last.id, sequence: last.sequence, text: (contentPreview(last) || "[附件]").slice(0, 260) },
  };
};

export function createGroupRoomDirectory({ rooms }) {
  const registered = new Map(rooms.map(store => [store.info().id, store]));
  const stores = () => [...registered.values()];
  const get = id => registered.get(String(id || "").trim()) || null;
  return {
    get,
    register: store => registered.set(store.info().id, store),
    list: () => stores().map(summarize),
    listForAgent: agentId => stores().filter(store => store.getAgent(agentId)).map(store => store.info()),
    threadIds: () => [...new Set(stores().flatMap(store => store.listAgents().map(agent => String(agent.threadId || "").trim().slice(0, 120))).filter(Boolean))],
    require(id) {
      const room = get(id);
      if (!room) throw Object.assign(new Error("目标群聊不可用"), { statusCode: 404 });
      return room;
    },
    close: () => Promise.all(stores().map(store => store.close())),
  };
}
