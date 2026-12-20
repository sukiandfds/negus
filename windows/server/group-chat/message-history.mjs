import { indexMessages } from "../conversations/message-identity.mjs";

export const safeSequence = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const pageSize = (value) => Math.max(1, Math.min(100, Number.parseInt(value, 10) || 60));
const dateKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/u.test(String(value || ""));

export function createMessageHistory(messages) {
  const index = indexMessages(messages, { includeWork: true });
  const ordered = messages.every((message, i) => !i || message.sequence >= messages[i - 1].sequence);
  const append = message => {
    index.add(message, messages.length);
    messages.push(message);
  };

  // New sequences always exceed the maximum. Preserve file order for older, unsorted rooms.
  const lowerBound = sequence => {
    if (!ordered) {
      const first = messages.findIndex(message => message.sequence >= sequence);
      return first < 0 ? messages.length : first;
    }
    let start = 0, end = messages.length;
    while (start < end) {
      const middle = Math.floor((start + end) / 2);
      if (messages[middle].sequence < sequence) start = middle + 1;
      else end = middle;
    }
    return start;
  };
  const after = sequence => ordered
    ? messages.slice(lowerBound(sequence + 1))
    : messages.filter(message => message.sequence > sequence);
  const page = ({ beforeSequence, afterSequence, aroundSequence, date, limit } = {}) => {
    const size = pageSize(limit);
    const cleanDate = validDate(date) ? String(date) : "";
    const before = safeSequence(beforeSequence);
    const around = safeSequence(aroundSequence);
    let end = messages.length;
    let start = Math.max(0, end - size);
    if (cleanDate) {
      start = messages.findIndex(message => dateKey(message.createdAt) === cleanDate);
    } else if (before) {
      end = lowerBound(before);
      start = Math.max(0, end - size);
    } else if (afterSequence === 0 || safeSequence(afterSequence)) {
      start = lowerBound(afterSequence + 1);
    } else if (around) {
      const exact = ordered ? lowerBound(around) : messages.findIndex(message => message.sequence === around);
      start = messages[exact]?.sequence === around ? Math.max(0, exact - Math.floor((size - 1) / 2)) : -1;
    }
    const found = start >= 0;
    const rows = found ? messages.slice(start, Math.min(end, start + size)) : [];
    return {
      messages: rows, date: cleanDate, found,
      hasOlder: start > 0,
      hasNewer: found && start + rows.length < messages.length,
      oldestSequence: rows[0]?.sequence || 0,
      newestSequence: rows.at(-1)?.sequence || 0,
    };
  };
  return { append, after, page, find: index.find, get: id => index.find({ id }) || null };
}
