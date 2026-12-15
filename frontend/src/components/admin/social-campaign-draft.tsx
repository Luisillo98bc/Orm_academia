"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { courseCampaignHref } from "@/lib/course-campaign";
import { getAcademicArea } from "@/lib/academic-colors";
import { getCohortImageUrl } from "@/lib/media";
import { getProgramProject } from "@/lib/program-projects";
import { downloadSocialAsset, drawSocialFrame, loadSocialImage, recordSocialVideo, socialFrameHeight, socialFrameWidth, type SocialVideoPlatform } from "@/lib/social-campaign-media";
import type { Cohort } from "@/types/domain";

const networks = {
  facebook: { name: "Facebook", uploadUrl: "https://www.facebook.com/", footer: "Solicita información sobre esta edición" },
  instagram: { name: "Instagram", uploadUrl: "https://www.instagram.com/", footer: "Consulta desde nuestro perfil" },
  tiktok: { name: "TikTok", uploadUrl: "https://www.tiktok.com/upload", footer: "Detalles en el enlace del perfil" },
};

interface CampaignPhoto {
  name: string;
  url: string;
}

function defaultCaption(cohort: Cohort, platform: SocialVideoPlatform) {
  const name = cohort.course?.name || cohort.name;
  const schedule = cohort.schedule ? `\nHorario: ${cohort.schedule}` : "";
  const start = new Date(cohort.startDate);
  const date = Number.isNaN(start.getTime()) ? "" : `\nInicio: ${new Intl.DateTimeFormat("es-PE", { timeZone: "UTC", dateStyle: "long" }).format(start)}`;
  const courseTag = cohort.modality === "ONLINE" ? "#CursosOnline" : "#Cursos";
  if (platform === "tiktok") {
    return `¿Quieres aprender ${name}?\nTe contamos cuándo empieza, cuánto cuesta y cómo inscribirte.${date}${schedule}\n\nMira el enlace de nuestro perfil y déjanos tu número si quieres que te llamemos.\n\n#AprendeConNosotros ${courseTag}`;
  }
  const description = cohort.course?.description?.trim().slice(0, 500);
  return [`Inscripciones abiertas · ${name}`, description, `${cohort.name}${date}${schedule}`, "Solicita información desde el enlace de nuestro perfil.", `${courseTag} #FormaciónProfesional`].filter(Boolean).join("\n\n");
}

