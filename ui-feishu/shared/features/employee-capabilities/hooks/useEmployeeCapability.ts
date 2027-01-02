import { observeProjectStream } from "../../../shared/api/projectEvents";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasAccessToken } from "../../../shared/api/http";
import { capabilityInfo } from "../../status-panel/employeeInfo";
import type { EmployeeCapabilityResponse } from "../model/types";

type EmployeeEvent = EmployeeCapabilityResponse & {
  type?: string;
  employeeId?: string;
};

const sameSnapshot = (left: EmployeeCapabilityResponse | null, right: EmployeeCapabilityResponse) => (
  JSON.stringify(left) === JSON.stringify(right)
);

export function useEmployeeCapability(employeeId: string) {
  const [snapshot, setSnapshot] = useState<EmployeeCapabilityResponse | null>(() => capabilityInfo.peek(employeeId) ?? null);
  const [loading, setLoading] = useState(Boolean(employeeId && !capabilityInfo.peek(employeeId)));
  const [error, setError] = useState("");
  const requestVersionRef = useRef(0);

  const applySnapshot = useCallback((next: EmployeeCapabilityResponse) => {
    setSnapshot((current) => sameSnapshot(current, next) ? current : next);
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const requestVersion = ++requestVersionRef.current;
    if (!employeeId) {
      setSnapshot(null);
      setLoading(false);
      setError("");
      return;
    }
    try {
      const result = await capabilityInfo.refresh(employeeId);
      if (signal?.aborted || requestVersion !== requestVersionRef.current) return;
      applySnapshot(result);
      setError("");
    } catch (reason) {
      if (!signal?.aborted && requestVersion === requestVersionRef.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      if (!signal?.aborted && requestVersion === requestVersionRef.current) setLoading(false);
    }
  }, [applySnapshot, employeeId]);

  useEffect(() => {
    const controller = new AbortController();
    setSnapshot(capabilityInfo.peek(employeeId) ?? null);
    setLoading(Boolean(employeeId && !capabilityInfo.peek(employeeId)));
    setError("");
    void refresh(controller.signal);
    if (!employeeId || !hasAccessToken || typeof EventSource === "undefined") {
      return () => controller.abort();
    }

    const source = observeProjectStream();
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as EmployeeEvent;
        if (payload.employeeId !== employeeId) return;
        if (payload.type === "employee_status") {
          setSnapshot((current) => {
            const next: EmployeeCapabilityResponse = {
              ...(current || {}),
              status: payload.status || current?.status,
            };
            return sameSnapshot(current, next) ? current : next;
          });
        }
      } catch { /* Initial GET remains authoritative if an event is malformed. */ }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("pageshow", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      controller.abort();
      source.close();
      window.removeEventListener("pageshow", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [employeeId, refresh]);

  return { snapshot, loading, error, refresh };
}
