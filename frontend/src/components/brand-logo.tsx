"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { useTheme } from "@/components/theme-provider";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { BRANDING_CHANGED_EVENT, subscribeLiveSync } from "@/lib/live-sync";
import { getMediaUrl } from "@/lib/media";
import { ACADEMY_NAME, VALECODE_ASSETS } from "@/lib/brand";
import type { PlatformSettings } from "@/types/domain";

export const BRANDING_CHANGED = BRANDING_CHANGED_EVENT;

export function usePublicBrand(enabled = true) {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let revision = 0;
    const load = (force = false) => {
      const current = ++revision;
      void fetchCatalogApi<PlatformSettings>("/settings/public", "settings", { force })
        .then((result) => {
          if (active && current === revision) setSettings(result);
        })
        .catch(() => undefined);
    };
    load(false);
    const unsubscribe = subscribeLiveSync(() => load(true), {
      scopes: ["settings"],
      includeBranding: true,
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [enabled]);

  return settings;
}

export function BrandLogo({
  settings, className, fallback, alt = "", compact = false,
}: {
  settings?: Pick<PlatformSettings, "academyName" | "logoUrl" | "darkLogoUrl"> | null;
  className?: string;
  fallback?: ReactNode;
  alt?: string;
  compact?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const [failed, setFailed] = useState<string[]>([]);
  const variants = resolvedTheme === "dark"
    ? [settings?.darkLogoUrl, settings?.logoUrl]
    : [settings?.logoUrl, settings?.darkLogoUrl];
  const customLogo = variants.map(getMediaUrl).find((url) =>
    url && url !== VALECODE_ASSETS.light && url !== VALECODE_ASSETS.dark && !failed.includes(url),
  );
  if (customLogo) {
    return <Image key={customLogo} src={customLogo} alt={alt} width={160} height={64} unoptimized
      className={className} onError={() => setFailed((previous) => [...previous, customLogo])} />;
  }

  if (settings?.academyName && settings.academyName !== ACADEMY_NAME) {
    return fallback ?? <span className="font-bold">{settings.academyName}</span>;
  }
  if (compact) {
    return <Image src={VALECODE_ASSETS.icon192} alt={alt} width={96} height={96} unoptimized className={className} />;
  }

  const crop = { aspectRatio: "3.6 / 1", objectFit: "cover" as const };
  return <>
    <Image src={VALECODE_ASSETS.light} alt={alt} width={216} height={60} unoptimized style={crop} className={`${className ?? ""} dark:hidden`} />
    <Image src={VALECODE_ASSETS.dark} alt={alt} width={216} height={60} unoptimized style={crop} className={`${className ?? ""} hidden dark:block`} />
  </>;
}
