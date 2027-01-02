export const taskModelSettings = task => ({
  modelProviderId: task.runtime?.modelProviderId || task.modelProviderId || '',
  model: task.runtime?.model || task.model || '',
  reasoningEffort: task.runtime?.reasoningEffort || task.reasoningEffort || '',
});

export const tracksStartup = task => !task.source?.roomId && ['assistant', 'delegation'].includes(task.kind);
export const startupConfirmed = task => (task.state === 'running' || task.state === 'completed')
  && (!tracksStartup(task) || Boolean(task.runtime?.turnId && task.runtime.outputTurnId === task.runtime.turnId));

export const taskStartupReceipt = async (kernel, task) => {
  const current = await kernel.waitForStart(task.id, 15000, task.waitForResult);
  const confirmed = startupConfirmed(current);
  const message = confirmed ? '已确认任务开始执行'
    : current.state === 'failed' ? `启动或执行失败：${current.error || '任务未产生错误详情'}`
      : current.state === 'running' ? '请求已受理，等待模型回复或调用工具'
        : current.state === 'completed' ? '任务已结束，未记录到模型输出'
        : current.state === 'queued' ? '任务已创建，仍在等待调度，尚未确认启动'
        : current.state === 'starting' ? '任务已创建，正在建立执行会话，尚未确认启动'
          : current.state === 'needs-reconciliation' ? '任务已创建，启动响应不确定，正在核对真实状态'
            : `任务已创建，当前状态为 ${current.state || '未知'}，尚未确认正常启动`;
  return { ...current, startup: { confirmed, state: current.state, message,
    threadId: current.runtime?.threadId || '', turnId: current.runtime?.turnId || '',
    ...taskModelSettings(current),
    routing: current.taskRouting || null,
    error: confirmed || (tracksStartup(current) && ['running','queued','starting','completed'].includes(current.state)) ? '' : current.error || message } };
};
