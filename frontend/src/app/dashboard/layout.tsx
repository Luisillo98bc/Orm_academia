"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { Loader2, Menu, PanelLeftClose, PanelLeftOpen, UserRoundCheck } from "lucide-react";
import { BrandLogo, usePublicBrand } from "@/components/brand-logo";
import { Sidebar } from "@/components/dashboard/sidebar";
import { MobileNavigation } from "@/components/dashboard/mobile-navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { GlobalSearch } from "@/components/dashboard/global-search";
import { NotificationsBell } from "@/components/dashboard/notifications-bell";
import { AcademyEmblemIcon } from "@/components/ui/academy-icons";
import Link from "next/link";
import { WorkspaceBreadcrumbs } from "@/components/dashboard/workspace-breadcrumbs";
import { HrNavigation } from "@/components/rrhh/hr-navigation";
import { cn } from "@/lib/utils";

const SIDEBAR_COLLAPSED_KEY = "academia:sidebar-collapsed";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const brand = usePublicBrand(!isLoading && Boolean(user));
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
      } catch {
        // Ignore storage errors in restricted environments.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Keep session preference even when localStorage fails.
      }
      return next;
    });
  };

  useEffect(() => {
    if (!isLoading && !user) {
      const { pathname, search, hash } = window.location;
      const returnTo = new URLSearchParams({ returnTo: `${pathname}${search}${hash}` });
      router.replace(`/login?${returnTo}`);
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs font-medium text-muted-foreground animate-pulse">Preparando tu campus virtual…</p>
      </div>
    );
  }

  return (
    <div className={`dashboard-shell flex h-dvh overflow-hidden text-foreground ${user.roles.includes("ADMIN") ? "admin-workspace" : ""}`}>
      <a href="#campus-content" className="skip-link">Saltar al contenido principal</a>
      <Sidebar
        brand={brand}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />
      <div className="flex min-w-0 flex-col flex-1 overflow-hidden">
        <header aria-label="Barra superior del campus" className="campus-topbar sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/60 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/70 md:px-7">
          {/* Mobile: Hamburger + Logo */}
          <button
            onClick={() => setSidebarOpen(true)}
            className="focus-ring rounded-lg p-2 transition-colors hover:bg-muted md:hidden"
            aria-label="Abrir menú"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 items-center gap-2 text-lg font-bold text-primary md:hidden">
            <BrandLogo settings={brand} compact className="size-7 shrink-0 rounded-md object-contain" fallback={<AcademyEmblemIcon className="h-5 w-5 shrink-0" />} />
            <span className="truncate">{brand?.academyName || ACADEMY_NAME}</span>
          </div>

          {/* Desktop: Collapse sidebar toggle + Greeting */}
          <div className="hidden items-center gap-3 md:flex">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? "Expandir barra lateral" : "Contraer barra lateral a iconos"}
              title={sidebarCollapsed ? "Expandir barra lateral" : "Mostrar solo iconos para ampliar espacio"}
              className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <p className="text-sm font-semibold text-foreground">{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}</p>
          </div>

          {/* Global Search */}
          <div className="mr-1 flex flex-1 justify-end">
            <GlobalSearch />
          </div>

          {/* Right side actions */}
          <NotificationsBell />
          <ThemeToggle />
        </header>
        <div
          id="campus-content"
          tabIndex={-1}
          className={cn(
            "dashboard-content relative flex-1 overflow-y-auto overflow-x-hidden p-4 outline-none transition-[padding] duration-200 sm:p-5",
            sidebarCollapsed ? "md:p-6 lg:px-7 lg:py-7" : "md:p-7 lg:p-9",
          )}
        >
          <div
            className={cn(
              "mx-auto w-full min-w-0 transition-[max-width] duration-200",
              sidebarCollapsed ? "max-w-[1760px]" : "max-w-[1400px]",
            )}
          >
            {user.roles.includes("ADMIN") && <WorkspaceBreadcrumbs />}
            {user.roles.some(role => ["ADMIN", "RRHH"].includes(role)) && <HrNavigation />}
            {!user.profileComplete && (
              <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm shadow-[0_12px_30px_-24px_rgba(180,83,9,0.7)] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3"><UserRoundCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" /><div><p className="font-semibold">Completa tus datos personales</p><p className="text-muted-foreground">Agrega DNI, celular y domicilio para mantener actualizada tu ficha académica.</p></div></div>
                <Link href="/dashboard/profile" className="shrink-0 font-semibold text-primary hover:underline">Completar perfil</Link>
              </div>
            )}
            {children}
          </div>
        </div>
        <MobileNavigation />
      </div>
    </div>
  );
}
