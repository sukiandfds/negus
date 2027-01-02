import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const moduleUrl = pathToFileURL(path.join(homedir(), 'Library/Application Support/Negus/social-ops/work-tab.mjs'));

export async function attachOriginal(target, signal, cdpUrl, onConnected) {
  const { acquireWorkTab, CDP_URL } = await import(moduleUrl.href);
  const endpoint = new URL(cdpUrl || CDP_URL);
  if (!['http:', 'https:'].includes(endpoint.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
    || endpoint.username || endpoint.password) throw Error('请使用本机专用 Chrome 地址');
  const { chromium } = await import(new URL('./node_modules/playwright-core/index.mjs', moduleUrl).href);
  signal.throwIfAborted();
  const browser = await chromium.connectOverCDP(endpoint.href, { timeout: 5000 });
  onConnected(browser);
  signal.throwIfAborted();
  const { page } = await acquireWorkTab(browser);
  assertOriginal(page, target);
  return page;
}

export function assertOriginal(page, target) {
  if (page.isClosed() || page.url() !== target.href)
    throw Error('固定页与目标地址不一致，已保留原页，请核对当前网址和草稿');
}

// Restrict visual editing to empty text controls. Never activate buttons, links,
// file inputs, verification prompts or implicit form submission.
export async function checkEdit(page, type, point) {
  if (type === 'scroll') return;
  if (type === 'key') throw Error('原页保护已拦截快捷键，请核对当前表单');
  const safe = await page.evaluate(({ point, type }) => {
    const el = point ? document.elementFromPoint(...point) : document.activeElement;
    if (!el || el.closest('a,button,[role=button],form[aria-busy=true]')) return false;
    if (!el.matches('textarea,input:not([type]),input[type=text]') || el.disabled || el.readOnly) return false;
    if (/验证|短信|手机|密码|captcha|otp|password|code/i.test([el.name, el.placeholder, el.autocomplete, el.ariaLabel].join(' '))) return false;
    return !el.value && (type === 'click' || type === 'type');
  }, { point, type });
  if (!safe) throw Error('原页保护仅允许编辑空白文本框，请核对已填内容和目标控件');
}
