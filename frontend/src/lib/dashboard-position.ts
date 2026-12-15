"use client";

import { useEffect, useRef, useState } from "react";

export function readWorkspace<T>(key: string, fallback: T): T {
  try {
    const saved = window.sessionStorage.getItem(key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
}

export function saveWorkspace<T>(key: string, value: T) {
  try { window.sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Optional storage. */ }
}

export function useDashboardPosition(key: string, ready: boolean, restore = true) {
  const savedOnNavigation = useRef(false);
  const storageKey = `${key}:scroll`;
  useEffect(() => {
    if (!ready) return;
    const panel = document.getElementById("campus-content");
    if (!panel) return;

    savedOnNavigation.current = false;
    let offset = panel.scrollTop;
    let timeout: number | undefined;
    let restored = false;
    const frame = window.requestAnimationFrame(() => {
      if (restore && !window.location.hash) panel.scrollTop = readWorkspace(storageKey, 0);
      offset = panel.scrollTop;
      restored = true;
    });
    function remember() {
      if (!panel || !restored || savedOnNavigation.current) return;
      offset = panel.scrollTop;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        if (!savedOnNavigation.current) saveWorkspace(storageKey, offset);
      }, 100);
    }
    panel.addEventListener("scroll", remember, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      panel.removeEventListener("scroll", remember);
      if (restored && !savedOnNavigation.current) saveWorkspace(storageKey, offset);
    };
  }, [storageKey, ready, restore]);

  return () => {
    const panel = document.getElementById("campus-content");
    if (!ready || !panel) return;
    savedOnNavigation.current = true;
    saveWorkspace(storageKey, panel.scrollTop);
  };
}

export function useWorkspacePreferences<T extends object>(key: string, defaults: T) {
  const [workspace, setWorkspace] = useState({ scope: null as string | null, values: defaults });
  const scopedKey = `${key}:${workspace.scope ?? ""}`;

  useEffect(() => {
    if (workspace.scope !== null) saveWorkspace(scopedKey, workspace.values);
  }, [scopedKey, workspace]);

  return {
    values: workspace.values,
    key: scopedKey,
    ready: workspace.scope !== null,
    restore(params: URLSearchParams, initial: T) {
      const scope = params.toString();
      const values = readWorkspace(`${key}:${scope}`, initial);
      setWorkspace({ scope, values });
    },
    update(next: Partial<T>) {
      setWorkspace(previous => ({ ...previous, values: { ...previous.values, ...next } }));
    },
  };
}
