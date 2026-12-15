import { academicColors, type AcademicTone } from "./academic-colors";

export const socialFrameWidth = 720;
export const socialFrameHeight = 1280;

export type SocialVideoPlatform = "facebook" | "instagram" | "tiktok";

interface SocialFrameCopy {
  platform: SocialVideoPlatform;
  title: string;
  edition: string;
  footer: string;
  area?: { label: string; tone: AcademicTone };
}

export async function loadSocialImage(url: string) {
  const photo = new Image();
  photo.crossOrigin = "anonymous";
  photo.src = url;
  await photo.decode();
  return photo;
}

function wrapTitle(context: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawSocialFrame(canvas: HTMLCanvasElement, image: HTMLImageElement, copy: SocialFrameCopy) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la pieza visual.");
  const width = canvas.width;
  const height = canvas.height;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const imageWidth = image.naturalWidth * scale;
  const imageHeight = image.naturalHeight * scale;
  context.fillStyle = "#10243a";
  context.fillRect(0, 0, width, height);
  context.filter = "blur(24px) brightness(0.65)";
  context.drawImage(image, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
  context.filter = "none";
  const photoScale = Math.min(width / image.naturalWidth, 660 / image.naturalHeight);
  const photoWidth = image.naturalWidth * photoScale;
  const photoHeight = image.naturalHeight * photoScale;
  context.drawImage(image, (width - photoWidth) / 2, (710 - photoHeight) / 2, photoWidth, photoHeight);

  const instagram = copy.platform === "instagram";
  const left = instagram ? 52 : 48;
  const textWidth = instagram ? 616 : 530;
  const accent = copy.area ? academicColors[copy.area.tone].highlight : instagram ? "#ffd8bd" : copy.platform === "facebook" ? "#a9d7ff" : "#9cf4f2";
  const gradient = context.createLinearGradient(0, height * 0.3, 0, height * 0.87);
  gradient.addColorStop(0, "rgba(4, 17, 32, 0)");
  gradient.addColorStop(1, "rgba(4, 17, 32, 0.98)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.textBaseline = "bottom";
  context.font = "bold 27px system-ui, sans-serif";
  context.fillStyle = accent;
  const heading = copy.area?.label ?? (copy.platform === "tiktok" ? "Aprende en la academia" : copy.edition);
  context.fillText(heading.toUpperCase(), left, 735, textWidth);
  context.fillStyle = "#ffffff";
  let fontSize = instagram ? 52 : 56;
  context.font = `bold ${fontSize}px system-ui, sans-serif`;
  let lines = wrapTitle(context, copy.title, textWidth);
  while (lines.length > 4 && fontSize > 34) {
    fontSize -= 3;
    context.font = `bold ${fontSize}px system-ui, sans-serif`;
    lines = wrapTitle(context, copy.title, textWidth);
  }
  const visibleLines = lines.length > 4 ? [...lines.slice(0, 3), `${lines[3]}…`] : lines;
  visibleLines.forEach((line, index) => context.fillText(line, left, 805 + index * (fontSize + 4), textWidth));
  context.fillStyle = accent;
  context.font = "600 28px system-ui, sans-serif";
  context.fillText(copy.footer, left, 1085, textWidth);
}

export function downloadSocialAsset(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function recordSocialVideo(images: HTMLImageElement[], copy: SocialFrameCopy, secondsPerPhoto: number, signal: AbortSignal) {
  const candidates = ["video/mp4", "video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"];
  const types = typeof MediaRecorder === "undefined" ? [] : candidates.filter(type => MediaRecorder.isTypeSupported(type));
  const canvas = document.createElement("canvas");
  if (!types.length || typeof canvas.captureStream !== "function") {
    throw new Error("Tu navegador no ofrece exportación de video. Puedes descargar las imágenes en JPG.");
  }
  if (!images.length) throw new Error("Agrega una imagen antes de exportar.");

  canvas.width = socialFrameWidth;
  canvas.height = socialFrameHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar el video.");
  const slides = images.map((image) => {
    const slide = document.createElement("canvas");
    slide.width = socialFrameWidth;
    slide.height = socialFrameHeight;
    drawSocialFrame(slide, image, copy);
    return slide;
  });
  const slideDuration = secondsPerPhoto * 1_000;

  for (const type of types) {
    signal.throwIfAborted();
    try {
      const video = await recordFrames(canvas, type, slides.length * slideDuration, (elapsed) => {
        const index = Math.min(slides.length - 1, Math.floor(elapsed / slideDuration));
        context.drawImage(slides[index], 0, 0);
      }, signal);
      if (video.type === "video/mp4") {
        const signature = await video.slice(4, 8).text();
        if (signature !== "ftyp") continue;
      }
      return video;
    } catch {
      signal.throwIfAborted();
    }
  }
  throw new Error("No se pudo exportar el video. Descarga las imágenes en JPG para usarlas en tu editor.");
}

function recordFrames(canvas: HTMLCanvasElement, type: string, duration: number, draw: (elapsed: number) => void, signal: AbortSignal): Promise<Blob> {
  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
  } catch (error) {
    stream.getTracks().forEach(item => item.stop());
    throw error;
  }

  return new Promise((resolve, reject) => {
    let timer: number | undefined;
    let timeout: number | undefined;
    const chunks: Blob[] = [];

    function release() {
      window.clearInterval(timer);
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", onAbort);
      stream.getTracks().forEach(item => item.stop());
    }

    function fail(reason: unknown) {
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
      reject(reason);
    }

    function onAbort() {
      fail(signal.reason);
    }

    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
    recorder.onerror = (event) => fail(event);
    recorder.onstop = () => {
      release();
      const mediaType = (recorder.mimeType || type).split(";")[0];
      const video = new Blob(chunks, { type: mediaType });
      if (video.size) resolve(video);
      else reject(new Error("El navegador no generó fotogramas."));
    };

    try {
      recorder.start();
      const startedAt = performance.now();
      const render = () => {
        const elapsed = performance.now() - startedAt;
        if (elapsed >= duration + 120) {
          window.clearInterval(timer);
          if (recorder.state !== "inactive") recorder.stop();
          return;
        }
        draw(elapsed);
        track?.requestFrame?.();
      };
      render();
      timer = window.setInterval(render, 1_000 / 30);
      timeout = window.setTimeout(() => fail(new Error("El navegador no terminó la exportación.")), duration + 4_000);
    } catch (error) {
      fail(error);
    }
  });
}
