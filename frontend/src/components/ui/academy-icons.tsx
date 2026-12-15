import type { ComponentType, SVGProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type BadgeTone = "primary" | "info" | "success" | "warning" | "danger" | "gold" | "neutral";
type BadgeSize = "xs" | "sm" | "md" | "lg";

const TONE_STYLES: Record<BadgeTone, string> = {
  primary:
    "border-primary/20 bg-primary/10 text-primary",
  info:
    "border-[var(--info-foreground)]/20 bg-[var(--info)] text-[var(--info-foreground)]",
  success:
    "border-[var(--success-foreground)]/20 bg-[var(--success)] text-[var(--success-foreground)]",
  warning:
    "border-[var(--warning-foreground)]/20 bg-[var(--warning)] text-[var(--warning-foreground)]",
  danger:
    "border-[var(--error-text)]/20 bg-[var(--error-surface)] text-[var(--error-text)]",
  gold:
    "border-[var(--hero-accent)]/30 bg-[var(--hero-accent)]/15 text-[var(--enrollment)] dark:text-[var(--hero-accent)]",
  neutral:
    "border-border bg-muted/70 text-foreground/80",
};

const SIZE_STYLES: Record<BadgeSize, { box: string; icon: string }> = {
  xs: { box: "h-7 w-7 rounded-lg", icon: "h-3.5 w-3.5" },
  sm: { box: "h-9 w-9 rounded-xl", icon: "h-4 w-4" },
  md: { box: "h-10 w-10 rounded-xl", icon: "h-[1.15rem] w-[1.15rem]" },
  lg: { box: "h-12 w-12 rounded-2xl", icon: "h-5 w-5" },
};

export function IconBadge({
  icon: Icon,
  tone = "primary",
  size = "md",
  className,
  iconClassName,
}: {
  icon: LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;
  tone?: BadgeTone;
  size?: BadgeSize;
  className?: string;
  iconClassName?: string;
}) {
  const dims = SIZE_STYLES[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center border transition-transform duration-200",
        TONE_STYLES[tone],
        dims.box,
        className,
      )}
    >
      <Icon className={cn(dims.icon, iconClassName)} strokeWidth={1.85} />
    </span>
  );
}

/** Multi-tone institutional crest matching the Zafiro & Gold academy mark. */
export function AcademyEmblemIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        d="M2.75 9.25 12 4.5l9.25 4.75L12 14l-9.25-4.75Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M6.25 11.75v4.3c0 .5.27.96.71 1.2 1.56.86 3.24 1.25 5.04 1.25s3.48-.39 5.04-1.25c.44-.24.71-.7.71-1.2v-4.3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19.75 10.25v4.6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="19.75" cy="16.4" r="1.45" fill="#E5A243" />
    </svg>
  );
}

/** Duotone live-broadcast icon for Google Meet synchronous sessions. */
export function LiveMeetIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} {...props}>
      <rect
        x="2.75"
        y="5.5"
        width="13.5"
        height="13"
        rx="3.25"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="m16.25 10.2 4.1-2.55a.9.9 0 0 1 1.4.75v7.2a.9.9 0 0 1-1.4.75l-4.1-2.55"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="7.2" cy="10" r="1.5" fill="#E5A243" />
    </svg>
  );
}

/** Official seal + QR accent icon for accredited digital certificates. */
export function CertificateSealIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className} {...props}>
      <rect
        x="3.5"
        y="3.5"
        width="17"
        height="14"
        rx="2.75"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M7.25 8h5.5M7.25 11.25h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="14.2" y="7.2" width="3.3" height="3.3" rx="0.6" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="15.8" cy="17.5" r="3" fill="#E5A243" fillOpacity="0.28" stroke="#E5A243" strokeWidth="1.5" />
      <path d="m14.65 17.5.85.85 1.7-1.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
