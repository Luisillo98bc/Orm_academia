"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { dashboardLinks } from "@/lib/dashboard-navigation";
import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/components/auth-provider";
import { cn } from "@/lib/utils";
import type { PlatformSettings } from "@/types/domain";
import { BrandLogo } from "@/components/brand-logo";
import { getMediaUrl } from "@/lib/media";
import { motion, AnimatePresence } from "framer-motion";
import { AcademyEmblemIcon } from "@/components/ui/academy-icons";
import {
  Users,
  Globe,
  X,
  LogOut,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
} from "lucide-react";

interface SidebarProps {
  brand?: PlatformSettings | null;
  isOpen?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function Sidebar({
  brand,
  isOpen,
  onClose,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [favorites, setFavorites] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const storageKey = `academia:admin-favorites:${user?.id}`;

  useEffect(() => {
    if (!user?.roles.includes("ADMIN")) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if (Array.isArray(saved)) setFavorites(saved.filter((value) => typeof value === "string"));
      } catch {
        /* Use an empty list if stored preferences are unavailable. */
      }
    }, 0);

    const loadCounts = () => {
      Promise.allSettled([fetchApi("/prospects/stats"), fetchApi("/payments/pending?page=1&limit=1")]).then((results) => {
        if (cancelled) return;
        const next: Record<string, number> = {};
        if (results[0].status === "fulfilled") next["Prospectos"] = results[0].value.overdue || 0;
        if (results[1].status === "fulfilled") next["Pagos"] = results[1].value.pagination?.total || 0;
        setCounts(next);
      });
    };

    loadCounts();
    const unsubscribe = subscribeLiveSync(loadCounts);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [storageKey, user?.roles]);

