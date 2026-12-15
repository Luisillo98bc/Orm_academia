"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { getErrorReference } from "@/lib/api";
import { RecoveryScreen } from "@/components/system/recovery-screen";

export default function DashboardErrorPage({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}) {
  const pathname = usePathname();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <RecoveryScreen
      kind="error"
      onRetry={retry ?? reset}
      reference={getErrorReference(error)}
      compact
      classroom={/^\/dashboard\/(aula|my-courses|classes)\/[^/]+/.test(pathname)}
    />
  );
}

