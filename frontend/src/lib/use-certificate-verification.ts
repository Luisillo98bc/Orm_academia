"use client";

import { useEffect, useState } from "react";
import { ApiError, fetchApi } from "@/lib/api";
import type { Certificate, Cohort, Enrollment, User } from "@/types/domain";

type VerifiedCertificate = Omit<Certificate, "enrollment"> & {
  enrollment: Enrollment & { user: User; cohort: Cohort };
};

type Verification =
  | { status: "loading" | "not-found" | "unavailable" }
  | { status: "verified"; certificate: VerifiedCertificate };

export function useCertificateVerification(code: string) {
  const [result, setResult] = useState<{ code: string; verification: Verification }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const finish = (verification: Verification) => {
      if (!controller.signal.aborted) setResult({ code, verification });
    };
    void fetchApi(`/certificates/verify/${encodeURIComponent(code)}`, { signal: controller.signal })
      .then((response: { data?: VerifiedCertificate }) => {
        finish(response?.data
          ? { status: "verified", certificate: response.data }
          : { status: "unavailable" });
      })
      .catch((error: unknown) => {
        finish({ status: error instanceof ApiError && error.status === 404 ? "not-found" : "unavailable" });
      });
    return () => controller.abort();
  }, [code, attempt]);

  const verification: Verification = result?.code === code ? result.verification : { status: "loading" };
  return {
    verification,
    retry() {
      setResult(undefined);
      setAttempt((current) => current + 1);
    },
  };
}
