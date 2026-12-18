import { imageModels } from "./image-network.mjs";
import path from "node:path";
import { readJson, sendJson } from "../http/request-utils.mjs";
import { createImageSettingsStore, requireImageConnection } from "./image-settings.mjs";
import { createImageService, ImageServiceError } from "./image-service.mjs";

const probeFailure = message => Object.assign(new Error(message), {statusCode:502,publicWorkError:true});

export const createImageSettingsRoutes = ({
  projectRoot,
  store = createImageSettingsStore(path.join(projectRoot, "runtime/image-settings.json")),
  fetchImpl = fetch,
  createClient,
  imageService = createImageService({
    store,
    stateFile: path.join(projectRoot, "runtime/image-runs.json"),
    createClient,
  }),
}) => {
  let testing = false;
  return async (request, response, url) => {
    if (url.pathname !== "/api/settings/image-generation") return false;
    response.setHeader("Cache-Control", "no-store");
    if (request.method === "GET") { sendJson(response, await store.list()); return true; }
    if (request.method !== "POST") { sendJson(response, { error: "不支持的请求方法" }, 405); return true; }
    const input = await readJson(request, 20000);
    if (input.action !== "discover" && input.action !== "test") {
      sendJson(response, await store.mutate(input)); return true;
    }
    const entry = await store.resolveDraft(input);
    const connection = requireImageConnection(entry);
    if (input.action === "discover") {
      const models = await imageModels(connection, fetchImpl);
      sendJson(response, { models: models.sort() });
      return true;
    }
    if (!entry.model) throw Object.assign(new Error("请选择或填写要测试的模型"), { statusCode: 400 });
    if (testing) throw Object.assign(new Error("已有图片测试正在进行，请等待结果"), { statusCode: 409 });
    testing = true;
    try {
      const result = await imageService.testConfiguration(entry, {
        prompt: "A simple blue circle on a white background.",
        size: "1024x1024",
        n: 1,
      }, {
        outputDirectory: path.join(projectRoot, "runtime/generated-images"),
      });
      sendJson(response, {
        usable: true,
        count: result.outputs.length,
        runId: result.runId,
        model: result.model,
        quality: result.quality,
      });
    } catch (error) {
      if (error instanceof ImageServiceError) {
        error.statusCode = error.statusCode || 502;
        error.publicWorkError = true;
      }
      if (error.publicWorkError) throw error;
      if (error.cause?.name === 'TimeoutError' || error.name === 'TimeoutError')
        throw probeFailure('图片测试等待供应商超时，请先核对原请求，避免重复计费');
      throw probeFailure('生图测试未确认成功，请检查模型、余额和接口支持；不要连续重复提交');
    }
    finally { testing = false; }
    return true;
  };
};
