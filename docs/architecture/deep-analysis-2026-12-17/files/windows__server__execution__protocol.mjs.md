# windows/server/execution/protocol.mjs

- 行数：66
- 概括：App-server and multi-agent execution streams use the same terminal phases. Keep this contract in one place so a new terminal state cannot leave one surface poll

## 文件说明

App-server and multi-agent execution streams use the same terminal phases. Keep this contract in one place so a new terminal state cannot leave one surface polling forever while the other considers it finished.

## 导出

- `const turnOutcomes` = new Set(["completed", "failed", "interrupted"]);
- `const terminalPhases` = new Set([...turnOutcomes, "systemError"]);
- `const waitingPhaseFor` = method => method?.endsWith("/requestApproval") ? "waitingOnApproval"
- `const startTurn` = (client, params, ...options) => client.request("turn/start", params, ...options);
- `const steerTurn` = async (client, params, expectedTurnId, { latency, publicThreadId = params.threadId } = {
- `const interruptTurn` = (client, threadId, turnId) => client.request("turn/interrupt", { threadId, turnId });
- `function threadPhase` (status) {
- `const turnCompletion` = (turn, fallback = "completed") => ({
- `const startConversationThread` = (client, params) => client.request("thread/start", params);
- `const resumeConversationThread` = (client, params) =>
- `const publicUserInputRequest` = (message) => {

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
