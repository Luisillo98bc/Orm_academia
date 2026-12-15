import type { LucideIcon } from "lucide-react";
import { IconBadge } from "@/components/ui/academy-icons";

interface MetricCardProps {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
  tone?: "primary" | "success" | "warning" | "info";
  compact?: boolean;
}

export function MetricCard({ label, value, detail, icon, tone = "primary", compact }: MetricCardProps) {
  return (
    <div className={`metric-card dashboard-panel flex items-start justify-between ${compact ? "gap-2 p-3 sm:p-4" : "gap-4 p-5 sm:p-6"}`}>
      <div className="min-w-0">
        <p className={`font-medium text-muted-foreground ${compact ? "text-xs sm:text-sm" : "text-sm"}`}>{label}</p>
        <p className={`font-semibold tabular-nums text-foreground ${compact ? "mt-1 text-lg sm:text-2xl" : "mt-2 text-3xl"}`}>{value}</p>
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </div>
      <IconBadge icon={icon} tone={tone} size="md" className={compact ? "mt-0.5 hidden lg:inline-flex" : "mt-0.5"} />
    </div>
  );
}