  const toggleFavorite = (href: string) =>
    setFavorites((current) => {
      const next = current.includes(href) ? current.filter((item) => item !== href) : [...current, href];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* Keep preferences for the current session. */
      }
      return next;
    });

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const defaults = { Inicio: true, Aprendizaje: true, Académico: true };
    if (typeof window === "undefined") return defaults;
    const saved = window.localStorage.getItem("academia:sidebar-groups");
    if (!saved) return defaults;
    try {
      return { ...defaults, ...JSON.parse(saved) };
    } catch {
      return defaults;
    }
  });

  if (!user) return null;

  const role =
    (["ADMIN", "RRHH", "DOCENTE", "ESTUDIANTE"] as const).find((candidate) =>
      user.roles?.includes(candidate)
    ) ?? user.roles[0];
  const links = dashboardLinks(role);
  const currentHref = links
    .filter((link) =>
      link.href === "/dashboard" ? pathname === link.href : pathname === link.href || pathname.startsWith(`${link.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const groupFor = (name: string) => {
    if (name === "Inicio") return "Inicio";
    if (["Cursos", "Ediciones", "Calendario", "Matrículas", "Mis clases", "Evaluaciones", "Catálogo", "Mis cursos", "Mis certificados", "Certificados", "Foros"].includes(name))
      return role === "ESTUDIANTE" ? "Aprendizaje" : "Académico";
    if (["Usuarios", "Prospectos", "Bandeja de Admisión", "Personal", "Asistencia", "Contratos"].includes(name)) return "Personas";
    if (["Pagos", "Mis pagos", "Reportes", "Nómina"].includes(name)) return "Finanzas";
    if (["Mensajes", "Anuncios", "Notificaciones", "Soporte"].includes(name)) return "Comunicación";
    return "Administración";
  };

  const groupedLinks = links.reduce<Record<string, typeof links>>((groups, link) => {
    const group = groupFor(link.name);
    (groups[group] ||= []).push(link);
    return groups;
  }, {});
  const groupOrder = ["Inicio", "Aprendizaje", "Académico", "Personas", "Finanzas", "Comunicación", "Administración"];

  const toggleGroup = (group: string) =>
    setOpenGroups((current) => {
      const next = { ...current, [group]: !current[group] };
      window.localStorage.setItem("academia:sidebar-groups", JSON.stringify(next));
      return next;
    });

  const handleLinkClick = () => {
    if (onClose) onClose();
  };

  const handleLogout = () => {
    if (onClose) onClose();
    logout();
  };

  const roleLabels: Record<string, string> = {
    ADMIN: "Administrador",
    DOCENTE: "Docente",
    ESTUDIANTE: "Estudiante",
    RRHH: "Recursos Humanos",
  };

  const displayName =
    user.firstName && user.lastName
      ? `${user.firstName} ${user.lastName}`
      : user.firstName || user.lastName || user.email?.split("@")[0] || "Usuario";

  const sidebarContent = (instance: string) => {
    const isCompact = instance === "desktop" && collapsed;

    return (
      <div className="campus-sidebar flex h-full flex-col py-5 text-primary-foreground">
        <div className={cn("mb-5 flex items-center gap-2", isCompact ? "flex-col px-2.5" : "justify-between px-4")}>
          <Link
            href="/dashboard"
            title={brand?.academyName || ACADEMY_NAME}
            className={cn(
              "group flex items-center font-bold tracking-tight text-white",
              isCompact ? "justify-center" : "min-w-0 gap-3",
            )}
          >
            <BrandLogo
              settings={brand}
              compact
              surface="dark"
              className="size-9 shrink-0 rounded-lg object-contain"
              fallback={
                <div className="rounded-xl border border-white/15 bg-white/8 p-2 text-[var(--hero-accent)]">
                  <AcademyEmblemIcon className="h-5 w-5" />
                </div>
              }
            />
            {!isCompact && (
              <span className="flex min-w-0 flex-col leading-tight">
                <span title={brand?.academyName || ACADEMY_NAME} className="truncate text-[1.05rem]">{brand?.academyName || ACADEMY_NAME}</span>
                <span className="text-[0.65rem] font-medium uppercase tracking-[0.16em] text-primary-foreground/55">
                  Campus virtual
                </span>
              </span>
            )}
          </Link>

          {instance === "desktop" && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expandir barra lateral" : "Contraer barra lateral a iconos"}
              title={collapsed ? "Expandir menú lateral" : "Contraer a solo iconos"}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/5 text-primary-foreground/75 transition-colors hover:bg-white/15 hover:text-white"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}

          {/* Botón de cerrar solo en mobile */}
          {onClose && (
            <button
              onClick={onClose}
              className="focus-ring rounded-lg p-1.5 text-primary-foreground/70 transition-colors hover:bg-white/10 md:hidden"
              aria-label="Cerrar menú"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav className={cn("flex-1 space-y-2 overflow-y-auto", isCompact ? "px-2" : "px-3")} aria-label="Navegación principal">
          {!isCompact && role === "ADMIN" && favorites.length > 0 && (
            <section aria-label="Favoritos" className="mb-4 border-b border-white/10 pb-3">
              <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-primary-foreground/65">
                Favoritos
              </p>
              {links
                .filter((link) => favorites.includes(link.href))
                .map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={handleLinkClick}
                    className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm text-primary-foreground/85 hover:bg-white/10"
                  >
                    <Star aria-hidden="true" className="h-3.5 w-3.5 text-[var(--hero-accent)]" />
                    {link.name}
                  </Link>
                ))}
            </section>
          )}

          {groupOrder
            .filter((group) => groupedLinks[group]?.length)
            .map((group, groupIndex) => {
              const items = groupedLinks[group];
              const isHome = group === "Inicio";
              const groupHasActive = items.some((link) => link.href === currentHref);
              const showItems = isCompact || isHome || openGroups[group] || groupHasActive;

              return (
                <section
                  key={group}
                  aria-label={group}
                  className={cn(isCompact && groupIndex > 0 && "border-t border-white/10 pt-2")}
                >
                  {!isCompact && !isHome && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group)}
                      aria-expanded={Boolean(openGroups[group] || groupHasActive)}
                      aria-controls={`${instance}-sidebar-group-${group}`}
                      className="focus-ring flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-primary-foreground/70 hover:bg-white/5 hover:text-white"
                    >
                      <span>{group}</span>
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", openGroups[group] && "rotate-180")} />
                    </button>
                  )}

                  {showItems && (
                    <div id={`${instance}-sidebar-group-${group}`} className="space-y-0.5">
                      {items.map((link, i) => {
                        const isActive = link.href === currentHref;
                        const Icon = link.icon;
                        const pendingCount = counts[link.name] || 0;

                        if (isCompact) {
                          return (
                            <Link
                              key={link.name}
                              href={link.href}
                              onClick={handleLinkClick}
                              title={pendingCount > 0 ? `${link.name} (${pendingCount} pendientes)` : link.name}
                              aria-label={link.name}
                              aria-current={isActive ? "page" : undefined}
                              className={cn(
                                "focus-ring group relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl transition-colors duration-150",
                                isActive
                                  ? "bg-white/12 text-white ring-1 ring-[var(--signal)]/75 shadow-sm"
                                  : "text-primary-foreground/78 hover:bg-white/10 hover:text-white",
                              )}
                            >
                              <Icon className="h-[1.12rem] w-[1.12rem]" strokeWidth={1.85} aria-hidden="true" />
                              {pendingCount > 0 && (
                                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--signal)] px-1 text-[10px] font-bold tabular-nums text-white shadow">
                                  {pendingCount > 9 ? "9+" : pendingCount}
                                </span>
                              )}
                            </Link>
                          );
                        }

                        return (
                          <div key={link.name} className="group/nav flex items-center gap-1">
                            <Link
                              href={link.href}
                              onClick={handleLinkClick}
                              aria-current={isActive ? "page" : undefined}
                              className={cn(
                                "focus-ring group relative flex min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-200",
                                isActive
                                  ? "bg-white/[0.10] font-semibold text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-[var(--signal)]"
                                  : "text-primary-foreground/78 hover:bg-white/[0.07] hover:text-white",
                              )}
                              style={{ animationDelay: `${i * 30}ms` }}
                            >
                              <Icon
                                strokeWidth={1.85}
                                className={cn(
                                  "h-4 w-4 shrink-0 transition-colors",
                                  isActive ? "text-white" : "text-primary-foreground/60 group-hover:text-white",
                                )}
                              />
                              <span title={link.name} className="flex-1 truncate">{link.name}</span>
                              {pendingCount > 0 && (
                                <span
                                  title="Pendientes al abrir el panel"
                                  className="rounded-full bg-[var(--signal)]/20 px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#FF8C5A]"
                                >
                                  {pendingCount}
                                </span>
                              )}
                              {isActive && <ChevronRight className="h-3.5 w-3.5 text-[var(--hero-accent)]" />}
                            </Link>
                            {role === "ADMIN" && (
                              <button
                                type="button"
                                onClick={() => toggleFavorite(link.href)}
                                aria-label={`${favorites.includes(link.href) ? "Quitar" : "Añadir"} ${link.name} ${
                                  favorites.includes(link.href) ? "de" : "a"
                                } favoritos`}
                                aria-pressed={favorites.includes(link.href)}
                                className={cn(
                                  "rounded-lg p-2 transition-colors hover:bg-white/10 focus-visible:opacity-100",
                                  favorites.includes(link.href)
                                    ? "text-[var(--hero-accent)]"
                                    : "text-white/55 md:opacity-0 md:group-hover/nav:opacity-100",
                                )}
                              >
                                <Star className="h-3.5 w-3.5" fill={favorites.includes(link.href) ? "currentColor" : "none"} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
        </nav>

        <div className={cn("mt-4 space-y-2 border-t border-white/10 pt-3", isCompact ? "px-2" : "px-4")}>
          {isCompact ? (
            <div className="flex flex-col items-center gap-1.5">
              <Link
                href="/"
                onClick={handleLinkClick}
                title="Ir al sitio web"
                aria-label="Ir al sitio web"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-primary-foreground/80 transition-colors hover:bg-white/12 hover:text-white"
              >
                <Globe className="h-4 w-4" strokeWidth={1.85} />
              </Link>
              <button
                onClick={handleLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-primary-foreground/80 transition-colors hover:bg-red-500/20 hover:text-red-200"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.85} />
              </button>
              <Link
                href="/dashboard/profile"
                onClick={handleLinkClick}
                title={`${displayName} · Mi perfil`}
                aria-label={`Mi perfil (${displayName})`}
                className="mt-1 flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/10 transition-colors hover:border-[var(--hero-accent)]"
              >
                {user.profilePicture ? (
                  <Image
                    unoptimized
                    width={40}
                    height={40}
                    src={getMediaUrl(user.profilePicture) || ""}
                    alt="Avatar"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Users className="h-4 w-4 text-[var(--hero-accent)]" />
                )}
              </Link>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1">
                <Link
                  href="/"
                  onClick={handleLinkClick}
                  className="group flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-primary-foreground/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Globe className="h-4 w-4 transition-colors group-hover:text-[var(--hero-accent)]" strokeWidth={1.85} />
                  <span>Sitio web</span>
                </Link>

                <button
                  onClick={handleLogout}
                  className="group flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-primary-foreground/80 transition-colors hover:bg-red-500/15 hover:text-red-200"
                >
                  <LogOut className="h-4 w-4 transition-colors group-hover:text-red-400" strokeWidth={1.85} />
                  <span>Cerrar Sesión</span>
                </button>
              </div>

              <Link
                href="/dashboard/profile"
                onClick={handleLinkClick}
                className="group block rounded-xl border border-white/10 bg-white/8 p-3 transition-colors hover:bg-white/15"
              >
                <div className="mb-2 flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10">
                    {user.profilePicture ? (
                      <Image
                        unoptimized
                        width={40}
                        height={40}
                        src={getMediaUrl(user.profilePicture) || ""}
                        alt="Avatar"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Users className="h-5 w-5 text-[var(--hero-accent)]" />
                    )}
                  </div>
                  <div className="overflow-hidden">
                    <p title={displayName} className="truncate text-sm font-semibold transition-colors group-hover:text-[var(--hero-accent)]">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-primary-foreground/60" title={user.email}>
                      {user.email}
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center rounded-md border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-[var(--hero-accent)]">
                  {roleLabels[role] || role}
                </div>
              </Link>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar — collapsible between full menu and compact icon rail */}
      <div
        className={cn(
          "hidden shrink-0 border-r border-primary-foreground/10 bg-primary transition-[width] duration-200 ease-[var(--ease-out)] md:block",
          collapsed ? "w-[4.75rem]" : "w-[18rem]",
        )}
      >
        {sidebarContent("desktop")}
      </div>

      {/* Mobile Sidebar — drawer overlay with animation */}
      <AnimatePresence>
        {isOpen && (
          <Modal title="Navegación del campus" onClose={() => onClose?.()}>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
              onClick={onClose}
            />
            {/* Drawer */}
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-primary-foreground/10 bg-primary shadow-2xl md:hidden"
            >
              {sidebarContent("mobile")}
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}
