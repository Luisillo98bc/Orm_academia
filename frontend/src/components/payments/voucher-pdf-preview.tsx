"use client";

import { useEffect, useState } from "react";
import { fetchApiResponse } from "@/lib/api";

export function VoucherPdfPreview({ reference }: { reference: string }) {
  const protectedFile = reference.startsWith("storage://") || reference.startsWith("/uploads/");
  const [previewUrl, setPreviewUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!protectedFile) return;
    const controller = new AbortController();
    let objectUrl = "";

    async function loadPdf() {
      try {
        const response = await fetchApiResponse(`/storage/download?ref=${encodeURIComponent(reference)}`, { signal: controller.signal });
        const file = await response.blob();
        const signature = await file.slice(0, 5).text();
        if (controller.signal.aborted) return;
        if (signature !== "%PDF-") {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(file.slice(0, file.size, "application/pdf"));
        setPreviewUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }

    void loadPdf();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [protectedFile, reference]);

  if (!protectedFile || failed) return <p role="status" className="p-4 text-center text-sm">Abre el archivo original para ver el comprobante PDF.</p>;
  if (!previewUrl) return <p role="status" className="p-4 text-center text-sm">Cargando comprobante PDF…</p>;
  return <iframe src={previewUrl} className="h-[45dvh] min-h-40 w-full bg-white" title="Comprobante PDF" />;
}
