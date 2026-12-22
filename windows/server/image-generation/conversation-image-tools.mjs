import fs from "node:fs/promises";
import { defaultOutputDirectory } from "./image-settings.mjs";
import { z } from "zod";
import { createImageService } from "./image-service.mjs";
import { imageProviderOptions, imageReferenceIndex } from "./image-tool-inputs.mjs";

const commonInput = {
  ...imageProviderOptions,
  prompt: z.string().min(1).describe("Use the user's original visual request. Do not rewrite it or add extra quality terms unless requested."),
  resolution: z.enum(["1K", "2K", "4K"]).optional().describe("Set only when the user explicitly requests 1K, 2K, or 4K. Omit otherwise."),
  size: z.string().min(1).optional().describe("Output ratio or pixel size. Follow an explicit user ratio first. Without one, use the primary composition reference ratio; with no references, use 3:4 for a person-focused portrait or 4:3 for a scene/object."),
  n: z.number().int().min(1).max(20).optional().describe("Requested image count. Omit for the default of one image."),
};

const resultText = (verb, result) => {
  const files = result.outputs.map(o => o.file || null);
  return `${verb} ${files.length} image(s). 对话自动显示。按顺序 file=${JSON.stringify(files)}，加白边或读取时直接传 file，省略 project。已有成品可按用户要求登记成果。`;
};

const toolResult = async (operation, successVerb, deps, ctx) => {
  const startedAt = Date.now();
  try {
    const generated = await operation();
    const result = { ...generated, outputs: generated.outputs.map(output => ({...output})) };
    const images = await Promise.all(result.outputs.map(async (output) => {
      try {
        const bytes = await fs.readFile(output.path);
        if (deps.chatPluginAttachments) {
          const entry = deps.media.register(output.path, { mimeType: output.mimeType, buffer: bytes });
          output.file = deps.chatPluginAttachments.grantOutput(entry, ctx.credentialId);
        }
        return { type: "image", data: bytes.toString("base64"), mimeType: output.mimeType || "image/png" };
      } catch (error) {
        if (deps.chatPluginAttachments) throw Object.assign(new Error("图片已生成，读取本地成片失败。请保留原生成记录，勿重复生图。"),{cause:error});
        const inline = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/isu.exec(output.url || "");
        if (inline) return { type: "image", data: inline[2], mimeType: inline[1] };
        return { type: "text", text: output.url || output.path || "图片已生成，等待本地保存" };
      }
    }));
    process.stderr.write(`[negus-image] timing mcp_return_ready duration_ms=${Date.now() - startedAt} outputs=${images.length}\n`);
    return {
      content: [{ type: "text", text: resultText(successVerb, result) }, ...images],
      structuredContent: result,
    };
  } catch (error) {
    process.stderr.write(`[negus-image] timing mcp_failed duration_ms=${Date.now() - startedAt}\n`);
    const details = error?.publicError ? {
      ...error.publicError,
      ...(error.runId ? { runId: error.runId } : {}),
    } : null;
    return {
      isError: true,
      content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
      ...(details ? { structuredContent: { error: details } } : {}),
    };
  }
};

export function registerConversationImageTools(register, client = createImageService({
  outputDirectory: defaultOutputDirectory,
}), deps = {}) {
  const execute = (action, label) => async (args, _, __, ctx) => {
    const chat = deps.chatPluginAttachments;
    if (!ctx.nativeTools && !(ctx.taskImages && chat))
      throw Object.assign(new Error("请在 Negus 对话或后台任务内使用对话生图和改图。"), { publicWorkError: true });
    if (action === "edit" && chat) {
      const resolve = file => chat.outputPath(file, ctx.credentialId, ctx.nativeTools);
      args = { ...args, image_paths: args.image_paths.map(resolve) };
      if (args.mask_path) args.mask_path = resolve(args.mask_path);
    }
    return toolResult(() => client[action](args, {
      idempotencyKey: ctx.callId || ctx.requestId,
      scope: `conversation:${ctx.credentialId || ctx.actor?.id || "native"}`,
      metadata: { source: "chat_image", actor: ctx.actor?.id || "" },
    }), label, deps, ctx);
  };
  const options = { ownReceipt: true, rawMcpResult: true, requestRequired: false };
  register("generate_image", "按用户要求生成图片并直接显示在当前对话。", commonInput,
    execute("generate", "Generated"), true, true, options);
  register("edit_image", "按原附件顺序编辑参考图片并显示在当前对话。", {
    ...commonInput,
    image_paths: z.array(z.string().min(1)).min(1).max(16),
    aspect_source_image_index: imageReferenceIndex(16).describe("参考图序号从 1 开始，只有一张时省略。"),
    mask_path: z.string().min(1).optional(),
  }, execute("edit", "Edited"), true, true, options);
}
