"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { dashboardLinks } from "@/lib/dashboard-navigation";
import { useAuth } from "@/components/auth-provider";

export function MobileNavigation() {
  const pathname = usePathname();
  const { user } = useAuth();
  const role = user?.roles[0];
  const primaryPaths: Record<string, string> = { ESTUDIANTE: "my-courses", DOCENTE: "classes", RRHH: "rrhh/workers", ADMIN: "courses" };
  const paths = ["/dashboard", `/dashboard/${primaryPaths[role ?? "ADMIN"]}`, role === "RRHH" ? "/dashboard/rrhh/enrollments" : "/dashboard/calendar", "/dashboard/notifications"];
  const links = paths.flatMap(href => dashboardLinks(role).filter(link => link.href === href));
  return <nav aria-label="Accesos rápidos del campus" className="mobile-campus-nav grid shrink-0 grid-cols-4 border-t border-border bg-card px-2 pt-1 md:hidden">
    {links.map(({ href, name, icon: Icon }) => {
      const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href) || (href === "/dashboard/my-courses" && pathname.startsWith("/dashboard/aula/"));
      return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`focus-ring flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] ${active ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground"}`}><Icon aria-hidden="true" className="h-5 w-5 shrink-0" /><span className="max-w-full truncate">{name}</span></Link>;
    })}
  </nav>;
}
