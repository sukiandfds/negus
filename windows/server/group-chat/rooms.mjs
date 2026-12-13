import { createJsonWriter, readJsonFile } from '../persistence/json-file.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createGroupRoomStore } from './group-room-store.mjs';
import { createGroupTaskService } from './group-task-service.mjs';

export async function registerGroupRooms({ stateRoot, roomDirectory, services, projects, employees, createServiceOptions, broadcast, onMessageCreated, defaultModelSettings = null }) {
  const file = path.join(stateRoot, 'rooms.json');
  const records = await readJsonFile(file, []);
  const writer = createJsonWriter(file, null, { trailingNewline: false });
  const save = () => writer.persist(structuredClone(records));
  const changingMembers = new Set();
  let pending = Promise.resolve();
  const serialize = operation => {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  };
  const profilesFor = ids => {
    const profiles = employees().filter(employee => ids.includes(employee.id));
    if (profiles.length !== ids.length) throw Object.assign(new Error('群聊员工不存在'), { statusCode: 400 });
    return profiles;
  };
  let recordsChanged = false;
  const start = async (identity, room) => {
    const id = room.info().id;
    services.set(id, await createGroupTaskService({
      ...createServiceOptions(identity, room), room, stateRoot: path.join(stateRoot, 'tasks', id),
      changingMembers: () => changingMembers.has(id),
    }));
  };
  const identities = new Map(projects().map(identity => [identity.projectId, identity]));
  for (const room of roomDirectory.list()) {
    const identity = identities.get(room.projectId);
    if (identity) await start(identity, roomDirectory.require(room.id));
  }
  const register = async (record, { allowMissing = false } = {}) => {
    const identity = projects().find(project => project.projectId === record.projectId && project.kind !== 'employee');
    if (!identity && !allowMissing) throw Object.assign(new Error('群聊关联项目不存在'), { statusCode: 400 });
    if (!identity && !record.archived) {
      record.archived = true;
      recordsChanged = true;
    }
    const profiles = profilesFor(record.agentIds);
    const store = await createGroupRoomStore({ stateFile: path.join(stateRoot, `${record.id}.json`), project: identity?.name || record.name,
      projectId: identity?.projectId || record.projectId, roomId: record.id, record, agentDefinitions: profiles, broadcast, onMessageCreated, defaultModelSettings });
    if (identity) await start(identity, store);
    roomDirectory.register(store);
    return store.info();
  };
  for (const record of records) if (!roomDirectory.get(record.id)) await register(record, { allowMissing: true });
  if (recordsChanged) await save();
  roomDirectory.create = (input, creator = { id: 'user', name: '我' }) => serialize(async () => {
    const requestId = typeof input.requestId === 'string' && /^[\w-]{1,80}$/.test(input.requestId) ? input.requestId : '';
    if (!requestId) throw Object.assign(new Error('创建请求标识无效'), { statusCode: 400 });
    const saved = records.find(record => record.requestId === requestId);
    if (saved) {
      if (saved.projectId !== input.projectId) throw Object.assign(new Error('请求标识属于其他项目'), { statusCode: 409 });
      return roomDirectory.get(saved.id)?.info() || register(saved);
    }
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : '未命名群聊';
    const agentIds = [...new Set(Array.isArray(input.agentIds) ? input.agentIds : [])];
    const record = { id: `chat-${randomUUID()}`, name, projectId: String(input.projectId || ''), agentIds, requestId,
      creator, createdAt: new Date().toISOString() };
    profilesFor(agentIds);
    if (!projects().some(p => p.projectId === record.projectId && p.kind !== 'employee'))
      throw Object.assign(new Error('群聊关联项目不存在'), { statusCode: 400 });
    // Persist before publishing. A failed service start can reuse the same room on retry.
    await writer.persist([...records, record]);
    records.push(record);
    const room = await register(record);
    broadcast({ type: 'sessions_changed', roomId: room.id });
    return room;
  });
  roomDirectory.update = (roomId, patch) => serialize(async () => {
    const record = records.find(item => item.id === roomId);
    if (!record) throw Object.assign(new Error('群聊不存在'), { statusCode: 404 });
    const next = { ...record };
    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name || name.length > 120) throw Object.assign(new Error('群聊名称不能为空且不能超过 120 个字符'), { statusCode: 400 });
      next.name = name;
    }
    if (patch.archived !== undefined) next.archived = Boolean(patch.archived);
    const store = roomDirectory.require(roomId);
    let profiles;
    if (patch.agentIds !== undefined) {
      if (!Array.isArray(patch.agentIds)) throw Object.assign(new Error('群成员格式错误'), { statusCode: 400 });
      if (services.get(roomId)?.hasPendingWork()) throw Object.assign(new Error('群内任务结束后再调整成员'), { statusCode: 409 });
      next.agentIds = [...new Set(patch.agentIds)];
      profiles = profilesFor(next.agentIds);
      changingMembers.add(roomId);
    }
    try {
      await writer.persist(records.map(r => r === record ? next : r));
      Object.assign(record, next);
      if (profiles) store.setAgents(profiles);
    } finally {
      changingMembers.delete(roomId);
    }
    broadcast({ type: 'sessions_changed', roomId });
    broadcast({ type: 'group_room_updated', roomId, room: store.info(), agents: store.listAgents() });
    return store.info();
  });
}
