"use client";

import { useEffect, useState, useCallback } from "react";
import { API_URL } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Pause,
  Play,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import Image from "next/image";

interface LandingAnnouncement {
  id: string;
  title: string;
  content: string;
  imageUrl?: string;
  ctaText?: string;
  ctaUrl?: string;
}

export function LandingAnnouncements() {
  const shouldReduceMotion = useReducedMotion();
  const [announcements, setAnnouncements] = useState<LandingAnnouncement[]>([]);
  const [current, setCurrent] = useState(0);
  const [direction, setDirection] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const loadPublicAnnouncements = () => {
      fetch(`${API_URL}/communication/announcements/public`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          if (!mounted) return;
          const nextList = Array.isArray(data) ? data : [];
          setAnnouncements(nextList);
          setCurrent((prev) => (nextList.length ? prev % nextList.length : 0));
        })
        .catch(() => {
          if (mounted) setAnnouncements([]);
        })
        .finally(() => {
          if (mounted) setIsLoading(false);
        });
    };

    loadPublicAnnouncements();
    const unsubscribe = subscribeLiveSync(loadPublicAnnouncements);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const next = useCallback(() => {
    if (announcements.length <= 1) return;
    setDirection(1);
    setCurrent((prev) => (prev + 1) % announcements.length);
  }, [announcements.length]);

  const prev = useCallback(() => {
    if (announcements.length <= 1) return;
    setDirection(-1);
    setCurrent(
      (prev) => (prev - 1 + announcements.length) % announcements.length
    );
  }, [announcements.length]);

  // Auto-play
  useEffect(() => {
    if (isPaused || isInteracting || announcements.length <= 1) return;
    const timer = setInterval(next, 6000);
    return () => clearInterval(timer);
  }, [isInteracting, isPaused, next, announcements.length]);

  if (isLoading) {
    return (
      <section className="public-content landing-announcements-section py-14 lg:py-16" aria-label="Cargando anuncios" aria-busy="true">
        <div className="mb-7 h-14 max-w-xl animate-pulse rounded-xl bg-muted/70" />
        <div className="min-h-[360px] animate-pulse rounded-[2rem] border border-border/60 bg-card/70 shadow-[var(--shadow-raised)]" />
      </section>
    );
  }

  if (announcements.length === 0) return null;

  function resolveUrl(rawUrl: string = ""): string {
    const trimmed = rawUrl.trim();
    if (!trimmed) return "/";
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
    if (trimmed === "cursos" || trimmed === "/cursos" || trimmed === "#cursos") return "/#cursos";
    if (trimmed === "beneficios" || trimmed === "/beneficios" || trimmed === "#beneficios") return "/#beneficios";
    if (trimmed === "contacto" || trimmed === "/contacto" || trimmed === "#contacto") return "/#contacto";
    if (trimmed === "faq" || trimmed === "/faq" || trimmed === "#faq") return "/#faq";
    if (trimmed === "catalog" || trimmed === "catalogo") return "/dashboard/catalog";
    if (trimmed.startsWith("/")) return trimmed;
    return `/${trimmed}`;
  }

  const slide = announcements[current];
  const targetUrl = slide ? resolveUrl(slide.ctaUrl) : "/";

  const variants = {
    enter: (dir: number) => ({
      x: shouldReduceMotion ? 0 : dir > 0 ? 48 : -48,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: shouldReduceMotion ? 0 : dir > 0 ? -48 : 48,
      opacity: 0,
    }),
  };

  return (
    <section
      aria-label="Anuncios destacados"
      aria-roledescription="carrusel"
      className="public-content landing-announcements-section py-14 lg:py-16"
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => setIsInteracting(false)}
      onFocus={() => setIsInteracting(true)}
      onBlur={() => setIsInteracting(false)}
    >
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-extrabold tracking-[-0.04em] text-foreground sm:text-3xl">
            Promociones y próximas convocatorias
          </h2>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card p-5 sm:p-8 lg:p-10">

        <div className="relative z-10 pt-1">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary">
              <Megaphone className="h-3.5 w-3.5" />
              <span>Oferta destacada</span>
            </div>

            {announcements.length > 1 && (
              <div className="flex items-center gap-2" aria-label="Controles de anuncios">
                <button
                  onClick={() => setIsPaused((paused) => !paused)}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted"
                  aria-label={isPaused ? "Reanudar anuncios" : "Pausar anuncios"}
                  aria-pressed={isPaused}
                >
                  {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
                <button
                  onClick={prev}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted"
                  aria-label="Anuncio anterior"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <span className="min-w-12 text-center text-xs font-bold tabular-nums text-foreground" aria-live="polite">
                  {String(current + 1).padStart(2, "0")} / {String(announcements.length).padStart(2, "0")}
                </span>
                <button
                  onClick={next}
                  className="focus-ring flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted"
                  aria-label="Siguiente anuncio"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            )}
          </div>

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={slide.id}
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: shouldReduceMotion ? 0.15 : 0.25, ease: [0.23, 1, 0.32, 1] }}
              role="group"
              aria-roledescription="anuncio"
              aria-label={`${current + 1} de ${announcements.length}`}
              className="grid items-center gap-8 md:grid-cols-12 lg:gap-12"
            >
              <div className="space-y-5 md:col-span-7">
                <h3 className="max-w-2xl text-3xl font-extrabold leading-[1.08] tracking-[-0.04em] text-foreground sm:text-4xl lg:text-[2.75rem]">
                  {slide.title}
                </h3>
                <p className="max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
                  {slide.content}
                </p>

                {slide.ctaText && slide.ctaUrl && (
                  <div className="pt-2">
                    <Button asChild className="h-12 rounded-full px-6 text-sm font-semibold">
                      <Link href={targetUrl}>
                        <span>{slide.ctaText}</span>
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center md:col-span-5">
                {slide.imageUrl ? (
                  <div className="group relative aspect-[16/10] w-full max-w-md overflow-hidden rounded-[1.35rem] border border-border bg-muted">
                    <Image
                      unoptimized
                      fill
                      sizes="(min-width: 1024px) 36vw, (min-width: 768px) 42vw, 100vw"
                      src={slide.imageUrl}
                      alt={slide.title}
                      className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-[16/10] w-full max-w-md items-center justify-center rounded-[1.35rem] border border-border bg-muted text-primary">
                    <Megaphone className="h-16 w-16" />
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>

        </div>
      </div>
    </section>
  );
}
