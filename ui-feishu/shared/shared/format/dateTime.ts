type DateValue = string | null | undefined;

const formatters = {
  recorded: new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }),
  recordedWithYear: new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }),
};

const parseDate = (value: DateValue) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const pad = (value: number) => String(value).padStart(2, "0");

// Hours run from 00 to 23 in zh-CN.
export const timeOfDay = (value: string | number | Date) =>
  new Date(value).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
export const monthDayTime = (value: string | number | Date) =>
  new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export const localDay = (date: Date) => Number.isNaN(date.getTime()) ? ""
  : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const formatTimestamp = (value: DateValue, includeSeconds = false) => {
  const date = parseDate(value);
  if (!date) return "暂无时间";
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return `${localDay(date)} ${time}${includeSeconds ? ":" + pad(date.getSeconds()) : ""}`;
};

export const formatConversationTimestamp = (value: DateValue) => {
  const date = parseDate(value);
  if (!date) return "";
  const withoutYear = `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return date.getFullYear() === new Date().getFullYear() ? withoutYear : `${date.getFullYear()}-${withoutYear}`;
};

export const formatRecordedTimestamp = (value: DateValue) => {
  const date = parseDate(value);
  if (!date) return value || "未记录";
  return formatters[date.getFullYear() === new Date().getFullYear() ? "recorded" : "recordedWithYear"].format(date);
};
