export const clean = (value, maxLength = 240) => String(value || "").trim().slice(0, maxLength);

export const publicStatus = (value) => {
  const phase = clean(value?.phase, 64) || "idle";
  const label = clean(value?.label, 120) || "idle";
  const occupied = /occupied|busy|locked|占用|锁定/iu.test(`${phase} ${label}`);
  const active = value?.active === true;
  return {
    phase,
    label,
    active,
    turnId: clean(value?.turnId, 160),
    updatedAt: value?.updatedAt || null,
    indicator: occupied ? "red" : active ? "green" : null,
  };
};

export const employeeWorkStatus = (mainStatus, groups, tasks) => {
  const groupCount = groups.filter((item) => item.status?.active).length;
  const taskCount = tasks.filter((item) => item.status?.active).length;
  const activeCount = (mainStatus?.active ? 1 : 0) + groupCount + taskCount;
  if (!activeCount) return mainStatus;
  const label = groupCount || taskCount
    ? activeCount > 1
      ? `正在进行 ${activeCount} 项工作`
      : groupCount
        ? "正在群聊工作"
        : "正在处理后台任务"
    : "正在主对话工作";
  const occupied = item => item.status?.indicator === "red";
  const busy = mainStatus?.indicator === "red" || groups.some(occupied) || tasks.some(occupied);
  return {
    ...mainStatus,
    phase: "running",
    label,
    active: true,
    indicator: busy ? "red" : "green",
  };
};

export const latestTimestamp = values => {
  let latest = null, time = -Infinity;
  for (const value of values) {
    const timestamp = value ? Date.parse(value) : NaN;
    if (timestamp > time) {
      time = timestamp;
      latest = value;
    }
  }
  return latest;
};
