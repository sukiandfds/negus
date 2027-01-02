import { useEffect } from 'react';
import { employeeCapabilityApi } from '../employee-capabilities/data/employeeCapabilityApi';
import { employeeGrowthApi } from '../employee-growth/data/employeeGrowthApi';

// These two read-only resources have no delta endpoint. Keep them in memory only.
function resource<T>(read: (id: string) => Promise<T>) {
  const values = new Map<string,T>();
  const pending = new Map<string,Promise<T>>();
  function refresh(id: string) {
    const current = pending.get(id);
    if (current) return current;
    const request = read(id).then(next => {
      if (pending.get(id) === request) {
        values.set(id,next);
        if (values.size > 32) values.delete(values.keys().next().value!);
      }
      return next;
    }).finally(() => {
      if (pending.get(id) === request) pending.delete(id);
    });
    pending.set(id,request);
    return request;
  }
  return { peek: (id:string) => values.get(id), refresh,
    invalidate(id:string) { pending.delete(id); values.delete(id); } };
}

export const capabilityInfo = resource(employeeCapabilityApi.status);
export const growthInfo = resource(employeeGrowthApi.list);

export function useWarmEmployeeInfo(id:string) {
  useEffect(() => {
    if (id) void Promise.allSettled([capabilityInfo.refresh(id), growthInfo.refresh(id)]);
  }, [id]);
}
