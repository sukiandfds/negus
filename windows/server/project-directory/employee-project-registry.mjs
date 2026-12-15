import fs from "node:fs/promises";
import path from "node:path";
import { builtInEmployeesRoot, loadEmployeeDefinitions } from "../employees/employee-definitions.mjs";
import { CURRENT_MODEL_PROVIDER_ID } from "../models/model-provider-service.mjs";
import { cloneJson, readJsonFile, createJsonWriter } from "../persistence/json-file.mjs";

const clean = (value, maxLength = 200) => String(value || "").trim().slice(0, maxLength);

const readStored = async (stateFile) => {
  try {
    const stored = await readJsonFile(stateFile, {});
    return Array.isArray(stored?.employees) ? stored.employees : [];
  } catch { return []; }
};

const normalize = (definition, saved = {}, workspaceRoot, defaultModelSettings = null) => {
  const explicitSelection = saved.modelSelectionSource === 'explicit'
    || saved.pendingModelSettings?.modelSelectionSource === 'explicit';
  const defaults = defaultModelSettings && !explicitSelection ? defaultModelSettings : null;
  const savedProviderId = clean(saved.modelProviderId, 80) || clean(definition.modelProviderId, 80) || CURRENT_MODEL_PROVIDER_ID;
  const savedModel = clean(saved.model, 120) || clean(definition.model, 120) || "";
  const savedEffort = clean(saved.reasoningEffort ?? definition.reasoningEffort, 40);
  const defaultProviderId = defaults?.providerId || defaults?.modelProviderId || '';
  const defaultModel = defaults?.model || '';
  const defaultEffort = defaults?.effort || defaults?.reasoningEffort || '';
  const existingThread = Boolean(saved.mainThreadId);
  const modelProviderId = existingThread || explicitSelection ? savedProviderId : defaultProviderId || savedProviderId;
  const model = existingThread || explicitSelection ? savedModel : defaultModel || savedModel;
  const reasoningEffort = existingThread || explicitSelection ? savedEffort : defaultEffort || savedEffort;
  const pendingModelSettings = saved.pendingModelSettings?.modelSelectionSource === 'explicit'
    ? saved.pendingModelSettings : null;
  return {
    ...definition,
    // User-visible employees operate on the same project workspace as the main
    // agent. Their private context remains isolated below, but cwd must not hide
    // the repository behind employees/<id>.
    projectRoot: clean(workspaceRoot, 400),
    contextRoot: clean(saved.contextRoot, 400) || path.join(workspaceRoot, "runtime", "employee-contexts", definition.id),
    modelProviderId,
    model,
    reasoningEffort,
    modelSelectionSource: explicitSelection ? 'explicit' : 'default',
    pendingModelSettings,
    selectionSubmission: clean(saved.selectionSubmission, 160),
    mainThreadId: clean(saved.mainThreadId, 120) || null,
    mainCreator: existingThread ? saved.mainCreator : undefined,
    runtimeThreadIds: (Array.isArray(saved.runtimeThreadIds) ? saved.runtimeThreadIds : []).map(id => clean(id, 120)).filter(Boolean),
    modelSwitchPending: clean(saved.modelSwitchPending, 120),
    historySegments: Array.isArray(saved.historySegments) ? saved.historySegments : [],
    conversationId: clean(saved.conversationId, 120) || null,
    conversationTitle: clean(saved.conversationTitle, 240) || null,
    conversationArchived: saved.conversationArchived === true,
    updatedAt: saved.updatedAt || null,
  };
};

export const createEmployeeProjectRegistry = async ({ stateFile, workspaceRoot, definitions = null, defaultModelSettings = null }) => {
  const employeeDefinitions = definitions || await loadEmployeeDefinitions(
    builtInEmployeesRoot,
    path.join(workspaceRoot, "employees"),
  );
  const saved = new Map((await readStored(stateFile)).map((entry) => [entry?.id, entry]));
  const employees = new Map(employeeDefinitions.map((definition) => [
    definition.id,
    normalize(definition, saved.get(definition.id), workspaceRoot, defaultModelSettings),
  ]));
  const { persist, close } = createJsonWriter(stateFile, () => ({ version: 1, employees: [...employees.values()] }));
  const publicEmployee = (employee) => {
    if (!employee) return null;
    const { instructions, historySegments, selectionSubmission, pendingModelSettings, ...publicValue } = employee;
    const { selectionSubmission: _submission, ...pending } = pendingModelSettings || {};
    publicValue.pendingModelSettings = pendingModelSettings ? pending : null;
    return cloneJson(publicValue);
  };
  const requireEmployee = (employeeId) => {
    const employee = employees.get(clean(employeeId, 80));
    if (!employee) throw Object.assign(new Error("Employee does not exist."), { statusCode: 404 });
    return employee;
  };
  const update = async (employeeId, patch) => {
    const current = requireEmployee(employeeId);
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    employees.set(current.id, next);
    try { await persist(); } catch (error) {
      if (employees.get(current.id) === next) employees.set(current.id, current);
      throw error;
    }
    return publicEmployee(next);
  };
  await persist();
  await Promise.all([...employees.values()].flatMap((employee) => [
    fs.mkdir(employee.projectRoot, { recursive: true }),
    fs.mkdir(employee.contextRoot, { recursive: true }),
  ]));
  return {
    list: () => [...employees.values()].map(publicEmployee),
    get: (employeeId) => publicEmployee(employees.get(clean(employeeId, 80))),
    require: requireEmployee,
    listRuntimeProfiles: () => [...employees.values()].map(cloneJson),
    bindMainThread: (employeeId, mainThreadId, mainCreator) => update(employeeId, {
      mainThreadId: clean(mainThreadId, 120) || null, mainCreator, runtimeThreadIds: [], historySegments: [],
    }),
    bindConversation: (employeeId, conversationId) => update(employeeId, { conversationId: clean(conversationId, 120) || null }),
    setConversationTitle: (employeeId, conversationTitle) => update(employeeId, { conversationTitle: clean(conversationTitle, 240) || null }),
    setConversationArchived: (employeeId, conversationArchived) => update(employeeId, { conversationArchived: conversationArchived === true }),
    setPendingModelSettings: (employeeId, settings, selectionSubmission) => update(employeeId, {
      pendingModelSettings: settings, ...(selectionSubmission !== undefined && { selectionSubmission }),
    }),
    setModelSettings: (employeeId, settings, { source = 'explicit', runtimeThreadId = "", modelSwitchPending, historySegments } = {}) => update(employeeId, {
      pendingModelSettings: null,
      selectionSubmission: clean(settings?.selectionSubmission, 160),
      modelSelectionSource: source === 'default' ? 'default' : 'explicit',
      modelProviderId: clean(settings?.modelProviderId, 80) || CURRENT_MODEL_PROVIDER_ID,
      model: clean(settings?.model, 120),
      reasoningEffort: clean(settings?.reasoningEffort, 40),
      ...(runtimeThreadId ? { runtimeThreadIds: [...requireEmployee(employeeId).runtimeThreadIds, runtimeThreadId] } : {}),
      ...(historySegments && { historySegments }),
      ...(modelSwitchPending !== undefined ? { modelSwitchPending } : {}),
    }),
    clearModelSwitchNotice: employeeId => update(employeeId, { modelSwitchPending: "" }),
    close,
  };
};
