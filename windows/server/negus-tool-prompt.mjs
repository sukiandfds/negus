import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const guides = new URL("./tool-guides/", import.meta.url);
const readText = name => readFileSync(new URL(name, guides), "utf8").replace(/\r\n/g, "\n").replace(/\n$/, "");
export function generateCapabilityIndex(register) {
  const template = readText("capability-index.txt");
  const signatures = [];
  function add(web, signature) {
    signatures.push(web ? web + " " + signature : signature);
  }
  const server = register({
    describeGroup({ name, web }, signature) {
      add(web, name + "→" + signature);
    },
    describeTool(name, plugin, signature) {
      const web = plugin || (name.startsWith("room_") || name === "publish_group_notice" ? "消息→群聊"
        : name.startsWith("project_") ? "项目"
        : name === "request_secret_input" ? "消息→安全输入"
        : name === "public_source_read" ? "对话→公开链接" : "");
      add(web, signature);
    },
  });
  void server.close();
  const version = createHash("sha256").update([template, ...signatures.sort()].join("\n")).digest("hex").slice(0, 16);
  return template.replace("{{version}}", version);
}

let current = "";
export function installCapabilityIndex(register) {
  current = generateCapabilityIndex(register);
}
export const capabilityIndex = () => current;

export function negusToolPrompt(includeTools = true) {
  return includeTools ? current : "";
}
