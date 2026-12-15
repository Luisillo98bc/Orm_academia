"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

export function Modal({ title, onClose, children, alert = false, initialFocus, instant = false, dismissOnOutside = false }: {
  title: string; onClose: () => void; children: ReactNode; alert?: boolean; initialFocus?: RefObject<HTMLElement | null>; instant?: boolean; dismissOnOutside?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const pointerStartedOutside = useRef(false);
  const isBackdrop = (target: EventTarget) => target === ref.current || target === surface.current;
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    initialFocus?.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [initialFocus]);
  return <dialog ref={ref} aria-label={title} role={alert ? "alertdialog" : "dialog"}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onPointerDown={dismissOnOutside ? (event) => { pointerStartedOutside.current = isBackdrop(event.target); } : undefined}
    onClick={dismissOnOutside ? (event) => {
      if (pointerStartedOutside.current && isBackdrop(event.target)) onClose();
      pointerStartedOutside.current = false;
    } : undefined}
    onKeyDown={(event) => {
      if (event.key !== "Tab") return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter((element) => element.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); event.currentTarget.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}
    className="app-modal fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain border-0 bg-transparent p-4 text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-sm">
    <div ref={surface} className={`flex min-h-full items-center justify-center ${instant ? "" : "animate-[var(--animate-scale-in)]"}`}>{children}</div>
  </dialog>;
}
