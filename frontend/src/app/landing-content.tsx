"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { LandingEffects } from "@/components/landing-effects";
import { CountUp } from "@/components/count-up";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Code2,
  Cpu,
  FileText,
  GraduationCap,
  Headphones,
  Laptop,
  Layers,
  Loader2,
  LockKeyhole,
  Palette,
  ShieldCheck,
  Star,
} from "lucide-react";
import { LandingAnnouncements } from "@/components/landing-announcements";
import { BrochureModal } from "@/components/brochure-modal";
import { CourseOutlineButton } from "@/components/course-outline-button";
import { PublicProgramFacts } from "@/components/public-program-facts";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { CertificateSealIcon, LiveMeetIcon } from "@/components/ui/academy-icons";
import { Button } from "@/components/ui/button";
import { AcademicAccent } from "@/components/ui/academic-accent";
import { PaymentLogo } from "@/components/payment-logo";
import { Input } from "@/components/ui/input";
import { fetchApi } from "@/lib/api";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { subscribeLiveSync } from "@/lib/live-sync";
import { getCohortPricing } from "@/lib/money";
import { formatCourseDate as formatDate } from "@/lib/course-date";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import { trackConversion } from "@/lib/analytics";
import { getMediaUrl } from "@/lib/media";
import { getAcademicArea } from "@/lib/academic-colors";
import { courseAudienceLabel } from "@/lib/course-audience";
import { getProgramProject } from "@/lib/program-projects";
import type { Cohort, PlatformSettings, User } from "@/types/domain";

interface PublicStats {
  courses: number;
  cohorts: number;
  students: number;
  certificates: number;
}

interface PublicTestimonial {
  score: number;
  comment: string;
  author: string;
  programName?: string;
}

type AcademicAreaLabel = NonNullable<ReturnType<typeof getAcademicArea>>["label"];

function levelLabel(level?: string) {
  return (
    ({
      BEGINNER: "Desde cero",
      INTERMEDIATE: "Nivel Intermedio",
      ADVANCED: "Nivel Avanzado",
    } as Record<string, string>)[level || ""] || "Programa"
  );
}

function getWhatsappHref(settings: PlatformSettings | null, message: string) {
  const number = admissionsWhatsAppNumber(settings?.whatsappNumber);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}

