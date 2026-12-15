"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BookOpenCheck,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { AcademyEmblemIcon, CertificateSealIcon, IconBadge, LiveMeetIcon } from "@/components/ui/academy-icons";
import { BrandLogo, usePublicBrand } from "./brand-logo";
import { clearConsent } from "@/lib/consent";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";

export function Footer() {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith("/dashboard");
  const settings = usePublicBrand(!isDashboard);
  if (isDashboard) return null;

  const whatsappNumber = admissionsWhatsAppNumber(settings?.whatsappNumber);
  const socialLinks = [
    { label: "Facebook", href: settings?.facebookUrl, logo: "facebook" },
    { label: "Instagram", href: settings?.instagramUrl, logo: "instagram" },
    { label: "LinkedIn", href: settings?.linkedinUrl, logo: "linkedin" },
    { label: "YouTube", href: settings?.youtubeUrl, logo: "youtube" },
    { label: "TikTok", href: settings?.tiktokUrl, logo: "tiktok" },
    { label: "X", href: settings?.xUrl, logo: "x" },
  ].filter((social) => Boolean(social.href));

  return (
    <footer className="public-footer border-t border-border bg-card text-muted-foreground">
      {/* Franja superior de sellos de garantía institucional */}
      <div className="border-b border-border bg-muted/60">
        <div className="public-content grid gap-4 py-6 sm:grid-cols-3">
          <div className="flex items-center gap-3.5">
            <IconBadge icon={LiveMeetIcon} tone="primary" size="md" />
            <div className="text-xs">
              <p className="font-bold text-foreground">Clases en vivo y grabaciones</p>
              <p className="text-slate-500 dark:text-slate-400">Consulta los materiales en el aula virtual</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <IconBadge icon={CertificateSealIcon} tone="gold" size="md" />
            <div className="text-xs">
              <p className="font-bold text-foreground">Certificados verificables con QR</p>
              <p className="text-slate-500 dark:text-slate-400">Verificación pública del certificado</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <IconBadge icon={ShieldCheck} tone="success" size="md" />
            <div className="text-xs">
              <p className="font-bold text-foreground">Opciones de pago</p>
              <p className="text-slate-500 dark:text-slate-400">Pago único o en cuotas por Yape, Plin o en efectivo</p>
            </div>
          </div>
        </div>
      </div>

      {/* Cuerpo principal del Footer */}
      <div className="public-content py-14 lg:py-16">
        <div
          className={`grid gap-10 ${
            socialLinks.length
              ? "md:grid-cols-[1.35fr_0.75fr_0.85fr_0.75fr]"
              : "md:grid-cols-[1.4fr_0.8fr_0.9fr]"
          }`}
        >
          {/* Columna 1: Identidad de Marca */}
          <div className="space-y-4">
            <Link href="/" className="group inline-flex items-center gap-3 text-foreground">
              <BrandLogo settings={settings} compact className="size-11 shrink-0 rounded-xl object-contain" fallback={
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md">
                  <AcademyEmblemIcon className="h-6 w-6" />
                </span>
              } />
              <div>
                <span className="block text-lg font-extrabold tracking-tight text-foreground">
                  {settings?.academyName || ACADEMY_NAME}
                </span>
                <span className="block text-[11px] font-semibold uppercase tracking-widest text-primary public-desktop:text-xs">
                  Educación Continua
                </span>
              </div>
            </Link>

            <p className="max-w-md text-sm leading-relaxed text-muted-foreground public-desktop:text-base">
              {settings?.description ||
                "Cursos virtuales síncronos con clases en vivo, seguimiento docente y certificación digital verificable."}
            </p>

            <div className="pt-1">
              <Link
                href="/libro-de-reclamaciones"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-muted/60 px-3.5 py-2 text-xs font-bold text-foreground transition hover:border-primary/40 hover:bg-accent hover:text-accent-foreground"
              >
                <BookOpenCheck className="h-4 w-4 text-primary" />
                Libro de Reclamaciones Virtual
              </Link>
            </div>
          </div>

          {/* Columna 2: Navegación Académica */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
              Navegación
            </h3>
            <nav className="mt-5 flex flex-col gap-3 text-sm">
              <Link href="/cursos" className="flex items-center gap-1 transition-colors hover:text-foreground">
                Catálogo de programas <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
              </Link>
              <Link href="/#cohortes" className="transition-colors hover:text-foreground">
                Matrículas abiertas
              </Link>
              <Link href="/#como-funciona" className="transition-colors hover:text-foreground">
                Cómo funciona
              </Link>
              <Link href="/#faq" className="transition-colors hover:text-foreground">
                Preguntas frecuentes
              </Link>
              <Link href="/login" className="font-bold text-primary hover:underline">
                Ingresar al Campus Virtual
              </Link>
            </nav>
          </div>

          {/* Columna 3: Canales de Atención y Admisión */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
              Admisión y Contacto
            </h3>
            <div className="mt-5 flex flex-col gap-3.5 text-sm">
              {whatsappNumber && (
                <a
                  href={`https://wa.me/${whatsappNumber}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-fit items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                >
                  <WhatsAppLogo className="h-4 w-4" />
                  <span>Atención por WhatsApp</span>
                </a>
              )}
              {settings?.supportEmail && (
                <a
                  href={`mailto:${settings.supportEmail}`}
                  className="flex items-center gap-2 text-slate-700 transition-colors hover:text-slate-950 dark:text-muted-foreground dark:hover:text-white"
                >
                  <Mail className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">{settings.supportEmail}</span>
                </a>
              )}
              {!whatsappNumber && !settings?.supportEmail && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Atención en línea mediante el formulario de orientación.
                </span>
              )}
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Horario de soporte y validación de matrículas: Lunes a Sábado.
              </p>
            </div>
          </div>

          {/* Columna 4: Redes Sociales (si están configuradas) */}
          {socialLinks.length > 0 && (
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
                Comunidad
              </h3>
              <div className="mt-5 flex flex-col gap-3 text-sm">
                {socialLinks.map((social) => (
                  <a
                    key={social.label}
                    href={social.href!}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-slate-700 transition-colors hover:text-slate-950 dark:text-muted-foreground dark:hover:text-white"
                  >
                    <Image
                      src={`/social/${social.logo}.png`}
                      alt=""
                      width={18}
                      height={18}
                      className="size-[18px] shrink-0 object-contain"
                    />
                    {social.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Barra inferior de derechos y enlaces legales */}
        <div className="mt-12 flex flex-col gap-4 border-t border-border pt-7 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <nav className="flex flex-wrap items-center gap-5" aria-label="Enlaces legales">
            <Link href="/privacy" className="transition-colors hover:text-foreground">
              Privacidad
            </Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">
              Términos y Condiciones
            </Link>
            <Link
              href="/libro-de-reclamaciones"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-800 transition-colors hover:text-primary dark:text-slate-200"
            >
              <BookOpenCheck className="h-3.5 w-3.5 text-primary" />
              Libro de Reclamaciones
            </Link>
            <button
              type="button"
              onClick={clearConsent}
              className="cursor-pointer transition-colors hover:text-foreground"
            >
              Preferencias de privacidad
            </button>
          </nav>

          <p>
            © {new Date().getFullYear()}{" "}
            {settings?.legalName || settings?.academyName || ACADEMY_NAME}. Todos los derechos
            reservados.
          </p>

        </div>
      </div>
    </footer>
  );
}
