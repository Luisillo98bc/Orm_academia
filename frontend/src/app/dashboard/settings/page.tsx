"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Award, Building2, Globe2, ImagePlus, KeyRound, Loader2, Megaphone, Save, ShieldCheck, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { getMediaUrl } from "@/lib/media";
import { invalidateCatalogCache } from "@/lib/catalog-cache";
import { BRANDING_CHANGED } from "@/components/brand-logo";
import { CertificateDiploma } from "@/components/certificate-diploma";
import { LogoField } from "@/components/dashboard/logo-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CertificateTemplateSettings, PlatformSettings } from "@/types/domain";
import { WorkspaceTabs } from "@/components/dashboard/workspace-tabs";
import { PageHeader } from "@/components/dashboard/page-header";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { ACADEMY_NAME, VALECODE_ASSETS } from "@/lib/brand";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";

const emptySettings = {
  academyName: ACADEMY_NAME,
  legalName: "",
  taxId: "",
  tagline: "",
  description: "",
  logoUrl: String(VALECODE_ASSETS.light),
  darkLogoUrl: String(VALECODE_ASSETS.dark),
  faviconUrl: String(VALECODE_ASSETS.icon192),
  primaryColor: "#0C1424",
  whatsappNumber: "",
  yapeNumber: "",
  yapeHolder: "",
  plinNumber: "",
  plinHolder: "",
  supportEmail: "",
  salesEmail: "",
  address: "",
  facebookUrl: "",
  instagramUrl: "",
  linkedinUrl: "",
  youtubeUrl: "",
  tiktokUrl: "",
  xUrl: "",
  heroEyebrow: "",
  heroTitle: "",
  heroSubtitle: "",
  termsUrl: "",
  privacyUrl: "",
};

const defaultCertificateTemplate: CertificateTemplateSettings = {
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

const logoKeys = ["logoUrl", "darkLogoUrl"] as const;
type LogoKey = (typeof logoKeys)[number];
const maxSignatureBytes = 2 * 1024 * 1024;
const signatureMimeToExt: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
};

