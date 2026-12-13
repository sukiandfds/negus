import { withAccessToken } from './http';

// Only for completed browser actions that have no business API request.
export function recordUse(feature: string) {
  void fetch(withAccessToken('/api/feature-use'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature }), keepalive: true,
  }).catch(() => {});
}
