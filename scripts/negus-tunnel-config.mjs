import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const normalizeHostname = (value) => {
  const hostname = String(value || "").trim().toLowerCase().replace(/\.$/u, "");
  const valid = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u.test(hostname);
  if (!valid) throw new Error("Provide a valid full hostname, for example: mac.negus.us.ci");
  return hostname;
};

export const tunnelNameFor = (hostname) => {
  const readable = hostname.replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 42);
  const suffix = createHash("sha256").update(hostname).digest("hex").slice(0, 8);
  return "negus-mac-" + readable + "-" + suffix;
};

export const credentialsFileFor = (tunnelId) => path.join(os.homedir(), ".cloudflared", tunnelId + ".json");

const yamlString = (value) => "'" + String(value).replaceAll("'", "''") + "'";

export const writeTunnelConfig = async (configFile, port, state) => {
  const contents = [
    "tunnel: " + state.tunnelId,
    "credentials-file: " + yamlString(state.credentialsFile),
    "ingress:",
    "  - hostname: " + state.hostname,
    "    service: http://127.0.0.1:" + port,
    "  - service: http_status:404",
    "",
  ].join("\n");
  await fs.mkdir(path.dirname(configFile), { recursive: true });
  await fs.writeFile(configFile, contents, "utf8");
};

export const extractTunnelId = (output) => {
  const match = output.match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/iu);
  if (!match) throw new Error("cloudflared created a tunnel but did not return its ID.");
  return match[0].toLowerCase();
};
