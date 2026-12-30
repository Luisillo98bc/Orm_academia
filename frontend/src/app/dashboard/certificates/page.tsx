"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { downloadApiFile, fetchApi, getErrorMessage } from "@/lib/api";
import { ACADEMY_NAME } from "@/lib/brand";
import { usePublicBrand } from "@/components/brand-logo";
import { CertificateDiploma } from "@/components/certificate-diploma";
import {
  Loader2,
  Award,
  Search,
  ExternalLink,
  Plus,
  CheckCircle2,
  AlertCircle,
  FileText,
  Users,
  Calendar,
  Download,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/dashboard/page-header";
import type { CertificateTemplateSettings, PlatformSettings } from "@/types/domain";
import { toast } from "sonner";

interface Certificate {
  id: string;
  code: string;
  issueDate: string;
  type?: "COMPLETION" | "GRADES";
  finalGrade?: number | null;
  enrollment: {
    user: { id: string; firstName: string; lastName: string; email: string };
    cohort: {
      name: string;
      course: { id: string; name: string; code: string };
    };
  };
  issuer?: { firstName: string; lastName: string } | null;
}

interface PendingEnrollment {
  id: string;
  user: { id: string; firstName: string; lastName: string; email: string };
  cohort: {
    name: string;
    course: { id: string; name: string; code: string };
  };
  completedAt: string;
}

interface ManualEnrollmentOption {
  id: string;
  status: string;
  enrolledAt?: string;
  completedAt?: string | null;
  user: { id: string; firstName: string; lastName: string; email: string };
  cohort: {
    id: string;
    name: string;
    endDate?: string;
    course: { id: string; name: string; code: string };
  };
  certificates: Array<{ id: string; code: string; type: "COMPLETION" | "GRADES" | string }>;
}

const defaultTemplate: CertificateTemplateSettings = {
  version: "v2",
  primaryColor: "#064883",
  academyLabel: ACADEMY_NAME,
  completionTitle: "CERTIFICADO DE FINALIZACIÓN",
  gradesTitle: "CERTIFICADO DE NOTAS",
  signerName: "",
  signatureLabel: "Director Académico",
  signatureImageUrl: "",
  signatureScale: 135,
  autoIssueEnabled: false,
};

export default function CertificatesAdminPage() {
  const brand = usePublicBrand();
  const [loading, setLoading] = useState(true);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [pending, setPending] = useState<PendingEnrollment[]>([]);
  const [manualEnrollments, setManualEnrollments] = useState<ManualEnrollmentOption[]>([]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"issued" | "pending">("issued");
  const [issuing, setIssuing] = useState<string | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [success, setSuccess] = useState("");
  const [lastIssuedCode, setLastIssuedCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [certificateType, setCertificateType] = useState<"COMPLETION" | "GRADES">("COMPLETION");
  const [template, setTemplate] = useState<CertificateTemplateSettings>(defaultTemplate);
  const [cohortFilter, setCohortFilter] = useState("");

  // Manual issuance modal state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualSearch, setManualSearch] = useState("");
  const [manualCohortFilter, setManualCohortFilter] = useState("");
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState("");
  const [manualType, setManualType] = useState<"COMPLETION" | "GRADES">("COMPLETION");
  const [manualForce, setManualForce] = useState(true);
  const [manualFinalGrade, setManualFinalGrade] = useState("");
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [certsRes, pendingRes, settingsRes] = await Promise.all([
        fetchApi("/certificates"),
        fetchApi("/certificates/pending"),
        fetchApi("/settings").catch(() => null),
      ]);
      setCertificates(certsRes.data || []);
      setPending(pendingRes.data || []);
      const loadedTemplate = (settingsRes as PlatformSettings | null)?.certificateTemplate;
      if (loadedTemplate) {
        setTemplate({ ...defaultTemplate, ...loadedTemplate });
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al cargar datos"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const openManualModal = async () => {
    setManualOpen(true);
    setManualError("");
    setManualSearch("");
    setManualCohortFilter("");
    setSelectedEnrollmentId("");
    setManualType(certificateType);
    setManualForce(true);
    setManualFinalGrade("");
    setManualLoading(true);
    try {
      const res = await fetchApi("/certificates/enrollments");
      setManualEnrollments(res.data || []);
    } catch (err: unknown) {
      setManualError(getErrorMessage(err, "No se pudieron cargar las matrículas disponibles"));
    } finally {
      setManualLoading(false);
    }
  };

  const handleToggleAutoIssue = async () => {
    const nextValue = !template.autoIssueEnabled;
    setTogglingAuto(true);
    setError("");
    try {
      const updatedTemplate: CertificateTemplateSettings = {
        ...template,
        autoIssueEnabled: nextValue,
      };
      await fetchApi("/settings", {
        method: "PATCH",
        body: JSON.stringify({ certificateTemplate: updatedTemplate }),
      });
      setTemplate(updatedTemplate);
      toast.success(
        nextValue
          ? "Emisión automática habilitada"
          : "Modo manual activo: los certificados no se emitirán automáticamente",
      );
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "No se pudo actualizar el modo de emisión"));
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleIssue = async (enrollmentId: string) => {
    setIssuing(enrollmentId);
    setError("");
    setSuccess("");
    setLastIssuedCode(null);
    try {
      const res = await fetchApi("/certificates/manual", {
        method: "POST",
        body: JSON.stringify({ enrollmentId, certificateType }),
      });
      const issuedCode = res?.data?.code as string | undefined;
      setSuccess(
        issuedCode
          ? `Certificado ${issuedCode} emitido exitosamente.`
          : "Certificado emitido exitosamente.",
      );
      if (issuedCode) setLastIssuedCode(issuedCode);
      await loadData();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al emitir certificado"));
    } finally {
      setIssuing(null);
    }
  };

  const handleManualModalSubmit = async () => {
    if (!selectedEnrollmentId) {
      setManualError("Selecciona un estudiante matriculado para emitir el certificado.");
      return;
    }

    let parsedGrade: number | undefined;
    if (manualType === "GRADES" && manualFinalGrade.trim() !== "") {
      const num = Number(manualFinalGrade.replace(",", "."));
      if (!Number.isFinite(num) || num < 0 || num > 20) {
        setManualError("La nota final debe ser un número entre 0 y 20.");
        return;
      }
      parsedGrade = num;
    }

    setManualSubmitting(true);
    setManualError("");
    setError("");
    setSuccess("");
    setLastIssuedCode(null);
    try {
      const res = await fetchApi("/certificates/manual", {
        method: "POST",
        body: JSON.stringify({
          enrollmentId: selectedEnrollmentId,
          certificateType: manualType,
          force: manualForce,
          ...(parsedGrade !== undefined ? { finalGrade: parsedGrade } : {}),
        }),
      });
      const issuedCode = res?.data?.code as string | undefined;
      setManualOpen(false);
      setSuccess(
        issuedCode
          ? `Certificado ${issuedCode} emitido manualmente.`
          : "Certificado emitido manualmente.",
      );
      if (issuedCode) setLastIssuedCode(issuedCode);
      toast.success("Certificado emitido correctamente");
      setTab("issued");
      await loadData();
    } catch (err: unknown) {
      setManualError(getErrorMessage(err, "No se pudo emitir el certificado"));
    } finally {
      setManualSubmitting(false);
    }
  };

  const filteredCerts = certificates.filter((c) => {
    if (cohortFilter && c.enrollment.cohort.name !== cohortFilter) return false;
    const term = search.toLowerCase();
    return (
      c.code.toLowerCase().includes(term) ||
      c.enrollment.user.firstName.toLowerCase().includes(term) ||
      c.enrollment.user.lastName.toLowerCase().includes(term) ||
      c.enrollment.user.email.toLowerCase().includes(term) ||
      c.enrollment.cohort.course.name.toLowerCase().includes(term)
    );
  });

  const filteredPending = pending.filter((p) => {
    if (cohortFilter && p.cohort.name !== cohortFilter) return false;
    const term = search.toLowerCase();
    return (
      p.user.firstName.toLowerCase().includes(term) ||
      p.user.lastName.toLowerCase().includes(term) ||
      p.user.email.toLowerCase().includes(term) ||
      p.cohort.course.name.toLowerCase().includes(term)
    );
  });

  const manualCohortOptions = useMemo(
    () => Array.from(new Set(manualEnrollments.map((item) => item.cohort.name))).sort(),
    [manualEnrollments],
  );

  const filteredManualEnrollments = useMemo(() => {
    const term = manualSearch.trim().toLowerCase();
    return manualEnrollments.filter((item) => {
      if (manualCohortFilter && item.cohort.name !== manualCohortFilter) return false;
      if (!term) return true;
      const fullName = `${item.user.firstName} ${item.user.lastName}`.toLowerCase();
      return (
        fullName.includes(term) ||
        item.user.email.toLowerCase().includes(term) ||
        item.cohort.course.name.toLowerCase().includes(term) ||
        item.cohort.name.toLowerCase().includes(term)
      );
    });
  }, [manualEnrollments, manualCohortFilter, manualSearch]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-muted-foreground animate-pulse">
          Cargando certificados...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-12">
      <PageHeader
        eyebrow="Cierre académico"
        title="Gestión de certificados"
        description="Emite manualmente certificados oficiales con QR y administra la plantilla institucional."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild className="gap-2">
              <Link href="/dashboard/settings?tab=certificates">
                <Settings2 className="h-4 w-4" />
                Personalizar plantilla
              </Link>
            </Button>
            <Button onClick={() => void openManualModal()} className="gap-2">
              <Plus className="h-4 w-4" />
              Emitir certificado manualmente
            </Button>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-card p-5 shadow-[var(--shadow-raised)]">
          <div className="rounded-full bg-[var(--success)] p-3">
            <FileText className="h-5 w-5 text-[var(--success-foreground)]" />
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums">{certificates.length}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Emitidos
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-card p-5 shadow-[var(--shadow-raised)]">
          <div className="rounded-full bg-[var(--warning)] p-3">
            <Users className="h-5 w-5 text-[var(--warning-foreground)]" />
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums">{pending.length}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Pendientes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-card p-5 shadow-[var(--shadow-raised)]">
          <div className="rounded-full bg-primary/10 p-3">
            <Calendar className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums">
              {
                certificates.filter((c) => {
                  const d = new Date(c.issueDate);
                  const now = new Date();
                  return (
                    d.getMonth() === now.getMonth() &&
                    d.getFullYear() === now.getFullYear()
                  );
                }).length
              }
            </p>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Este Mes
            </p>
          </div>
        </div>
      </div>

      {/* Manual vs Auto Issuance Control Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 rounded-lg p-2 ${
              template.autoIssueEnabled
                ? "bg-[var(--warning)] text-[var(--warning-foreground)]"
                : "bg-[var(--info)] text-[var(--info-foreground)]"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {template.autoIssueEnabled
                ? "Emisión automática habilitada"
                : "Solo emisión manual activa (sin generación automática)"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {template.autoIssueEnabled
                ? "El sistema emite certificados automáticamente cuando finaliza una cohorte aprobada. Puedes desactivarlo para controlar cada emisión manualmente."
                : "Los certificados no se generan en segundo plano ni por solicitud automática del estudiante; solo se emiten cuando administración los aprueba manualmente."}
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={togglingAuto}
          onClick={() => void handleToggleAutoIssue()}
          className="shrink-0"
        >
          {togglingAuto ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null}
          {template.autoIssueEnabled ? "Cambiar a solo manual" : "Activar automática"}
        </Button>
      </div>

      {/* Alerts */}
      {success && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--success-foreground)]/20 bg-[var(--success)] p-4 text-[var(--success-foreground)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <p className="text-sm font-medium">{success}</p>
          </div>
          {lastIssuedCode && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 border-[var(--success-foreground)]/30 bg-white/80 text-[#0C1424] hover:bg-white"
                onClick={() =>
                  window.open(`/verify/${encodeURIComponent(lastIssuedCode)}`, "_blank", "noopener,noreferrer")
                }
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Ver diploma
              </Button>
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  void downloadApiFile(
                    `/certificates/${encodeURIComponent(lastIssuedCode)}/pdf`,
                    `certificado-${lastIssuedCode}.pdf`,
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Descargar PDF
              </Button>
            </div>
          )}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[var(--error-text)]/20 bg-[var(--error-surface)] p-4 text-[var(--error-text)]"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* Live Ceremonial Template Preview */}
      <details open className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <summary className="cursor-pointer select-none text-sm font-semibold text-primary">
          Consultar vista previa de la plantilla
        </summary>
        <div className="mt-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold">
                <Award className="h-4 w-4 text-primary" />
                Vista previa de plantilla oficial
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Así se generará el diploma PDF y la página de verificación QR con los datos reales del estudiante.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCertificateType("COMPLETION")}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    certificateType === "COMPLETION"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Finalización
                </button>
                <button
                  type="button"
                  onClick={() => setCertificateType("GRADES")}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    certificateType === "GRADES"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Notas
                </button>
              </div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                Plantilla {template.version || "v2"}
              </span>
            </div>
          </div>

          <div className="mx-auto max-w-3xl">
            <CertificateDiploma
              variant="preview"
              brand={brand}
              academyName={template.academyLabel || ACADEMY_NAME}
              type={certificateType}
              title={
                certificateType === "GRADES"
                  ? template.gradesTitle || "CERTIFICADO DE NOTAS"
                  : template.completionTitle || "CERTIFICADO DE FINALIZACIÓN"
              }
              studentName="Valeria Mendoza Ríos"
              courseName="Python Game Lab"
              cohortName="Cohorte Verano 2027"
              durationHours={36}
              finalGrade={certificateType === "GRADES" ? 18.75 : null}
              attendanceRate={certificateType === "GRADES" ? 96 : null}
              code="CERT-2027-DEMO"
              issueDateLabel="1 de marzo de 2027"
              signerName={template.signerName}
              signatureLabel={template.signatureLabel || "Director Académico"}
              signatureImageUrl={template.signatureImageUrl}
              signatureScale={template.signatureScale}
              primaryColor={template.primaryColor || "#064883"}
            />
          </div>
        </div>
      </details>

      {/* Tabs + Search */}
      <p className="workspace-note">
        Usa <strong>Emitir certificado manualmente</strong> para generar un diploma a cualquier estudiante matriculado, o revisa aquí los emitidos y las matrículas finalizadas pendientes.
      </p>
      <label className="workspace-toolbar text-sm">
        Filtrar por edición
        <select
          aria-label="Filtrar certificados por edición"
          value={cohortFilter}
          onChange={(event) => setCohortFilter(event.target.value)}
          className="rounded-lg border border-border bg-background px-3 py-2"
        >
          <option value="">Todas las ediciones</option>
          {Array.from(
            new Set([
              ...certificates.map((c) => c.enrollment.cohort.name),
              ...pending.map((p) => p.cohort.name),
            ]),
          )
            .sort()
            .map((name) => (
              <option key={name}>{name}</option>
            ))}
        </select>
      </label>

      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex gap-2">
          <Button
            variant={tab === "issued" ? "default" : "outline"}
            onClick={() => setTab("issued")}
            className="gap-2"
          >
            <Award className="h-4 w-4" />
            Emitidos ({certificates.length})
          </Button>
          <Button
            variant={tab === "pending" ? "default" : "outline"}
            onClick={() => setTab("pending")}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Pendientes ({pending.length})
          </Button>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Plantilla
            <select
              aria-label="Tipo de certificado"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
              value={certificateType}
              onChange={(event) =>
                setCertificateType(event.target.value as "COMPLETION" | "GRADES")
              }
            >
              <option value="COMPLETION">Finalización</option>
              <option value="GRADES">Notas</option>
            </select>
          </label>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar..."
              className="pl-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table — Issued Certificates */}
      {tab === "issued" && (
        <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xs">
          <div className="overflow-x-auto">
            <table data-mobile-records className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 bg-muted/30">
                  <th className="p-4 text-left font-semibold">Código</th>
                  <th className="p-4 text-left font-semibold">Estudiante</th>
                  <th className="p-4 text-left font-semibold">Curso</th>
                  <th className="p-4 text-left font-semibold">Edición</th>
                  <th className="p-4 text-left font-semibold">Tipo</th>
                  <th className="p-4 text-left font-semibold">Emisión</th>
                  <th className="p-4 text-left font-semibold">Emitido por</th>
                  <th className="p-4 text-left font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredCerts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-muted-foreground">
                      No se encontraron certificados. Usa el botón{" "}
                      <strong>Emitir certificado manualmente</strong> para generar el primero.
                    </td>
                  </tr>
                ) : (
                  filteredCerts.map((cert) => (
                    <tr
                      key={cert.id}
                      className="border-b border-border/30 transition-colors last:border-0 hover:bg-muted/20"
                    >
                      <td data-label="Código" className="p-4">
                        <span className="rounded-md bg-primary/10 px-2 py-1 font-mono text-xs font-semibold text-primary">
                          {cert.code}
                        </span>
                      </td>
                      <td data-label="Estudiante" className="p-4">
                        <p className="font-medium">
                          {cert.enrollment.user.firstName} {cert.enrollment.user.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {cert.enrollment.user.email}
                        </p>
                      </td>
                      <td data-label="Curso" className="p-4 font-medium">
                        {cert.enrollment.cohort.course.name}
                      </td>
                      <td data-label="Edición" className="p-4 text-muted-foreground">
                        {cert.enrollment.cohort.name}
                      </td>
                      <td data-label="Tipo" className="p-4">
                        <span className="inline-flex rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-xs font-medium">
                          {cert.type === "GRADES" ? "Notas" : "Finalización"}
                        </span>
                      </td>
                      <td data-label="Emisión" className="p-4 text-muted-foreground">
                        {new Date(cert.issueDate).toLocaleDateString("es-ES")}
                      </td>
                      <td data-label="Emitido por" className="p-4 text-muted-foreground">
                        {cert.issuer
                          ? `${cert.issuer.firstName} ${cert.issuer.lastName}`
                          : "Automático"}
                      </td>
                      <td data-label="Acciones" className="p-4">
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-primary"
                            onClick={() =>
                              window.open(
                                `/verify/${encodeURIComponent(cert.code)}`,
                                "_blank",
                                "noopener,noreferrer",
                              )
                            }
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Ver
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-[var(--success-foreground)]"
                            onClick={() =>
                              void downloadApiFile(
                                `/certificates/${encodeURIComponent(cert.code)}/pdf`,
                                `certificado-${cert.code}.pdf`,
                              )
                            }
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Table — Pending Enrollments */}
      {tab === "pending" && (
        <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xs">
          <div className="overflow-x-auto">
            <table data-mobile-records className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 bg-muted/30">
                  <th className="p-4 text-left font-semibold">Estudiante</th>
                  <th className="p-4 text-left font-semibold">Curso</th>
                  <th className="p-4 text-left font-semibold">Edición</th>
                  <th className="p-4 text-left font-semibold">Completado</th>
                  <th className="p-4 text-left font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredPending.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      No hay matrículas completadas pendientes. Puedes emitir un certificado manualmente a cualquier estudiante activo desde{" "}
                      <button
                        type="button"
                        onClick={() => void openManualModal()}
                        className="font-semibold text-primary underline underline-offset-2"
                      >
                        Emitir certificado manualmente
                      </button>
                      .
                    </td>
                  </tr>
                ) : (
                  filteredPending.map((enr) => (
                    <tr
                      key={enr.id}
                      className="border-b border-border/30 transition-colors last:border-0 hover:bg-muted/20"
                    >
                      <td data-label="Estudiante" className="p-4">
                        <p className="font-medium">
                          {enr.user.firstName} {enr.user.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground">{enr.user.email}</p>
                      </td>
                      <td data-label="Curso" className="p-4 font-medium">
                        {enr.cohort.course.name}
                      </td>
                      <td data-label="Edición" className="p-4 text-muted-foreground">
                        {enr.cohort.name}
                      </td>
                      <td data-label="Completado" className="p-4 text-muted-foreground">
                        {enr.completedAt
                          ? new Date(enr.completedAt).toLocaleDateString("es-ES")
                          : "—"}
                      </td>
                      <td data-label="Acciones" className="p-4">
                        <Button
                          size="sm"
                          className="gap-2"
                          disabled={issuing === enr.id}
                          onClick={() => void handleIssue(enr.id)}
                        >
                          {issuing === enr.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Award className="h-3.5 w-3.5" />
                          )}
                          Emitir Certificado
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Certificate Issuance Modal */}
      {manualOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-cert-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Emisión administrativa
                </p>
                <h2 id="manual-cert-modal-title" className="mt-0.5 text-lg font-bold text-foreground">
                  Emitir certificado manualmente
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Selecciona una matrícula activa o completada para generar su diploma oficial con QR sin esperar la emisión automática.
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar modal"
                onClick={() => setManualOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {manualError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-[var(--error-text)]/25 bg-[var(--error-surface)] p-3 text-xs text-[var(--error-text)]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{manualError}</span>
                </div>
              )}

              {/* Certificate type selector */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    manualType === "COMPLETION"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="manualCertType"
                    value="COMPLETION"
                    checked={manualType === "COMPLETION"}
                    onChange={() => setManualType("COMPLETION")}
                    className="mt-1 accent-primary"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Certificado de Finalización</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Acredita la culminación del curso y marca la matrícula como completada.
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    manualType === "GRADES"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="manualCertType"
                    value="GRADES"
                    checked={manualType === "GRADES"}
                    onChange={() => setManualType("GRADES")}
                    className="mt-1 accent-primary"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Certificado de Notas</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Incluye la nota final y el porcentaje de asistencia en el diploma.
                    </span>
                  </span>
                </label>
              </div>

              {/* Filter enrollments */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-enroll-search">Buscar estudiante o curso</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="manual-enroll-search"
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Nombre, correo o curso..."
                      className="pl-9"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-cohort-filter">Filtrar por edición</Label>
                  <select
                    id="manual-cohort-filter"
                    value={manualCohortFilter}
                    onChange={(e) => setManualCohortFilter(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">Todas las ediciones</option>
                    {manualCohortOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Enrollment picker */}
              <div className="space-y-2">
                <Label>Selecciona el estudiante matriculado ({filteredManualEnrollments.length})</Label>
                {manualLoading ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-border py-10 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Cargando matrículas...
                  </div>
                ) : filteredManualEnrollments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                    No hay matrículas activas o completadas que coincidan con el filtro.
                  </div>
                ) : (
                  <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border">
                    {filteredManualEnrollments.map((item) => {
                      const alreadyHasType = item.certificates.some((c) => c.type === manualType);
                      const isSelected = selectedEnrollmentId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={alreadyHasType}
                          onClick={() => setSelectedEnrollmentId(item.id)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            alreadyHasType
                              ? "cursor-not-allowed bg-muted/40 opacity-60"
                              : isSelected
                                ? "bg-primary/10"
                                : "hover:bg-muted/30"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {item.user.firstName} {item.user.lastName}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {item.user.email} · {item.cohort.course.name} ({item.cohort.name})
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                item.status === "COMPLETED"
                                  ? "bg-[var(--success)] text-[var(--success-foreground)]"
                                  : "bg-[var(--info)] text-[var(--info-foreground)]"
                              }`}
                            >
                              {item.status === "COMPLETED" ? "Completada" : "Activa"}
                            </span>
                            {alreadyHasType && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                Ya emitido
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Admin direct issuance toggle + optional grade */}
              <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={manualForce}
                    onChange={(e) => setManualForce(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    <span className="block font-semibold text-foreground">
                      Emisión directa de administrador
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Permite emitir el certificado de inmediato sin esperar la fecha de cierre de la cohorte ni requisitos automáticos.
                    </span>
                  </span>
                </label>

                {manualType === "GRADES" && manualForce && (
                  <div className="space-y-1.5 pt-1">
                    <Label htmlFor="manual-final-grade">
                      Nota final manual (opcional, 0 a 20)
                    </Label>
                    <Input
                      id="manual-final-grade"
                      type="number"
                      min={0}
                      max={20}
                      step="0.01"
                      value={manualFinalGrade}
                      onChange={(e) => setManualFinalGrade(e.target.value)}
                      placeholder="Déjalo vacío para usar el promedio calculado del aula"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                  <span>
                    Firmante configurado:{" "}
                    <strong className="text-foreground">
                      {template.signerName?.trim()
                        ? `${template.signerName.trim()} (${template.signatureLabel || "Director Académico"})`
                        : template.signatureLabel || "Director Académico"}
                    </strong>
                  </span>
                  <Link
                    href="/dashboard/settings?tab=certificates"
                    className="font-semibold text-primary underline underline-offset-2"
                  >
                    Cambiar firmante o firma
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-6 py-4">
              <Button
                variant="outline"
                onClick={() => setManualOpen(false)}
                disabled={manualSubmitting}
              >
                Cancelar
              </Button>
              <Button
                onClick={() => void handleManualModalSubmit()}
                disabled={manualSubmitting || !selectedEnrollmentId}
                className="gap-2"
              >
                {manualSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Award className="h-4 w-4" />
                )}
                Emitir certificado
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
