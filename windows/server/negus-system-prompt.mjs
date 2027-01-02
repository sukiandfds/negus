import { readFileSync } from "node:fs";

export const negusSystemPrompt = readFileSync(new URL("./AGENTS.md", import.meta.url), "utf8").trim();
