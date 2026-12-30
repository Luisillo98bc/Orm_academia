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

const BUILTIN_LOGO_PATHS = new Set<string>([
  VALECODE_ASSETS.light,
  VALECODE_ASSETS.dark,
  "/branding/valecode-light.webp",
  "/branding/valecode-dark.webp",
]);

export function BrandLogo({
  settings, className, fallback, alt = "", compact = false, surface = "auto",
}: {
  settings?: Pick<PlatformSettings, "academyName" | "logoUrl" | "darkLogoUrl"> | null;
  className?: string;
  fallback?: ReactNode;
  alt?: string;
  compact?: boolean;
  /** "dark" forces white-ink mark (e.g. dark sapphire sidebar); "light" forces dark-ink mark (e.g. parchment certificate); "auto" follows theme */
  surface?: "auto" | "light" | "dark";
}) {
  const { resolvedTheme } = useTheme();
  const [failed, setFailed] = useState<string[]>([]);
  const variants =
    surface === "dark" || (surface === "auto" && resolvedTheme === "dark")
      ? [settings?.darkLogoUrl, settings?.logoUrl]
      : [settings?.logoUrl, settings?.darkLogoUrl];
  const customLogo = variants.map(getMediaUrl).find((url) =>
    url && !BUILTIN_LOGO_PATHS.has(url) && !failed.includes(url),
  );
  if (customLogo) {
    return <Image key={customLogo} src={customLogo} alt={alt} width={160} height={64} unoptimized
      className={className} onError={() => setFailed((previous) => [...previous, customLogo])} />;
  }

  const normalizedName = settings?.academyName?.trim().toUpperCase();
  if (
    normalizedName &&
    normalizedName !== ACADEMY_NAME &&
    normalizedName !== "VALTEKIA" &&
    normalizedName !== "VALECODE"
  ) {
    return fallback ?? <span className="font-bold">{settings?.academyName}</span>;
  }
  if (compact) {
    if (surface === "dark") {
      return <Image src={VALECODE_ASSETS.iconDark192} alt={alt} width={96} height={96} unoptimized className={className} />;
    }
    if (surface === "light") {
      return <Image src={VALECODE_ASSETS.icon192} alt={alt} width={96} height={96} unoptimized className={className} />;
    }
    return <>
      <Image src={VALECODE_ASSETS.icon192} alt={alt} width={96} height={96} unoptimized className={`${className ?? ""} dark:hidden`} />
      <Image src={VALECODE_ASSETS.iconDark192} alt={alt} width={96} height={96} unoptimized className={`${className ?? ""} hidden dark:block`} />
    </>;
  }

  if (surface === "dark") {
    return <Image src={VALECODE_ASSETS.dark} alt={alt} width={218} height={80} unoptimized className={`${className ?? ""} object-contain`} />;
  }
  if (surface === "light") {
    return <Image src={VALECODE_ASSETS.light} alt={alt} width={218} height={80} unoptimized className={`${className ?? ""} object-contain`} />;
  }
  return <>
    <Image src={VALECODE_ASSETS.light} alt={alt} width={218} height={80} unoptimized className={`${className ?? ""} object-contain dark:hidden`} />
    <Image src={VALECODE_ASSETS.dark} alt={alt} width={218} height={80} unoptimized className={`${className ?? ""} hidden object-contain dark:block`} />
  </>;
}
