import fs from "node:fs/promises";
import path from "node:path";
import { imageSize } from "image-size";
import { createHappyEveringImageClient } from "./happyevering-client.mjs";
import { createFastImageClient } from "./fast-image-client.mjs";
import { createImageSettingsStore, requireImageConnection, defaultFastModel, unconfiguredFastModel,
  defaultOutputDirectory, imageInstallationRoot } from "./image-settings.mjs";
import { providerImageRequestFromArgs } from "./image-contract.mjs";

// Read at invocation time: saving settings affects the next tool call, not an in-flight image.
export const createConfiguredImageClient = ({ store = createImageSettingsStore(), awaitOutput = false, outputDirectory, createClient = createHappyEveringImageClient, createCatalog = createHappyEveringImageClient } = {}) => {
  const invoke = async (operation, args) => {
    const mode = String(process.env.NEGUS_IMAGE_PROVIDER_MODE || "flare").trim().toLowerCase();
    const selectedFactory = createClient !== createHappyEveringImageClient
      ? createClient
      : mode === "legacy" ? createHappyEveringImageClient : createFastImageClient;
    const settings = await store.read();
    const entry = settings.configurations.find(item => item.id === settings.defaultId);
    if (settings.revision && !entry) throw new Error("请在设置 → 图片生成中选择默认配置");
    const options = entry ? {
      ...requireImageConnection(entry),
      model: mode === "legacy" ? entry.model || undefined : process.env.NEGUS_FAST_IMAGE_MODEL || defaultFastModel,
      awaitOutput,
      outputDirectory: path.resolve(imageInstallationRoot, outputDirectory || process.env.NEGUS_IMAGE_OUTPUT_DIR || defaultOutputDirectory),
    } : {};
    const catalog = createCatalog(options);
    if (operation === "listModels") return catalog.listModels();
    if (operation === "listPrices") return catalog.listPrices(args);
    // Preserve explicit resolution switching for the existing GPT Image family.
    const configuredModel = entry ? entry.model : process.env.NEGUS_IMAGE_MODEL || process.env.LYNN_IMAGE_MODEL || "";
    const model = configuredModel && !(args.resolution && /^gpt-image-2(?:-[24]k)?$/u.test(configuredModel)) ? configuredModel : undefined;
    const chosen = args.model || model || (!configuredModel && mode !== "legacy" ? options.model || process.env.NEGUS_FAST_IMAGE_MODEL || unconfiguredFastModel : undefined);
    let size = args.size;
    if (!size && /^gpt-image-2\.5-/u.test(model || "") && args.image_paths?.length) {
      const index = (args.aspect_source_image_index || 1) - 1;
      if (!Number.isInteger(index) || !args.image_paths[index]) throw new Error("参考图片序号无效");
      const dimensions = imageSize(await fs.readFile(args.image_paths[index]));
      size = `${dimensions.width}:${dimensions.height}`;
    }
    const request = { ...providerImageRequestFromArgs({ ...args, size, model: chosen }), complexity: args.complexity, resolution: args.resolution, imagePaths: args.image_paths, maskPath: args.mask_path };
    try {
      return await selectedFactory(options)[operation](request);
    } catch (error) {
      if (!error.imageModelUnavailable) throw error;
      let available;
      try { available = await catalog.listModels(); } catch { throw error; }
      if (!available.length) throw error;
      throw new Error(error.message + "；可用模型：" + available.join("、"), { cause: error });
    }
  };
  return { listModels: () => invoke("listModels", {}), listPrices: models => invoke("listPrices", models), generate: args => invoke("generate", args), edit: args => invoke("edit", args) };
};
