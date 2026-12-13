// Preserve ledger order for siblings, even when a result links two branches.
export function createTaskTree(tasks) {
  const children = new Map();
  for (const task of tasks) {
    for (const id of new Set([task.parentTaskId, task.resultOf])) {
      if (!id) continue;
      if (!children.has(id)) children.set(id, []);
      children.get(id).push(task);
    }
  }

  function descendants(roots, includeResults = true) {
    const seen = new Set(roots);
    const result = [];
    // Set iteration visits newly added children in breadth-first order.
    for (const id of seen) {
      for (const task of children.get(id) || []) {
        if (seen.has(task.id) || (!includeResults && task.parentTaskId !== id)) continue;
        seen.add(task.id);
        result.push(task);
      }
    }
    return structuredClone(result);
  }
  const directChildren = id => structuredClone((children.get(id) || []).filter(task => task.parentTaskId === id));
  return { descendants, directChildren, hasChildren: id => children.get(id)?.some(task => task.id !== id) ?? false };
}
