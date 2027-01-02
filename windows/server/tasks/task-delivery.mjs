import { protocolUserSubmission } from '../conversations/message-identity.mjs';
import { reportSender } from '../execution/message-sender.mjs';
import { taskModelSettings } from './task-startup.mjs';
import { taskChatUrl } from '../conversations/links.mjs';
import { releaseResult } from './task-release-result.mjs';

const blockedMessage = '来源对话已停止或暂停，结果尚未送达；可点击重新发送结果';
const systemInterrupted = task => task?.state === 'interrupted' && !task.cancelRequested && (
  task.interruptionReason === 'serviceRestart' || /^(?:重启后原执行会话未加载，任务未自动重复启动|重启后未找到原执行，任务未自动重复启动|服务重启时)/u.test(task.error || ''));

export function createResultDelivery({ taskById, recordInput, closing, releaseDirectory, execution, registry,
  sourceClient, sourceActor, queue, deliveryTimeoutMs = 120000 }) {
  const sourceFor = task => task.assistantFollowup?.source || task.source;
  const readSource = async source => {
    const employee = source.kind === 'assistant' ? registry.list().find(row => row.mainThreadId === source.threadId)
      : source.kind === 'conversation' ? null : registry.require(source.agentId);
    const client = await sourceClient(source.threadId, employee, source.providerId);
    return client.request('thread/read', { threadId: source.threadId, includeTurns: true });
  };
  const matches = (item, taskId) => protocolUserSubmission(item) === 'result:result:' + taskId
    && item.content?.some(part => part.text?.startsWith('[Negus任务结果 ' + taskId + ']'));
  return {
    // Read-only recovery; never enqueue a new notification to repair an old receipt.
    async lateReceipt(task) {
      const source = sourceFor(task);
      if (!source?.threadId) return;
      const history = await readSource(source);
      const turn = history.thread?.turns?.find(row => row.items?.some(item => matches(item, task.id)));
      if (turn) return { threadId:source.threadId, turnId:turn.id, acknowledged:true };
    },
    received(task, threadId, item) {
      return sourceFor(task)?.threadId === threadId && matches(item, task.id);
    },
    recoverDelivery: (delivery, task, parent) => {
      if (delivery.error !== blockedMessage || task?.state !== 'completed' || !systemInterrupted(parent)) return false;
      const status = execution.getStatus(task.source?.threadId);
      if (status.interruptionReason === 'userStop') return false;
      return status.active || ['idle', 'completed'].includes(status.phase) || status.interruptionReason === 'serviceRestart';
    },
    async send({ id, task, retryRequested }) {
      const source = task.source;
      if (!source?.threadId) throw Error('任务缺少来源对话');
      // Bound each stage independently, but never renew a polling loop on each read.
      const nextDeadline = () => Date.now() + deliveryTimeoutMs;
      const bounded = async (phase, run, deadline = nextDeadline()) => {
        const left = deadline - Date.now();
        const failure = () => Error(phase + '超时，请先按原编号核对来源历史和队列，再决定是否补送');
        if (left <= 0) throw failure();
        let timer;
        try {
          return await Promise.race([run(), new Promise((_, reject) => {
            timer = setTimeout(() => reject(failure()), left);
          })]);
        } finally { clearTimeout(timer); }
      };
      let release;
      if (releaseDirectory && task.state === 'completed') {
        const releaseDeadline = nextDeadline();
        while (!closing()) {
          release = await bounded('查询发布结果', () => releaseResult(task.id, releaseDirectory), releaseDeadline);
          if (!release?.pending) break;
          await bounded('等待发布结果', () => new Promise(resolve => setTimeout(resolve, 500)), releaseDeadline);
        }
        if (closing()) throw Error('服务关闭，结果投递将在下次启动时核对');
      }
      const marker = `[Negus任务结果 ${task.id}]`;
      const acknowledged = deadline => bounded('核对来源历史', async () => {
        // Resolve again after dispatch in case the queued result crossed a channel switch.
        const history = await readSource(source);
        return history.thread?.turns?.some(turn => turn.items?.some(item => {
          if (item.type === 'userMessage') return matches(item, task.id);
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
      }, deadline);
      // The terminal commit wakes the waiting tool and delivery together. Allow the source
      // to persist the tool response before falling back to the normal notification.
      const delays = task.waitForResult && !retryRequested ? [100, 300, 800] : [0];
      const initialDeadline = nextDeadline();
      for (const delay of delays) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (await acknowledged(initialDeadline)) return { acknowledged: true, threadId: source.threadId };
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
      if (reportSourceTaskId && taskById(reportSourceTaskId)) await bounded('记录回传', () => recordInput(reportSourceTaskId, { requestId: resultSubmissionId,
        submissionId: resultSubmissionId, text: marker, actor: task.agentId
          ? { id: task.agentId, name: registry.require(task.agentId).name }
          : sourceActor(route.modelProviderId, route.model, task.runtime.threadId) }));
      const existing = () => queue.list(source.threadId).find(item => item.submissionId === id);
      let receipt = existing() || await bounded('回传入队', () => queue.enqueue({ messageSender:reportSender({...task, agentName:task.agentId ? registry.require(task.agentId).name : '后台助手'}, 'result'), threadId: source.threadId, submissionId: id, stableDispatchId: resultSubmissionId,
        text: `${marker}\n任务：${task.title}\n状态：${task.state}\n${task.error || task.result || (task.state === 'interrupted' ? '任务已中断，未完成。' : '未产生文字结果')}\n${release?.text ? release.text + '\n' : ''}任务对话：${taskChatUrl(task)}\n这是已有任务的反馈，属于内部报告。先对照用户原始要求和验收证据核验；达到要求后简洁汇报实际结果。未达到要求或证据缺失、矛盾时，在原要求内继续处理或只补派缺项，不重复执行已验证工作，不重复创建相同任务；仅需用户决策时询问用户。` }));
      if (retryRequested && receipt.state === 'failed') receipt = await bounded('补送', () => queue.retry(source.threadId, receipt.id));
      if ((retryRequested && sourceBlocked(false)) || sourceRestarted()) {
        const queued = existing();
        if (queued?.state === 'pending') receipt = await bounded('发送', () => queue.sendNow(source.threadId, queued.id));
      }
      if (receipt.state === 'failed') throw Error(receipt.error || '来源对话的结果通知尚未发送');
      // Queue acceptance is not a delivery receipt. Wait until the native source history contains it.
      while (true) {
        if (closing()) throw Error('服务关闭，结果投递将在下次启动时核对');
        const queued = existing();
        if (!queued) {
          // Native acceptance may precede the persisted userMessage by a short interval.
          const deadline = nextDeadline();
          for (const delay of [0, 100, 400, 1000]) {
            if (delay) await new Promise(resolve => setTimeout(resolve, delay));
            if (await acknowledged(deadline)) return { queueId: receipt.id, threadId: source.threadId };
          }
          throw Error('来源历史缺少结果通知，请按原任务编号核对后再补送');
        }
        if (queued.state === 'failed') throw Error(queued.error || '结果通知发送失败');
        if (queued.state === 'pending' && sourceBlocked(!retryRequested)) throw Error(blockedMessage);
        // Time spent waiting behind another turn is not a failed send.
        // Keep the original queue entry and bound the history read separately.
        if (queue.waitForChange) await queue.waitForChange(source.threadId);
        else await new Promise(resolve => setTimeout(resolve, 200));
      }
    },
  };
}
