"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dashboardLinks } from "@/lib/dashboard-navigation";
import { fetchApi } from "@/lib/api";

interface SearchResults {
  courses: Array<{ id: string; code: string; name: string }>;
  users: Array<{ id: string; email: string; firstName: string; lastName: string }>;
  cohorts: Array<{ id: string; name: string; isEnrolled?: boolean; course: { name: string } }>;
  prospects: Array<{ id: string; name: string; email?: string }>;
  payments: Array<{ id: string; status: string; enrollment: { user: { firstName: string; lastName: string }; cohort: { name: string } } }>;
  supportTickets: Array<{ id: string; subject: string; status: string }>;
}

type Result = { href: string; label: string; detail?: string };
type Group = { label: string; items: Result[] };

const aliases: Record<string, string> = {
  "/dashboard/calendar": "agenda clases en vivo horario",
  "/dashboard/classes": "asistencia académica clases en vivo",
  "/dashboard/classes/evaluations": "calificaciones notas tareas entregas",
  "/dashboard/my-courses": "clases en vivo aula asistencia calificaciones notas tareas grabaciones",
  "/dashboard/notifications": "avisos",
  "/dashboard/rrhh/workers": "trabajadores empleados recursos humanos",
};

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

function destination(path: string, params: Record<string, string>) {
  return path + "?" + new URLSearchParams(params);
}

function recordGroups(results: SearchResults, role: string): Group[] {
  const admin = role === "ADMIN";
  const teacher = role === "DOCENTE";
  const hr = role === "RRHH";
  return [
    { label: "Cursos", items: results.courses.map(course => ({
      label: course.name,
      detail: course.code,
      href: admin ? destination("/dashboard/courses", { course: course.id })
        : teacher ? destination("/dashboard/classes", { course: course.id })
        : "/programas/" + course.id,
    })) },
    { label: "Usuarios", items: results.users.map(user => ({
      label: user.firstName + " " + user.lastName,
      detail: user.email,
      href: destination("/dashboard/users", { user: user.id, search: user.email }),
    })) },
    { label: "Ediciones", items: results.cohorts.map(cohort => ({
      label: cohort.name,
      detail: cohort.course.name,
      href: admin || teacher ? "/dashboard/classes/" + cohort.id
        : hr ? destination("/dashboard/rrhh/enrollments", { cohort: cohort.id })
        : (cohort.isEnrolled ? "/dashboard/my-courses/" : "/cohorts/") + cohort.id,
    })) },
    { label: "Prospectos", items: results.prospects.map(prospect => ({
      label: prospect.name,
      detail: prospect.email,
      href: destination("/dashboard/prospects", { prospect: prospect.id, search: prospect.email || prospect.name }),
    })) },
    { label: "Pagos", items: results.payments.map(payment => ({
      label: payment.enrollment.cohort.name,
      detail: admin || hr ? payment.enrollment.user.firstName + " " + payment.enrollment.user.lastName : undefined,
      href: admin || hr
        ? destination("/dashboard/payments", { search: payment.id, view: payment.status === "PENDING" ? "pending" : "history" })
        : destination("/dashboard/my-payments", { payment: payment.id }),
    })) },
    { label: "Soporte", items: results.supportTickets.map(ticket => ({
      label: ticket.subject,
      detail: ticket.status,
      href: destination("/dashboard/support", { ticket: ticket.id }),
    })) },
  ];
}

function SearchDialog({ role, onClose }: { role: string; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<{ query: string; results?: SearchResults }>();
  const input = useRef<HTMLInputElement>(null);
  const resultsBox = useRef<HTMLDivElement>(null);
  const term = query.trim();

  useEffect(() => { input.current?.focus(); }, []);

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results: SearchResults = await fetchApi(destination("/search", { q: term }), { signal: controller.signal });
        if (!controller.signal.aborted) setResponse({ query: term, results });
      } catch {
        if (!controller.signal.aborted) setResponse({ query: term });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [term]);

  const modules = dashboardLinks(role).filter(link => searchable(link.name + " " + (aliases[link.href] ?? "")).includes(searchable(term)));
  const records = response?.query === term ? response.results : undefined;
  const groups: Group[] = [
    { label: "Módulos", items: modules.map(link => ({ href: link.href, label: link.name })) },
    ...(records ? recordGroups(records, role) : []),
  ].filter(group => group.items.length);

  return (
    <Modal title="Buscar en el campus" onClose={onClose} instant dismissOnOutside>
      <section className="w-full max-w-xl rounded-2xl border bg-card p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Buscar en el campus</h2>
          <Button type="button" size="icon" variant="ghost" aria-label="Cerrar búsqueda" onClick={onClose}><X aria-hidden="true" /></Button>
        </div>
        <label className="block text-sm font-medium" htmlFor="campus-search">Módulo, curso o registro</label>
        <Input id="campus-search" ref={input} value={query} maxLength={120} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            resultsBox.current?.querySelector("a")?.focus();
          }} placeholder="Ej. asistencia o calendario" className="mt-1" />
        <div ref={resultsBox} className="mt-3 max-h-[50dvh] space-y-3 overflow-y-auto overscroll-contain">
          {groups.map(group => (
            <section key={group.label} aria-label={group.label}>
              <h3 className="px-2 text-xs font-semibold text-muted-foreground">{group.label}</h3>
              <ul>{group.items.map(item => <li key={item.href}><Link href={item.href} onClick={onClose} className="focus-ring block rounded-lg px-2 py-2 hover:bg-muted">
                <span className="block text-sm font-medium">{item.label}</span>
                {item.detail && <span className="block text-xs text-muted-foreground">{item.detail}</span>}
              </Link></li>)}</ul>
            </section>
          ))}
          <p role="status" className="px-2 text-sm text-muted-foreground">
            {term.length < 2 ? "" : response?.query !== term ? "Buscando registros…" : !records ? "No pudimos consultar los registros. Puedes seguir buscando módulos." : !groups.length ? "No encontramos coincidencias." : ""}
          </p>
        </div>
      </section>
    </Modal>
  );
}

export function GlobalSearch() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, []);

  return (
    <>
      <Button type="button" variant="outline" size="sm" aria-label="Buscar en el campus" aria-haspopup="dialog" onClick={() => setOpen(true)} className="min-h-10 gap-2">
        <Search aria-hidden="true" className="size-4" />
        <span className="hidden sm:inline">Buscar</span>
        <kbd className="hidden text-xs text-muted-foreground md:inline">Ctrl+K</kbd>
      </Button>
      {open && <SearchDialog role={user?.roles[0] ?? ""} onClose={() => setOpen(false)} />}
    </>
  );
}
