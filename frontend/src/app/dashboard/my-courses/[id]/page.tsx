"use client";

import { Suspense, useState, useEffect, useEffectEvent } from "react";
import { ClassroomHeader } from "@/components/classroom/classroom-header";
import { ACADEMY_NAME, VALECODE_ASSETS } from "@/lib/brand";
import { ClassroomWorkspace } from "@/components/classroom/classroom-workspace";
import type { Activity } from "@/components/classroom/types";
import { CourseForum } from "@/components/classroom/course-forum";
import { ClassSessionCard } from "@/components/dashboard/class-session-card";
import { CAMPUS_TIME_ZONE, sessionStatus, upcomingSessions, useSessionClock } from "@/lib/class-sessions";
import { formatModuleLabel } from "@/lib/syllabus-labels";
import { useDashboardPosition } from "@/lib/dashboard-position";
import { useAuth } from "@/components/auth-provider";
import { SectionSkeleton } from "@/components/dashboard/data-section";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { fetchApi, getErrorMessage, resolveFileUrl } from "@/lib/api";
import { getCohortImageUrl } from "@/lib/media";
import { formatCourseDate } from "@/lib/course-date";
import { cohortModalityLabel, normalizeCohortModality } from "@/lib/cohort-modality";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { ArrowLeft, ArrowRight, Loader2, FileText, BookOpen, Download, BarChart3, TrendingUp, Video, CheckCircle2, Printer, CalendarDays, ChevronRight, Circle, ClipboardList, ExternalLink, MessageSquare, PlayCircle } from "lucide-react";
import { EvaluateTeacherModal } from "@/components/student/evaluate-teacher-modal";
import { RecoveryScreen } from "@/components/system/recovery-screen";
import type {
  AttendanceRecord,
  Certificate,
  Cohort,
  Enrollment,
  Material,
  ProgressGrade,
  StudentProgress,
  SyllabusModule,
} from "@/types/domain";
import { toast } from "sonner";

function cleanAcademicTitle(
  rawTitle: string | undefined | null,
  cohort?: Cohort | null,
  fallback = "Contenido"
): string {
  if (!rawTitle) return fallback;
  const parts = rawTitle
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return rawTitle.trim();

  const cohortParts = new Set(
    [
      cohort?.name,
      cohort?.course?.name,
      cohort?.course?.code,
      ...(cohort?.name ? cohort.name.split("|").map((s) => s.trim()) : []),
    ]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase())
  );

  const filtered = parts.filter((part, idx) => {
    const lower = part.toLowerCase();
    if (idx > 0 && lower === parts[idx - 1].toLowerCase()) return false;
    if (idx < parts.length - 1 && cohortParts.has(lower)) return false;
    if (idx < parts.length - 1 && /^demo\d+$/i.test(part)) return false;
    return true;
  });

  return (filtered.length > 0 ? filtered.join(" · ") : parts[parts.length - 1]).trim();
}


const classroomSections = [
  { id: "clases", label: "Clases en vivo", icon: Video },
  { id: "semanas", label: "Semanas y materiales", icon: BookOpen },
  { id: "tareas", label: "Tareas y notas", icon: ClipboardList },
  { id: "comunidad", label: "Anuncios y foro", icon: MessageSquare },
] as const;

export default function StudentCourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <Suspense fallback={<SectionSkeleton label="Cargando el aula virtual" />}><StudentClassroom key={id} cohortId={id} /></Suspense>;
}

