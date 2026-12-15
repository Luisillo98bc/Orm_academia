"use client";

import { Suspense, useEffect, useEffectEvent } from "react";
import { useSearchParams } from "next/navigation";

function ObserveQuery({ onChange }: { onChange: (params: URLSearchParams) => void }) {
  const query = useSearchParams().toString();
  const apply = useEffectEvent(onChange);
  useEffect(() => { apply(new URLSearchParams(query)); }, [query]);
  return null;
}

export function QueryState({ onChange }: { onChange: (params: URLSearchParams) => void }) {
  return <Suspense fallback={null}><ObserveQuery onChange={onChange} /></Suspense>;
}
