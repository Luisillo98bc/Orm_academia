"use client";

import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { trackConversion } from "@/lib/analytics";

export default function LegacyCheckoutRedirect() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading || !params.id) return;
    if (user) {
      trackConversion("CHECKOUT_STARTED", { cohortId: params.id, metadata: { source: "legacy_redirect" } });
      router.replace(`/dashboard/checkout?cohortId=${params.id}`);
    } else {
      trackConversion("REGISTRATION_STARTED", { cohortId: params.id, metadata: { source: "legacy_redirect" } });
      router.replace(`/register?cohortId=${params.id}`);
    }
  }, [isLoading, params.id, router, user]);

  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-2xl space-y-4 px-4 py-12">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        Preparando tu inscripción…
      </div>
      <div aria-hidden="true" className="space-y-3 rounded-2xl border border-border bg-card p-6">
        <div className="shimmer-loading h-5 w-1/2 rounded-md" />
        <div className="shimmer-loading h-20 rounded-xl" />
      </div>
    </div>
  );
}
