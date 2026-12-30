"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { LogOut, LayoutDashboard, Menu, X, ArrowRight } from "lucide-react";
import { AcademyEmblemIcon } from "@/components/ui/academy-icons";
import { useAuth } from "@/components/auth-provider";
import { Button } from "./ui/button";
import { useState, useEffect, useRef } from "react";
import { BrandLogo, usePublicBrand } from "./brand-logo";
import { usePanelDismissal } from "@/lib/use-panel-dismissal";

export function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Hide navbar on dashboard routes (dashboard has its own header)
  const isDashboard = pathname?.startsWith("/dashboard");
  const settings = usePublicBrand(!isDashboard);
  const academyName = settings?.academyName || ACADEMY_NAME;

  usePanelDismissal({
    open: mobileMenuOpen && !isDashboard,
    panel: header,
    trigger: menuButton,
    onClose: () => setMobileMenuOpen(false),
  });

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 15);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (isDashboard) return null;

  return (
    <header
      ref={header}
      className={`public-navbar sticky top-0 z-50 w-full border-b transition-[background-color,border-color,box-shadow] duration-200 ease-[var(--ease-out)] ${scrolled ? "border-border/70 shadow-sm" : "border-border/40"}`}
    >
      <div className="public-content public-navbar-inner flex h-[var(--public-navbar-height)] items-center justify-between gap-3">
        {/* Brand Logo */}
        <Link href="/" aria-label={academyName} onNavigate={() => setMobileMenuOpen(false)} className="group flex min-w-0 items-center gap-2.5">
          <BrandLogo settings={settings}
            className="h-9 w-auto max-w-32 shrink-0 rounded-lg object-contain sm:h-10 sm:max-w-40"
            fallback={<>
              <div className="public-brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground shadow-sm transition-colors duration-200 group-hover:bg-primary/90">
                <AcademyEmblemIcon className="h-5 w-5" />
              </div>
              <span className="truncate text-base font-bold tracking-tight text-foreground sm:text-lg">
                {academyName}
              </span>
            </>} />
        </Link>

        {/* Center Navigation Links */}
        <nav aria-label="Navegación principal" className="hidden items-center gap-7 xl:flex">
          <Link
            href="/cursos"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-accent-foreground"
          >
            Programas
          </Link>
          <Link
            href="/#como-funciona"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-accent-foreground"
          >
            Metodología
          </Link>
          <Link
            href="/#resultados"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-accent-foreground"
          >
            Resultados
          </Link>
          <Link
            href="/#faq"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-accent-foreground"
          >
            Preguntas
          </Link>
          <Link
            href="/#contacto"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-accent-foreground"
          >
            Contacto
          </Link>
        </nav>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="hidden xl:block">
            <ThemeToggle />
          </div>

          <Link
            href={user ? "/dashboard" : "/cursos"}
            onNavigate={() => setMobileMenuOpen(false)}
            className={`inline-flex min-h-10 items-center rounded-full px-3.5 text-xs font-bold shadow-sm transition xl:hidden ${
              user
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "bg-[var(--enrollment)] text-white hover:bg-[var(--enrollment-hover)]"
            }`}
          >
            {user ? "Ir al Campus" : "Ver cursos"}
          </Link>

          {user ? (
            <div className="hidden xl:flex items-center gap-2">
              <Button asChild size="sm" className="h-10 gap-1.5 px-5 text-sm font-semibold shadow-sm">
                <Link href="/dashboard">
                  <LayoutDashboard className="h-4 w-4" />
                  <span>Ir al Campus</span>
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className="h-10 w-10 rounded-full p-0 text-muted-foreground hover:text-destructive"
                title="Cerrar sesión"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="hidden xl:flex items-center gap-2">
              <Button asChild variant="ghost" size="sm" className="h-10 px-4 text-sm font-medium text-muted-foreground hover:text-accent-foreground">
                <Link href="/login">
                  Ingresar
                </Link>
              </Button>
              <Button asChild size="sm" className="h-10 gap-1.5 bg-[var(--enrollment)] px-5 text-sm font-semibold text-white shadow-none hover:bg-[var(--enrollment-hover)] group">
                <Link href="/cursos">
                  <span>Ver programas</span>
                  <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </Button>
            </div>
          )}

          {/* Mobile Toggle Button */}
          <button
            ref={menuButton}
            type="button"
            onClick={() => setMobileMenuOpen((previous) => !previous)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            className="focus-ring grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:hidden"
            aria-label="Menú principal"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <>
          <button type="button" tabIndex={-1} aria-label="Cerrar menú" onClick={() => setMobileMenuOpen(false)} className="absolute inset-x-0 top-full h-[calc(100dvh-4rem)] bg-brand-ink/25 xl:hidden" />
          <div id="mobile-navigation" className="absolute inset-x-0 top-full max-h-[calc(100dvh-7rem)] space-y-3 overflow-y-auto overscroll-contain border-b border-border bg-background px-4 py-4 shadow-lg animate-[var(--animate-fade-in-up)] xl:hidden">
          <nav className="flex flex-col gap-1 text-base font-medium">
            <Link
              href="/cursos"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              Programas
            </Link>
            <Link
              href="/#como-funciona"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              Metodología
            </Link>
            <Link
              href="/#resultados"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              Resultados
            </Link>
            <Link
              href="/#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              Preguntas Frecuentes
            </Link>
            <Link
              href="/#contacto"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              Contacto
            </Link>
          </nav>
          <div className="pt-3 border-t border-border flex flex-col gap-2">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-xs font-medium text-muted-foreground">Apariencia</span>
              <ThemeToggle />
            </div>
            {user ? (
              <>
                <Button asChild className="w-full h-10 rounded-xl justify-center font-medium gap-2">
                  <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)}>
                    <LayoutDashboard className="h-4 w-4" />
                    <span>Ir al Campus</span>
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    logout();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full h-10 rounded-xl justify-center text-destructive border-destructive/20"
                >
                  <LogOut className="h-4 w-4 mr-1.5" />
                  <span>Cerrar Sesión</span>
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="outline" className="w-full h-10 rounded-xl font-medium">
                  <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
                    Ingresar
                  </Link>
                </Button>
                <Button asChild className="w-full h-10 rounded-xl font-semibold bg-[var(--enrollment)] text-white hover:bg-[var(--enrollment-hover)]">
                  <Link href="/cursos" onClick={() => setMobileMenuOpen(false)}>
                    Ver programas
                  </Link>
                </Button>
              </>
            )}
          </div>
          </div>
        </>
      )}
    </header>
  );
}
