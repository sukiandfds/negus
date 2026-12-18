import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const cloneJson = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

export const readJsonFile = async (file, fallback = null) => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
};

export const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validateState(file, state, valid) {
  if (!isRecord(state) || !valid(state)) throw new Error(`状态文件格式错误，请检查 ${file}`);
  return state;
}

function stateReadError(file, error) {
  if (error instanceof SyntaxError) return new SyntaxError(`JSON 格式错误，请检查 ${file}`, { cause: error });
  return error;
}

export async function readStateFile(file, initial, valid) {
  try {
    return validateState(file, await readJsonFile(file, initial), valid);
  } catch (error) {
    throw stateReadError(file, error);
  }
}

export function readStateFileSync(file, initial, valid) {
  try {
    return validateState(file, JSON.parse(readFileSync(file, "utf8")), valid);
  } catch (error) {
    if (error.code === "ENOENT") return initial;
    throw stateReadError(file, error);
  }
}

export const writeTextFileAtomic = async (file, payload, { mode, flush = false } = {}) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, payload, { flag: "wx", mode, flush });
    await fs.rename(temporary, file);
  } catch (error) {
    if (error.code !== "EEXIST") await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
};

export const writeJsonFileAtomic = async (file, value, {
  space = 2,
  trailingNewline = true,
  mode,
} = {}) => {
  const payload = JSON.stringify(value, null, space) + (trailingNewline ? "\n" : "");
  await writeTextFileAtomic(file, payload, { mode });
};

// A failed write rejects its caller, while the next write still gets its turn.
export function createJsonWriter(file, snapshot, options) {
  let pending = Promise.resolve();
  const persist = value => {
    pending = pending.catch(() => {}).then(() => writeJsonFileAtomic(file, snapshot ? snapshot() : value, options));
    return pending;
  };
  return { persist, close: () => pending };
}

// Only publish a new in-memory state after its durable replacement succeeds.
export function createStateWriter(file, read, commit) {
  let pending = Promise.resolve();
  const update = operation => {
    const work = pending.then(async () => {
      const next = structuredClone(read());
      const result = await operation(next);
      await writeTextFileAtomic(file, JSON.stringify(next), { mode: 0o600, flush: true });
      commit(next);
      return structuredClone(result);
    });
    pending = work.catch(() => {});
    return work;
  };
  return { update, drain: () => pending };
}
