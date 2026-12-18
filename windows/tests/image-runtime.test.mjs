import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { conversationPrompt } from "../server/conversations/conversation-prompt.mjs";

test("ordinary and employee instructions share the same image policy", async () => {
  assert.ok((conversationPrompt()).includes("image/SKILL.md"));
  assert.ok(conversationPrompt("employee").includes("image/SKILL.md"));
});

test("image client reads secrets and resolves output from installation root outside cwd", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "negus-image-root-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "runtime"));
  await fs.writeFile(path.join(root, "runtime/secrets.env"), "NEGUS_IMAGE_TEST_MARKER=loaded\n");
  const moduleUrl = new URL("../server/image-generation/configured-image-client.mjs", import.meta.url);
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import path from "node:path";
    import { createConfiguredImageClient } from "${moduleUrl}";
    assert.equal(process.env.NEGUS_IMAGE_TEST_MARKER, "loaded");
    const entry = { id: "test", baseUrl: "https://example.test/v1", groupKey: "test", model: "gpt-image-2.5-flare" };
    const store = { read: () => ({ configurations: [entry], defaultId: entry.id }) };
    const client = createConfiguredImageClient({ store, createClient: options => ({
      generate: request => ({ model: request.model, quality: request.quality, outputs: [{ path: options.outputDirectory, saveState: "saved" }] })
    }) });
    const root = process.env.NEGUS_INSTALL_ROOT;
    assert.notEqual(process.cwd(), root);
    assert.equal((await client.generate({ prompt: "test" })).outputs[0].path, path.join(root, "runtime/generated-images"));
    process.env.NEGUS_IMAGE_OUTPUT_DIR = "custom";
    assert.equal((await client.generate({ prompt: "test" })).outputs[0].path, path.join(root, "custom"));
  `], { cwd: os.tmpdir(), env: { NEGUS_INSTALL_ROOT: root } });
});
