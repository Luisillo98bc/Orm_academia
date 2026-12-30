import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon && (
        <div
          aria-hidden="true"
          className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/15 bg-primary/8 text-primary shadow-xs [&>svg]:h-6 [&>svg]:w-6"
        >
          {icon}
        </div>
      )}
      <h2 className="font-display text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
