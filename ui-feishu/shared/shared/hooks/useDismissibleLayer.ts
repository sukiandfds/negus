import { useEffect, useEffectEvent } from "react";

type DismissibleLayerOptions = {
  active: boolean;
  onDismiss: () => void;
  isInside?: (target: EventTarget | null) => boolean;
  allowEscape?: () => boolean;
  restoreFocus?: () => void;
};

/**
 * Shared outside-click and Escape handling for transient menus and popovers.
 * The predicate lets callers keep portals or trigger buttons inside the layer.
 */
export function useDismissibleLayer({ active, onDismiss, isInside, restoreFocus, allowEscape }: DismissibleLayerOptions) {
  const closeOutside = useEffectEvent((event: PointerEvent) => {
    if (!isInside?.(event.target)) onDismiss();
  });
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || allowEscape?.() === false) return;
    onDismiss();
    restoreFocus?.();
  });

  useEffect(() => {
    if (!active) return;
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [active]);
}
