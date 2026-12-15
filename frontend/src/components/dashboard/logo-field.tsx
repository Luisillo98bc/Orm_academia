"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getMediaUrl } from "@/lib/media";

const extensionsByMime: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
};
const acceptedImages = Object.keys(extensionsByMime).join(",");
const maxLogoBytes = 2 * 1024 * 1024;

export function LogoField({
  id, label, dark, value, file, disabled, onUrlChange, onFileChange,
}: {
  id: string;
  label: string;
  dark?: boolean;
  value: string;
  file?: File;
  disabled: boolean;
  onUrlChange: (value: string) => void;
  onFileChange: (file: File) => void;
}) {
  const [error, setError] = useState("");
  const [failed, setFailed] = useState("");
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const frame = window.requestAnimationFrame(() => setPreview({ file, url }));
    return () => {
      window.cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const src = file ? preview?.file === file ? preview.url : null : getMediaUrl(value.trim());
  const storedImage = value.startsWith("storage://");
  const choose = (image: File) => {
    const validMime = Object.hasOwn(extensionsByMime, image.type);
    const genericMime = !image.type || image.type === "application/octet-stream";
    if (!/\.(?:png|jpe?g|webp|gif)$/i.test(image.name) || (!validMime && !genericMime)) {
      setError("Elige una imagen PNG, JPG, WebP o GIF.");
      return;
    }
    if (!image.size || image.size > maxLogoBytes) {
      setError("La imagen debe pesar entre 1 byte y 2 MB.");
      return;
    }
    setError("");
    setFailed("");
    onFileChange(image);
  };

  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border bg-card p-4" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <div className={`flex h-24 items-center justify-center rounded-lg p-3 ${dark ? "bg-[#0E141C] text-[#F1EEE9]" : "bg-[#F9F6F1] text-[#131B25]"}`}>
        {src && failed !== src ? <Image unoptimized width={180} height={60} src={src}
          alt={`Vista previa de ${label.toLowerCase()}`} onError={() => setFailed(src)}
          className="max-h-full max-w-full object-contain" /> : (
          <p className="text-center text-sm">
            {src && failed === src ? "Imagen no disponible" : "Usará el logo del otro tema si está configurado"}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-file`} className="inline-flex items-center gap-2"><ImagePlus className="size-4" aria-hidden="true" /> Subir imagen</Label>
        <Input id={`${id}-file`} type="file" accept={acceptedImages} aria-describedby={`${id}-help`}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            if (selected) choose(selected);
            event.currentTarget.value = "";
          }} />
        {(file || storedImage) && <p className="break-all text-sm text-success-foreground">{file?.name || "Imagen guardada"}</p>}
        <Label htmlFor={id}>Enlace o imagen del portapapeles</Label>
        <Input id={id} type="text" inputMode="url" placeholder="https://…" value={storedImage ? "" : value}
          aria-describedby={`${id}-help`} maxLength={2000}
          onChange={(event) => {
            setError("");
            setFailed("");
            onUrlChange(event.currentTarget.value);
          }}
          onPaste={(event) => {
            const image = Array.from(event.clipboardData.files).find((entry) => entry.type.startsWith("image/"))
              ?? Array.from(event.clipboardData.items).find((entry) => entry.type.startsWith("image/"))?.getAsFile();
            if (!image) return;
            event.preventDefault();
            const extension = extensionsByMime[image.type];
            choose(extension ? new File([image], "logo." + extension, { type: image.type }) : image);
          }} />
        <p id={`${id}-help`} className="text-xs text-muted-foreground">Puedes pegar la imagen aquí con Ctrl+V. PNG, JPG, WebP o GIF de hasta 2 MB.</p>
        {error && <p role="alert" className="text-sm text-[var(--error-text)]">{error}</p>}
        {(file || value) && <Button type="button" variant="outline" size="sm"
          onClick={() => { setError(""); setFailed(""); onUrlChange(""); }}>
          <X className="size-4" aria-hidden="true" /> Quitar logo
        </Button>}
      </div>
    </fieldset>
  );
}
