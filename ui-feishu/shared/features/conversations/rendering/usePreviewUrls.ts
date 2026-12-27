import { useLayoutEffect, useRef, useState } from "react";
import { postJson } from "../../../shared/api/http";

type Links = { thumbnail?: string; display?: string; warming?: boolean };
const pending = new Map<string, Set<(links: Links) => void>>();

async function flush() {
  if (!pending.size) return;
  const requests = [...pending].slice(0, 64);
  const ids = requests.map(([id]) => id);
  ids.forEach(id => pending.delete(id));
  if (pending.size) queueMicrotask(flush);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const links = await postJson<Record<string, Links>>("/api/media/previews", { ids }, controller.signal)
    .catch(() => null);
  clearTimeout(timer);
  for (const [id, callbacks] of requests) callbacks.forEach(callback => callback(links?.[id] || {}));
}

function request(id: string, callback: (links: Links) => void) {
  if (!pending.size) setTimeout(flush, 25);
  if (!pending.has(id)) pending.set(id, new Set());
  const callbacks = pending.get(id)!;
  callbacks.add(callback);
  return () => {
    callbacks.delete(callback);
    if (!callbacks.size && pending.get(id) === callbacks) pending.delete(id);
  };
}

type Kind = "thumbnail" | "display";
type Attempt = { url: string; failed?: boolean; remote?: boolean };

export function usePreviewUrls(source: string, thumbnail: string, display: string, visible: boolean) {
  const id = typeof window !== "undefined" && window.location.protocol === "https:" && window.location.hostname !== "localhost"
    ? /^\/api\/media\/([a-f0-9]{32})(?:\?|$)/u.exec(source)?.[1] : undefined;
  const [attempts, setAttempts] = useState<Partial<Record<Kind, Attempt>>>({});
  const candidates = useRef<{ links: Links; expires: number }>(undefined);
  const [links, setLinks] = useState<Links>({});
  // The same sent image can switch from a draft blob to server media.
  useLayoutEffect(() => {
    candidates.current = undefined;
    setAttempts(current => current.thumbnail || current.display ? {} : current);
  }, [source]);
  const failedLocal = (attempt: Attempt | undefined) => !!attempt?.failed && !attempt.remote;
  const thumbnailFailed = failedLocal(attempts.thumbnail);
  const displayFailed = failedLocal(attempts.display);

  useLayoutEffect(() => {
    if (!visible || !source) return;
    setAttempts(last => {
      const update = (attempt: Attempt | undefined, local: string, kind: Kind) => {
        if (!attempt) return { url: local };
        const candidate = candidates.current;
        const remote = candidate && candidate.expires > Date.now() && candidate.links[kind];
        return failedLocal(attempt) && remote && remote !== attempt.url ? { url: remote, remote: true } : attempt;
      };
      const thumb = update(last.thumbnail, thumbnail, "thumbnail");
      const large = update(last.display, display, "display");
      return thumb === last.thumbnail && large === last.display ? last : { thumbnail: thumb, display: large };
    });
  }, [visible, source, thumbnail, display, links, thumbnailFailed, displayFailed]);

  useLayoutEffect(() => {
    if (!id || !visible) return;
    const known = candidates.current;
    if (known && known.expires > Date.now() && known.links.thumbnail && known.links.display) return;
    const deadline = Date.now() + 15000;
    let delay = 1000;
    let retry: ReturnType<typeof setTimeout>;
    let cancel: () => void;
    const poll = () => {
      if (Date.now() >= deadline) return;
      cancel = request(id, next => {
        if (Date.now() >= deadline) return;
        const previous = candidates.current;
        const merged = { ...(previous && previous.expires > Date.now() ? previous.links : {}), ...next };
        if (next.thumbnail || next.display) {
          candidates.current = { links: merged, expires: Date.now() + 240000 };
          setLinks(merged);
        }
        if (!next.warming || (merged.thumbnail && merged.display) || Date.now() + delay >= deadline) return;
        retry = setTimeout(poll, delay);
        delay = Math.min(2000, delay + 500);
      });
    };
    poll();
    return () => { clearTimeout(retry); cancel?.(); };
  }, [id, visible, thumbnailFailed, displayFailed]);

  const fail = (kind: Kind, url: string) => {
    setAttempts(last => {
      const attempt = last[kind];
      return attempt?.url === url && !attempt.failed ? { ...last, [kind]: { ...attempt, failed: true } } : last;
    });
  };
  return { ...attempts, fail };
}
