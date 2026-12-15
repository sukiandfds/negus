import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const AUTO_FOLLOW_DISTANCE = 120;
const DEFAULT_PROMPT_DISTANCE = 800;
const noTrailingContent = () => 0;

const distanceFromBottom = (root: HTMLElement) => Math.max(
  0,
  root.scrollHeight - root.scrollTop - root.clientHeight,
);

export const isNearBottom = (root: HTMLElement, trailingContentHeight = 0) => (
  Math.max(0, distanceFromBottom(root) - Math.max(0, trailingContentHeight)) < AUTO_FOLLOW_DISTANCE
);

export function useReturnToBottom({
  active = true,
  isStreaming,
  localSendVersion = 0,
  getScrollElement,
  getTrailingContentHeight = noTrailingContent,
  scrollToBottom,
  promptDistance = DEFAULT_PROMPT_DISTANCE,
}: {
  active?: boolean;
  isStreaming: boolean;
  localSendVersion?: number;
  getScrollElement: () => HTMLElement | null;
  getTrailingContentHeight?: () => number;
  scrollToBottom: () => void;
  promptDistance?: number;
}) {
  const [visible, setVisible] = useState(false);
  const stickToBottomRef = useRef(true);
  const streamingPromptLatchedRef = useRef(false);
  const previousLocalSendVersionRef = useRef(localSendVersion);
  const positionFrameRef = useRef(0);

  // Layout and scroll anchoring can move scrollTop without any reading gesture.
  useLayoutEffect(() => {
    const root = getScrollElement();
    if (!active || !root) return;
    let touchY = 0;
    const leaveBottom = () => {
      if (root.scrollTop > 0) stickToBottomRef.current = false;
    };
    const wheel = (e: WheelEvent) => { if (e.deltaY < 0 && !e.ctrlKey) leaveBottom(); };
    const start = (e: TouchEvent) => { touchY = e.touches[0].clientY; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      if (y > touchY) leaveBottom();
      touchY = y;
    };
    const key = (e: KeyboardEvent) => {
      if (["ArrowUp", "PageUp", "Home"].includes(e.key)) leaveBottom();
    };
    const pointer = (e: PointerEvent) => {
      if (e.target === root && e.offsetX >= root.clientWidth) leaveBottom();
    };
    const events = new AbortController();
    const options = { passive: true, signal: events.signal };
    root.addEventListener("wheel", wheel, options);
    root.addEventListener("touchstart", start, options);
    root.addEventListener("touchmove", move, options);
    root.addEventListener("keydown", key, options);
    root.addEventListener("pointerdown", pointer, options);
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) scrollToBottom();
    });
    observer.observe(root);
    if (root.firstElementChild) observer.observe(root.firstElementChild);
    return () => { events.abort(); observer.disconnect(); };
  }, [active, getScrollElement, scrollToBottom]);

  const updateFromPosition = useCallback((root = getScrollElement()) => {
    if (!active || !root) return;
    const distance = Math.max(0, distanceFromBottom(root) - Math.max(0, getTrailingContentHeight()));
    if (stickToBottomRef.current || distance <= 2) {
      stickToBottomRef.current = true;
      streamingPromptLatchedRef.current = false;
      setVisible(false);
      return;
    }

    const activePromptDistance = isStreaming && promptDistance === DEFAULT_PROMPT_DISTANCE
      ? root.clientHeight / 2
      : promptDistance;
    const beyondPromptDistance = distance > activePromptDistance;
    if (isStreaming && beyondPromptDistance) streamingPromptLatchedRef.current = true;
    setVisible(streamingPromptLatchedRef.current || beyondPromptDistance);
  }, [active, getScrollElement, getTrailingContentHeight, isStreaming, promptDistance]);

  const schedulePositionUpdate = useCallback(() => {
    window.cancelAnimationFrame(positionFrameRef.current);
    positionFrameRef.current = window.requestAnimationFrame(() => updateFromPosition());
  }, [updateFromPosition]);

  const contentChanged = useCallback(() => {
    if (!active) return;
    if (stickToBottomRef.current) scrollToBottom();
    else schedulePositionUpdate();
  }, [active, schedulePositionUpdate, scrollToBottom]);

  const returnToBottom = useCallback(() => {
    if (!active) return;
    stickToBottomRef.current = true;
    streamingPromptLatchedRef.current = false;
    setVisible(false);
    scrollToBottom();
  }, [active, scrollToBottom]);

  const reset = useCallback((stickToBottom = true) => {
    stickToBottomRef.current = stickToBottom;
    streamingPromptLatchedRef.current = false;
    setVisible(false);
  }, []);

  useEffect(() => {
    if (localSendVersion === previousLocalSendVersionRef.current) return;
    previousLocalSendVersionRef.current = localSendVersion;
    returnToBottom();
  }, [localSendVersion, returnToBottom]);

  useEffect(() => () => window.cancelAnimationFrame(positionFrameRef.current), []);

  return {
    visible,
    stickToBottomRef,
    onScroll: updateFromPosition,
    contentChanged,
    returnToBottom,
    reset,
  };
}
