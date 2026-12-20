import { recordUse } from "./recordUse";

export async function copyWithFallback(text: string, feature = "clipboard_copy") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.readOnly = true;
    input.style.cssText = "position:fixed;opacity:0";
    (document.querySelector("dialog[open]") || document.body).appendChild(input);
    try {
      input.select();
      if (!document.execCommand("copy")) throw new Error("复制失败");
    } finally { input.remove(); }
  }
  recordUse(feature);
}
