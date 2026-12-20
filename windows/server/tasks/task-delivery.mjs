import { taskModelSettings } from './task-startup.mjs';
import { taskChatUrl } from '../conversations/links.mjs';
import { releaseResult } from './task-release-result.mjs';

const blockedMessage = '来源对话已停止或暂停，结果尚未送达；可点击重新发送结果';
const systemInterrupted = task => task?.state === 'interrupted' && !task.cancelRequested && (
  task.interruptionReason === 'serviceRestart' || /^(?:重启后原执行会话未加载，任务未自动重复启动|重启后未找到原执行，任务未自动重复启动|服务重启时)/u.test(task.error || ''));

export function createResultDelivery({ taskById, recordInput, closing, releaseDirectory, execution, registry,
  providerForThread, employeeSourceClient, clientFor, sourceActor, queue }) {
  return {
    recoverDelivery: (delivery, task, parent) => {
      if (delivery.error !== blockedMessage || task?.state !== 'completed' || !systemInterrupted(parent)) return false;
      const status = execution.getStatus(task.source?.threadId);
      if (status.interruptionReason === 'userStop') return false;
      return status.active || ['idle', 'completed'].includes(status.phase) || status.interruptionReason === 'serviceRestart';
    },
    async send({ id, task, retryRequested }) {
      const source = task.source;
      if (!source?.threadId) throw Error('任务缺少来源对话');
      let release;
      if (releaseDirectory && task.state === 'completed') {
        while ((release = await releaseResult(task.id, releaseDirectory))?.pending && !closing()) await new Promise(resolve => setTimeout(resolve, 500));
        if (closing()) throw Error('服务关闭，结果投递将在下次启动时核对');
      }
      const assistant = source.kind === 'assistant';
      const registeredEmployee = assistant || source.kind === 'conversation' ? null : registry.require(source.agentId);
      const client = registeredEmployee?.mainThreadId === source.threadId
        ? await employeeSourceClient(registeredEmployee, source.threadId)
        : await clientFor({ modelProviderId: assistant || registeredEmployee
          ? await providerForThread(source.threadId) || registeredEmployee?.modelProviderId : source.providerId });
      const marker = `[Negus任务结果 ${task.id}]`;
      const acknowledged = async () => {
        const history = await client.request('thread/read', { threadId: source.threadId, includeTurns: true });
        return history.thread?.turns?.some(turn => turn.items?.some(item => {
          if (item.type === 'userMessage') return JSON.stringify(item.content || []).includes(marker);
          if (!task.waitForResult || item.type !== 'mcpToolCall' || item.tool !== 'source_task') return false;
          return item.result?.content?.some(part => {
            if (!part.text?.includes(task.id)) return false;
            try {
              const receipt = JSON.parse(part.text);
              const result = receipt.task ?? receipt;
              return result.id === task.id && result.state === task.state;
            } catch { return false; }
          });
        }));
      };
      // The terminal commit wakes the waiting tool and delivery together. Allow the source
      // to persist the tool response before falling back to the normal notification.
      const delays = task.waitForResult && !retryRequested ? [100, 300, 800] : [0];
      for (const delay of delays) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (await acknowledged()) return { acknowledged: true, threadId: source.threadId };
      }
      const parentTask = () => taskById(task.assistantFollowup?.sourceTaskId || task.parentTaskId);
      const sourceRestarted = () => {
        const status = execution.getStatus(source.threadId);
        return !parentTask()?.cancelRequested && !status.active && status.phase === 'interrupted' && status.interruptionReason === 'serviceRestart';
      };
      const sourceBlocked = (includeParent = true) => {
        const status = execution.getStatus(source.threadId);
        const parent = parentTask();
        if (status.interruptionReason === 'userStop') return true;
        return !status.active && !sourceRestarted() && ((includeParent && (parent?.cancelRequested || parent?.state === 'failed' || (parent?.state === 'interrupted' && !systemInterrupted(parent))))
          || ['failed', 'interrupted', 'systemError', 'waitingOnApproval', 'waitingOnUserInput'].includes(status.phase));
      };
      if (!retryRequested && sourceBlocked()) throw Error(blockedMessage);
      const resultSubmissionId = `result:${id}`;
      const route = taskModelSettings(task);
      const reportSourceTaskId = task.assistantFollowup?.sourceTaskId || task.parentTaskId;
      if (reportSourceTaskId && taskById(reportSourceTaskId)) await recordInput(reportSourceTaskId, { requestId: resultSubmissionId,
        submissionId: resultSubmissionId, text: marker, actor: task.agentId
          ? { id: task.agentId, name: registry.require(task.agentId).name }
          : sourceActor(route.modelProviderId, route.model, task.runtime.threadId) });
      let receipt = await queue.enqueue({ threadId: source.threadId, submissionId: id, stableDispatchId: resultSubmissionId,
        text: `${marker}\n任务：${task.title}\n状态：${task.state}\n${task.error || task.result || (task.state === 'interrupted' ? '任务已中断，未完成。' : '未产生文字结果')}\n${release?.text ? release.text + '\n' : ''}任务对话：${taskChatUrl(task)}\n这是已有任务的反馈，属于内部报告。先对照用户原始要求和验收证据核验；达到要求后简洁汇报实际结果。未达到要求或证据缺失、矛盾时，在原要求内继续处理或只补派缺项，不重复执行已验证工作，不重复创建相同任务；仅需用户决策时询问用户。` });
      if (retryRequested && receipt.state === 'failed') receipt = await queue.retry(source.threadId, receipt.id);
      if ((retryRequested && sourceBlocked(false)) || sourceRestarted()) {
        const queued = queue.list(source.threadId).find(item => item.submissionId === id);
        if (queued?.state === 'pending') receipt = await queue.sendNow(source.threadId, queued.id);
      }
      if (receipt.state === 'failed') throw Error(receipt.error || '来源对话的结果通知尚未发送');
      // Queue acceptance is not a delivery receipt. Wait until the native source history contains it.
      if (queue.list) {
        while (!closing()) {
          const queued = queue.list(source.threadId).find(item => item.submissionId === id);
          if (queued?.state === 'failed') throw Error(queued.error || '结果通知发送失败');
          if (queued?.state === 'pending' && sourceBlocked(!retryRequested)) throw Error(blockedMessage);
          if (!queued) {
            if (await acknowledged()) break;
            throw Error('尚未在来源对话中确认结果通知');
          }
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        if (closing()) throw Error('服务关闭，结果投递将在下次启动时核对');
      }
      return { queueId: receipt.id, threadId: source.threadId };
    },
  };
}
