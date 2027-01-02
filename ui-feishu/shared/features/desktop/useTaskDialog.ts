import { useEffect, useRef, type RefObject } from "react";
import { usePresence } from "../../shared/hooks/useMotion";

export function useTaskDialog<T>(value: T, trigger?: RefObject<HTMLButtonElement | null>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { shown, exitProps } = usePresence(value);
  useEffect(() => {
    const node = dialog.current;
    if (!node || node.open === Boolean(shown)) return;
    if (shown) node.showModal();
    else {
      node.close();
      trigger?.current?.focus();
    }
  }, [shown, trigger]);
  return { dialog, shown, exitProps };
}
