"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { formatModuleLabel } from "@/lib/syllabus-labels";
import type { Cohort, PlatformSettings, SyllabusModule, User } from "@/types/domain";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { fetchApi } from "@/lib/api";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { formatMoney, getCohortPricing } from "@/lib/money";
import { courseAudienceLabel } from "@/lib/course-audience";
import { cohortModalityLabel } from "@/lib/cohort-modality";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BrochureModal } from "@/components/brochure-modal";
import { CourseOutlineButton } from "@/components/course-outline-button";
import { CourseInquiryForm } from "@/components/course-inquiry-form";
import { ProgramEditionSummary } from "@/components/program-edition-summary";
import { ProgramProjectPreview } from "@/components/program-project-preview";
import { getProgramProject } from "@/lib/program-projects";
import { RecoveryScreen } from "@/components/system/recovery-screen";
import { courseInquiryAnchor } from "@/lib/course-campaign";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Heart,
  Laptop,
  QrCode,
  Share2,
  Shield,
  UserCheck,
  Users,
  Video,
  Wifi,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import Link from "next/link";
import Image from "next/image";
import { PaymentLogo } from "@/components/payment-logo";
import { trackConversion } from "@/lib/analytics";
import { getCohortImageUrl, getMediaUrl } from "@/lib/media";
import { toast } from "sonner";

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "Desde cero",
  INTERMEDIATE: "Nivel intermedio",
  ADVANCED: "Nivel avanzado",
};

