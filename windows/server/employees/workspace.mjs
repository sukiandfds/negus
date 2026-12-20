import path from "node:path";
import { employeeGroupHistory } from "../group-chat/employee-history.mjs";
import { createModelDefaultsStore } from "../models/model-defaults-store.mjs";
import { createGroupRoomStore } from "../group-chat/group-room-store.mjs";
import { createAgentConversationStore } from "./agent-conversation-store.mjs";
import { createGroupRoomDirectory } from "../group-chat/group-room-directory.mjs";
import { createEmployeeProjectRegistry } from "../project-directory/employee-project-registry.mjs";
import { createProjectIdentityStore } from "../project-directory/project-identity-store.mjs";
import { createEmployeeGrowthStore } from "../employee-growth/employee-growth-store.mjs";
import { createEmployeeGrowthReviewer } from "../employee-growth/employee-growth-reviewer.mjs";
import { createEmployeeGrowthService } from "../employee-growth/employee-growth-service.mjs";

export async function createEmployeeWorkspace({ project, projectRoot, employeeDefinitions, refreshBusinessProjects, broadcast }) {
  const userModelDefaults = await createModelDefaultsStore(path.join(projectRoot, "runtime", "model-defaults.json")).read();
  const employeeDefaultSettings = {
    modelProviderId: userModelDefaults.providerId,
    model: userModelDefaults.model.split("::").at(-1),
    reasoningEffort: userModelDefaults.effort,
  };
  const employeeRegistry = await createEmployeeProjectRegistry({
    stateFile: path.join(projectRoot, "runtime", "employee-projects.json"),
    workspaceRoot: projectRoot,
    definitions: employeeDefinitions,
    defaultModelSettings: employeeDefaultSettings,
  });
  const projectIdentity = await createProjectIdentityStore({
    stateFile: path.join(projectRoot, "runtime", "project-identities.json"),
    project,
    projectRoot,
    registry: employeeRegistry,
    businessProjects: refreshBusinessProjects,
  });
  const projectIdentities = projectIdentity.list();
  const roomIdForProject = (identity) => identity.kind === "personal"
    ? "current-project"
    : `project-room:${identity.projectId}`;
  const groupHistory = employeeGroupHistory({
    registry: employeeRegistry, projects: projectIdentity, broadcast,
    getRoom: id => groupRoomDirectory.get(id), history: () => employeeConversationStore,
  });
  const agentDefinitions = employeeRegistry.listRuntimeProfiles().map(
    ({ id, name, shortName, aliases, responsibility, instructions, modelProviderId, model, reasoningEffort }) =>
      ({ id, name, shortName, aliases, responsibility, instructions, modelProviderId, model, reasoningEffort }),
  );
  const groupRoomEntries = await Promise.all(projectIdentities.filter((identity) => identity.kind !== "employee").map(async (identity) => {
    const roomId = roomIdForProject(identity);
    const stateFile = identity.kind === "personal"
      ? path.join(projectRoot, "runtime", "group-room.json")
      : path.join(projectRoot, "runtime", "group-rooms", `${encodeURIComponent(identity.projectId)}.json`);
    const room = await createGroupRoomStore({
      stateFile,
      project: identity.name,
      projectId: identity.projectId,
      roomId,
      agentDefinitions,
      defaultModelSettings: employeeDefaultSettings,
      broadcast,
      onMessageCreated: groupHistory.onMessageCreated,
    });
    return { identity, room };
  }));
  const groupRoom = groupRoomEntries.find(({ identity }) => identity.kind === "personal")?.room
    || groupRoomEntries[0]?.room;
  const groupRoomDirectory = createGroupRoomDirectory({ rooms: groupRoomEntries.map(({ room }) => room) });
  const employeeConversationStore = await createAgentConversationStore({
    stateFile: path.join(projectRoot, "runtime", "employee-conversations.json"),
    historyRoot: path.join(projectRoot, "runtime", "employee-conversations"),
    groupRoom,
    roomDirectory: groupRoomDirectory,
  });
  const employeeGrowthStore = await createEmployeeGrowthStore({
    stateFile: path.join(projectRoot, "runtime", "employee-growth.json"),
    registry: employeeRegistry,
  });
  const employeeGrowth = createEmployeeGrowthService({
    registry: employeeRegistry,
    store: employeeGrowthStore,
    reviewer: createEmployeeGrowthReviewer(),
    conversationStore: employeeConversationStore,
    broadcast,
  });
  for (const employee of employeeRegistry.list()) await employeeGrowth.syncRules(employee.id);
  return {
    employeeRegistry, employeeDefaultSettings, projectIdentity, groupHistory, groupRoom, groupRoomDirectory,
    employeeConversationStore, employeeGrowthStore, employeeGrowth,
  };
}
