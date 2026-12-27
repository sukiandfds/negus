import { deviceHome } from '../conversations/links.mjs';
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { maxUploadBytes } from "./attachment-limits.mjs";

const lifetime = 7 * 24 * 3600 * 1000;
const prefix = "/html-view/";
const policy = [
  "sandbox allow-scripts", "default-src 'none'", "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'", "font-src data:", "img-src data: blob:", "media-src data: blob:",
  "frame-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

// Only the outer document is served. srcdoc inherits the restrictive CSP and has an opaque origin.
function viewer(html) {
  const escaped = html.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    + '<title>Negus · 网页预览</title><style>body{margin:0}iframe{display:block;border:0;width:100%;height:100dvh}</style>'
    + '<iframe title="网页预览" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="' + escaped + '"></iframe>';
}

function fixedOrigin(root) {
  const { hostname } = JSON.parse(fs.readFileSync(path.join(root, "negus-tunnel.json"), "utf8"));
  if (typeof hostname !== "string" || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(hostname)
    || /(?:^|\.)trycloudflare\.com$/i.test(hostname)) throw Error("请配置固定公网域名后重新交付");
  return "https://" + hostname + deviceHome().slice(0, -1);
}

function readDocument(entry, digest) {
  const fd = fs.openSync(entry.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > maxUploadBytes) return;
    const bytes = Buffer.alloc(stat.size);
    if (fs.readSync(fd, bytes) !== stat.size || (digest && createHash("sha256").update(bytes).digest("hex") !== digest)) return;
    const html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(html)) return;
    // Ignore markup in JS templates. CSP enforces the boundary even for dynamic elements.
    const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, "$1");
    if (/<(?:script|img|iframe|source|audio|video|embed|link)\b[^>]*?\s(?:src|href|srcset)\s*=\s*["']?(?!["'\s]|data:|blob:|#)[^\s>]/i.test(markup)) return;
    if (/@import\s|url\(\s*["']?(?!["'\s]|data:|blob:|#)[^\s)]/i.test(markup)) return;
    return html;
  } finally { fs.closeSync(fd); }
}

export function createHtmlDelivery(root) {
  let db;
  function storage() {
    if (db) return db;
    const store = new DatabaseSync(path.join(root, "html-deliveries.sqlite"));
    store.exec("CREATE TABLE IF NOT EXISTS pages (delivery TEXT PRIMARY KEY, token TEXT UNIQUE, expires INTEGER, html TEXT)");
    const expire = () => store.prepare("UPDATE pages SET html=NULL WHERE expires<=? AND html IS NOT NULL").run(Date.now());
    const cleanup = () => {
      try { expire(); }
      catch (error) { console.warn("[html-delivery] 过期内容清理失败", error.code); }
    };
    cleanup();
    setInterval(cleanup, 3600000).unref();
    return db = store;
  }

  // Reading conversation history may recover a link, never create or renew one.
  function preview(entry, delivery, publish, digest) {
    if (!root || !delivery || !/\.html?$/i.test(entry.name) || !/^text\/html\b/i.test(entry.mimeType)) return;
    try {
      const key = delivery + ":" + entry.id;
      const store = storage();
      let row = store.prepare("SELECT token,expires FROM pages WHERE delivery=?").get(key);
      if (!row && !publish) return;
      let origin;
      try { origin = fixedOrigin(root); }
      catch { return { error: "请配置固定公网域名后重新交付" }; }
      if (!row) {
        const html = readDocument(entry, digest);
        if (!html) return { error: "请交付 20 MB 以内的 UTF-8 自包含 HTML 原件" };
        row = { token: randomBytes(24).toString("base64url"), expires: Date.now() + lifetime };
        store.prepare("INSERT INTO pages VALUES (?,?,?,?)").run(key, row.token, row.expires, html);
      }
      return { url: origin + prefix + row.token, expiresAt: new Date(row.expires).toISOString() };
    } catch (error) {
      if (error.code === "ERR_SQLITE_ERROR") return { error: "预览存储读写失败，请检查磁盘后重新交付" };
      if (error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") return { error: "请将网页保存为 UTF-8 后重新交付" };
      return { error: "请检查 HTML 原件是否存在、可读且为普通文件后重新交付" };
    }
  }

  function serve(request, response, url) {
    if (!url.pathname.startsWith(prefix)) return false;
    const token = url.pathname.slice(prefix.length);
    const page = root && /^(GET|HEAD)$/.test(request.method) && /^[\w-]{32}$/.test(token)
      && storage().prepare("SELECT html FROM pages WHERE token=? AND expires>?").get(token, Date.now());
    response.writeHead(page ? 200 : 404, {
      "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy,
      "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Opener-Policy": "same-origin",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    });
    response.end(request.method === "HEAD" ? undefined : page ? viewer(page.html) : "链接无效或已过期，请重新交付网页。");
    return true;
  }
  return { preview, serve };
}
