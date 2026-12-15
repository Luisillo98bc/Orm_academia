import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CourseOutlineButton({ url, onFallback, className, variant = "outline" }: {
  url?: string | null;
  onFallback: () => void;
  className?: string;
  variant?: "outline" | "link";
}) {
  if (url?.startsWith("/temarios/")) {
    return (
      <Button asChild variant={variant} className={className}>
        <a href={url} download>
          <FileText className="size-4" /> Descargar temario PDF
        </a>
      </Button>
    );
  }

  return (
    <Button type="button" variant={variant} className={className} onClick={onFallback}>
      <FileText className="size-4" /> Ver ficha del curso
    </Button>
  );
}
