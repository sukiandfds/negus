import { readStateFile, createJsonWriter } from "../persistence/json-file.mjs";

const clean = (value, maxLength = 160) => String(value || "").trim().slice(0, maxLength);

export const createPublicationStore = async ({ stateFile, maxRecords = 2000 }) => {
  const stored = await readStateFile(stateFile, { publications: [] },
    state => Array.isArray(state.publications) && state.publications.every(record => clean(record?.requestId, 120)));
  let records = new Map(stored.publications.map(record => [clean(record.requestId, 120), record]));

  const writer = createJsonWriter(stateFile, null, { trailingNewline: false });
  const persist = () => writer.persist({ version: 1, publications: [...records.values()].slice(-maxRecords) });

  await persist();
  return {
    get: (requestId) => records.get(clean(requestId, 120)) || null,
    set: async (record) => {
      const requestId = clean(record?.requestId, 120);
      if (!requestId) throw new Error("requestId 不能为空");
      records.set(requestId, record);
      if (records.size > maxRecords) records = new Map([...records.entries()].slice(-maxRecords));
      await persist();
      return record;
    },
    close: writer.close,
  };
};