export default function LandingContent({ initialSettings }: { initialSettings: PlatformSettings | null }) {
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(initialSettings);
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);
  const [testimonials, setTestimonials] = useState<PublicTestimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [prospectForm, setProspectForm] = useState({
    name: "",
    contact: "",
    cohortId: "",
    message: "",
    privacyConsent: false,
  });
  const [prospectSending, setProspectSending] = useState(false);
  const [prospectSent, setProspectSent] = useState(false);
  const [prospectError, setProspectError] = useState("");
  const [cohortLoadError, setCohortLoadError] = useState(false);

  const [selectedArea, setSelectedArea] = useState<AcademicAreaLabel | "ALL">("ALL");
  const [brochureCohort, setBrochureCohort] = useState<Cohort | null>(null);
  const [quizLevel, setQuizLevel] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">("BEGINNER");
  const [quizInterest, setQuizInterest] = useState<"DEV" | "DESIGN" | "DATA" | "TECH">("DEV");

  const toArray = <T,>(value: unknown): T[] => {
    if (Array.isArray(value)) return value as T[];
    if (value && typeof value === "object" && "data" in value) {
      const data = (value as { data?: unknown }).data;
      return Array.isArray(data) ? (data as T[]) : [];
    }
    return [];
  };

  useEffect(() => {
    trackConversion("LANDING_VIEW");
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadLandingData = (force = false) => {
      Promise.allSettled([
        fetchCatalogApi<Cohort[]>("/academic/public/cohorts", "cohorts", { force }),
        !force && initialSettings
          ? Promise.resolve(initialSettings)
          : fetchCatalogApi<PlatformSettings>("/settings/public", "settings", { force }),
        fetchCatalogApi<PublicStats>("/academic/public/stats", "stats", { force }),
      ])
        .then(([cohortResult, settingsResult, statsResult]) => {
          if (!mounted) return;
          if (cohortResult.status === "fulfilled") {
            setCohorts(toArray<Cohort>(cohortResult.value));
            setCohortLoadError(false);
          } else if (!force) {
            setCohortLoadError(true);
          }

          if (settingsResult.status === "fulfilled") {
            setSettings(settingsResult.value as PlatformSettings | null);
          }
          if (
            statsResult.status === "fulfilled" &&
            statsResult.value &&
            typeof statsResult.value === "object"
          ) {
            setPublicStats(statsResult.value as PublicStats);
          }
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };

    loadLandingData(false);
    const unsubscribe = subscribeLiveSync(() => loadLandingData(true), {
      scopes: ["cohorts", "courses", "settings", "stats"],
      includeBranding: true,
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [initialSettings]);

  const activeCohorts = useMemo(
    () =>
      cohorts
        .filter((cohort) => cohort.isActive && new Date(cohort.endDate) >= new Date())
        .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()),
    [cohorts]
  );
  const hasSummerCourses = activeCohorts.some((cohort) => /\b(?:verano|summer)\b/i.test(cohort.name));

  const areas = new Map(activeCohorts.flatMap((cohort) => {
    const area = getAcademicArea(cohort.course?.name || cohort.courseName || cohort.name);
    return area ? [[area.label, area] as const] : [];
  }));
  const showAreaFilters = activeCohorts.length > 6 && areas.size > 1;
  const activeArea = showAreaFilters && selectedArea !== "ALL" && areas.has(selectedArea) ? selectedArea : "ALL";
  const filteredCohorts = activeCohorts.filter((cohort) =>
    activeArea === "ALL" || getAcademicArea(cohort.course?.name || cohort.courseName || cohort.name)?.label === activeArea,
  );
  const seenCourses = new Set<string>();
  const distinctCohorts = filteredCohorts.filter((cohort) => {
    const key = cohort.courseId || cohort.course?.name || cohort.id;
    if (seenCourses.has(key)) return false;
    seenCourses.add(key);
    return true;
  });
  const distinctCohortIds = new Set(distinctCohorts.map((cohort) => cohort.id));
  const orderedCohorts = [...distinctCohorts, ...filteredCohorts.filter((cohort) => !distinctCohortIds.has(cohort.id))];

  const featuredCohorts = orderedCohorts.slice(0, 6);

  const recommendedCohort = useMemo(() => {
    if (activeCohorts.length === 0) return null;
    const interestKeywords: Record<string, string[]> = {
      DEV: ["desarrollo", "web", "fullstack", "react"],
      DESIGN: ["diseño", "ux", "ui"],
      DATA: ["data", "python", "analítica"],
      TECH: ["cloud", "proyectos", "agile", "marketing"],
    };
    const keywords = interestKeywords[quizInterest] || [];
    const exactMatch = activeCohorts.find((cohort) => {
      const text = `${cohort.course?.name || ""} ${cohort.course?.description || ""}`.toLowerCase();
      return cohort.course?.level === quizLevel && keywords.some((kw) => text.includes(kw));
    });
    if (exactMatch) return exactMatch;

    const interestMatch = activeCohorts.find((cohort) => {
      const text = `${cohort.course?.name || ""} ${cohort.course?.description || ""}`.toLowerCase();
      return keywords.some((kw) => text.includes(kw));
    });
    if (interestMatch) return interestMatch;

    const levelMatch = activeCohorts.find((cohort) => cohort.course?.level === quizLevel);
    return levelMatch || activeCohorts[0];
  }, [activeCohorts, quizInterest, quizLevel]);

  useEffect(() => {
    let mounted = true;
    const courseIds = Array.from(
      new Set(
        activeCohorts
          .map((cohort) => cohort.courseId)
          .filter((courseId): courseId is string => Boolean(courseId))
      )
    ).slice(0, 3);

    if (courseIds.length === 0) {
      Promise.resolve().then(() => {
        if (mounted) setTestimonials([]);
      });
      return () => {
        mounted = false;
      };
    }

    Promise.allSettled(
      courseIds.map((courseId) => fetchApi(`/academic/public/courses/${courseId}/testimonials`))
    )
      .then((results) => {
        if (!mounted) return;
        const published = results.flatMap((result) => {
          if (result.status !== "fulfilled" || !Array.isArray(result.value)) return [];
          return result.value as PublicTestimonial[];
        });
        setTestimonials(published.slice(0, 3));
      })
      .catch(() => {
        if (mounted) setTestimonials([]);
      });

    return () => {
      mounted = false;
    };
  }, [activeCohorts]);

  const teachers = useMemo(() => {
    const unique = new Map<string, User & { subjects: string[] }>();
    cohorts.forEach((cohort) => {
      cohort.teachers?.forEach((teacher) => {
        const current = unique.get(teacher.id);
        const subject = cohort.course?.name;
        if (!current) unique.set(teacher.id, { ...teacher, subjects: subject ? [subject] : [] });
        else if (subject && !current.subjects.includes(subject)) current.subjects.push(subject);
      });
    });
    return Array.from(unique.values());
  }, [cohorts]);

  const advisorHref = getWhatsappHref(
    settings,
    `Hola, quisiera orientación para elegir un programa de ${settings?.academyName || "la academia"}.`
  );

  const faq = useMemo(() => [
    {
      q: "¿Cómo se desarrollan las clases en vivo?",
      a: "Cada programa combina sesiones síncronas en directo con materiales descargables, laboratorios prácticos y grabaciones organizadas por semana dentro de tu campus virtual.",
    },
    {
      q: "¿Para qué perfiles o niveles están pensados los programas?",
      a: "Hay programas para empezar desde cero y otros de nivel intermedio y avanzado. En cada ficha puedes revisar los requisitos y el temario detallado.",
    },
    {
      q: "¿Cómo se realiza el seguimiento del estudiante?",
      a: "Dentro del aula virtual se registra en tiempo real el porcentaje de avance de materiales, asistencia a clases en vivo, entregas semanales y calificaciones con retroalimentación docente.",
    },
    {
      q: "¿Puedo pagar mi matrícula en cuotas mensuales?",
      a: "Sí. En las ediciones que cuentan con facilidad de pago mensual, puedes abonar mes a mes desde tu panel «Mis Pagos» y descargar tu constancia oficial PDF de cada cuota validada.",
    },
    {
      q: "¿Cómo funciona la certificación digital con código QR?",
      a: "Al culminar y aprobar el programa, el sistema emite tu certificado digital oficial con código único y QR de verificación pública instantánea.",
    },
    {
      q: "¿Qué medios de pago están disponibles?",
      a: "Puedes pagar por Yape, Plin o en efectivo. Si pagas por Yape o Plin, adjunta tu comprobante. Si eliges efectivo, coordina con Admisión. Tu acceso al campus se activa cuando Admisión confirma el pago.",
    },
  ], []);

  const structuredData = useMemo(() => {
    const orgName = settings?.academyName || ACADEMY_NAME;
    const serviceNames = [
      "Cursos de Programación para Niños, Adolescentes y Jóvenes",
      "Talleres de Robótica Educativa y Tecnología",
      "Desarrollo Web Fullstack en Vivo",
      "Python y Ciencia de Datos",
      "Diseño UX/UI y Productos Digitales",
      "Cloud Computing y Gestión Ágil de Proyectos",
      ...Array.from(new Set(activeCohorts.map((c) => c.course?.name).filter(Boolean))),
    ];

    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": ["EducationalOrganization", "LocalBusiness"],
          name: orgName,
          ...(settings?.legalName ? { legalName: settings.legalName } : {}),
          description:
            settings?.description ||
            `${orgName}: talleres y cursos en vivo de programación, robótica, desarrollo web, Python, diseño UX/UI y tecnología para niños, adolescentes y jóvenes con certificados digitales QR.`,
          ...(settings?.taxId ? { taxID: settings.taxId } : {}),
          ...(settings?.whatsappNumber ? { telephone: settings.whatsappNumber } : {}),
          ...(settings?.supportEmail ? { email: settings.supportEmail } : {}),
          address: {
            "@type": "PostalAddress",
            streetAddress: settings?.address || "Perú",
            addressCountry: "PE",
          },
          areaServed: "PE",
          sameAs: [
            settings?.facebookUrl,
            settings?.instagramUrl,
            settings?.linkedinUrl,
            settings?.youtubeUrl,
            settings?.tiktokUrl,
            settings?.xUrl,
          ].filter(Boolean),
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: `Catálogo de Servicios y Programas de ${orgName}`,
            itemListElement: serviceNames.map((serviceName) => ({
              "@type": "Offer",
              itemOffered: {
                "@type": "Service",
                name: serviceName,
              },
            })),
          },
        },
        {
          "@type": "FAQPage",
          mainEntity: faq.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.a,
            },
          })),
        },
        {
          "@type": "ItemList",
          itemListElement: activeCohorts.slice(0, 6).map((cohort, idx) => {
            const { finalPrice } = getCohortPricing(cohort);
            return {
              "@type": "ListItem",
              position: idx + 1,
              item: {
                "@type": "Course",
                name: cohort.course?.name || cohort.name,
                description: cohort.course?.description || cohort.name,
                provider: {
                  "@type": "EducationalOrganization",
                  name: orgName,
                },
                offers: {
                  "@type": "Offer",
                  price: finalPrice.toFixed(2),
                  priceCurrency: "PEN",
                  availability: "https://schema.org/InStock",
                },
              },
            };
          }),
        },
      ],
    };
  }, [activeCohorts, faq, settings]);

  const submitProspect = async (event: React.FormEvent) => {
    event.preventDefault();
    setProspectError("");
    setProspectSending(true);
    try {
      const isEmail = prospectForm.contact.includes("@");
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        prospectForm.cohortId
      );
      await fetchApi("/prospects", {
        method: "POST",
        body: JSON.stringify({
          name: prospectForm.name,
          email: isEmail ? prospectForm.contact : undefined,
          phone: isEmail ? undefined : prospectForm.contact,
          cohortId: isUuid ? prospectForm.cohortId : undefined,
          message: prospectForm.message,
          privacyConsent: prospectForm.privacyConsent,
          source: "LANDING_FORM",
        }),
      });
      setProspectSent(true);
      setProspectForm({ name: "", contact: "", cohortId: "", message: "", privacyConsent: false });
    } catch {
      setProspectError("No pudimos enviar la solicitud. Revisa tus datos e inténtalo nuevamente.");
    } finally {
      setProspectSending(false);
    }
  };

  return (
    <div className="landing-page min-h-screen overflow-x-hidden bg-background text-foreground">
      <LandingEffects />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 1: HERO PRINCIPAL LIMPIO Y DESPEJADO (PROTAGONISMO VISUAL)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section className="landing-hero relative overflow-hidden bg-brand-ink text-[var(--on-hero)]">
        <picture className="landing-hero-media pointer-events-none">
          <source
            media="(max-width: 639px)"
            srcSet="/hero-young-coder-portrait.webp"
          />
          <Image
            src="/hero-young-coder.webp"
            alt=""
            fill
            unoptimized
            loading="eager"
            fetchPriority="high"
            className="object-cover"
          />
        </picture>
        <div className="landing-hero-media-overlay pointer-events-none" aria-hidden="true" />

        <div className="public-content landing-hero-shell relative grid">
          <div className="landing-hero-copy">
            {settings?.heroEyebrow && <p className="mb-3 text-sm font-medium text-[var(--hero-accent)]">{settings.heroEyebrow}</p>}

            <h1 className="landing-title text-[1.85rem] font-bold leading-[1.08] tracking-[-0.03em] text-white drop-shadow-[0_2px_10px_rgba(2,6,23,0.55)] sm:text-4xl lg:text-[3.35rem] lg:leading-[1.05]">
              {settings?.heroTitle || "Cursos en vivo de programación y robótica"}
            </h1>

            <p className="landing-hero-description mt-3 text-base leading-relaxed lg:mt-5 lg:text-lg lg:leading-7">
              {settings?.heroSubtitle ||
                "Clases síncronas en tiempo real con docentes especializados, práctica guiada por sesión, aula virtual y certificado digital con QR."}
            </p>

            <div className="landing-hero-actions mt-5 flex flex-wrap items-center gap-2.5 lg:mt-8 lg:gap-3">
              <Button
                asChild
                size="lg"
                variant="enrollment"
                className="px-4 sm:px-7"
              >
                <Link href="#cohortes">
                  {hasSummerCourses ? "Ver cursos de verano" : "Ver cursos disponibles"} <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              {advisorHref && <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/35 bg-transparent px-4 text-[var(--on-hero)] hover:border-white hover:bg-white/10 hover:text-white focus-visible:ring-white focus-visible:ring-offset-[var(--hero-surface)] lg:px-6"
              >
                <a
                  data-testid="hero-whatsapp"
                  href={advisorHref}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => trackConversion("WHATSAPP_CLICK", { metadata: { placement: "hero" } })}
                >
                  <WhatsAppLogo className="mr-2 h-5 w-5" /> Hablar con un asesor
                </a>
              </Button>}
            </div>

          </div>
        </div>
      </section>

      <section
        id="cohortes"
        className="landing-section landing-cohorts scroll-mt-20 bg-[var(--public-warm-surface)] py-9 sm:py-12 lg:py-16"
      >
        <div className="public-content">
          <div className="mb-6 flex flex-col justify-between gap-3 sm:mb-8 md:flex-row md:items-end">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Cursos disponibles
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
                Explora los proyectos, horarios y precios de cada programa.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="outline" className="rounded-xl bg-card font-semibold">
                <Link href="/cursos">
                  Ver catálogo completo <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>

          {showAreaFilters && (
            <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar programas por área">
              <Button type="button" size="sm" variant={activeArea === "ALL" ? "default" : "outline"} onClick={() => setSelectedArea("ALL")} aria-pressed={activeArea === "ALL"}>
                Todos
              </Button>
              {[...areas.values()].map((area) => (
                <Button key={area.label} type="button" size="sm" variant={activeArea === area.label ? "default" : "outline"} onClick={() => setSelectedArea(area.label)} aria-pressed={activeArea === area.label}>
                  {area.label}
                </Button>
              ))}
            </div>
          )}

          {cohortLoadError && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
            >
              No pudimos cargar las ediciones disponibles. Revisa la conexión del servidor.
            </div>
          )}

          {loading ? (
            <div
              className="grid gap-6 md:grid-cols-2 xl:grid-cols-3"
              aria-busy="true"
              aria-label="Cargando ediciones disponibles"
            >
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-3xl border border-border bg-card p-5"
                >
                  <div className="shimmer-loading aspect-[16/9] w-full rounded-2xl" />
                  <div className="mt-5 space-y-3">
                    <div className="shimmer-loading h-3 w-28 rounded-full" />
                    <div className="shimmer-loading h-6 w-3/4 rounded-lg" />
                    <div className="shimmer-loading h-4 w-full rounded-lg" />
                    <div className="shimmer-loading mt-4 h-16 w-full rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCohorts.length > 0 ? (
            <>
              <div className="grid gap-7 md:grid-cols-2 xl:grid-cols-3">
                {featuredCohorts.map((cohort) => {
                  const { discountActive, discountPercentage } = getCohortPricing(cohort);
                  const capacity = cohort.maxCapacity || cohort.maxStudents;
                  const enrolled = cohort.enrolledCount ?? cohort.enrollmentCount ?? cohort._count?.enrollments ?? 0;
                  const seats = capacity ? Math.max(capacity - enrolled, 0) : null;
                  const courseName = cohort.course?.name || cohort.courseName || cohort.name;
                  const project = getProgramProject(cohort.course?.code);
                  const imageUrl = getMediaUrl(cohort.imageUrl || cohort.course?.imageUrl || project?.imageUrl);
                  const isLowSeats = seats !== null && seats > 0 && seats <= 8;
                  const area = getAcademicArea(courseName);

                  return (
                    <article
                      key={cohort.id}
                      className="public-program-card group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-colors hover:border-primary/45"
                    >
                      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
                        {imageUrl ? (
                          <Image
                            unoptimized={!imageUrl.startsWith("/course-images/")}
                            loading="lazy"
                            fill
                            sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                            src={imageUrl}
                            alt={courseName}
                            className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center bg-muted">
                            <BookOpen className="h-12 w-12 text-primary" />
                          </div>
                        )}
                        {discountActive ? (
                          <span className="absolute right-3.5 top-3.5 inline-flex items-center rounded-md bg-[var(--enrollment)] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--enrollment-foreground)] public-desktop:text-xs">
                            -{discountPercentage}%
                          </span>
                        ) : isLowSeats ? (
                          <span className="absolute right-3.5 top-3.5 inline-flex items-center gap-1 rounded-md border border-[var(--warning-foreground)]/25 bg-[var(--warning)] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--warning-foreground)] public-desktop:text-xs">
                            {seats} cupos
                          </span>
                        ) : null}

                      </div>

                      <div className="flex flex-1 flex-col p-4 sm:p-5">
                        {area && <AcademicAccent tone={area.tone} className="mb-2">{area.label}</AcademicAccent>}
                        <h3 className="text-xl font-semibold leading-snug text-brand-ink dark:text-foreground">{courseName}</h3>
                        {(project || cohort.course?.description) && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground public-desktop:text-base">{project?.summary || cohort.course?.description}</p>}

                        <div className="mt-auto pt-4">
                          <PublicProgramFacts audience={courseAudienceLabel(cohort.course?.targetAudience)} level={levelLabel(cohort.course?.level)} cohort={cohort} project={project?.title} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <CourseOutlineButton
                            url={cohort.course?.publicOutlineUrl}
                            onFallback={() => setBrochureCohort(cohort)}
                            className="min-h-11 flex-1 justify-center whitespace-nowrap rounded-xl"
                          />

                          <Button
                            asChild
                            className="h-11 flex-1 justify-center whitespace-nowrap rounded-xl px-4 font-semibold"
                          >
                            <Link
                              aria-label={`Ver edición de ${courseName}`}
                              href={`/cohorts/${cohort.id}`}
                              onClick={() =>
                                trackConversion("PROGRAM_VIEW", {
                                  cohortId: cohort.id,
                                  metadata: { source: "landing_card" },
                                })
                              }
                            >
                              Ver edición <ArrowRight className="ml-1.5 h-4 w-4" />
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Franja de Garantía y Confianza */}
              <div className="mt-10 grid gap-6 border-t border-border/60 pt-8 sm:grid-cols-3">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <strong className="block text-foreground">Clases en directo</strong>
                    Docentes en vivo durante toda la sesión para resolver tus consultas.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Award className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <strong className="block text-foreground">Certificación con QR</strong>
                    Validación pública instantánea para tu currículum y LinkedIn.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    <strong className="block text-foreground">Facilidades de pago</strong>
                    Pago único o en cuotas mensuales por Yape, Plin o en efectivo.
                  </span>
                </div>
              </div>

              {activeCohorts.length > 3 && (
                <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/10 px-6 py-4 text-center sm:flex-row sm:text-left">
                  <p className="text-sm font-medium text-foreground">
                    Además de estos destacados, tenemos{" "}
                    <strong className="tabular-nums">
                      {activeCohorts.length - 3}{" "}
                      {activeCohorts.length - 3 === 1
                        ? "edición adicional abierta"
                        : "ediciones adicionales abiertas"}
                    </strong>{" "}
                    en el catálogo general.
                  </p>
                  <Link
                    href="/cursos"
                    className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline"
                  >
                    Ver todos los programas <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-3xl border border-border bg-card px-6 py-14 text-center">
              <CalendarDays className="mx-auto h-9 w-9 text-primary" />
              <h3 className="mt-4 text-lg font-bold">Estamos preparando los próximos inicios</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                Contacta con un asesor para recibir información prioritaria cuando se habiliten nuevas fechas.
              </p>
              {advisorHref && (
                <a
                  href={advisorHref}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 inline-flex items-center text-sm font-bold text-primary"
                >
                  Recibir información <ArrowRight className="ml-2 h-4 w-4" />
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 2: CARRUSEL DE ANUNCIOS Y NOVEDADES
         ══════════════════════════════════════════════════════════════════════════ */}
      <LandingAnnouncements />

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 3: PILARES DE ENSEÑANZA
         ══════════════════════════════════════════════════════════════════════════ */}
      <section className="landing-proof-strip border-y border-border">
        <div className="public-content py-14 lg:py-16">
          <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <h2 className="max-w-xl text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Así funcionan las clases en vivo
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: LiveMeetIcon,
                image: "clase-en-directo-codigo",
                title: "Clases síncronas por Meet",
                text: "Asiste en tiempo real en horarios fijos, resuelve dudas al instante y repasa con las grabaciones.",
              },
              {
                icon: BookOpen,
                image: "captura-aula",
                caption: "Vista del aula",
                title: "Aula virtual por semanas",
                text: "Sílabo ordenado, guías descargables, foro de consultas y entregas con calificación docente.",
              },
              {
                icon: CertificateSealIcon,
                image: "modelo-certificado-valecode",
                caption: "Muestra sin validez",
                fit: "contain",
                title: "Certificación con QR",
                text: "Cuando apruebes el curso, podrás descargar tu certificado y compartir el enlace de verificación.",
              },
              {
                icon: ShieldCheck,
                image: "pago-y-comprobante",
                title: "Pago único o en cuotas",
                text: "Paga por Yape, Plin o en efectivo. Podrás descargar tu constancia en PDF cuando se confirme el pago.",
                showPaymentMethods: true,
              },
            ].map(({ icon: Icon, image, title, text, caption, fit, showPaymentMethods }) => (
              <article
                key={title}
                className="overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/35"
              >
                <div className="relative aspect-[2/1] border-b border-border bg-muted">
                  <Image
                    src={`/landing/clases-en-vivo/${image}.webp`}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                    unoptimized
                    className={fit === "contain" ? "object-contain p-2" : "object-cover"}
                  />
                  {caption && (
                    <span className="absolute bottom-2 right-2 rounded-md bg-brand-ink px-2 py-1 text-[10px] font-semibold text-white">
                      {caption}
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icon className="size-4" />
                    </span>
                    <h3 className="text-base font-semibold text-foreground">
                      {title}
                    </h3>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                    {text}
                  </p>
                  {showPaymentMethods && (
                    <ul aria-label="Medios de pago" className="mt-3 flex flex-wrap gap-1.5">
                      {([["YAPE", "Yape"], ["PLIN", "Plin"], ["EFECTIVO", "Efectivo"]] as const).map(([method, label]) => (
                        <li key={method} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium">
                          <PaymentLogo method={method} />
                          {label}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 4: CIFRAS DE LA ACADEMIA
         ══════════════════════════════════════════════════════════════════════════ */}
      {(() => {
        if (!publicStats) return null;
        const visibleStats = [
          { value: publicStats.students, label: "Estudiantes activos", icon: GraduationCap },
          { value: publicStats.courses, label: "Cursos especializados", icon: BookOpen },
          { value: publicStats.cohorts, label: "Ediciones abiertas", icon: CalendarDays },
          { value: publicStats.certificates, label: "Certificados emitidos", icon: Award },
        ].filter((item) => item.value > 0);
        if (visibleStats.length === 0) return null;
        return (
          <section
            className="landing-stats border-b border-border py-12 lg:py-14"
            aria-label="Indicadores de la academia"
          >
            <div className="public-content landing-stats-shell relative overflow-hidden rounded-3xl border border-border px-6 py-10 shadow-sm sm:px-10 sm:py-12">
              <div className="relative z-10 mb-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Actividad académica dentro del campus
                </h2>
              </div>

              <div className={`relative z-10 grid gap-4 ${visibleStats.length === 1 ? "grid-cols-1 max-w-sm" : visibleStats.length === 2 ? "grid-cols-2 max-w-2xl" : visibleStats.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
                {visibleStats.map(({ value, label, icon: Icon }) => (
                  <div
                    key={label}
                    className="landing-stat-card flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-4 py-6 text-center"
                  >
                    <span aria-hidden="true" className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icon className="size-6" strokeWidth={2.2} />
                    </span>
                    <p className="text-3xl font-semibold text-foreground sm:text-4xl tabular-nums">
                      <CountUp value={value} />
                    </p>
                    <p className="mt-2 text-sm font-medium text-muted-foreground">
                      {label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 6: ORIENTACIÓN EN 2 PASOS
         ══════════════════════════════════════════════════════════════════════════ */}
      {activeCohorts.length > 0 && (
        <section
          id="asesor-virtual"
          className="landing-section border-t border-border bg-muted/35 py-20"
        >
          <div className="public-content">
            <div className="landing-advisor grid gap-10 rounded-3xl border border-border bg-card p-6 text-foreground shadow-xs sm:p-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Encuentra tu edición según tu nivel e interés
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Selecciona tu nivel de partida y el área que buscas para ver qué grupo próximo se ajusta mejor.
                </p>

                <div className="mt-7 space-y-6">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      1. Nivel actual
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {[
                        { id: "BEGINNER", label: "Desde cero" },
                        { id: "INTERMEDIATE", label: "Intermedio (Con bases)" },
                        { id: "ADVANCED", label: "Avanzado (Especialización)" },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          aria-pressed={quizLevel === lvl.id}
                          type="button"
                          onClick={() =>
                            setQuizLevel(lvl.id as "BEGINNER" | "INTERMEDIATE" | "ADVANCED")
                          }
                          className={`cursor-pointer rounded-xl border px-3.5 py-3 text-xs font-bold transition-colors ${
                            quizLevel === lvl.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-muted"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      2. Área de formación
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[
                        { id: "DEV", label: "Apps y Web", icon: Code2, tone: "blue" as const },
                        { id: "DESIGN", label: "Diseño UX/UI", icon: Palette, tone: "violet" as const },
                        { id: "DATA", label: "Datos y Python", icon: BarChart3, tone: "green" as const },
                        { id: "TECH", label: "Cloud y Gestión", icon: Cpu, tone: "orange" as const },
                      ].map(({ id, label, icon: InterestIcon, tone }) => (
                        <button
                          key={id}
                          aria-pressed={quizInterest === id}
                          type="button"
                          onClick={() => setQuizInterest(id as "DEV" | "DESIGN" | "DATA" | "TECH")}
                          className={`cursor-pointer flex flex-col items-center gap-2 rounded-xl border p-3.5 text-center text-xs font-bold transition-colors ${
                            quizInterest === id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-muted"
                          }`}
                        >
                          {quizInterest === id ? <InterestIcon className="size-4" aria-hidden="true" /> : <AcademicAccent tone={tone} decorative className="p-1.5"><InterestIcon className="size-4" /></AcademicAccent>}
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {recommendedCohort && (
                <div key={recommendedCohort.id} className="landing-recommendation rounded-2xl border border-border bg-background p-6 text-foreground">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary public-desktop:text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Edición sugerida
                  </span>
                  <h3 className="mt-3 text-xl font-semibold text-foreground">
                    {recommendedCohort.course?.name || recommendedCohort.name}
                  </h3>
                  <p className="mt-1 text-xs font-bold text-primary">
                    {recommendedCohort.name} · {levelLabel(recommendedCohort.course?.level)}
                  </p>
                  {recommendedCohort.course?.description && (
                    <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground public-desktop:text-base">
                      {recommendedCohort.course.description}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-border py-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CalendarDays className="h-3.5 w-3.5 text-primary" /> Inicio:{" "}
                      {formatDate(recommendedCohort.startDate)}
                    </span>
                    <span className="font-mono text-base font-black text-foreground">
                      S/ {getCohortPricing(recommendedCohort).finalPrice.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                    <Button
                      asChild
                      className="flex-1 rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Link href={`/cohorts/${recommendedCohort.id}`}>
                        Ver programa <ArrowRight className="ml-1.5 h-4 w-4" />
                      </Link>
                    </Button>
                    <CourseOutlineButton
                        url={recommendedCohort.course?.publicOutlineUrl}
                        onFallback={() => setBrochureCohort(recommendedCohort)}
                        className="cursor-pointer flex-1 gap-1.5 rounded-xl font-bold"
                      />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 7: METODOLOGÍA APLICADA (#resultados)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section
        id="resultados"
        className="landing-section landing-results scroll-mt-20 bg-muted/45 py-20 lg:py-24 dark:bg-card/45"
      >
        <div className="public-content">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Qué logras en cada curso
              </h2>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Cada semana consolidas lo aprendido con entregas prácticas revisadas y calificadas por tu docente.
              </p>
            </div>
            <Button asChild size="lg" className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
              <Link href="/cursos">
                Ver catálogo completo <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {(hasSummerCourses ? [
              {
                icon: Laptop,
                tag: "Python Game Lab",
                tone: "blue" as const,
                title: "Un videojuego en Python",
                text: "Programa un juego 2D de recolección, prueba los controles y mejora la experiencia para la demostración final.",
                bullets: ["Controles y puntos", "Vidas y reinicio"],
              },
              {
                icon: Cpu,
                tag: "RoboTech Lab",
                tone: "green" as const,
                title: "Una casa inteligente",
                text: "Diseña y prueba una casa inteligente en un simulador de Arduino.",
                bullets: ["Sensores y actuadores", "Dos entradas y dos salidas"],
              },
              {
                icon: Code2,
                tag: "AI Explorers",
                tone: "gold" as const,
                title: "Un clasificador de objetos",
                text: "Explora cómo aprende un modelo de IA y construye un clasificador que puedas explicar y demostrar.",
                bullets: ["Pruebas con instrucciones", "Asistente temático"],
              },
            ] : [
              {
                icon: Laptop,
                tag: "Desarrollo Web y Software",
                tone: "blue" as const,
                title: "Proyectos web funcionales",
                text: "Construyes interfaces modernas, APIs y bases de datos aplicando buenas prácticas desde cero.",
                bullets: ["Código ordenado por módulos", "Publicación funcional en la nube"],
              },
              {
                icon: Cpu,
                tag: "Datos, Robótica y Cloud",
                tone: "green" as const,
                title: "Prácticas y automatización",
                text: "Trabajas con casos aplicados, lógica de programación y herramientas tecnológicas paso a paso.",
                bullets: ["Ejercicios guiados en directo", "Corrección directa en clase"],
              },
              {
                icon: Award,
                tag: "Portafolio y Certificación QR",
                tone: "gold" as const,
                title: "Acreditación oficial verificable",
                text: "Respaldas tus entregas aprobadas y notas con un certificado digital verificable mediante QR.",
                bullets: ["Código único de validación pública", "Boleta de notas descargable en PDF"],
              },
            ]).map(({ icon: Icon, tag, tone, title, text, bullets }) => (
              <article
                key={tag}
                className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-7 transition-colors duration-150 hover:border-primary/40"
              >
                <div>
                  <AcademicAccent tone={tone} className="px-3 py-1.5 font-medium">
                    <Icon aria-hidden="true" className="size-4" />
                    {tag}
                  </AcademicAccent>
                  <h3 className="mt-5 text-xl font-semibold text-foreground">
                    {title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-muted-foreground public-desktop:text-base">
                    {text}
                  </p>
                </div>

                <ul className="mt-6 space-y-2 border-t border-border/50 pt-4 text-xs font-semibold text-foreground/80 dark:text-muted-foreground">
                  {bullets.map((b) => (
                    <li key={b} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 8: RUTA PASO A PASO (#como-funciona)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section
        id="como-funciona"
        className="landing-section landing-method scroll-mt-20 bg-card py-20 lg:py-24"
      >
        <div className="public-content">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Desde tu matrícula hasta la certificación
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Cuatro pasos claros para seguir tu cronograma semanal y completar el programa.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-4">
            {[
              {
                icon: BookOpen,
                number: "PASO 01",
                tone: "blue" as const,
                title: "Elige tu edición",
                text: "Revisa el temario, fechas e inversión, y completa tu matrícula en línea o por WhatsApp.",
              },
              {
                icon: Headphones,
                number: "PASO 02",
                tone: "violet" as const,
                title: "Conéctate en vivo",
                text: "Participa en las clases síncronas semanales, resuelve dudas en directo y accede a las grabaciones.",
              },
              {
                icon: Layers,
                number: "PASO 03",
                tone: "green" as const,
                title: "Desarrolla proyectos",
                text: "Completa los materiales y entregables prácticos con retroalimentación directa de tu docente.",
              },
              {
                icon: Award,
                number: "PASO 04",
                tone: "gold" as const,
                title: "Obtén tu certificado QR",
                text: "Descarga tu récord académico y tu certificado oficial con código QR de verificación pública.",
              },
            ].map(({ icon: Icon, ...step }) => (
              <div
                key={step.number}
                className="relative flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/40 p-7 transition-colors duration-150 hover:border-primary/40 hover:bg-card dark:bg-card/70"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <AcademicAccent tone={step.tone} decorative className="size-11 justify-center rounded-xl p-0">
                      <Icon className="size-5" />
                    </AcademicAccent>
                    <AcademicAccent tone={step.tone} className="text-[10px] tracking-wider public-desktop:text-xs">
                      {step.number}
                    </AcademicAccent>
                  </div>
                  <h3 className="mt-6 text-lg font-semibold text-foreground">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-muted-foreground public-desktop:text-base">
                    {step.text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 9: TESTIMONIOS VERIFICADOS
         ══════════════════════════════════════════════════════════════════════════ */}
      {testimonials.length > 0 && (
        <section
          className="landing-section landing-testimonials scroll-mt-20 border-t border-border bg-muted/45 py-20 lg:py-24 dark:bg-card/40"
          aria-labelledby="testimonials-title"
        >
          <div className="public-content">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <h2
                  id="testimonials-title"
                  className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
                >
                  Lo que valoran nuestros estudiantes
                </h2>
                <p className="mt-3 text-base leading-7 text-muted-foreground">
                  Opiniones registradas al completar sus cursos dentro del campus virtual.
                </p>
              </div>
              <Link
                href="/cursos"
                className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline"
              >
                Conocer programas <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {testimonials.map((testimonial, index) => (
                <blockquote
                  key={`${testimonial.author}-${testimonial.programName || "programa"}-${index}`}
                  className="flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-7"
                >
                  <div>
                    <div
                      className="flex items-center gap-1 text-amber-400"
                      aria-label={`${testimonial.score} de 5 estrellas`}
                    >
                      {Array.from({ length: Math.min(testimonial.score, 5) }).map((_, starIndex) => (
                        <Star key={starIndex} className="h-4 w-4 fill-current" aria-hidden="true" />
                      ))}
                    </div>
                    <p className="mt-5 text-sm leading-7 text-muted-foreground">
                      “{testimonial.comment}”
                    </p>
                  </div>
                  <footer className="mt-6 flex items-center gap-3 border-t border-border/60 pt-4 text-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">
                      {testimonial.author.charAt(0)}
                    </div>
                    <div>
                      <cite className="block font-bold not-italic text-foreground">
                        {testimonial.author}
                      </cite>
                      {testimonial.programName && (
                        <span className="text-muted-foreground">
                          {testimonial.programName}
                        </span>
                      )}
                    </div>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 10: BENEFICIOS PARA ESTUDIANTES Y FAMILIAS (#beneficios)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section
        id="beneficios"
        className="landing-section landing-benefits scroll-mt-20 py-20 text-foreground lg:py-24"
      >
        <div className="public-content grid gap-14 lg:grid-cols-[0.88fr_1.12fr] lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Seguimiento de tu progreso académico
            </h2>
            <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground">
              Visualiza en todo momento el cronograma de clases, el porcentaje de avance, la asistencia y el estado de tus pagos.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                asChild
                className="min-h-11"
              >
                <Link href="#contacto">
                  Solicitar orientación <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                icon: Laptop,
                title: "Todo tu curso en un solo lugar",
                tone: "blue" as const,
                text: "Sílabo semanal, enlaces a Meet, materiales PDF, tareas y foros centralizados en el aula virtual.",
              },
              {
                icon: Headphones,
                title: "Docentes presentes en cada sesión",
                tone: "violet" as const,
                text: "Acompañamiento directo durante la clase y retroalimentación en cada entrega calificada.",
              },
              {
                icon: FileText,
                title: "Constancias y récords en PDF",
                tone: "gold" as const,
                text: "Descarga en cualquier momento tu récord de asistencia, calificaciones y boletas de pago.",
              },
              {
                icon: LockKeyhole,
                title: "Cronograma de cuotas claro",
                tone: "green" as const,
                text: "Visualización exacta de mensualidades programadas y validación rápida de tus abonos.",
              },
            ].map(({ icon: Icon, tone, title, text }) => (
              <div
                key={title}
                className="landing-benefit-card rounded-2xl border border-border bg-card p-6"
              >
                <AcademicAccent tone={tone} decorative className="size-11 justify-center rounded-xl p-0">
                  <Icon className="size-5" />
                </AcademicAccent>
                <h3 className="mt-5 text-lg font-bold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground public-desktop:text-base">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 11: EQUIPO DOCENTE
         ══════════════════════════════════════════════════════════════════════════ */}
      {teachers.length > 0 && (
        <section className="landing-section landing-teachers bg-card py-20 lg:py-24">
          <div className="public-content">
            <div className="mb-12 max-w-2xl">
              <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Profesionales asignados a cada edición
              </h2>
              <p className="mt-3 text-base leading-7 text-muted-foreground">
                Docentes que conducen las clases síncronas en vivo y acompañan tus proyectos semanales.
              </p>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {teachers.slice(0, 8).map((teacher) => (
                <article
                  key={teacher.id}
                  className="group rounded-2xl border border-border/60 bg-muted/40 p-6 transition-colors duration-150 ease-[var(--ease-out)] hover:border-primary/40 hover:bg-card hover:shadow-[var(--shadow-raised)] dark:bg-card/60"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-primary/20 bg-primary/10 text-lg font-semibold text-primary">
                      {teacher.profilePicture ? (
                        <Image
                          unoptimized
                          width={56}
                          height={56}
                          src={getMediaUrl(teacher.profilePicture) || ""}
                          alt={`${teacher.firstName} ${teacher.lastName}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>
                          {teacher.firstName?.[0]}
                          {teacher.lastName?.[0]}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-foreground">
                        {teacher.firstName} {teacher.lastName}
                      </h3>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--success-foreground)]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Docente asignado
                      </p>
                    </div>
                  </div>
                  {teacher.bio && (
                    <p className="mt-4 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                      {teacher.bio}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-border pt-3">
                    {teacher.subjects.slice(0, 2).map((subject) => (
                      <span
                        key={subject}
                        className="rounded-md bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary public-desktop:text-xs"
                      >
                        {subject}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 12: PREGUNTAS FRECUENTES (#faq)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section
        id="faq"
        className="landing-section landing-faq scroll-mt-20 border-t border-border bg-muted/45 py-20 dark:bg-card/40 lg:py-24"
      >
        <div className="public-content grid gap-12 lg:grid-cols-[0.78fr_1.22fr]">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Preguntas frecuentes
            </h2>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">
              Todo lo que necesitas saber sobre las clases síncronas, pagos en cuotas y certificación antes de inscribirte.
            </p>

            <div className="mt-7 rounded-2xl border border-border/80 bg-card p-5">
              <p className="text-sm font-bold text-foreground">
                ¿Tienes una consulta específica?
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Nuestro equipo de admisión responde por WhatsApp para ayudarte a elegir horario o confirmar tu matrícula.
              </p>
              {advisorHref && (
                <a
                  href={advisorHref}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[var(--success-foreground)]/25 bg-[var(--success)] px-4 py-2.5 text-xs font-bold text-[var(--success-foreground)] hover:opacity-90"
                >
                  <WhatsAppLogo className="h-4 w-4" /> Conversar por WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {faq.map((item, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={item.q}
                  className={`rounded-2xl border transition-colors duration-150 ease-[var(--ease-out)] ${
                    isOpen
                      ? "border-primary/50 bg-card shadow-[var(--shadow-raised)]"
                      : "border-border/60 bg-card hover:border-border dark:bg-card/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    className="cursor-pointer flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                    aria-expanded={isOpen}
                    aria-controls={`faq-answer-${index}`}
                  >
                    <span className="text-sm font-bold text-foreground sm:text-base">
                      {item.q}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-5 w-5 shrink-0 text-primary transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  <div
                    id={`faq-answer-${index}`}
                    className={`grid transition-[grid-template-rows] duration-200 ease-[var(--ease-out)] ${
                      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="px-6 pb-5 text-sm leading-relaxed text-muted-foreground public-desktop:text-base">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════════════
          MÓDULO 13: CONTACTO Y ORIENTACIÓN PERSONALIZADA (#contacto)
         ══════════════════════════════════════════════════════════════════════════ */}
      <section
        id="contacto"
        className="landing-section landing-contact relative overflow-hidden bg-secondary py-20 text-foreground lg:py-24"
      >
        <div className="public-content grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-primary">
              Admisión y Orientación
            </span>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Solicita información de horarios y vacantes
            </h2>
            <p className="text-base leading-7 text-muted-foreground">
              Déjanos tus datos para enviarte el temario detallado, fechas de inicio y facilidades de pago mensual.
            </p>

            <div className="space-y-3 pt-2 text-sm text-muted-foreground dark:text-slate-200">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <span>Atención directa con asesores académicos</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <span>Reserva de vacante en línea en pocos minutos</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <span>Opción de pago único o cuotas mensuales</span>
              </div>
            </div>
          </div>

          <div className="landing-contact-form rounded-3xl bg-card p-6 text-foreground sm:p-8">
            {prospectSent ? (
              <div
                role="status"
                aria-live="polite"
                className="flex min-h-72 flex-col items-center justify-center text-center"
              >
                <CheckCircle2 className="h-14 w-14 text-[var(--success-foreground)]" />
                <h3 className="mt-4 text-2xl font-semibold">Recibimos tu solicitud</h3>
                <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                  Nuestro equipo de admisión se pondrá en contacto contigo a la brevedad con toda la información del programa.
                </p>
                <button
                  type="button"
                  onClick={() => setProspectSent(false)}
                  className="cursor-pointer mt-6 rounded-xl bg-primary/10 px-4 py-2 text-sm font-bold text-primary hover:bg-primary/15"
                >
                  Enviar otra consulta
                </button>
              </div>
            ) : (
              <form onSubmit={submitProspect} className="space-y-4">
                <div>
                  <h3 className="text-xl font-semibold text-foreground">Solicita orientación gratuita</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Completa tus datos y te enviaremos el brochure y cronograma de inicio.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label htmlFor="prospect-name" className="text-xs font-bold text-muted-foreground">
                    Nombre completo
                    <Input
                      id="prospect-name"
                      required
                      value={prospectForm.name}
                      onChange={(e) => setProspectForm((v) => ({ ...v, name: e.target.value }))}
                      className="mt-1.5 h-11 rounded-xl"
                      placeholder="Tu nombre y apellido"
                    />
                  </label>
                  <label htmlFor="prospect-contact" className="text-xs font-bold text-muted-foreground">
                    Correo o WhatsApp
                    <Input
                      id="prospect-contact"
                      required
                      value={prospectForm.contact}
                      onChange={(e) => setProspectForm((v) => ({ ...v, contact: e.target.value }))}
                      className="mt-1.5 h-11 rounded-xl"
                      placeholder="999 888 777 o correo@ejemplo.com"
                    />
                  </label>
                </div>
                <label htmlFor="prospect-cohort" className="block text-xs font-bold text-muted-foreground">
                  Programa de interés
                  <select
                    id="prospect-cohort"
                    value={prospectForm.cohortId}
                    onChange={(e) => setProspectForm((v) => ({ ...v, cohortId: e.target.value }))}
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Deseo orientación general</option>
                    {activeCohorts.map((cohort) => (
                      <option key={cohort.id} value={cohort.id}>
                        {cohort.course?.name || cohort.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor="prospect-message" className="block text-xs font-bold text-muted-foreground">
                  ¿Qué información necesitas?
                  <textarea
                    id="prospect-message"
                    value={prospectForm.message}
                    onChange={(e) => setProspectForm((v) => ({ ...v, message: e.target.value }))}
                    rows={3}
                    className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-normal"
                    placeholder="Horarios, cuotas mensuales, contenido del temario..."
                  />
                </label>
                <label className="cursor-pointer flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                  <input
                    required
                    type="checkbox"
                    checked={prospectForm.privacyConsent}
                    onChange={(e) =>
                      setProspectForm((v) => ({ ...v, privacyConsent: e.target.checked }))
                    }
                    className="cursor-pointer mt-0.5 h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-ring"
                  />
                  <span>
                    Acepto el tratamiento de mis datos según la{" "}
                    <Link href="/privacy" className="font-bold text-primary underline">
                      política de privacidad
                    </Link>
                    .
                  </span>
                </label>
                {prospectError && (
                  <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                    {prospectError}
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={prospectSending}
                  className="cursor-pointer h-12 w-full rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  {prospectSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Quiero recibir información
                </Button>
              </form>
            )}
          </div>
        </div>
      </section>

      <BrochureModal
        open={Boolean(brochureCohort)}
        onClose={() => setBrochureCohort(null)}
        cohort={brochureCohort}
        settings={settings}
      />
    </div>
  );
}
