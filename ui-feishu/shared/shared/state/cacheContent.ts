// Only display projections belong in panel storage. The credential form stays outside it.
const credential = /^(?:password|passphrase|secret|authorization|cookie|accessToken|refreshToken|apiKey|privateKey)$/i;
const marked = /((?:bearer\s+|(?:password|api[_-]?key|access[_-]?token|secret|密码|密钥)\s*[:=：]\s*)["']?)[^\s"',;，。]+/gi;
export function cacheContent<T>(projection: T): T {
  if (projection == null) return projection;
  return JSON.parse(JSON.stringify(projection, (key, value) => {
    if (credential.test(key)) return undefined;
    return typeof value === 'string' ? value.replace(marked, '$1••••') : value;
  }));
}