export function SocialCampaignDraft({ cohort, platform, active }: { cohort: Cohort; platform: SocialVideoPlatform; active: boolean }) {
  const network = networks[platform];
  const cover = getCohortImageUrl(cohort);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const objectUrls = useRef(new Set<string>());
  const recording = useRef<AbortController | null>(null);
  const [caption, setCaption] = useState(() => platform === "facebook" ? "" : defaultCaption(cohort, platform));
  const [extras, setExtras] = useState<CampaignPhoto[]>([]);
  const [seconds, setSeconds] = useState(3);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [renderedUrl, setRenderedUrl] = useState("");
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");

  const photos: CampaignPhoto[] = cover ? [{ name: "Imagen de la edición", url: cover }, ...extras] : extras;
  const photo = photos[index] ?? photos[0];
  const title = cohort.course?.name || cohort.name;
  const area = getAcademicArea(title);
  const project = getProgramProject(cohort.course?.code);
  const profileHref = courseCampaignHref(`/cohorts/${cohort.id}`, platform, true);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "");
  const profileUrl = siteUrl ? new URL(profileHref, siteUrl).href : profileHref;

  useEffect(() => {
    const urls = objectUrls.current;
    return () => {
      recording.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (!active || !playing || photos.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % photos.length), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [active, photos.length, playing, seconds]);

  useEffect(() => {
    if (!active || !photo?.url) return;
    let cancelled = false;
    loadSocialImage(photo.url).then((image) => {
      if (cancelled || !canvasRef.current) return;
      drawSocialFrame(canvasRef.current, image, { title, platform, edition: cohort.name, footer: network.footer, area });
      setRenderedUrl(photo.url);
      setPreviewError("");
    }).catch(() => {
      if (!cancelled) {
        setRenderedUrl("");
        setPreviewError("No se pudo cargar esta imagen. Puedes agregar una copia desde tu equipo.");
      }
    });
    return () => { cancelled = true; };
  }, [active, photo?.url, title, platform, cohort.name, network.footer, area]);

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    const count = 4 - extras.length;
    const accepted = selected.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 10 * 1024 * 1024).slice(0, count);
    const added = accepted.map((file) => {
      const url = URL.createObjectURL(file);
      objectUrls.current.add(url);
      return { name: file.name, url };
    });
    setError(accepted.length < selected.length ? "Puedes agregar hasta 4 fotos JPG, PNG o WebP de 10 MB cada una." : "");
    setExtras((current) => [...current, ...added]);
    if (added.length && photos.length) setPlaying(true);
  }

  function removePhoto(url: string) {
    setIndex(0);
    setExtras((current) => current.filter((image) => image.url !== url));
    objectUrls.current.delete(url);
    URL.revokeObjectURL(url);
  }

  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setError("");
      setNotice(success);
    } catch {
      setNotice("");
      setError("El navegador no dio acceso al portapapeles. Puedes seleccionar y copiar el contenido.");
    }
  }

  async function downloadVideo() {
    if (!photos.length || recording.current) return;
    const controller = new AbortController();
    recording.current = controller;
    setError("");
    setNotice("");
    setExporting(true);
    try {
      const images = await Promise.all(photos.map(({ url }) => loadSocialImage(url)));
      const video = await recordSocialVideo(images, { title, platform, edition: cohort.name, footer: network.footer, area }, seconds, controller.signal);
      if (!controller.signal.aborted) {
        const extension = video.type === "video/mp4" ? "mp4" : "webm";
        downloadSocialAsset(video, `${platform}-${cohort.id}.${extension}`);
        setNotice(extension === "mp4" ? "Video MP4 listo para subir." : "Video WebM descargado. Puedes abrirlo en tu editor y exportarlo a MP4 si lo requiere la red social.");
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "No se pudo exportar el video.");
    } finally {
      recording.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  function downloadImage() {
    canvasRef.current?.toBlob((blob) => {
      if (blob) downloadSocialAsset(blob, `${platform}-${cohort.id}-${index + 1}.jpg`);
    }, "image/jpeg", 0.92);
  }

  return (
    <section aria-label={`Borrador de ${network.name}`} className="grid gap-5 md:grid-cols-[minmax(0,220px)_1fr]">
      <div className="space-y-2">
        <canvas ref={canvasRef} width={socialFrameWidth} height={socialFrameHeight} className="mx-auto aspect-[9/16] w-full max-w-56 rounded-xl bg-muted" aria-label={`Vista previa vertical para ${network.name}`} />
        {photo && <p className="text-center text-xs text-muted-foreground">{index + 1} de {photos.length} · {photo.name}</p>}
        {previewError && <p role="alert" className="text-sm text-[var(--error-text)]">{previewError}</p>}
        {photos.length > 1 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setPlaying((value) => !value)}>{playing ? "Pausar fotos" : "Alternar fotos"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setIndex((current) => (current + 1) % photos.length)}>Siguiente foto</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!photo || renderedUrl !== photo.url} onClick={downloadImage}>Descargar JPG</Button>
          <Button size="sm" disabled={!photos.length || exporting} onClick={() => void downloadVideo()}>{exporting ? `Generando video (${photos.length * seconds} s)…` : "Descargar video"}</Button>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        {platform !== "facebook" && <>
        <div>
          <label htmlFor={`${platform}-campaign-caption`} className="mb-1.5 block text-sm font-semibold">Texto para {network.name}</label>
          <textarea id={`${platform}-campaign-caption`} rows={6} maxLength={2000} value={caption} onChange={(event) => setCaption(event.target.value)} className="w-full rounded-lg border border-input bg-background p-3 text-sm" />
          <Button size="sm" variant="outline" disabled={!caption.trim()} onClick={() => void copy(caption, "Texto copiado.")}>Copiar texto</Button>
        </div>
        <div>
          <p className="text-sm font-semibold">{platform === "instagram" ? "Enlace para el perfil o una historia" : "Enlace para el perfil"}</p>
          <a href={profileUrl} target="_blank" rel="noreferrer" className="block break-all text-sm text-primary underline">{profileUrl}</a>
          <Button size="sm" variant="ghost" onClick={() => void copy(profileUrl, "Enlace copiado.")}>Copiar enlace</Button>
          {project && (
            <Button asChild size="sm" variant="outline">
              <a href={project.videoUrl} download={`${project.file}-${platform}.mp4`}>Descargar demo del proyecto</a>
            </Button>
          )}
        </div>
        </>}
        <div className="space-y-2">
          <label htmlFor={`${platform}-campaign-photos`} className="block text-sm font-semibold">Fotos adicionales</label>
          <input id={`${platform}-campaign-photos`} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={extras.length >= 4 || exporting} onChange={addPhotos} className="w-full text-sm" />
          {extras.map((image) => <div key={image.url} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{image.name}</span><Button size="sm" variant="ghost" disabled={exporting} onClick={() => removePhoto(image.url)} aria-label={`Quitar ${image.name}`}>Quitar</Button></div>)}
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Segundos por foto
            <select className="rounded-lg border border-input bg-background p-1.5" value={seconds} disabled={exporting} onChange={(event) => setSeconds(Number(event.target.value))}>
              <option value={3}>3</option><option value={4}>4</option><option value={5}>5</option>
            </select>
          </label>
        </div>
        {notice && <p role="status" className="text-sm">{notice}</p>}
        {error && <p role="alert" className="text-sm text-[var(--error-text)]">{error}</p>}
        {platform !== "facebook" && <Button asChild variant="outline"><a href={network.uploadUrl} target="_blank" rel="noreferrer">Abrir {network.name}</a></Button>}
      </div>
    </section>
  );
}
