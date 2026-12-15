"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/confirm-provider";
import { Input } from "@/components/ui/input";
import { fetchApi } from "@/lib/api";
import { getCohortImageUrl } from "@/lib/media";
import { SocialCampaignDraft } from "@/components/admin/social-campaign-draft";
import type { SocialVideoPlatform } from "@/lib/social-campaign-media";
import type { Cohort } from "@/types/domain";

interface CampaignPreview {
  message: string;
  academyUrl: string;
  cohortUrl: string;
  inquiryUrl: string;
  connected: boolean;
  status: "draft" | "pending" | "published";
  postUrl: string | null;
  canResolvePending?: boolean;
}

export function FacebookCampaignModal({ cohort, onClose }: { cohort: Cohort; onClose: () => void }) {
  const endpoint = `/prospects/facebook-campaigns/${cohort.id}`;
  const [preview, setPreview] = useState<CampaignPreview>();
  const [platform, setPlatform] = useState<SocialVideoPlatform>("facebook");
  const [facebookVideoOpen, setFacebookVideoOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [postId, setPostId] = useState("");
  const confirm = useConfirm();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const image = getCohortImageUrl(cohort);

  useEffect(() => {
    let active = true;
    fetchApi(endpoint).then((data: CampaignPreview) => {
      if (!active) return;
      setPreview(data);
      setMessage(data.message);
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : "No se pudo preparar la publicación.");
    });
    return () => { active = false; };
  }, [endpoint]);

  async function copy(value: string, success: string) {
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
    } catch {
      setError("No se pudo copiar. Puedes seleccionar el texto y los enlaces para copiarlos.");
    }
  }

  async function publish() {
    if (!preview?.connected || preview.status !== "draft" || !message.trim() || publishing) return;
    setPublishing(true);
    setConfirming(false);
    setError("");
    setNotice("");
    try {
      const result: { postUrl: string } = await fetchApi(endpoint, {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      setPreview({ ...preview, postUrl: result.postUrl, status: "published" });
      setNotice("Publicación enviada a Facebook.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo confirmar la publicación.");
      await fetchApi(endpoint).then((latest: CampaignPreview) => setPreview(latest)).catch(() => undefined);
    } finally {
      setPublishing(false);
    }
  }

  async function reviewPending(outcome?: "published" | "not_published") {
    if (!preview || publishing) return;
    if (outcome === "not_published" && !await confirm({
      title: "Liberar envío pendiente",
      description: "Confirma que revisaste la página de Facebook y que la publicación no aparece. Podrás volver a enviar el borrador.",
      confirmLabel: "Liberar después de verificar",
    })) return;
    setPublishing(true);
    setError("");
    setNotice("");
    try {
      if (!outcome) {
        setPreview(await fetchApi(endpoint));
        return;
      }
      const result: Pick<CampaignPreview, "status" | "postUrl"> = await fetchApi(`${endpoint}/pending`, {
        method: "PATCH",
        body: JSON.stringify({ outcome, ...(outcome === "published" ? { postId: postId.trim() } : {}) }),
      });
      setPreview({ ...preview, ...result, canResolvePending: false });
      setPostId("");
      setNotice(outcome === "published" ? "Publicación vinculada a la edición." : "Borrador disponible para volver a publicar.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo actualizar el envío pendiente.");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Modal title="Publicaciones de la edición" onClose={publishing ? () => undefined : onClose}>
      <div className="my-auto w-full max-w-3xl space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6">
        <header>
          <h2 className="text-xl font-bold">Publicaciones de la edición</h2>
          <p className="text-sm text-muted-foreground">{cohort.name}</p>
        </header>
        <div role="group" aria-label="Red social" className="flex flex-wrap gap-2 border-b border-border pb-3">
          {([ ["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"] ] as const).map(([id, label]) => (
            <Button key={id} disabled={publishing} variant={platform === id ? "default" : "outline"} aria-pressed={platform === id} onClick={() => setPlatform(id)}>{label}</Button>
          ))}
        </div>
        {(["instagram", "tiktok"] as const).map((network) => (
          <div key={network} hidden={platform !== network}>
            <SocialCampaignDraft cohort={cohort} platform={network} active={platform === network} />
          </div>
        ))}
        {platform === "facebook" && <>
        {!preview && !error && <p role="status">Preparando publicación…</p>}
        {preview && (
          <>
            {image && <a href={preview.cohortUrl} target="_blank" rel="noreferrer" aria-label={`Abrir detalle de ${cohort.name}`} className="block overflow-hidden rounded-xl">
              <Image src={image} alt={cohort.course?.name || cohort.name} width={768} height={432} unoptimized className="h-auto max-h-72 w-full object-cover" />
            </a>}
            <div>
              <label htmlFor="facebook-campaign-message" className="mb-1.5 block text-sm font-semibold">Texto de la publicación</label>
              <textarea id="facebook-campaign-message" rows={7} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} readOnly={preview.status !== "draft" || publishing} className="w-full rounded-lg border border-input bg-background p-3 text-sm" />
            </div>
            <div className="space-y-2 text-sm">
              <p><strong>Detalle de la edición · destino de la imagen</strong><br /><a className="break-all text-primary underline" href={preview.cohortUrl} target="_blank" rel="noreferrer">{preview.cohortUrl}</a></p>
              <p><strong>Solicita información</strong><br /><a className="break-all text-primary underline" href={preview.inquiryUrl} target="_blank" rel="noreferrer">{preview.inquiryUrl}</a></p>
              <p><strong>Visita la academia</strong><br /><a className="break-all text-primary underline" href={preview.academyUrl} target="_blank" rel="noreferrer">{preview.academyUrl}</a></p>
            </div>
            {!preview.connected && preview.status === "draft" && <p className="text-sm text-muted-foreground">Para publicar desde el panel, conecta la página de Facebook en la configuración del servidor.</p>}
            {preview.status === "pending" && (
              <section className="space-y-3 rounded-xl border border-border bg-muted/35 p-4" aria-label="Revisión de publicación pendiente">
                <p role="status" className="text-sm font-semibold">Envío pendiente de confirmación</p>
                <p className="text-sm text-muted-foreground">Revisa tu página de Facebook. Si encuentras el anuncio, vincúlalo a esta edición. Si verificas que no se publicó, libera el borrador para volver a enviarlo.</p>
                {preview.canResolvePending ? (
                  <>
                    <label className="block text-sm font-semibold" htmlFor="facebook-pending-post">ID numérico de la publicación</label>
                    <Input id="facebook-pending-post" value={postId} maxLength={100} onChange={(event) => setPostId(event.target.value)} placeholder="Ej. 123_456" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" disabled={publishing || !/^\d+(?:_\d+)?$/.test(postId.trim())} onClick={() => void reviewPending("published")}>Vincular publicación</Button>
                      <Button type="button" variant="outline" disabled={publishing} onClick={() => void reviewPending("not_published")}>Liberar borrador</Button>
                    </div>
                  </>
                ) : <p className="text-sm text-muted-foreground">La revisión manual se habilita después de dos minutos.</p>}
                <Button type="button" variant="outline" disabled={publishing} onClick={() => void reviewPending()}>Actualizar estado</Button>
              </section>
            )}
            {preview.postUrl && <a className="font-semibold text-primary underline" href={preview.postUrl} target="_blank" rel="noreferrer">Ver publicación en Facebook</a>}
            <p className="text-sm text-muted-foreground">Para publicar manualmente, abre la tarjeta en Facebook y pega el borrador en el texto de la publicación.</p>
            <details className="rounded-xl border border-border p-4" open={facebookVideoOpen} onToggle={(event) => setFacebookVideoOpen(event.currentTarget.open)}>
              <summary className="cursor-pointer font-semibold">Preparar un video con fotos para Facebook</summary>
              {facebookVideoOpen && <div className="mt-4 space-y-4">
                <p className="text-sm text-muted-foreground">Descarga el video para subirlo como una publicación aparte. La tarjeta con enlace conserva su imagen de portada.</p>
                <SocialCampaignDraft cohort={cohort} platform="facebook" active />
              </div>}
            </details>
          </>
        )}
        {notice && <p role="status" className="text-sm">{notice}</p>}
        {error && <p role="alert" className="text-sm text-[var(--error-text)]">{error}</p>}
        {confirming && <p className="text-sm">La publicación se hará visible en la página de Facebook de la academia.</p>}
        </>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={publishing} onClick={onClose}>Cerrar</Button>
          {platform === "facebook" && preview && <>
            <Button variant="outline" disabled={!message.trim() || publishing} onClick={() => void copy(`${message.trim()}\n\nSolicita información: ${preview.inquiryUrl}\nVisita la academia: ${preview.academyUrl}`, "Texto y enlaces copiados.")}>Copiar borrador</Button>
            <Button variant="outline" disabled={publishing} onClick={() => void copy(preview.cohortUrl, "Enlace de la tarjeta copiado.")}>Copiar enlace de la tarjeta</Button>
            <Button asChild variant="outline"><a href={`https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: preview.cohortUrl })}`} target="_blank" rel="noreferrer">Abrir tarjeta en Facebook</a></Button>
          </>}
          {platform === "facebook" && preview?.connected && preview.status === "draft" && (
            <Button disabled={!message.trim() || publishing} onClick={() => confirming ? void publish() : setConfirming(true)}>
              {publishing ? "Publicando…" : confirming ? "Confirmar publicación" : "Publicar en Facebook"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
