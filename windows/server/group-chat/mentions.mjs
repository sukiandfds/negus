const escapePattern = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentionBoundary = "(?=$|[^\\p{L}\\p{N}_-])";

export const mentionedAgentIds = (text, agents) => {
  const matches = agents.flatMap((agent, agentOrder) => [...new Set([agent.name, ...(Array.isArray(agent.aliases) ? agent.aliases : [])])]
    .filter(Boolean)
    .flatMap((name) => [...String(text || "").matchAll(new RegExp(`@${escapePattern(name)}${mentionBoundary}`, "gu"))]
      .map((match) => ({ agentId: agent.id, agentOrder, index: match.index, length: String(name).length }))));
  const selected = new Map();
  for (const match of matches) {
    const current = selected.get(match.index);
    if (!current || match.length > current.length || (match.length === current.length && match.agentOrder < current.agentOrder)) selected.set(match.index, match);
  }
  return [...new Set([...selected.values()]
    .sort((left, right) => left.index - right.index)
    .map((match) => match.agentId))];
};
