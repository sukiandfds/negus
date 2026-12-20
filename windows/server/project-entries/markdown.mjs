import fs from "node:fs/promises";

// New projects may have neither index. Keep I/O errors on existing files visible.
export async function readDocument(file) {
  try {
    const [markdown, stat] = await Promise.all([fs.readFile(file, "utf8"), fs.stat(file)]);
    return { markdown, updatedAt: stat.mtime.toISOString() };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { markdown: "", updatedAt: "" };
  }
}

// Parse the document once. Management matches any keyword in document order.
// The progress index looks up exact titles before falling back to a partial match.
export function indexSections(markdown) {
  const headings = [...markdown.matchAll(/^##[ \t]+(.+)$/gmu)];
  const sections = headings.map((match, i) => ({
    title: match[1].trim(),
    content: markdown.slice(match.index + match[0].length, headings[i + 1]?.index).trim(),
  }));
  const exact = name => sections.find(section => section.title === name)?.content || "";
  const matching = names => sections.find(({ title }) => names.some(name => title.includes(name)))?.content || "";
  return { exact, matching };
}

export function parseTable(section, cleanCell, { firstOnly = false } = {}) {
  const lines = section.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  const isRow = line => line.startsWith("|") && line.endsWith("|");
  const split = line => line.slice(1, -1).split("|").map(cell => cleanCell(cell));
  const header = lines.findIndex((line, i) => isRow(line) && (firstOnly || lines[i + 1]?.includes("---")));
  if (header < 0 || !lines[header + 1]?.includes("---")) return [];
  const headers = split(lines[header]);
  return lines.slice(header + 2).filter(isRow).map(line => {
    const values = split(line);
    return Object.fromEntries(headers.map((key, index) => [key, values[index] || ""]));
  });
}
