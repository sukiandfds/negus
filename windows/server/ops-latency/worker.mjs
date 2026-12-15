import { parentPort, workerData } from 'node:worker_threads';
import { createLatencyLedger } from './ledger.mjs';

const ledger = createLatencyLedger({ ...workerData,
  onIncidentChange: () => parentPort.postMessage({ changed:true }),
});
parentPort.on('message', ({ id, commands = [], losses = 0, query, close }) => {
  try {
    ledger.noteLoss(losses);
    for (const [method,args] of commands) ledger[method](...args);
    if (close) {
      ledger.close();
      parentPort.postMessage({ id, closed:true });
      parentPort.close();
    } else {
      const result = query ? ledger.query(...query) : undefined;
      if (!query) ledger.flush(256);
      parentPort.postMessage({ id,result });
    }
  } catch (error) {
    parentPort.postMessage({ id,error:{ code:error.code,statusCode:error.statusCode,message:error.publicWorkError || [400,403].includes(error.statusCode)
      ? error.message : '运行记录暂时读取失败，请稍后重试', publicWorkError:!!error.publicWorkError } });
  }
});
