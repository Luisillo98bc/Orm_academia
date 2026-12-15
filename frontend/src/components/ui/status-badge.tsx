import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, CheckCircle2, Info, MinusCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "error" | "info" | "neutral";

const toneStyles: Record<StatusTone, string> = {
  success: "border-success-foreground/20 bg-success text-success-foreground",
  warning: "border-warning-foreground/20 bg-warning text-warning-foreground",
  error: "border-[var(--error-text)]/20 bg-[var(--error-surface)] text-[var(--error-text)]",
  info: "border-info-foreground/20 bg-info text-info-foreground",
  neutral: "border-border bg-muted text-muted-foreground",
};

const defaultIcons: Record<StatusTone, LucideIcon> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
  neutral: MinusCircle,
};

interface StatusBadgeProps {
  tone: StatusTone;
  children: ReactNode;
  icon?: LucideIcon | null;
  className?: string;
}

export function StatusBadge({ tone, children, icon, className }: StatusBadgeProps) {
  const IconComponent = icon === undefined ? defaultIcons[tone] : icon;

  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap",
        toneStyles[tone],
        className
      )}
    >
      {IconComponent && <IconComponent className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}