export default function SettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState(emptySettings);
  const [logoFiles, setLogoFiles] = useState<Partial<Record<LogoKey, File>>>({});
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<{ file: File; url: string } | null>(null);
  const [signatureError, setSignatureError] = useState("");
  const [initialTab, setInitialTab] = useState<string>("institution");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorSetup, setTwoFactorSetup] = useState<{ qrCodeDataUrl: string; secret: string } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [certificateTemplate, setCertificateTemplate] = useState<CertificateTemplateSettings>(defaultCertificateTemplate);
  const [previewCertType, setPreviewCertType] = useState<"COMPLETION" | "GRADES">("COMPLETION");
  const [saved, setSaved] = useState("");
  const current = JSON.stringify({ settings, certificateTemplate });
  const dirty = !!saved && (current !== saved || logoKeys.some((key) => logoFiles[key]) || Boolean(signatureFile));
  useUnsavedChanges(dirty, { title: "¿Salir sin guardar la configuración?", description: "Los cambios de esta pantalla se perderán. Guarda la configuración antes de salir para aplicarlos." });

  useEffect(() => {
    if (!signatureFile) return;
    const url = URL.createObjectURL(signatureFile);
    const frame = window.requestAnimationFrame(() => setSignaturePreview({ file: signatureFile, url }));
    return () => {
      window.cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [signatureFile]);

  useEffect(() => {
    fetchApi("/settings")
      .then((data: PlatformSettings) => {
        const requestedTab = new URLSearchParams(window.location.search).get("tab");
        if (requestedTab && ["institution", "certificates", "security", "website", "contact", "payments"].includes(requestedTab)) {
          setInitialTab(requestedTab);
        }
        const values = { ...emptySettings };
        for (const key of Object.keys(values) as Array<keyof typeof values>) {
          values[key] = String(data?.[key] || values[key] || "");
        }
        setSettings(values);
        const mergedTemplate = { ...defaultCertificateTemplate, ...(data?.certificateTemplate ?? {}) };
        setCertificateTemplate(mergedTemplate);
        setSaved(JSON.stringify({ settings: values, certificateTemplate: mergedTemplate }));
      })
      .catch(() => toast.error("No se pudo cargar la configuración"))
      .finally(() => setLoading(false));
    fetchApi("/auth/2fa/status")
      .then((data: { enabled?: boolean }) => setTwoFactorEnabled(Boolean(data?.enabled)))
      .catch(() => undefined);
  }, []);

  const update = (key: keyof typeof settings, value: string) => setSettings((current) => ({ ...current, [key]: value }));
  const setLogoUrl = (key: LogoKey, value: string) => {
    update(key, value);
    setLogoFiles((previous) => ({ ...previous, [key]: undefined }));
  };
  const setLogoFile = (key: LogoKey, file: File) => {
    update(key, "");
    setLogoFiles((previous) => ({ ...previous, [key]: file }));
  };
  const updateCertificateTemplate = <K extends keyof CertificateTemplateSettings>(
    key: K,
    value: CertificateTemplateSettings[K],
  ) => setCertificateTemplate((current) => ({ ...current, [key]: value }));

  const chooseSignatureFile = (file: File) => {
    const validMime = Object.hasOwn(signatureMimeToExt, file.type);
    const genericMime = !file.type || file.type === "application/octet-stream";
    if (!/\.(?:png|jpe?g)$/i.test(file.name) || (!validMime && !genericMime)) {
      setSignatureError("La firma debe ser una imagen PNG (recomendado con fondo transparente) o JPG.");
      return;
    }
    if (!file.size || file.size > maxSignatureBytes) {
      setSignatureError("La imagen de la firma debe pesar menos de 2 MB.");
      return;
    }
    setSignatureError("");
    setSignatureFile(file);
  };

  const clearSignature = () => {
    setSignatureError("");
    setSignatureFile(null);
    setSignaturePreview(null);
    updateCertificateTemplate("signatureImageUrl", "");
  };

  const activeSignaturePreviewSrc = signatureFile
    ? signaturePreview?.file === signatureFile
      ? signaturePreview.url
      : null
    : certificateTemplate.signatureImageUrl?.trim()
      ? getMediaUrl(certificateTemplate.signatureImageUrl.trim())
      : null;

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...settings, certificateTemplate };
      if (logoKeys.some((key) => logoFiles[key]) || signatureFile) {
        const form = new FormData();
        form.set("settings", JSON.stringify(payload));
        for (const key of logoKeys) {
          const file = logoFiles[key];
          if (file) form.set(key, file);
        }
        if (signatureFile) {
          form.set("signatureImage", signatureFile);
        }
        const updated = (await fetchApi("/settings/with-logos", { method: "PATCH", body: form })) as PlatformSettings;
        const logos = { logoUrl: updated.logoUrl ?? "", darkLogoUrl: updated.darkLogoUrl ?? "" };
        const nextTemplate: CertificateTemplateSettings = {
          ...certificateTemplate,
          ...(updated.certificateTemplate ?? {}),
        };
        setSettings((previous) => ({ ...previous, ...logos }));
        setCertificateTemplate(nextTemplate);
        setLogoFiles({});
        setSignatureFile(null);
        setSignaturePreview(null);
        setSaved(JSON.stringify({ settings: { ...settings, ...logos }, certificateTemplate: nextTemplate }));
      } else {
        await fetchApi("/settings", { method: "PATCH", body: JSON.stringify(payload) });
        setSaved(current);
      }
      invalidateCatalogCache("settings");
      window.dispatchEvent(new Event(BRANDING_CHANGED));
      router.refresh();
      toast.success("Configuración institucional actualizada");
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, "No se pudo guardar la configuración"));
    } finally {
      setSaving(false);
    }
  };

  const setupTwoFactor = async () => {
    setTwoFactorBusy(true);
    try {
      const data = await fetchApi("/auth/2fa/setup", { method: "POST" });
      setTwoFactorSetup(data);
      toast.success("Clave 2FA generada. Escanea el código con tu autenticador.");
    } catch {
      toast.error("No se pudo preparar la verificación 2FA");
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const enableTwoFactor = async () => {
    setTwoFactorBusy(true);
    try {
      await fetchApi("/auth/2fa/enable", { method: "POST", body: JSON.stringify({ code: twoFactorCode }) });
      setTwoFactorEnabled(true);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      toast.success("2FA activado para tu cuenta de administrador");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "El código 2FA no es válido");
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const disableTwoFactor = async () => {
    setTwoFactorBusy(true);
    try {
      await fetchApi("/auth/2fa/disable", { method: "POST", body: JSON.stringify({ code: twoFactorCode }) });
      setTwoFactorEnabled(false);
      setTwoFactorCode("");
      toast.success("2FA desactivado");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "El código 2FA no es válido");
    } finally {
      setTwoFactorBusy(false);
    }
  };

  if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  const field = (key: keyof typeof settings, label: string, placeholder = "", type = "text") => (
    <div className="space-y-2">
      <Label htmlFor={key} className="inline-flex items-center gap-2">{key === "whatsappNumber" && <WhatsAppLogo className="h-4 w-4" />}{label}</Label>
      <Input id={key} type={type} value={settings[key]} placeholder={placeholder} onChange={(event) => update(key, event.target.value)} />
    </div>
  );

  return (
    <div className="space-y-7 pb-16">
      <PageHeader eyebrow="Administración de la plataforma" title="Configuración institucional" description="Controla la identidad, los canales comerciales y el contenido principal de la web." actions={<Button onClick={save} disabled={saving} className="min-w-40">
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Guardar cambios
        </Button>} />
      <p role="status" className={`text-xs ${dirty ? "font-semibold text-[var(--warning-foreground)]" : "text-muted-foreground"}`}>{dirty ? "Tienes cambios sin guardar" : "Configuración guardada"}</p>

      <WorkspaceTabs label="Secciones de configuración" defaultValue={initialTab} tabs={[
        { id: "institution", label: "Institución", content: <section className="dashboard-panel p-6"><div className="mb-6 flex items-center gap-3"><Building2 className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Identidad institucional</h2><p className="text-sm text-muted-foreground">Información corporativa y recursos de marca.</p></div></div>
        <div className="grid gap-5 md:grid-cols-2">
          {field("academyName", "Nombre comercial", ACADEMY_NAME)}
          {field("legalName", "Razón social", "Empresa Educativa S.A.C.")}
          {field("taxId", "RUC / Identificación fiscal", "20123456789")}
          {field("tagline", "Eslogan", "Clases virtuales en vivo")}
          <LogoField id="logoUrl" label="Logo para modo claro" value={settings.logoUrl} file={logoFiles.logoUrl} disabled={saving}
            onUrlChange={(value) => setLogoUrl("logoUrl", value)} onFileChange={(file) => setLogoFile("logoUrl", file)} />
          <LogoField id="darkLogoUrl" label="Logo para modo oscuro" dark value={settings.darkLogoUrl} file={logoFiles.darkLogoUrl} disabled={saving}
            onUrlChange={(value) => setLogoUrl("darkLogoUrl", value)} onFileChange={(file) => setLogoFile("darkLogoUrl", file)} />
          {field("faviconUrl", "URL del favicon", "https://...")}
          <div className="space-y-2"><Label htmlFor="primaryColor">Color principal</Label><div className="flex gap-3"><Input id="primaryColor" type="color" value={settings.primaryColor || "#0C1424"} onChange={(event) => update("primaryColor", event.target.value)} className="w-16 p-1" /><Input value={settings.primaryColor} onChange={(event) => update("primaryColor", event.target.value)} /></div></div>
          <div className="space-y-2 md:col-span-2"><Label htmlFor="description">Descripción institucional</Label><textarea id="description" value={settings.description} onChange={(event) => update("description", event.target.value)} rows={4} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="Describe brevemente la academia y su propósito." /></div>
          <aside aria-label="Vista previa de identidad" className="rounded-xl border bg-background p-5 md:col-span-2" style={{ borderTop: `4px solid ${settings.primaryColor}` }}><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vista previa de identidad</p><h3 className="mt-3">{settings.academyName}</h3><p className="mt-1 text-sm text-muted-foreground">{settings.tagline || "Tu propuesta de formación"}</p><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{settings.description || "La descripción institucional aparecerá aquí."}</p></aside>
        </div>
      </section> },
        { id: "certificates", label: "Certificados", content: <section className="dashboard-panel p-6"><div className="mb-6 flex items-center gap-3"><Award className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Plantilla de certificados</h2><p className="text-sm text-muted-foreground">Personaliza el contenido visual que se usa en los certificados PDF.</p></div></div>
        <div className="grid gap-6 xl:grid-cols-[0.9fr_1.35fr] xl:items-start">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="certificatePrimaryColor">Color del certificado</Label><div className="flex gap-2"><Input id="certificatePrimaryColor" type="color" value={certificateTemplate.primaryColor} onChange={(event) => updateCertificateTemplate("primaryColor", event.target.value)} className="h-11 w-16 shrink-0 p-1" /><Input value={certificateTemplate.primaryColor} onChange={(event) => updateCertificateTemplate("primaryColor", event.target.value)} className="font-mono text-xs" aria-label="Código hexadecimal del color del certificado" /></div></div>
            <div className="space-y-2"><Label htmlFor="certificateAcademyLabel">Nombre institucional</Label><Input id="certificateAcademyLabel" value={certificateTemplate.academyLabel} onChange={(event) => updateCertificateTemplate("academyLabel", event.target.value)} /></div>
            <div className="space-y-2 md:col-span-2"><Label htmlFor="certificateCompletionTitle">Título de finalización</Label><Input id="certificateCompletionTitle" value={certificateTemplate.completionTitle} onChange={(event) => updateCertificateTemplate("completionTitle", event.target.value)} /></div>
            <div className="space-y-2 md:col-span-2"><Label htmlFor="certificateGradesTitle">Título de notas</Label><Input id="certificateGradesTitle" value={certificateTemplate.gradesTitle} onChange={(event) => updateCertificateTemplate("gradesTitle", event.target.value)} /></div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="certificateSignerName">Nombre del firmante</Label>
              <Input
                id="certificateSignerName"
                value={certificateTemplate.signerName ?? ""}
                placeholder="Ej. Ing. Luis Enrique Bautista Coz"
                onChange={(event) => updateCertificateTemplate("signerName", event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Puedes cambiar este nombre en cualquier momento si debe firmar otra persona distinta al administrador.
              </p>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="certificateSignatureLabel">Cargo del firmante</Label>
              <Input
                id="certificateSignatureLabel"
                value={certificateTemplate.signatureLabel}
                placeholder="Director Académico"
                onChange={(event) => updateCertificateTemplate("signatureLabel", event.target.value)}
              />
            </div>
            <fieldset className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-4 md:col-span-2" disabled={saving}>
              <legend className="px-1 text-sm font-semibold">Firma digital (imagen PNG o JPG)</legend>
              <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-[#D6CEBF] bg-[#FAF7F0] p-3 text-[#4D5660]">
                {activeSignaturePreviewSrc ? (
                  <Image
                    unoptimized
                    width={220}
                    height={72}
                    src={activeSignaturePreviewSrc}
                    alt="Vista previa de la firma digital"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <p className="text-center text-xs">
                    Sin imagen de firma cargada. El diploma mostrará la línea limpia lista para firma.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="certificateSignatureFile" className="inline-flex items-center gap-2">
                  <ImagePlus className="size-4" aria-hidden="true" /> Subir imagen de firma
                </Label>
                <Input
                  id="certificateSignatureFile"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => {
                    const selected = event.currentTarget.files?.[0];
                    if (selected) chooseSignatureFile(selected);
                    event.currentTarget.value = "";
                  }}
                />
                {(signatureFile || certificateTemplate.signatureImageUrl?.startsWith("storage://")) && (
                  <p className="break-all text-xs font-medium text-[var(--success-foreground)]">
                    {signatureFile?.name || "Firma guardada en el servidor"}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Sube la firma escaneada en PNG con fondo transparente (recomendado) o JPG de hasta 2 MB. Puedes reemplazarla o quitarla cuando cambie el firmante.
                </p>
                {signatureError && (
                  <p role="alert" className="text-xs font-medium text-[var(--error-text)]">
                    {signatureError}
                  </p>
                )}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <Label htmlFor="certificateSignatureScale">Tamaño de la firma</Label>
                    <span className="font-mono font-semibold text-primary">
                      {certificateTemplate.signatureScale ?? 135}%
                    </span>
                  </div>
                  <input
                    id="certificateSignatureScale"
                    type="range"
                    min={80}
                    max={220}
                    step={5}
                    value={certificateTemplate.signatureScale ?? 135}
                    onChange={(event) =>
                      updateCertificateTemplate("signatureScale", Number(event.target.value))
                    }
                    className="w-full accent-primary"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Ajusta la escala si tu imagen PNG tiene márgenes transparentes alrededor del trazo.
                  </p>
                </div>
                {(signatureFile || certificateTemplate.signatureImageUrl) && (
                  <Button type="button" variant="outline" size="sm" onClick={clearSignature}>
                    <X className="mr-1.5 size-4" aria-hidden="true" /> Quitar firma
                  </Button>
                )}
              </div>
            </fieldset>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-muted/30 p-3.5 text-sm md:col-span-2">
              <input
                type="checkbox"
                checked={Boolean(certificateTemplate.autoIssueEnabled)}
                onChange={(event) => updateCertificateTemplate("autoIssueEnabled", event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>
                <span className="block font-semibold text-foreground">Habilitar emisión automática</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Si está desactivado (recomendado), los certificados solo se emiten manualmente desde administración.
                </span>
              </span>
            </label>
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vista previa en vivo</p>
              <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewCertType("COMPLETION")}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${previewCertType === "COMPLETION" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
                >
                  Finalización
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCertType("GRADES")}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${previewCertType === "GRADES" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
                >
                  Notas
                </button>
              </div>
            </div>
            <CertificateDiploma
              variant="preview"
              academyName={certificateTemplate.academyLabel || ACADEMY_NAME}
              type={previewCertType}
              title={
                previewCertType === "GRADES"
                  ? certificateTemplate.gradesTitle || "CERTIFICADO DE NOTAS"
                  : certificateTemplate.completionTitle || "CERTIFICADO DE FINALIZACIÓN"
              }
              studentName="Valeria Mendoza Ríos"
              courseName="Desarrollo Web Fullstack con Python"
              cohortName="Cohorte Verano 2027"
              durationHours={36}
              finalGrade={previewCertType === "GRADES" ? 18.75 : null}
              attendanceRate={previewCertType === "GRADES" ? 96 : null}
              code="CERT-2027-DEMO"
              issueDateLabel="1 de marzo de 2027"
              signerName={certificateTemplate.signerName}
              signatureLabel={certificateTemplate.signatureLabel || "Director Académico"}
              signatureImageUrl={activeSignaturePreviewSrc || certificateTemplate.signatureImageUrl}
              signatureScale={certificateTemplate.signatureScale}
              primaryColor={certificateTemplate.primaryColor || "#064883"}
            />
          </div>
        </div>
      </section> },
        { id: "security", label: "Seguridad", content: <section className="dashboard-panel p-6"><div className="mb-6 flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Seguridad de administrador</h2><p className="text-sm text-muted-foreground">Protege tu acceso con un código temporal de Google Authenticator, Authy u otra aplicación TOTP.</p></div></div>
        <div className="flex flex-col gap-5 rounded-xl border border-border bg-muted/20 p-5 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3"><KeyRound className={`mt-0.5 h-5 w-5 ${twoFactorEnabled ? "text-emerald-600" : "text-[var(--warning-foreground)]"}`} /><div><p className="font-semibold">{twoFactorEnabled ? "Verificación 2FA activa" : "Verificación 2FA no configurada"}</p><p className="mt-1 text-sm text-muted-foreground">{twoFactorEnabled ? "Al iniciar sesión se solicitará un código de tu aplicación autenticadora." : "Recomendado para proteger pagos, usuarios, contratos y certificados."}</p></div></div>
          {!twoFactorEnabled && !twoFactorSetup && <Button onClick={() => void setupTwoFactor()} disabled={twoFactorBusy} className="shrink-0">Configurar 2FA</Button>}
          {twoFactorEnabled && <div className="flex flex-col gap-2 sm:flex-row"><Input inputMode="numeric" maxLength={6} value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Código actual" aria-label="Código actual de 2FA" /><Button variant="outline" onClick={() => void disableTwoFactor()} disabled={twoFactorBusy || twoFactorCode.length !== 6}>Desactivar</Button></div>}
        </div>
        {twoFactorSetup && <div className="mt-5 flex flex-col items-center gap-4 rounded-xl border border-primary/20 bg-primary/5 p-5 text-center sm:flex-row sm:items-start sm:text-left"><Image src={twoFactorSetup.qrCodeDataUrl} alt="Código QR para configurar 2FA" width={180} height={180} className="rounded-lg bg-white p-2" /><div className="space-y-3"><div><p className="font-semibold">1. Escanea el código QR</p><p className="text-sm text-muted-foreground">Después ingresa el código de seis dígitos que muestra tu aplicación.</p></div><p className="break-all rounded-lg bg-background p-3 font-mono text-xs text-muted-foreground">Clave manual: {twoFactorSetup.secret}</p><div className="flex gap-2"><Input inputMode="numeric" maxLength={6} value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Código de 6 dígitos" aria-label="Código para activar 2FA" /><Button onClick={() => void enableTwoFactor()} disabled={twoFactorBusy || twoFactorCode.length !== 6}>Activar</Button></div></div></div>}
      </section> },
        { id: "website", label: "Portada web", content: <section className="dashboard-panel p-6"><div className="mb-6 flex items-center gap-3"><Megaphone className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Mensaje comercial</h2><p className="text-sm text-muted-foreground">Contenido principal mostrado en la portada.</p></div></div>
        <div className="grid gap-5">
          {field("heroEyebrow", "Etiqueta superior", "Formación profesional en línea")}
          {field("heroTitle", "Título principal", "Aprende habilidades que puedes aplicar desde el primer día")}
          <div className="space-y-2"><Label htmlFor="heroSubtitle">Descripción principal</Label><textarea id="heroSubtitle" value={settings.heroSubtitle} onChange={(event) => update("heroSubtitle", event.target.value)} rows={3} className="w-full rounded-md border bg-background px-3 py-2 text-sm" /></div>
          <aside aria-label="Vista previa de portada" className="rounded-xl bg-muted/40 p-6"><p className="page-eyebrow">Vista previa · {settings.heroEyebrow}</p><h3 className="max-w-xl !text-2xl">{settings.heroTitle || "Título principal de la portada"}</h3><p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">{settings.heroSubtitle || "Descripción de tu propuesta educativa."}</p></aside>
        </div>
      </section> },
        { id: "contact", label: "Contacto y legal", content: <section className="dashboard-panel p-6"><div className="mb-6 flex items-center gap-3"><Globe2 className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Contacto, redes y legal</h2><p className="text-sm text-muted-foreground">Usados en la landing, prospectos y pie de página.</p></div></div>
        <div className="grid gap-5 md:grid-cols-2">
          {field("whatsappNumber", "WhatsApp comercial", "51987654321")}
          {field("salesEmail", "Correo comercial", "ventas@academia.com", "email")}
          {field("supportEmail", "Correo de soporte", "soporte@academia.com", "email")}
          {field("address", "Dirección", "Lima, Perú")}
          {field("facebookUrl", "Facebook", "https://facebook.com/...")}
          {field("instagramUrl", "Instagram", "https://instagram.com/...")}
          {field("linkedinUrl", "LinkedIn", "https://linkedin.com/company/...")}
          {field("youtubeUrl", "YouTube", "https://youtube.com/@...")}
          {field("tiktokUrl", "TikTok", "https://tiktok.com/@...")}
          {field("xUrl", "X (Twitter)", "https://x.com/...")}
          {field("termsUrl", "URL de términos", "https://...")}
          {field("privacyUrl", "URL de privacidad", "https://...")}
        </div>
      </section> },
        { id: "payments", label: "Pagos", content: <section className="dashboard-panel p-6">
          <div className="mb-6 flex items-start gap-3">
            <Wallet className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 className="font-semibold">Datos para transferencias</h2>
              <p className="text-sm text-muted-foreground">Registra el número sin espacios y el nombre del titular tal como aparece en cada billetera. Los alumnos los verán al elegir una transferencia con comprobante.</p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {field("yapeNumber", "Número de Yape", "", "tel")}
            {field("yapeHolder", "Titular de Yape")}
            {field("plinNumber", "Número de Plin", "", "tel")}
            {field("plinHolder", "Titular de Plin")}
          </div>
        </section> },
      ]} />
    </div>
  );
}
