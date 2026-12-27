// The gateway canonicalizes every device home to /<slug>/ before loading the app.
export const deviceBase = typeof location === 'undefined' ? '' :
  location.pathname.match(/^(\/[a-z0-9-]+)\/(?:index\.html)?$/)?.[1] ?? '';

export function devicePath(path: string) {
  if (!deviceBase || !path.startsWith('/') || path.startsWith('//') ||
      path === deviceBase || path.startsWith(deviceBase + '/')) return path;
  return deviceBase + path;
}

export const deviceKey = (key: string) => deviceBase ? deviceBase + ':' + key : key;