export default function CohortLandingPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();

  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [allCohorts, setAllCohorts] = useState<Cohort[]>([]);
  const [syllabus, setSyllabus] = useState<{ editionId: string; modules: SyllabusModule[] }>();
  const modules = syllabus && syllabus.editionId === params.id ? syllabus.modules : [];
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loadedEdition, setLoadedEdition] = useState<string>();
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [brochureOpen, setBrochureOpen] = useState(false);
  const [isSaved, setIsSaved] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof params.id === "string" &&
      window.localStorage.getItem(`academy:saved-cohort:${params.id}`) === "true",
  );
  const [isSharing, setIsSharing] = useState(false);

  useEffect(() => {
    const id = params.id;
    if (typeof id !== "string") return;
    let active = true;
    trackConversion("PROGRAM_VIEW", { cohortId: id, metadata: { source: "program_page" } });
    fetchCatalogApi<Cohort[]>("/academic/public/cohorts", "cohorts")
      .then(async (data) => {
        if (!active) return;
        let found = (data || []).find((c: Cohort) => c.id === id) || null;
        if (!found) {
          found = await fetchApi(`/academic/public/cohorts/${encodeURIComponent(id)}`).catch(() => null) as Cohort | null;
        }
        if (!active) return;
        setCohort(found);
        setAllCohorts(data || []);
      })
      .catch(async (error) => {
        if (!active) return;
        const direct = await fetchApi(`/academic/public/cohorts/${encodeURIComponent(id)}`).catch(() => null) as Cohort | null;
        if (active) setCohort(direct);
        console.error(error);
      })
      .finally(() => {
        if (active) setLoadedEdition(id);
      });

    fetchCatalogApi<PlatformSettings>("/settings/public", "settings")
      .then((data) => setSettings(data || null))
      .catch(() => undefined);

    fetchApi(`/academic/cohorts/public/${id}/modules`)
      .then((data) => {
        if (active) setSyllabus({ editionId: id, modules: data || [] });
      })
      .catch((error) => {
        if (active) setSyllabus({ editionId: id, modules: [] });
        console.error(error);
      });

    return () => { active = false; };
  }, [params.id]);

  useEffect(() => {
    if (!user || typeof params.id !== "string") return;
    fetchApi("/academic/favorites")
      .then((favorites) => {
        const savedIds = new Set((favorites || []).map((favorite: { cohortId: string }) => favorite.cohortId));
        setIsSaved(savedIds.has(params.id as string));
      })
      .catch(() => undefined);
  }, [params.id, user]);

  if (typeof params.id === "string" && loadedEdition !== params.id) {
    return (
      <div className="public-content space-y-8 py-12">
        <div className="shimmer-loading h-80 rounded-3xl border border-border/60" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="shimmer-loading h-96 rounded-3xl border border-border/60 lg:col-span-2" />
          <div className="shimmer-loading h-96 rounded-3xl border border-border/60" />
        </div>
      </div>
    );
  }
  if (!cohort) {
    return <RecoveryScreen kind="not-found" compact reference={typeof params.id === "string" ? params.id : undefined} />;
  }

  const handleBuy = () => {
    if (!user) {
      trackConversion("REGISTRATION_STARTED", { cohortId: cohort.id });
      router.push(`/register?cohortId=${cohort.id}`);
    } else {
      trackConversion("CHECKOUT_STARTED", { cohortId: cohort.id });
      router.push(`/dashboard/checkout?cohortId=${cohort.id}`);
    }
  };

  const toggleModule = (id: string) => {
    setExpandedModules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSave = async () => {
    if (typeof params.id !== "string") return;
    const nextValue = !isSaved;
    try {
      if (user) {
        await fetchApi(`/academic/cohorts/${params.id}/favorite`, { method: nextValue ? "POST" : "DELETE" });
        setIsSaved(nextValue);
        toast.success(nextValue ? "Edición guardada en tu cuenta" : "Edición quitada de tus favoritos");
      } else {
        setIsSaved(nextValue);
        window.localStorage.setItem(`academy:saved-cohort:${params.id}`, String(nextValue));
        toast.success(nextValue ? "Inicia sesión para sincronizar tus favoritos" : "Edición quitada de guardados");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar favoritos");
    }
  };

  const handleShare = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const shareData = {
        title: cohort?.course?.name || ACADEMY_NAME,
        text: cohort?.name || "Conoce este programa",
        url: window.location.href,
      };
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        toast.success("Enlace copiado al portapapeles");
      } else {
        toast.error("Tu navegador no permite compartir este enlace");
      }
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") toast.error("No se pudo compartir el programa");
    } finally {
      setIsSharing(false);
    }
  };

  const whatYouWillLearnList = cohort.course?.whatYouWillLearn
    ? cohort.course.whatYouWillLearn.split("\n").filter((item: string) => item.trim() !== "")
    : [];
  const getEmbedUrl = (url?: string | null) => {
    if (!url) return null;
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([^&?]+)/);
    return match ? `https://www.youtube.com/embed/${match[1]}` : null;
  };
  const videoEmbedUrl = getEmbedUrl(cohort.course?.promotionalVideoUrl);

  const mainTeacher = cohort.teachers?.[0];
  const suggestedCohorts = allCohorts.filter((c) => c.id !== params.id).slice(0, 4);
  const pricing = getCohortPricing(cohort);
  const audience = courseAudienceLabel(cohort.course?.targetAudience);
  const project = getProgramProject(cohort.course?.code);
  const capacity = cohort.maxCapacity || cohort.maxStudents;
  const enrolled = cohort.enrolledCount ?? cohort.enrollmentCount ?? cohort._count?.enrollments ?? 0;
  const remainingSeats = capacity ? Math.max(capacity - enrolled, 0) : null;
  const isSoldOut = remainingSeats !== null && remainingSeats <= 0;
  const whatsappNumber = admissionsWhatsAppNumber(settings?.whatsappNumber);
  const whatsappHref = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola, quisiera información sobre la edición ${cohort.name}.`)}`
    : undefined;

  const courseStructuredData = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: cohort.course?.name || cohort.name,
    description: cohort.course?.description || cohort.name,
    provider: {
      "@type": "EducationalOrganization",
      name: settings?.academyName || ACADEMY_NAME,
    },
    offers: {
      "@type": "Offer",
      price: pricing.finalPrice.toFixed(2),
      priceCurrency: "PEN",
      availability: "https://schema.org/InStock",
    },
  };

  return (
    <div className="course-page flex min-h-screen flex-col bg-[var(--public-warm-surface)] pb-28 text-foreground selection:bg-primary/20 selection:text-foreground lg:pb-24">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(courseStructuredData) }}
      />

      {/* ── HEADER / HERO ── */}
      <section className="border-b border-border py-8 lg:py-12">
        <div className="public-content grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="flex flex-col gap-4">
            <p className="text-sm font-medium text-primary">{cohort.name}</p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
              {cohort.course?.name || cohort.courseName || cohort.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              {audience && <span className="font-semibold text-foreground">{audience}</span>}
              {cohort.course?.level && <span>{LEVEL_LABELS[cohort.course.level] || cohort.course.level}</span>}
              {isSoldOut ? (
                <span className="inline-flex items-center rounded-full border border-[var(--warning-foreground)]/25 bg-[var(--warning)] px-2.5 py-0.5 text-xs font-semibold text-[var(--warning-foreground)]">Cupos agotados</span>
              ) : remainingSeats !== null && remainingSeats <= 10 ? (
                <span className="font-semibold text-[var(--warning-foreground)]">{remainingSeats} {remainingSeats === 1 ? "vacante" : "vacantes"}</span>
              ) : null}
            </div>
            {project && <p className="text-sm leading-6 text-muted-foreground sm:text-base">{project.summary}</p>}
            <ProgramEditionSummary cohort={cohort} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="enrollment" disabled={isSoldOut} className="hidden h-11 lg:inline-flex" onClick={handleBuy}>
                {isSoldOut ? "Cupos agotados" : "Matricularme"}
              </Button>
              <Button asChild variant="outline" className="hidden h-11 lg:inline-flex">
                <a href={`#${courseInquiryAnchor}`}>Solicitar información</a>
              </Button>
            </div>

            {/* Teacher Snippet */}
            <div className="mt-2 flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 border-border bg-primary/10 text-lg font-semibold text-primary shadow-sm">
                {mainTeacher && getMediaUrl(mainTeacher.profilePicture || mainTeacher.profileImage) ? (
                  <Image
                    unoptimized
                    width={56}
                    height={56}
                    src={getMediaUrl(mainTeacher.profilePicture || mainTeacher.profileImage)!}
                    alt={`${mainTeacher.firstName} ${mainTeacher.lastName}`}
                    className="h-full w-full object-cover"
                  />
                ) : mainTeacher ? (
                  `${mainTeacher.firstName[0]}${mainTeacher.lastName[0]}`
                ) : (
                  <GraduationCap className="h-7 w-7" aria-hidden="true" />
                )}
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Docente de la edición</p>
                <p className="text-base font-semibold text-foreground">
                  {mainTeacher ? `${mainTeacher.firstName} ${mainTeacher.lastName}` : "Equipo Académico"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="ghost"
                aria-pressed={isSaved}
                onClick={() => void handleSave()}
                className={`cursor-pointer h-11 gap-2 px-3 ${
                  isSaved ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-muted-foreground"
                }`}
              >
                <Heart className={`h-4 w-4 text-rose-500 ${isSaved ? "fill-current" : ""}`} /> {isSaved ? "Guardado" : "Guardar"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => void handleShare()}
                disabled={isSharing}
                className="cursor-pointer h-11 gap-2 px-3 text-muted-foreground"
              >
                <Share2 className="h-4 w-4" /> {isSharing ? "Compartiendo..." : "Compartir"}
              </Button>
              <CourseOutlineButton
                  url={cohort.course?.publicOutlineUrl}
                  onFallback={() => setBrochureOpen(true)}
                  className="cursor-pointer h-11 gap-2 px-3"
                />
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-primary/20 bg-muted shadow-2xl shadow-slate-950/15">
            {videoEmbedUrl ? (
              <iframe
                src={videoEmbedUrl}
                className="absolute inset-0 h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : getCohortImageUrl(cohort) ? (
              <Image
                unoptimized
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
                src={getCohortImageUrl(cohort)!}
                alt={`Imagen de ${cohort.name}`}
                className="absolute inset-0 object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-brand-ink">
                <BookOpen className="h-20 w-20 text-white/60" aria-hidden="true" />
              </div>
            )}
          </div>
        </div>
      </section>

      <CourseInquiryForm
        key={cohort.id}
        cohortId={cohort.id}
        courseName={cohort.course?.name || cohort.name}
        cohortName={cohort.name}
        price={pricing.finalPrice}
        installments={Math.max(1, cohort.installments ?? 1)}
        schedule={cohort.schedule}
        whatsappHref={whatsappHref}
      />

      {/* ── BANDA DE ATRIBUTOS ── */}
      <section className="border-b border-border bg-muted/20">
        <div className="public-content flex flex-wrap justify-center gap-4 py-6 md:justify-start md:gap-12">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Duración Total</p>
              <p className="font-semibold text-foreground">
                {cohort.course?.durationHours ? `${cohort.course.durationHours} horas` : "Por definir"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--warning)] text-[var(--warning-foreground)]">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Tamaño de Clase</p>
              <p className="font-semibold text-foreground">Máx {cohort.maxStudents} est.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--warning)] text-[var(--warning-foreground)]">
              <Calendar className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Formato</p>
              <p className="font-semibold text-foreground">
                {cohortModalityLabel(cohort.modality)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <QrCode className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Certificación</p>
              <p className="font-semibold text-foreground">Verificable con QR</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── CONTENIDO PRINCIPAL ── */}
      <div className="public-content mt-12 grid grid-cols-1 gap-16 lg:grid-cols-3">
        {/* ── COLUMNA IZQUIERDA ── */}
        <div className="space-y-14 lg:col-span-2">
          <ProgramProjectPreview code={cohort.course?.code} />

          {/* Descripción Ampliada */}
          <section>
            <h2 className="mb-5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Sobre esta edición</h2>
            <div className="space-y-4 leading-7 text-muted-foreground">
              <p>{cohort.course?.description}</p>
              <p>
                Esta edición, <strong className="font-semibold text-foreground">{cohort.name}</strong>, está diseñada para proporcionar una experiencia de aprendizaje completa y guiada. Nos enfocamos en brindar todas las herramientas necesarias para que cada estudiante pueda aplicar lo aprendido inmediatamente.
              </p>
            </div>
          </section>

          {/* Lo que aprenderás */}
          {whatYouWillLearnList.length > 0 && (
            <section>
              <h2 className="mb-5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Objetivos de Aprendizaje</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {whatYouWillLearnList.map((item: string, idx: number) => (
                  <div key={idx} className="flex items-start gap-3.5 rounded-2xl border border-border/60 bg-card p-4">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <span className="text-sm leading-6 text-foreground public-desktop:text-base">{item.replace(/^- /, "")}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Temario Acordeón */}
          <section>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Plan de Estudios</h2>
              <CourseOutlineButton
                  url={cohort.course?.publicOutlineUrl}
                  onFallback={() => setBrochureOpen(true)}
                  variant="link"
                  className="cursor-pointer inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                />
            </div>

            <div className="space-y-4">
              {modules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-muted/40 p-10 text-center">
                  <BookOpen className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
                  <p className="font-medium text-muted-foreground">El plan de estudios detallado estará disponible pronto.</p>
                </div>
              ) : (
                modules.map((mod: SyllabusModule, idx: number) => {
                  const label = formatModuleLabel(mod, idx, modules);
                  return (
                  <div
                    key={mod.id}
                    className={`rounded-2xl border transition-[border-color,box-shadow] duration-200 ease-[var(--ease-out)] ${
                      expandedModules[mod.id]
                        ? "border-primary/30 bg-card shadow-md"
                        : label.isIntro
                          ? "border-[var(--signal)]/35 bg-card hover:border-[var(--signal)]/60"
                          : "border-border/60 bg-card hover:border-primary/40"
                    }`}
                  >
                    <button
                      onClick={() => toggleModule(mod.id)}
                      className="cursor-pointer flex w-full items-center justify-between rounded-2xl p-5 text-left focus:outline-none"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div
                          className={`flex h-10 min-w-10 px-2 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition-colors ${
                            expandedModules[mod.id]
                              ? "bg-primary text-primary-foreground"
                              : label.isIntro
                                ? "bg-[var(--signal)]/15 text-[var(--signal-text)]"
                                : "bg-primary/10 text-primary"
                          }`}
                        >
                          {label.badge}
                        </div>
                        <div className="min-w-0">
                          <span className={`block text-xs font-semibold ${label.isIntro ? "text-[var(--signal-text)]" : "text-muted-foreground"}`}>{label.eyebrow}</span>
                          <h3 className="text-base font-semibold text-foreground sm:text-lg">{mod.title}</h3>
                        </div>
                      </div>
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        {expandedModules[mod.id] ? "−" : "+"}
                      </div>
                    </button>

                    {expandedModules[mod.id] && (
                      <div className="ml-14 px-5 pb-5 pt-1 text-muted-foreground">
                        {mod.description ? (
                          <p className="whitespace-pre-line text-sm leading-6 public-desktop:text-base">{mod.description}</p>
                        ) : (
                          <p className="text-sm italic text-muted-foreground">Sin descripción detallada para este módulo.</p>
                        )}
                      </div>
                    )}
                  </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Requisitos y Herramientas */}
          <section>
            <h2 className="mb-5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Requisitos para participar</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-border/60 bg-card p-5">
                <Laptop className="h-6 w-6 text-primary" />
                <h3 className="mt-3 font-semibold text-foreground">Equipo de cómputo</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Computadora o laptop (Windows, Mac o Linux) para desarrollar las prácticas durante las sesiones.
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-card p-5">
                <Wifi className="h-6 w-6 text-primary" />
                <h3 className="mt-3 font-semibold text-foreground">Conexión estable</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Conexión a internet y auriculares/micrófono opcional para interactuar en vivo con el docente.
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-card p-5">
                <Award className="h-6 w-6 text-primary" />
                <h3 className="mt-3 font-semibold text-foreground">Nivel requerido</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {cohort.course?.level === "BEGINNER"
                    ? "No requiere experiencia previa; empezamos paso a paso desde las bases."
                    : "Se recomienda contar con nociones iniciales para aprovechar los retos prácticos."}
                </p>
              </div>
            </div>
          </section>

          {/* Docentes */}
          <section>
            <h2 className="mb-6 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {cohort.teachers && cohort.teachers.length > 1 ? "Conoce a tus docentes" : "Conoce al docente"}
            </h2>
            <div className="space-y-6">
              {cohort.teachers?.map((t: User) => {
                const teacherImageUrl = getMediaUrl(t.profilePicture || t.profileImage);
                const teacherPosition = t.position?.trim();
                const teacherDepartment = t.department?.trim();
                return (
                  <div key={t.id} className="rounded-2xl border border-border/60 bg-card p-6 sm:p-8">
                    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
                      <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-border bg-primary/10 text-2xl font-semibold text-primary shadow-sm">
                        {teacherImageUrl ? (
                          <Image
                            unoptimized
                            width={96}
                            height={96}
                            src={teacherImageUrl}
                            alt={`${t.firstName} ${t.lastName}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          `${t.firstName[0]}${t.lastName[0]}`
                        )}
                      </div>
                      <div className="text-center sm:text-left">
                        <h3 className="mb-2 text-xl font-semibold text-foreground">
                          {t.firstName} {t.lastName}
                        </h3>
                        <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-muted-foreground sm:justify-start">
                          <span className="flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1">
                            <UserCheck className="h-3.5 w-3.5 text-primary" /> Docente asignado
                          </span>
                          {teacherPosition && (
                            <span className="rounded-full border border-border bg-muted/40 px-3 py-1">{teacherPosition}</span>
                          )}
                          {teacherDepartment && (
                            <span className="rounded-full border border-border bg-muted/40 px-3 py-1">{teacherDepartment}</span>
                          )}
                        </div>
                        {t.bio && <p className="text-sm leading-6 text-muted-foreground public-desktop:text-base">{t.bio}</p>}
                      </div>
                    </div>
                  </div>
                );
              })}
              {(!cohort.teachers || cohort.teachers.length === 0) && (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center font-medium text-muted-foreground">
                  Profesor por asignar
                </div>
              )}
            </div>
          </section>
        </div>

        {/* ── COLUMNA DERECHA: TARJETA DE COMPRA ── */}
        <div className="relative">
          <div className="sticky top-24">
            <Card className="relative z-10 overflow-hidden rounded-2xl border border-border/75 bg-card shadow-lg">
              <div className="p-6 sm:p-7">
                {pricing.discountActive ? (
                  <div className="mb-6">
                    <div className="mb-2.5 inline-block rounded-full bg-[var(--enrollment)] px-3 py-1 text-xs font-semibold text-[var(--enrollment-foreground)]">
                      ¡Ahorras {pricing.discountPercentage}%!
                    </div>
                    <div className="flex flex-col">
                      <span className="text-base text-muted-foreground line-through">S/ {formatMoney(cohort.price)}</span>
                      <span className="text-4xl font-bold tracking-tight text-primary">
                        S/ {pricing.finalPrice.toFixed(2)}
                        {(cohort.installments ?? 1) > 1 && (
                          <span className="ml-1.5 text-base font-medium text-muted-foreground">/ mes</span>
                        )}
                      </span>
                    </div>
                    {(cohort.installments ?? 1) > 1 && (
                      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                        Facilidad de pago: {cohort.installments} cuotas mensuales
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mb-6">
                    <div className="text-4xl font-bold tracking-tight text-primary">
                      {pricing.basePrice > 0 ? `S/ ${formatMoney(cohort.price)}` : "¡Gratis!"}
                      {pricing.basePrice > 0 && (cohort.installments ?? 1) > 1 && (
                        <span className="ml-1.5 text-base font-medium text-muted-foreground">/ mes</span>
                      )}
                    </div>
                    {pricing.basePrice > 0 && (cohort.installments ?? 1) > 1 && (
                      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                        Facilidad de pago: {cohort.installments} cuotas mensuales
                      </div>
                    )}
                  </div>
                )}

                <Button
                  size="lg"
                  variant="enrollment"
                  disabled={isSoldOut}
                  className="cursor-pointer h-13 w-full rounded-xl text-base font-semibold transition-colors"
                  onClick={handleBuy}
                >
                  {isSoldOut ? "Cupos agotados" : "Inscribirse Ahora"}
                </Button>

                <CourseOutlineButton
                  url={cohort.course?.publicOutlineUrl}
                  onFallback={() => setBrochureOpen(true)}
                  className="cursor-pointer mt-3 h-11 w-full gap-2 rounded-xl font-semibold"
                />

                <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
                  <Shield className="h-4 w-4 text-[var(--success-foreground)]" /> Matrícula protegida y verificada
                </div>

                {/* Medios de pago aceptados */}
                <div className="mt-6 rounded-2xl border border-border/80 bg-background/70 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Medios de pago disponibles</p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-semibold text-foreground public-desktop:text-xs">
                    <div className="flex flex-col items-center gap-1 rounded-xl border border-border bg-card p-2.5">
                      <PaymentLogo method="YAPE" />
                      <span>Yape</span>
                    </div>
                    <div className="flex flex-col items-center gap-1 rounded-xl border border-border bg-card p-2.5">
                      <PaymentLogo method="PLIN" />
                      <span>Plin</span>
                    </div>
                    <div className="flex flex-col items-center gap-1 rounded-xl border border-border bg-card p-2.5">
                      <PaymentLogo method="EFECTIVO" />
                      <span>Efectivo</span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 space-y-4">
                  <h4 className="text-lg font-bold text-foreground">La inscripción incluye:</h4>
                  <ul className="space-y-4 font-medium text-muted-foreground">
                    <li className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Video className="h-3.5 w-3.5" />
                      </div>
                      <span>Sesiones de clase en vivo y grabadas</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <BookOpen className="h-3.5 w-3.5" />
                      </div>
                      <span>Material de estudio descargable</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Users className="h-3.5 w-3.5" />
                      </div>
                      <span>Acceso completo al campus virtual</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <QrCode className="h-3.5 w-3.5" />
                      </div>
                      <span>Certificado oficial verificable con QR</span>
                    </li>
                  </ul>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* ── SECCIÓN DE SUGERENCIAS ── */}
      {suggestedCohorts.length > 0 && (
        <div className="public-content mt-20 border-t border-border pt-16">
          <h2 className="mb-8 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Otras ediciones que podrían interesarte</h2>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {suggestedCohorts.map((c: Cohort) => {
              const imageUrl = getCohortImageUrl(c);
              const suggestedPricing = getCohortPricing(c);
              return (
                <Link
                  href={`/cohorts/${c.id}`}
                  key={c.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow duration-200 ease-[var(--ease-out)] hover:shadow-xl"
                >
                  <div className="relative aspect-[16/8] overflow-hidden bg-muted">
                    {imageUrl ? (
                      <Image
                        unoptimized
                        fill
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                        src={imageUrl}
                        alt={c.courseName || c.name}
                        className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-muted transition-transform group-hover:scale-105">
                        <BookOpen className="h-10 w-10 text-primary" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-grow flex-col p-5">
                    <span className="mb-2 text-xs font-semibold text-primary">{c.name}</span>
                    <h3 className="mb-2 line-clamp-2 font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
                      {c.courseName}
                    </h3>
                    <div className="mt-auto flex items-center justify-between pt-4">
                      <span className="font-semibold text-foreground">
                        {suggestedPricing.finalPrice > 0 ? `S/ ${suggestedPricing.finalPrice.toFixed(2)}` : "Gratis"}
                      </span>
                      <span className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                        <Users className="h-4 w-4" /> {c.enrollmentCount}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* ── BARRA FIJA DE MATRÍCULA EN MÓVILES ── */}
      <div className="cohort-enrollment-bar fixed inset-x-0 z-40 border-t border-border bg-background/95 px-4 py-3 shadow-[0_-8px_25px_-10px_rgba(0,0,0,0.2)] backdrop-blur-md lg:hidden print:hidden">
        <div className={`mx-auto grid max-w-lg items-center gap-2 ${whatsappHref ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem]" : "grid-cols-2"}`}>
          <Button asChild variant="outline" className="h-11 whitespace-normal px-1 text-center leading-tight">
            <a href={`#${courseInquiryAnchor}`}>Solicitar información</a>
          </Button>
          <Button
            variant="enrollment"
            disabled={isSoldOut}
            onClick={handleBuy}
            className="h-11 cursor-pointer whitespace-normal rounded-xl px-1 text-center text-sm font-semibold leading-tight shadow-md"
          >
            {isSoldOut ? "Cupos agotados" : "Matricularme ahora"}
          </Button>
          {whatsappHref && (
            <Button asChild variant="outline" className="size-11 bg-card">
              <a href={whatsappHref} target="_blank" rel="noreferrer" aria-label="Consultar por WhatsApp" onClick={() => trackConversion("WHATSAPP_CLICK", { cohortId: cohort.id, metadata: { placement: "cohort_mobile_bar" } })}>
                <WhatsAppLogo className="size-5" />
              </a>
            </Button>
          )}
        </div>
      </div>

      <BrochureModal
        open={brochureOpen}
        onClose={() => setBrochureOpen(false)}
        cohort={cohort}
        settings={settings}
      />
    </div>
  );
}
