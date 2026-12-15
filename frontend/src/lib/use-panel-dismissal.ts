"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

export function usePanelDismissal({
  open,
  panel,
  trigger,
  onClose,
  media,
}: {
  open: boolean;
  panel: RefObject<HTMLElement | null>;
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  media?: string;
}) {
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;
    const query = media ? window.matchMedia(media) : undefined;

    function handlePointerDown(event: PointerEvent) {
      if (query && !query.matches) return;
      const path = event.composedPath();
      if (panel.current && !path.includes(panel.current) && !(trigger.current && path.includes(trigger.current))) {
        close();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || (query && !query.matches)) return;
      close();
      trigger.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, media, panel, trigger]);
}