function StudentClassroom({ cohortId }: { cohortId: string }) {
  const params = useSearchParams();
  const requestedSection = params.get("seccion");
  const section = classroomSections.find(item => item.id === requestedSection)?.id ?? (params.get("resume") === "1" ? "semanas" : "clases");
  const showGrades = section === "tareas" && params.get("vista") === "notas";
  const classroomHref = `/dashboard/my-courses/${encodeURIComponent(cohortId)}`;
  const { user } = useAuth();
  const now = useSessionClock();
  const [resumeMaterialId, setResumeMaterialId] = useState<string | null>(null);
  const [progressError, setProgressError] = useState("");

  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [modules, setModules] = useState<SyllabusModule[]>([]);
  const [modulesUnavailable, setModulesUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selectedModule, setSelectedModule] = useState<SyllabusModule | null>(null);
  const [isEvaluateOpen, setIsEvaluateOpen] = useState(false);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [isEmitting, setIsEmitting] = useState(false);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [lastModuleId, setLastModuleId] = useState<string | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const loadData = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [mods, myEnrollments, myCertificates, progressData, classroomActivities] = await Promise.all([
        fetchApi(`/academic/cohorts/${cohortId}/modules`).catch(() => null),
        fetchApi("/academic/enrollments/me"),
        fetchApi("/certificates/me").catch(() => null),
        fetchApi(`/academic/cohorts/${cohortId}/my-progress`).catch(() => null),
        fetchApi(`/classroom/cohorts/${cohortId}/evaluations`).catch(() => []),
      ]);
      if (progressData) setProgress(progressData);
      setProgressError(progressData ? "" : "No pudimos consultar tu progreso. Vuelve a cargar el curso para recuperar tu avance.");

      setModulesUnavailable(mods === null);
      setModules(mods || []);
      setActivities(Array.isArray(classroomActivities) ? classroomActivities : []);

      const enrollmentItems = myEnrollments?.data || myEnrollments || [];
      const myEnrollment = enrollmentItems.find((item: Enrollment) => item.cohortId === cohortId);
      setEnrollment(myEnrollment || null);
      setCohort(myEnrollment?.cohort || null);
      if (myEnrollment && !myEnrollment.firstClassroomAccessAt && ["ACTIVE", "COMPLETED"].includes(myEnrollment.status)) {
        void fetchApi(`/academic/cohorts/${encodeURIComponent(cohortId)}/classroom-access`, { method: "POST" }).catch(() => undefined);
      }

      if (myCertificates?.data && myEnrollment) {
        const activeCerts = myCertificates.data.filter(
          (item: Certificate) => item.enrollmentId === myEnrollment.id && !item.revokedAt
        );
        const completionCert = activeCerts.find((item: Certificate) => item.type === "COMPLETION");
        setCertificate(completionCert || activeCerts[0] || null);
      }

      if (mods && mods.length > 0) {
        let savedModuleId: string | null = null;
        try { savedModuleId = window.localStorage.getItem(`academy:last-module:${user?.id}:${cohortId}`); } catch { /* Storage is optional. */ }
        setLastModuleId(savedModuleId);
        const resume = new URLSearchParams(window.location.search).get("resume") === "1";
        const completedIds = new Set(progressData?.materialProgress?.filter((item: { completed: boolean }) => item.completed).map((item: { materialId: string }) => item.materialId) || []);
        const nextModule = resume && progressData ? mods.find((module: SyllabusModule) => module.materials?.some((material) => !completedIds.has(material.id))) : null;
        const nextMaterial = nextModule?.materials?.find((material: Material) => !completedIds.has(material.id));
        setSelectedModule(nextModule || mods.find((module: SyllabusModule) => module.id === savedModuleId) || mods[0]);
        setResumeMaterialId(nextMaterial?.id || null);
      }
    } catch (err) {
      setLoadError(getErrorMessage(err, "No se pudo cargar el detalle del curso"));
    } finally {
      setLoading(false);
    }
  };

  const toggleMaterial = async (materialId: string) => {
    const completed = Boolean(progress?.materialProgress?.find((item) => item.materialId === materialId)?.completed);
    const nextCompleted = !completed;
    const previousProgress = progress;

    // Optimistic UI update so the material toggle and progress bar respond immediately
    if (progress) {
      const existing = progress.materialProgress || [];
      const hasEntry = existing.some((item) => item.materialId === materialId);
      const updatedMaterialProgress = hasEntry
        ? existing.map((item) => (item.materialId === materialId ? { ...item, completed: nextCompleted } : item))
        : [...existing, { materialId, title: "", moduleId: selectedModule?.id || "", completed: nextCompleted }];
      setProgress({
        ...progress,
        materialProgress: updatedMaterialProgress,
      });
    }

    try {
      await fetchApi(`/academic/materials/${materialId}/progress`, {
        method: "PATCH",
        body: JSON.stringify({ completed: nextCompleted }),
      });
      const nextProgress = await fetchApi(`/academic/cohorts/${cohortId}/my-progress`);
      setProgress(nextProgress);
    } catch (err) {
      setProgress(previousProgress);
      toast.error(getErrorMessage(err, "No se pudo actualizar el progreso del material"));
    }
  };

  const loadDataEffect = useEffectEvent(loadData);

  async function reloadProgress() {
    setProgressLoading(true);
    try {
      const data: StudentProgress = await fetchApi(`/academic/cohorts/${cohortId}/my-progress`);
      setProgress(data);
      setProgressError("");
    } catch (err) {
      setProgressError(getErrorMessage(err, "No pudimos consultar tu progreso."));
    } finally {
      setProgressLoading(false);
    }
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadDataEffect();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [cohortId]);

  useEffect(() => {
    try {
      if (selectedModule && user && cohort?.id === cohortId) window.localStorage.setItem(`academy:last-module:${user.id}:${cohortId}`, selectedModule.id);
    } catch { /* Storage is optional. */ }
  }, [cohort?.id, cohortId, selectedModule, user]);

  useEffect(() => {
    if (loading) return;
    const preparationRequested = window.location.hash === "#primera-clase";
    const target = preparationRequested
      ? document.getElementById("primera-clase")
      : resumeMaterialId ? document.getElementById(`material-${resumeMaterialId}`) : null;
    target?.scrollIntoView({ block: preparationRequested ? "start" : "center" });
    target?.focus({ preventScroll: true });
  }, [loading, resumeMaterialId]);

  const saveCoursePosition = useDashboardPosition(`academy:course:${user?.id}:${cohortId}:${showGrades ? "notas" : section}`, Boolean(user && cohort && !loading), section !== "semanas" || !resumeMaterialId);

  if (loading) {
    return <SectionSkeleton label="Cargando contenido del curso" />;
  }

  if (loadError && !cohort) {
    return (
      <RecoveryScreen
        kind="error"
        compact
        onRetry={() => void loadData()}
      />
    );
  }

  if (!cohort) {
    return (
      <RecoveryScreen
        kind="not-found"
        compact
      />
    );
  }

  const selectedModuleIndex = selectedModule ? modules.findIndex((module) => module.id === selectedModule.id) : -1;
  const completionByMaterial = new Set(progress?.materialProgress?.filter((item) => item.completed).map((item) => item.materialId) || []);

  const handleEmitCertificate = async () => {
    if (!enrollment) return;
    setIsEmitting(true);
    try {
      await fetchApi("/certificates/auto", {
        method: "POST",
        body: JSON.stringify({ enrollmentId: enrollment.id }),
      });
      loadData();
    } catch (err: unknown) {
      toast.error("Error al emitir certificado: " + getErrorMessage(err));
    } finally {
      setIsEmitting(false);
    }
  };

  const handleDownloadAcademicRecord = () => {
    const win = window.open("", "_blank", "width=860,height=760");
    if (!win) {
      toast.error("Permite las ventanas emergentes para descargar tu constancia académica en PDF.");
      return;
    }

    const studentName = `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "Estudiante";
    const courseName = cohort.course?.name || cohort.name || "Programa Académico";
    const startStr = cohort.startDate ? new Date(cohort.startDate).toLocaleDateString("es-PE") : "Por definir";
    const endStr = cohort.endDate ? new Date(cohort.endDate).toLocaleDateString("es-PE") : "Por definir";
    const issueDate = new Date().toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
    const statusLabel =
      enrollment?.status === "COMPLETED"
        ? "CULMINADO / APROBADO"
        : "MATRICULADO / EN CURSO";

    const gradesRows =
      progress?.grades && progress.grades.length > 0
        ? progress.grades
            .map(
              (g) => `
          <tr>
            <td>${g.title}</td>
            <td style="text-align:center;">${g.weight}%</td>
            <td style="text-align:center;font-weight:700;">${g.score !== null ? `${g.score} / ${g.maxScore}` : "Pendiente"}</td>
            <td style="text-align:center;">${g.status === "PUBLISHED" ? "Calificada" : g.status === "PENDING" ? "En revisión" : "Por entregar"}</td>
          </tr>`
            )
            .join("")
        : `<tr><td colspan="4" style="text-align:center;color:#64748b;">No hay evaluaciones registradas aún en esta edición.</td></tr>`;

    const modulesRows =
      modules.length > 0
        ? modules
            .map((m, idx) => {
              const totalMats = m.materials?.length || 0;
              const doneMats = m.materials?.filter((mat) => completionByMaterial.has(mat.id)).length || 0;
              return `
          <tr>
            <td>${formatModuleLabel(m, idx, modules).eyebrow}: <strong>${m.title}</strong></td>
            <td style="text-align:center;">${totalMats > 0 ? `${doneMats}/${totalMats} materiales` : "Publicado"}</td>
          </tr>`;
            })
            .join("")
        : `<tr><td colspan="2" style="text-align:center;color:#64748b;">Sin módulos publicados.</td></tr>`;

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Constancia de Matrícula y Récord Académico - ${courseName}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0c1424; background: #f7f9fc; padding: 28px 16px; }
    .sheet { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #dce3ee; border-radius: 16px; padding: 36px; box-shadow: 0 10px 30px rgba(12,20,36,0.08); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0c1424; padding-bottom: 18px; margin-bottom: 22px; gap: 16px; }
    .header h1 { font-size: 20px; font-weight: 800; color: #0c1424; }
    .header p { font-size: 12px; color: #475569; margin-top: 4px; }
    .badge { border: 2px solid #0c1424; background: #f7f9fc; color: #0c1424; padding: 8px 14px; border-radius: 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; text-align: center; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f7f9fc; border: 1px solid #dce3ee; border-radius: 12px; padding: 16px; margin-bottom: 20px; }
    .field span { display: block; font-size: 10px; text-transform: uppercase; color: #475569; font-weight: 700; letter-spacing: 0.05em; }
    .field strong { font-size: 13px; color: #0c1424; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 22px; }
    .kpi { border: 1px solid #dce3ee; border-radius: 10px; padding: 12px; text-align: center; background: #ffffff; }
    .kpi .val { font-size: 20px; font-weight: 800; color: #d93f00; }
    .kpi .lbl { font-size: 11px; color: #475569; margin-top: 2px; }
    h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #0c1424; margin: 18px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th { background: #0c1424; color: #fff; font-size: 11px; text-transform: uppercase; padding: 8px 12px; text-align: left; }
    td { padding: 10px 12px; border-bottom: 1px solid #dce3ee; font-size: 12px; }
    .footer { margin-top: 24px; border-top: 1px dashed #dce3ee; padding-top: 14px; text-align: center; font-size: 11px; color: #475569; line-height: 1.5; }
    .actions { max-width: 760px; margin: 0 auto 14px; display: flex; justify-content: flex-end; }
    .btn { background: #0c1424; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; border: 1px solid #cbd5e1; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="btn" onclick="window.print()">Imprimir / Guardar PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <p><img src="${window.location.origin}${VALECODE_ASSETS.icon192}" width="30" height="30" alt="" style="vertical-align:middle;margin-right:6px;border-radius:5px"><strong>${ACADEMY_NAME}</strong></p>
        <h1>CONSTANCIA DE MATRÍCULA Y RÉCORD ACADÉMICO</h1>
        <p>Emitido el ${issueDate}</p>
      </div>
      <div class="badge">${statusLabel}</div>
    </div>

    <div class="grid">
      <div class="field"><span>Estudiante</span><strong>${studentName}</strong></div>
      <div class="field"><span>Correo Electrónico</span><strong>${user?.email || "-"}</strong></div>
      <div class="field"><span>Programa Académico</span><strong>${courseName}</strong></div>
      <div class="field"><span>Edición</span><strong>${cohort.name}</strong></div>
      <div class="field"><span>Periodo Académico</span><strong>${startStr} al ${endStr}</strong></div>
      <div class="field"><span>Código de Matrícula</span><strong>${(enrollment?.id || cohort.id).slice(0, 10).toUpperCase()}</strong></div>
    </div>

    <div class="kpis">
      <div class="kpi">
        <div class="val">${progress?.progressPercent ?? 0}%</div>
        <div class="lbl">Avance del Programa (${progress?.completedModules ?? 0}/${progress?.modules ?? modules.length} módulos)</div>
      </div>
      <div class="kpi">
        <div class="val">${progress?.attendance?.rate ?? 0}%</div>
        <div class="lbl">Asistencia Registrada</div>
      </div>
      <div class="kpi">
        <div class="val">${progress?.averageScore ?? 0}</div>
        <div class="lbl">Promedio Ponderado</div>
      </div>
    </div>

    <h3>Boleta de Calificaciones</h3>
    <table>
      <thead>
        <tr>
          <th>Evaluación / Entregable</th>
          <th style="text-align:center;">Peso</th>
          <th style="text-align:center;">Calificación</th>
          <th style="text-align:center;">Estado</th>
        </tr>
      </thead>
      <tbody>${gradesRows}</tbody>
    </table>

    <h3>Estructura Curricular y Avance</h3>
    <table>
      <thead>
        <tr>
          <th>Módulo / Semana</th>
          <th style="text-align:center;">Avance de Materiales</th>
        </tr>
      </thead>
      <tbody>${modulesRows}</tbody>
    </table>

    <div class="footer">
      Documento académico generado desde el Campus Virtual.<br/>
      ${certificate ? `Certificado Oficial Emitido — Código de verificación: <strong>${certificate.code}</strong>` : "Válido para trámites internos y acreditación de estudios en curso."}
    </div>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const sessions = modules.flatMap(module => module.sessions ?? []).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const runningSession = sessions.find(session => sessionStatus(session, now) === "running");
  const nextSession = upcomingSessions(sessions, now)[0];
  const lastRecording = sessions.find(session => session.recordingUrl && sessionStatus(session, now) === "ended");
  const featuredSessions = [nextSession, lastRecording].filter(session => session !== undefined);
  const otherSessions = sessions.filter(session => !featuredSessions.some(featured => featured.id === session.id));
  const courseTitle = cohort.course?.name || cohort.name;
  const groupLabel = cohort.name.split("|").map(part => part.trim())
    .filter(part => part && part.toLocaleLowerCase("es") !== courseTitle.toLocaleLowerCase("es")).join(" · ");
  const progressPercent = Math.max(0, Math.min(progress?.progressPercent ?? 0, 100));
  const modality = normalizeCohortModality(cohort.modality);
  const online = modality === "ONLINE" || modality === "HIBRIDA" || Boolean(cohort.googleMeetLink || sessions.some(session => session.meetLink));
  const requirements = cohort.course?.requirements?.trim();

  const nearDeadlineLimit = now + 7 * 86_400_000;
  const nearDeadlineTask = activities
    .filter((activity) => {
      if (activity.kind === "QUIZ") {
        const openAttempt = activity.quizAttempts.find((attempt) => !attempt.submittedAt && Date.parse(attempt.expiresAt) > now);
        if (openAttempt) return true;
        const dueMs = activity.dueDate ? Date.parse(activity.dueDate) : NaN;
        return Number.isFinite(dueMs) && dueMs > now && dueMs <= nearDeadlineLimit && activity.quizAttempts.length === 0 && activity.maxAttempts > 0;
      }
      const submission = activity.deliverables[0];
      const needsSubmission = !submission || submission.status === "RETURNED";
      if (!needsSubmission || !activity.dueDate) return false;
      const dueMs = Date.parse(activity.dueDate);
      return Number.isFinite(dueMs) && dueMs > now && dueMs <= nearDeadlineLimit;
    })
    .sort((a, b) => Date.parse(a.dueDate ?? "") - Date.parse(b.dueDate ?? ""))[0];

  const nextUnfinishedModule = modules.find((mod) => mod.materials?.some((mat) => !completionByMaterial.has(mat.id)));
  const resumeTargetModule = nextUnfinishedModule ?? modules.find((mod) => mod.id === lastModuleId) ?? modules[0];
  const resumeTargetMaterial = resumeTargetModule?.materials?.find((mat) => !completionByMaterial.has(mat.id)) ?? resumeTargetModule?.materials?.[0];

  const primaryClassroomAction = runningSession
    ? {
        eyebrow: "Clase en curso",
        title: cleanAcademicTitle(runningSession.title, cohort, runningSession.title),
        label: "Entrar a la clase",
        externalHref: runningSession.meetLink || cohort.googleMeetLink || undefined,
        href: `${classroomHref}?seccion=clases#session-${runningSession.id}`,
        icon: Video,
      }
    : nearDeadlineTask
      ? {
          eyebrow: "Plazo cercano",
          title: `${nearDeadlineTask.title}${nearDeadlineTask.dueDate ? ` · vence ${new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: CAMPUS_TIME_ZONE }).format(new Date(nearDeadlineTask.dueDate))}` : ""}`,
          label: "Entregar tarea",
          href: `${classroomHref}?seccion=tareas#activity-${nearDeadlineTask.id}`,
          icon: ClipboardList,
        }
      : resumeTargetModule
        ? {
            eyebrow: "Retomar aprendizaje",
            title: `${cleanAcademicTitle(resumeTargetModule.title, cohort, resumeTargetModule.title)}${resumeTargetMaterial ? ` · ${resumeTargetMaterial.title}` : ""}`,
            label: "Continuar donde lo dejé",
            href: `${classroomHref}?seccion=semanas&resume=1`,
            icon: PlayCircle,
          }
        : null;

  function openModule(module: SyllabusModule, moveToContent = true) {
    setSelectedModule(module);
    if (!moveToContent) return;
    window.requestAnimationFrame(() => {
      const section = document.getElementById("contenido-semana");
      section?.scrollIntoView({ block: "start" });
      section?.focus({ preventScroll: true });
    });
  }

  return (
    <div className="grid min-w-0 items-start gap-5 pb-10 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2.8fr)] xl:gap-6">
      <div className="overflow-hidden rounded-3xl border bg-card lg:col-span-2">
        <ClassroomHeader title={courseTitle} subtitle={groupLabel ? `Aula virtual · ${groupLabel}` : "Aula virtual"} backLabel="Mis cursos" backHref="/dashboard/my-courses" imageSrc={getCohortImageUrl(cohort) ?? undefined}>
          {progress && (
            <div className="min-w-0 rounded-2xl border border-white/20 bg-black/25 p-3 sm:p-4 lg:w-72">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-teal-100 sm:text-sm">Tu progreso</span>
                <span className="text-xl font-bold tabular-nums sm:text-2xl">{progressPercent}%</span>
              </div>
              <div role="progressbar" aria-label="Tu progreso" aria-valuenow={progressPercent} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/25 sm:mt-2">
                <div className="h-full rounded-full bg-teal-300 transition-[width]" style={{ width: `${progressPercent}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-[var(--on-hero)]/85 sm:mt-2">{progress.completedModules} de {progress.modules} módulos completados</p>
            </div>
          )}
        </ClassroomHeader>
        {primaryClassroomAction && (
          <div aria-label="Acción recomendada del momento" className="flex flex-col gap-3 border-b border-border/70 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{primaryClassroomAction.eyebrow}</p>
              <p className="truncate text-sm font-semibold text-foreground">{primaryClassroomAction.title}</p>
            </div>
            {primaryClassroomAction.externalHref ? (
              <Button asChild variant="enrollment" className="min-h-11 w-full shrink-0 gap-2 sm:w-auto">
                <a href={primaryClassroomAction.externalHref} target="_blank" rel="noreferrer">
                  <primaryClassroomAction.icon aria-hidden="true" className="size-4" />
                  {primaryClassroomAction.label}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </a>
              </Button>
            ) : (
              <Button asChild className="min-h-11 w-full shrink-0 gap-2 sm:w-auto" onClick={() => {
                if (primaryClassroomAction.label === "Continuar donde lo dejé" && resumeTargetModule) {
                  setSelectedModule(resumeTargetModule);
                  setResumeMaterialId(resumeTargetMaterial?.id ?? null);
                }
              }}>
                <Link href={primaryClassroomAction.href} scroll={false}>
                  <primaryClassroomAction.icon aria-hidden="true" className="size-4" />
                  {primaryClassroomAction.label}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
            )}
          </div>
        )}
        <nav aria-label="Secciones del aula" className="grid grid-cols-2 gap-1 p-2 sm:flex sm:flex-wrap sm:gap-2 sm:px-4">
          {classroomSections.map(({ id, label, icon: Icon }) => (
            <Button key={id} asChild variant="ghost" className={`h-auto min-h-11 min-w-0 justify-start gap-2 whitespace-normal px-2 text-left sm:px-4 ${section === id ? "bg-primary/10 text-primary" : ""}`}>
              <Link href={id === "clases" ? classroomHref : `${classroomHref}?seccion=${id}`} aria-current={section === id ? "page" : undefined} scroll={false} onNavigate={saveCoursePosition}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />{label}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {section === "clases" && <section id="clases-en-vivo" aria-labelledby="course-class-sessions" className="min-w-0 scroll-mt-5 space-y-4 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="course-class-sessions" className="text-xl font-bold tracking-tight">Clases en vivo y grabaciones</h2>
          {cohort.googleMeetLink && <Button asChild variant="outline" className="min-h-10 gap-2"><a href={cohort.googleMeetLink} target="_blank" rel="noreferrer"><Video aria-hidden="true" className="size-4" /> Enlace general del curso <ExternalLink aria-hidden="true" className="size-3" /></a></Button>}
        </div>
        {featuredSessions.length > 0 ? (
          <div className={`grid gap-3 ${featuredSessions.length > 1 ? "xl:grid-cols-2" : ""}`}>
            {featuredSessions.map(session => {
              const recording = session.id === lastRecording?.id;
              const Icon = recording ? PlayCircle : Video;
              const label = recording ? "Última grabación" : sessionStatus(session, now) === "running" ? "Clase en curso" : "Próxima clase";
              return (
                <div id={`session-${session.id}`} key={session.id} className={`min-w-0 scroll-mt-5 space-y-2 rounded-2xl border p-3 sm:p-4 ${recording ? "bg-muted/60" : "border-info-foreground/15 bg-info"}`}>
                  <p className={`flex items-center gap-2 text-sm font-semibold ${recording ? "text-muted-foreground" : "text-info-foreground"}`}><Icon aria-hidden="true" className="size-4" />{label}</p>
                  <ClassSessionCard session={{ ...session, title: cleanAcademicTitle(session.title, cohort, session.title) }} now={now} />
                </div>
              );
            })}
          </div>
        ) : modulesUnavailable ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 text-sm"><p>No pudimos cargar las clases.</p><Button type="button" variant="outline" onClick={() => void loadData()}>Reintentar</Button></div>
        ) : (
          <p className="rounded-2xl border border-dashed bg-card px-4 py-4 text-sm text-muted-foreground">
            {sessions.length ? "No hay clases próximas ni grabaciones publicadas." : "No hay clases registradas."}
          </p>
        )}
        {otherSessions.length > 0 && <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Otras sesiones ({otherSessions.length})</summary>
          <div className="mt-3 space-y-3">{otherSessions.map(session => <div id={`session-${session.id}`} key={session.id} className="scroll-mt-5"><ClassSessionCard session={{ ...session, title: cleanAcademicTitle(session.title, cohort, session.title) }} now={now} /></div>)}</div>
        </details>}
      </section>}
      {section === "clases" && enrollment?.status === "ACTIVE" && (
        <section id="primera-clase" tabIndex={-1} aria-labelledby="primera-clase-titulo" className="min-w-0 scroll-mt-5 space-y-4 rounded-2xl border bg-card p-4 focus:outline-2 focus:outline-primary sm:p-5 lg:col-span-2">
          <div>
            <h2 id="primera-clase-titulo" className="text-xl font-bold tracking-tight">Prepara tu primera clase</h2>
            <p className="mt-1 text-sm text-muted-foreground">Inicio <time dateTime={cohort.startDate}>{formatCourseDate(cohort.startDate, "long")}</time>{cohort.schedule && ` · ${cohort.schedule}`} · {cohortModalityLabel(cohort.modality)}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-info p-4 text-info-foreground">
              <h3 className="font-semibold">Acceso a la clase</h3>
              <p className="mt-1 text-sm leading-relaxed">{online ? "Abre el enlace de la sesión en Clases en vivo. Prueba tu conexión y micrófono antes de entrar." : "Revisa los avisos del curso para confirmar las indicaciones de tu primera sesión."}</p>
              <Button asChild variant="link" className="-ml-4 mt-1"><a href="#clases-en-vivo">Ver clases en vivo</a></Button>
            </div>
            <div className="rounded-xl bg-muted/65 p-4">
              <h3 className="font-semibold">Qué preparar</h3>
              <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">{requirements || "Revisa los materiales publicados y los anuncios del curso para conocer las indicaciones del docente."}</p>
              <Button asChild variant="link" className="-ml-4 mt-1"><Link href={`${classroomHref}?seccion=comunidad`} onNavigate={saveCoursePosition}>Ver anuncios del curso</Link></Button>
            </div>
          </div>
        </section>
      )}
      {section === "clases" && (certificate || enrollment?.status === "COMPLETED") && (
        <div className="min-w-0 space-y-3 lg:col-span-2">
            {enrollment?.status === "COMPLETED" && (!certificate || certificate.type !== "COMPLETION") && (
              <div className="mt-4 p-4 bg-[var(--warning)] border border-[var(--warning-foreground)]/25 rounded-xl">
                <p className="font-bold text-[var(--warning-foreground)] mb-2">¡Felicidades, has completado este curso!</p>
                <Button onClick={handleEmitCertificate} disabled={isEmitting} variant="enrollment">
                  {isEmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Emitir Certificado Automático
                </Button>
              </div>
            )}
            {certificate && (
              <div className="mt-4 p-4 bg-[var(--success)] border border-[var(--success-foreground)]/25 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[var(--success-foreground)]">Certificado Emitido</p>
                  <p className="text-sm text-[var(--success-foreground)]/85">Código: {certificate.code}</p>
                </div>
                <Button asChild><Link href={`/verify/${certificate.code}`} target="_blank">Ver Certificado</Link></Button>
              </div>
            )}
        </div>
      )}
      {section === "semanas" && <aside id="semanas-del-curso" aria-labelledby="ruta-aprendizaje" className="min-w-0 scroll-mt-5 rounded-2xl border bg-card lg:col-start-1">
          <h2 id="ruta-aprendizaje" className="flex items-center gap-2 border-b px-4 py-4 text-base font-bold">
            <BookOpen className="size-5 text-primary" aria-hidden="true" /> Ruta de aprendizaje
          </h2>
          <div className="space-y-1 p-2">
            {modulesUnavailable ? (
              <div role="alert" className="space-y-2 p-2 text-sm"><p>No pudimos cargar las semanas.</p><Button type="button" variant="outline" onClick={() => void loadData()}>Reintentar</Button></div>
            ) : modules.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay módulos publicados.</p>
            ) : (
            modules.map((mod, idx) => {
              const completedMaterials = mod.materials?.filter((material) => completionByMaterial.has(material.id)).length || 0;
              const totalMaterials = mod.materials?.length || 0;
              const meta = formatModuleLabel(mod, idx, modules);
              const cleanedTitle = cleanAcademicTitle(mod.title, cohort, meta.eyebrow);
              const isRedundantWeek = !meta.isIntro && new RegExp(`^semana\\s*0?${idx + 1}$`, "i").test(cleanedTitle.trim());
              const week = meta.eyebrow;
              const active = selectedModule?.id === mod.id;
              return (
              <button
                type="button"
                key={mod.id}
                onClick={() => openModule(mod, window.matchMedia("(max-width: 1023px)").matches)}
                aria-current={active ? "page" : undefined}
                aria-label={isRedundantWeek ? week : `${week}: ${cleanedTitle}`}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                  active
                    ? "border-primary/25 bg-primary/10"
                    : meta.isIntro
                      ? "border-[var(--signal)]/30 bg-[var(--signal)]/[0.04] hover:bg-[var(--signal)]/[0.09]"
                      : "border-transparent hover:bg-muted/70"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-semibold ${active ? "text-primary" : meta.isIntro ? "text-[var(--signal-text)]" : "text-muted-foreground"}`}>{week}</span>
                  {!isRedundantWeek && <span className="mt-0.5 block break-words text-sm font-semibold">{cleanedTitle}</span>}
                </span>
                {progress && totalMaterials > 0 && <span aria-hidden="true" className={`rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums ${completedMaterials === totalMaterials ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"}`}>{completedMaterials}/{totalMaterials}</span>}
                {active && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />}
              </button>
              );
            })
            )}

          </div>
      </aside>}

      {section === "tareas" && <div className="min-w-0 space-y-4 lg:col-span-2">
        <nav aria-label="Tareas y notas" className="flex flex-wrap gap-2 rounded-xl border bg-card p-2">
          <Button asChild variant={showGrades ? "ghost" : "secondary"} className="gap-2">
            <Link href={`${classroomHref}?seccion=tareas`} scroll={false} onNavigate={saveCoursePosition} aria-current={!showGrades ? "page" : undefined}><ClipboardList className="size-4" aria-hidden="true" />Actividades</Link>
          </Button>
          <Button asChild variant={showGrades ? "secondary" : "ghost"} className="gap-2">
            <Link href={`${classroomHref}?seccion=tareas&vista=notas`} scroll={false} onNavigate={saveCoursePosition} aria-current={showGrades ? "page" : undefined}><BarChart3 className="size-4" aria-hidden="true" />Notas y progreso</Link>
          </Button>
        </nav>
        {!showGrades && <ClassroomWorkspace cohortId={cohortId} section="activities" />}
      </div>}
      {section === "comunidad" && <div className="min-w-0 space-y-5 lg:col-span-2">
        <div className="space-y-3">
          <h2 className="text-xl font-bold tracking-tight">Anuncios del curso</h2>
          <ClassroomWorkspace cohortId={cohortId} section="posts" />
        </div>
        <CourseForum cohortId={cohortId} embedded />
      </div>}

      {(showGrades || (section === "semanas" && selectedModule)) && <div className={`min-w-0 rounded-2xl border bg-card p-4 sm:p-6 ${showGrades ? "lg:col-span-2" : "lg:col-start-2"}`}>
        {showGrades ? (
          <div className="space-y-6 animate-fade-in-up">
            <h3 className="text-xl font-bold flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" /> Mi Progreso
            </h3>
            {progressLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : progress ? (
              <>
                {/* Progress KPIs */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl border border-border/50 bg-card text-center">
                    <p className="text-3xl font-bold tabular-nums text-primary">{progress.progressPercent}%</p>
                    <p className="text-xs text-muted-foreground mt-1">Completado</p>
                    <div className="h-2 bg-muted rounded-full mt-2"><div className="h-full bg-primary rounded-full transition-[width] duration-300 ease-[var(--ease-out)]" style={{ width: `${progress.progressPercent}%` }} /></div>
                  </div>
                  <div className="p-4 rounded-xl border border-border/50 bg-card text-center">
                    <p className="text-3xl font-bold tabular-nums text-[var(--success-foreground)]">{progress.averageScore}</p>
                    <p className="text-xs text-muted-foreground mt-1">Nota Promedio</p>
                  </div>
                  <div className="p-4 rounded-xl border border-border/50 bg-card text-center">
                    <p className="text-3xl font-bold tabular-nums text-primary">{progress.attendance.rate}%</p>
                    <p className="text-xs text-muted-foreground mt-1">Asistencia</p>
                  </div>
                  <div className="p-4 rounded-xl border border-border/50 bg-card text-center">
                    <p className="text-3xl font-bold tabular-nums">{progress.completedModules}/{progress.modules}</p>
                    <p className="text-xs text-muted-foreground mt-1">Módulos</p>
                  </div>
                </div>

                <div className="rounded-xl border border-border/50 bg-card p-4" aria-labelledby="certificate-requirements-title">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"><h4 id="certificate-requirements-title" className="font-semibold">Requisitos para certificarte</h4><span className="text-xs text-muted-foreground">Avance académico</span></div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3"><div className={`rounded-lg border p-3 text-sm ${progress.completedModules === progress.modules ? "border-[var(--success-foreground)]/25 bg-[var(--success)] text-[var(--success-foreground)]" : "border-border"}`}><span className="font-semibold">{progress.completedModules === progress.modules ? "✓" : "1."} Ruta completa</span><p className="mt-1 text-xs opacity-80">{progress.completedModules}/{progress.modules} módulos</p></div><div className={`rounded-lg border p-3 text-sm ${progress.attendance.rate >= 80 ? "border-[var(--success-foreground)]/25 bg-[var(--success)] text-[var(--success-foreground)]" : "border-border"}`}><span className="font-semibold">{progress.attendance.rate >= 80 ? "✓" : "2."} Asistencia mínima</span><p className="mt-1 text-xs opacity-80">{progress.attendance.rate}% registrado</p></div><div className={`rounded-lg border p-3 text-sm ${progress.averageScore >= 13 ? "border-[var(--success-foreground)]/25 bg-[var(--success)] text-[var(--success-foreground)]" : "border-border"}`}><span className="font-semibold">{progress.averageScore >= 13 ? "✓" : "3."} Nota aprobatoria</span><p className="mt-1 text-xs opacity-80">Promedio {progress.averageScore} / mín. 13</p></div></div>
                </div>

                {/* Grades Table */}
                <div className="rounded-xl border border-border/50 bg-card">
                  <div className="p-4 border-b border-border/30">
                    <h4 className="font-semibold">Calificaciones</h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table data-mobile-records className="w-full text-sm">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="text-left px-4 py-2 font-medium">Evaluación</th>
                          <th className="text-center px-4 py-2 font-medium">Peso</th>
                          <th className="text-center px-4 py-2 font-medium">Nota</th>
                          <th className="text-center px-4 py-2 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {progress.grades.map((g: ProgressGrade) => (
                          <tr key={g.evaluationId} className="border-t border-border/20">
                            <td data-label="Evaluación" className="px-4 py-3">{g.title}</td>
                            <td data-label="Peso" className="px-4 py-3 text-center">{g.weight}%</td>
                            <td data-label="Nota" className="px-4 py-3 text-center font-bold">
                              {g.score !== null ? `${g.score}/${g.maxScore}` : '-'}
                            </td>
                            <td data-label="Estado" className="px-4 py-3 text-center">
                              <StatusBadge
                                tone={
                                  g.status === "PUBLISHED" || g.status === "GRADED"
                                    ? "success"
                                    : g.status === "RETURNED"
                                      ? "info"
                                      : g.status === "PENDING" || g.status === "LATE"
                                        ? "warning"
                                        : "neutral"
                                }
                              >
                                {g.status === "PUBLISHED" || g.status === "GRADED"
                                  ? "Publicada"
                                  : g.status === "RETURNED"
                                    ? "Devuelto"
                                    : g.status === "LATE"
                                      ? "Entrega tardía"
                                      : g.status === "PENDING"
                                        ? "Pendiente"
                                        : "Sin Entregar"}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Attendance */}
                <div className="rounded-xl border border-border/50 bg-card p-4">
                  <h4 className="font-semibold mb-3">Historial de Asistencia</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {progress.attendance.records.map((r: AttendanceRecord, i: number) => (
                      <div
                        key={`${r.sessionId || 'legacy'}-${r.date}-${i}`}
                        title={`${new Date(r.date).toLocaleDateString()}${r.sessionTitle ? ` · ${r.sessionTitle}` : ''} - ${r.isPresent ? 'Presente' : r.isExcused ? 'Justificado' : 'Ausente'}`}
                        className={`w-6 h-6 rounded text-[9px] flex items-center justify-center font-bold ${
                          r.isPresent ? 'bg-[var(--success)] text-[var(--success-foreground)]' :
                          r.isExcused ? 'bg-[var(--warning)] text-[var(--warning-foreground)]' :
                          'bg-[var(--error-surface)] text-[var(--error-text)]'
                        }`}
                      >
                        {r.isPresent ? '✓' : r.isExcused ? 'J' : '✗'}
                      </div>
                    ))}
                    {progress.attendance.records.length === 0 && (
                      <p className="text-sm text-muted-foreground">Sin registros de asistencia</p>
                    )}
                  </div>
                  <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-[var(--success)] border border-[var(--success-foreground)]/30" /> Presente</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-[var(--warning)] border border-[var(--warning-foreground)]/30" /> Justificado</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-[var(--error-surface)] border border-[var(--error-text)]/30" /> Ausente</span>
                  </div>
                </div>
              </>
            ) : (
              <div role="alert" className="space-y-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">{progressError || "No se pudo cargar el progreso."}</p>
                <Button type="button" variant="outline" onClick={() => void reloadProgress()}>Reintentar</Button>
              </div>
            )}
          </div>
        ) : selectedModule ? (
          <div className="space-y-5">
            <div id="contenido-semana" tabIndex={-1} aria-labelledby="titulo-semana" className="scroll-mt-5 rounded-xl bg-muted/65 p-4 focus-visible:outline-2 focus-visible:outline-primary sm:p-5">
              {selectedModuleIndex >= 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    {formatModuleLabel(selectedModule, selectedModuleIndex, modules).eyebrow}
                  </span>
                  {selectedModule.sessions?.[0]?.date && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                      <CalendarDays className="size-3.5" aria-hidden="true" />
                      {new Date(selectedModule.sessions[0].date).toLocaleDateString("es-PE", {
                        weekday: "short",
                        day: "2-digit",
                        month: "short",
                        timeZone: CAMPUS_TIME_ZONE,
                      })}
                    </span>
                  )}
                </div>
              )}
              <h2 id="titulo-semana" className="break-words text-xl font-bold tracking-tight sm:text-2xl">{cleanAcademicTitle(selectedModule.title, cohort, selectedModule.title)}</h2>
              {selectedModule.description && <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground sm:text-base">{selectedModule.description}</p>}
              {progressError && <p role="alert" className="mt-3 text-sm text-destructive">{progressError}</p>}
            </div>

            {/* Materiales */}
            <section id="materiales-curso" tabIndex={-1} aria-labelledby="materiales-titulo" className="scroll-mt-5">
              <h3 id="materiales-titulo" className="mb-3 flex items-center gap-2 text-base font-semibold">
                <Download className="size-5 text-primary" aria-hidden="true" /> Material de estudio
              </h3>
              {!selectedModule.materials?.length ? (
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No hay materiales de estudio.</p>
              ) : (
                <div className="space-y-2.5">
                  {selectedModule.materials?.map((mat: Material) => {
                    const completed = completionByMaterial.has(mat.id);
                    const current = resumeMaterialId === mat.id && !completed;
                    return (
                      <div key={mat.id} id={`material-${mat.id}`} tabIndex={-1} className={`flex scroll-mt-5 flex-col gap-3 rounded-xl border p-3 focus:outline-2 focus:outline-primary sm:flex-row sm:items-center sm:justify-between ${current ? "border-primary/45 bg-primary/5" : "border-border"}`}>
                        <a href={resolveFileUrl(mat.fileUrl)} target="_blank" rel="noreferrer" className="flex min-h-11 min-w-0 items-center gap-3 rounded-md hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-info text-info-foreground"><FileText aria-hidden="true" className="size-5" /></span>
                          <span className="min-w-0">
                            {current && <span className="block text-xs font-semibold text-primary">Siguiente material pendiente</span>}
                            <span className="block break-words text-sm font-semibold">{mat.title}</span>
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">{mat.type}<ExternalLink aria-hidden="true" className="size-3" /></span>
                          </span>
                        </a>
                        <Button type="button" variant="outline" aria-pressed={completed} className={`min-h-10 justify-start gap-2 sm:shrink-0 [&_svg]:size-4 ${completed ? "border-success-foreground/20 bg-success text-success-foreground" : ""}`} onClick={() => toggleMaterial(mat.id)}>
                          {completed ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />} {completed ? "Completado" : "Marcar como completado"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <div className="flex flex-col justify-between gap-3 border-t border-border/50 pt-5 sm:flex-row">
              <Button type="button" variant="outline" className="gap-2" disabled={selectedModuleIndex <= 0} onClick={() => openModule(modules[selectedModuleIndex - 1])}>
                <ArrowLeft className="h-4 w-4" /> Módulo anterior
              </Button>
              <Button type="button" className="gap-2" disabled={selectedModuleIndex < 0 || selectedModuleIndex >= modules.length - 1} onClick={() => openModule(modules[selectedModuleIndex + 1])}>
                Siguiente módulo <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}

      </div>}

      <div aria-label="Gestiones del curso" className="flex flex-wrap gap-2 border-t pt-4 lg:col-span-2 [&_a]:gap-2 [&_button]:gap-2 [&_svg]:size-4">
        <Button asChild variant="ghost"><Link href="/dashboard/calendar"><CalendarDays aria-hidden="true" />Calendario</Link></Button>
        <Button variant="ghost" onClick={handleDownloadAcademicRecord}><Printer aria-hidden="true" />Constancia / Boleta PDF</Button>
        <Button variant="ghost" onClick={() => setIsEvaluateOpen(true)}>Evaluar docente</Button>
      </div>

      {isEvaluateOpen && (
        <EvaluateTeacherModal
          isOpen
          onClose={() => setIsEvaluateOpen(false)}
          cohort={cohort}
        />
      )}
    </div>
  );
}
