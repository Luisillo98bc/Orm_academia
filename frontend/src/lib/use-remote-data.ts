"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchApi, getErrorMessage, getErrorReference } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";

export function useRemoteData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<string>();
  const generation = useRef(0);
  const hasLoadedOnce = useRef(false);

  const reload = useCallback(async (silent = false) => {
    const current = ++generation.current;
    if (!silent || !hasLoadedOnce.current) {
      setLoading(true);
    }
    if (!silent) {
      setError("");
      setReference(undefined);
    }
    try {
      const result = await fetchApi(path) as T;
      if (current === generation.current) {
        hasLoadedOnce.current = true;
        setData(result);
        setError("");
        setReference(undefined);
      }
    } catch (err) {
      if (current === generation.current && (!silent || !hasLoadedOnce.current)) {
        setError(getErrorMessage(err, "No pudimos cargar esta sección."));
        setReference(getErrorReference(err));
      }
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    hasLoadedOnce.current = false;
    const requestGeneration = generation;
    const timer = window.setTimeout(() => void reload(false), 0);
    const unsubscribe = subscribeLiveSync(() => {
      void reload(true);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      requestGeneration.current++;
    };
  }, [reload]);

  return { data, loading, error, reference, reload: () => reload(false) };
}
