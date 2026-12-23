"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

type RecoveryScreenProps = {
  kind: "not-found" | "error";
  onRetry?: () => void;
  reference?: string;
  standalone?: boolean;
  compact?: boolean;
  classroom?: boolean;
};

const campusLinks = [
  { href: "/dashboard/my-courses", label: "Mis cursos" },
  { href: "/dashboard/calendar", label: "Calendario" },
  { href: "/cursos", label: "Catálogo" },
  { href: "/dashboard/support", label: "Soporte" },
];

export function RecoveryScreen({
  kind, onRetry, reference, standalone = false, compact = false, classroom = false,
}: RecoveryScreenProps) {
  const isError = kind === "error";
  const [copied, setCopied] = useState(false);

  const copyReference = async () => {
    if (!reference) return;
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (isError && classroom) {
    return <section className="mx-auto max-w-xl space-y-4 rounded-xl border bg-card p-5 sm:p-7" aria-labelledby="classroom-recovery-title">
      <h1 id="classroom-recovery-title" className="text-2xl font-semibold">No pudimos cargar el aula</h1>
      <p className="text-sm text-muted-foreground">Vuelve a intentar o consulta el calendario para ver tus clases.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onRetry ?? (() => window.location.reload())}>Reintentar</Button>
        <Button asChild variant="outline"><Link href="/dashboard/calendar">Volver al calendario</Link></Button>
      </div>
      {reference && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Referencia <code className="font-mono text-foreground">{reference}</code></span>
          <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={copyReference}>
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--success-foreground)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiado" : "Copiar código"}
          </Button>
        </div>
      )}
    </section>;
  }

  return (
    <section aria-labelledby="recovery-title" role={isError ? "alert" : undefined}
      className={`mx-auto grid w-full max-w-2xl content-center px-5 py-12 sm:px-8 ${standalone ? "min-h-dvh" : compact ? "min-h-[70dvh]" : "min-h-[82dvh]"}`}>
      {!isError && <p className="mb-3 text-sm font-medium text-primary">Error 404</p>}
      <h1 id="recovery-title" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        {isError ? "No pudimos cargar esta pantalla" : "Página no encontrada"}
      </h1>
      <p className="mt-4 max-w-lg leading-7 text-muted-foreground">
        {isError ? "Intenta cargarla de nuevo. Si estabas enviando una entrega, revisa su estado antes de volver a enviarla."
          : "Revisa la dirección o entra al campus para encontrar tus clases y materiales."}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {onRetry && <Button type="button" onClick={onRetry}>Intentar de nuevo</Button>}
        <Button asChild variant={onRetry ? "outline" : "default"}><Link href="/dashboard">Volver a mi aula</Link></Button>
        {!onRetry && <Button asChild variant="outline"><Link href="/">Ir al inicio</Link></Button>}
      </div>
      {reference && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Código de referencia <code className="font-mono text-foreground">{reference}</code></span>
          <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 px-2.5 text-xs" onClick={copyReference}>
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--success-foreground)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiado" : "Copiar código"}
          </Button>
        </div>
      )}
      <nav aria-label="Accesos del campus" className="mt-8 flex flex-wrap gap-x-5 border-t border-border pt-3">
        {campusLinks.map(link => <Link key={link.href} href={link.href}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">
          {link.label}
        </Link>)}
      </nav>
    </section>
  );
}
