import { useEffect, useRef } from "react";
import { withAccessToken } from "../../../shared/api/http";
import type { SessionMessage } from "../model/types";

const page = globalThis.crypto?.randomUUID?.() || "";
type Send = { thread:string; start:number; browserAttempt:string };
type Stamp = { attempt:string; browserAttempt?:string };
type Candidate = { thread: string; turn: string; id: string; eventNo?: number; received?: number; stamp?:Stamp };
type Receipt = Candidate & { name: string; page: string; clock: number; wall: number; elapsed?: number; attempt?:string; browserAttempt?:string };
const sends = new Map<string, Send>();
const bySubmission = new Map<string,string>();
const bodies = new Map<string, Candidate>();
const observed = new Set<string>();
const waiting: Receipt[] = [];
const visibleBodies = new Map<Element, (visible: boolean) => void>();
const inView = new Set<Element>();
let observer: IntersectionObserver | undefined;
const refreshVisibleBodies = () => {
  for (const element of inView) visibleBodies.get(element)?.(true);
};
let connected = false;
let selected = "";
let chatActive = true;
let timer = 0;
let inFlight = false;
const clock = () => Math.round(performance.timeOrigin + performance.now());
const keyFor = (body: Candidate) => JSON.stringify([body.thread,body.turn,body.id]);
const recent = 15 * 60_000;
const path = "/api/ops/latency/receipt";

function schedule() {
  if (!timer && !inFlight && waiting.length) timer = window.setTimeout(flush, 200);
}
async function flush() {
  timer = 0;
  if (inFlight || !waiting.length) return;
  inFlight = true;
  const batch = waiting.splice(0,32);
  try {
    const response = await fetch(withAccessToken(path), {
      method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ receipts:batch }), keepalive:true,
    });
    if (response.status >= 500) throw new Error("receipt retry");
  } catch {
    if (batch[0].wall > Date.now() - recent && waiting.length < 96) waiting.unshift(...batch);
  } finally {
    inFlight = false;
    if (waiting.length) timer = window.setTimeout(flush, 1000);
  }
}
function add(body: Candidate, name:string, origin?:Send, at = clock()) {
  if (!page || waiting.length >= 128) return;
  const {stamp,...data} = body;
  waiting.push({ ...data,name,page,clock:at,wall:Date.now(),attempt:stamp?.attempt,browserAttempt:origin?.browserAttempt,
    elapsed:origin && at >= origin.start ? at-origin.start : undefined });
  schedule();
}
function matching(body: Candidate) {
  const nonce = body.stamp?.browserAttempt;
  return nonce ? sends.get(nonce) : undefined;
}
export function beginLatencySend(thread:string, submission:string) {
  if (!page) return;
  const browserAttempt = globalThis.crypto.randomUUID();
  bySubmission.set(submission,browserAttempt);
  sends.set(browserAttempt,{ thread,start:clock(),browserAttempt });
  for (const [id,send] of sends) if (sends.size > 32 || send.start < clock() - recent) sends.delete(id);
  for (const [id,nonce] of bySubmission) if (!sends.has(nonce)) bySubmission.delete(id);
}
export function latencySendMetadata(thread:string, submission:string) {
  const send = sends.get(bySubmission.get(submission) || "");
  if (!send || !page) return;
  send.thread = thread;
  return { page, attempt:send.browserAttempt, elapsed:clock()-send.start, wall:Date.now(),
    hidden:document.visibilityState !== "visible", left:!chatActive || selected !== thread, connected };
}
function presence(name:string, filter:(send:Send)=>boolean = ()=>true) {
  for (const [,send] of sends) if (clock()-send.start < recent && filter(send))
    add({ thread:send.thread,turn:"",id:"" },name,send);
}
export function latencyChatActive(active:boolean) {
  if (active === chatActive) return;
  chatActive = active;
  if (!active) presence("client_left",send=>send.thread===selected);
  else if (document.visibilityState === "visible") presence("foreground",send=>send.thread===selected);
  refreshVisibleBodies();
}
export function latencyConnection(isConnected: boolean) {
  if (connected !== isConnected) presence(isConnected ? "connected" : "disconnected");
  connected = isConnected;
  if (isConnected) schedule();
}
export function latencySelected(thread: string) {
  if (selected === thread) return;
  if (selected) presence("client_left", send => send.thread === selected);
  selected = thread;
  if (chatActive && document.visibilityState === "visible") presence("foreground", send => send.thread === thread);
}
export function latencyVisibility() {
  if (document.visibilityState !== "visible") presence("background");
  else if (chatActive) presence("foreground", send => send.thread === selected);
  refreshVisibleBodies();
}
export function latencyPageLeft() {
  presence("client_left",send=>send.thread === selected);
  window.clearTimeout(timer);
  void flush();
}
export function latencyReceived(thread: string, message: SessionMessage, eventNo:number, stamp?:Stamp) {
  if (!page || selected !== thread || !message.turnId || !message.itemId) return;
  const body = { thread, turn:message.turnId, id:message.itemId, eventNo, received:clock(), stamp };
  const key = keyFor(body);
  if (bodies.has(key)) return;
  if (bodies.size >= 128) bodies.delete(bodies.keys().next().value!);
  bodies.set(key,body);
  add(body,"client_received",matching(body),body.received);
}
function latencyPhase(body: Candidate, name: string) {
  const key = keyFor(body) + ":" + name;
  if (observed.has(key)) return;
  if (observed.size >= 512) observed.delete(observed.values().next().value!);
  observed.add(key);
  const candidate = bodies.get(keyFor(body)) || body;
  add(candidate,name,matching(candidate));
}

export function useLatencyBody(thread: string, message: SessionMessage, eligible: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const turn = message.protocolTurnId || message.turnId;
  const id = message.itemId;
  const created = message.createdAt;
  useEffect(() => {
    const element = ref.current;
    if (!page || !eligible || !thread || !turn || !id || !element || typeof IntersectionObserver !== "function") return;
    const body = { thread,turn,id };
    if (bodies.has(keyFor(body)) || (created && Math.abs(Date.now()-Date.parse(created)) <= recent))
      latencyPhase(body,"client_applied");
    let visible = false;
    let frame = 0;
    const paint = () => {
      cancelAnimationFrame(frame);
      if (!visible || !chatActive || document.visibilityState !== "visible") return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (visible && chatActive && element.isConnected && document.visibilityState === "visible" && element.innerText.trim())
            latencyPhase(body,"rendered");
        });
      });
    };
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        const notify = visibleBodies.get(entry.target);
        if (!notify) continue;
        const shown = entry.isIntersecting && entry.intersectionRatio > 0;
        if (shown) inView.add(entry.target);
        else inView.delete(entry.target);
        notify(shown);
      }
    });
    visibleBodies.set(element, shown => { visible = shown; paint(); });
    observer.observe(element);
    return () => {
      observer?.unobserve(element);
      visibleBodies.delete(element);
      inView.delete(element);
      cancelAnimationFrame(frame);
    };
  },[thread,turn,id,created,eligible]);
  return ref;
}
