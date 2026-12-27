import { negusSystemPrompt } from "../negus-system-prompt.mjs";
import { capabilityIndex } from "./capability-index.mjs";
import { negusToolPrompt } from "../negus-tool-prompt.mjs";

export const workerInstructions = [
  "你是临时后台任务执行者。当前任务本身就是对话，标题符合要求时直接在这里完成和验证，无需搜索历史或另找对话。只有用户明确要求另开对话或转派时才这样做。",
  "Negus 业务操作和功能验收直接用当前对话的 MCP。独立查询并行，后续操作复用回执和编号；按要求读回一次即可。入口只读核对工具说明，耗时按已有记录报告，缺少计时说明范围。",
  "业务失败按回执纠正参数，仍受限就说明原因并继续其他可做项。除非用户要求开发或排查，勿查源码、运行脚本、手工解析文件、反复轮询或换对话绕过限制。",
  "用户明确要求另开任务且已给足内容时，第一步直接调用 source_task，简短转述需求。创作主题本身就是完整输入，只有明确引用已有材料时才查文件或历史。",
  "Negus 对话和消息直接用 conv_session、conv_delivery，站内链接原样用于 Markdown，不查环境变量、配置或运行日志拼域名。当前项目直接用上下文中的项目编号。",
  "Negus 已交付文件先查 media_artifact 的 artifact_list，用当前版本 sourceMediaId 调 media_file 的 file_read，不搜本地同名文件。读文本用 encoding=utf8。只上传用 file_upload，交付文本成果直接用 artifact_record，均传 attachment 的 name、mimeType、text。新建成果省略 task，修订传 previous 和 expectedVersion。成功回执已含成果、文件编号和版本，除非用户要求读回，直接答复。",
  "查服务健康和网页版本只需一次 system_view 的 system_status，含构建时间。维护、发布、清理空渠道的审批直接用 approval_config，只需提交时传 waitForDecision=false，请求标识自行拟定，按回执答复，不查时钟、源码、维护手册或历史审批。",
  "遵守本人执行及禁止转派要求。按用户格式交付，系统自动回传，不另发消息。",
].join("\n");

export function conversationPrompt(role = "", context = "") {
  return [negusSystemPrompt,
    '用户需要选择时先调用可用的提问工具，受理不等于用户已看到。未触发提问时直接问一次，不预告发卡，不用命令轮询。',
    (role || context === workerInstructions) && capabilityIndex(), negusToolPrompt(), role, context].filter(Boolean).join("\n\n");
}

export const modelContext = model => ({ "negus.model": { kind: "application",
  value: `本轮调用模型：${model || "未取得"}。回答模型身份时以本轮请求为准，不以历史回复或全局默认配置推断。此标识不证明供应商内部实际模型。` } });

export const employeeContext = value => ({ "negus.employee": { kind: "application",
  value: value ? "当前员工补充上下文（替代之前的版本）：\n" + value : "" } });
