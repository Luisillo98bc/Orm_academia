"use client";

import { ACADEMY_NAME } from "@/lib/brand";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, fetchApi, getErrorMessage } from "@/lib/api";
import { BrandLogo, usePublicBrand } from "@/components/brand-logo";
import { useAuth } from "@/components/auth-provider";
import { GoogleLoginButton } from "@/components/auth/google-login-button";
import { Card, CardHeader, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import type { Cohort } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { Eye, EyeOff, GraduationCap, Loader2 } from "lucide-react";

function dashboardDestination(value: string | null) {
  if (!value?.startsWith("/dashboard")) return null;
  const base = "https://academia.local";
  const url = new URL(value, base);
  if (url.origin !== base || (url.pathname !== "/dashboard" && !url.pathname.startsWith("/dashboard/"))) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

function LoginContent() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [twoFactorSource, setTwoFactorSource] = useState<"google" | "password" | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [googleCredential, setGoogleCredential] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const cohortId = searchParams.get("cohortId");
  const returnTo = dashboardDestination(searchParams.get("returnTo"));
  const { login, user, isLoading: authLoading } = useAuth();
  const brand = usePublicBrand();
  const [selectedEdition, setSelectedEdition] = useState<Cohort>();
  const edition = selectedEdition?.id === cohortId ? selectedEdition : undefined;

  useEffect(() => {
    if (!cohortId) return;
    let current = true;
    void fetchCatalogApi<Cohort[]>("/academic/public/cohorts", "cohorts")
      .then((cohorts) => {
        if (current) setSelectedEdition(cohorts.find((cohort) => cohort.id === cohortId));
      })
      .catch(() => undefined);
    return () => { current = false; };
  }, [cohortId]);

  useEffect(() => {
    if (authLoading || !user || loading) return;
    const destination = cohortId && user.roles.includes("ESTUDIANTE")
      ? `/dashboard/checkout?${new URLSearchParams({ cohortId })}`
      : returnTo ?? "/dashboard";
    router.replace(destination);
  }, [authLoading, cohortId, loading, returnTo, router, user]);

  const handleGoogleCredential = useCallback(async (credential: string, otpOverride?: string) => {
    setError("");
    setLoading(true);

    try {
      const otp = otpOverride ?? twoFactorCode;
      const data = await fetchApi("/auth/google", {
        method: "POST",
        body: JSON.stringify({ credential, ...(otp ? { otpCode: otp } : {}) }),
      });

      if (data.twoFactorRequired) {
        setGoogleCredential(credential);
        setTwoFactorSource("google");
        setTwoFactorRequired(true);
        setTwoFactorCode("");
        return;
      }
      login(data.user);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "No fue posible iniciar sesión con Google"));
    } finally {
      setLoading(false);
    }
  }, [login, twoFactorCode]);

  const handlePasswordSubmit = async (event?: React.FormEvent, otpOverride?: string) => {
    event?.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Ingresa tu correo y contraseña");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }

    setLoading(true);
    try {
      const otp = otpOverride ?? (twoFactorRequired ? twoFactorCode : undefined);
      const data = await fetchApi("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: cleanEmail,
          password,
          ...(otp ? { otpCode: otp } : {}),
        }),
      });
      login(data.user);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "TWO_FACTOR_REQUIRED") {
        setTwoFactorSource("password");
        setTwoFactorRequired(true);
        setTwoFactorCode("");
      } else {
        setError(getErrorMessage(err, "Credenciales inválidas"));
      }
    } finally {
      setLoading(false);
    }
  };

  const verifyTwoFactor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(twoFactorCode)) {
      setError("Ingresa un código 2FA válido de 6 dígitos");
      return;
    }
    if (twoFactorSource === "password") {
      await handlePasswordSubmit(undefined, twoFactorCode);
    } else if (googleCredential) {
      await handleGoogleCredential(googleCredential, twoFactorCode);
    }
  };

  const resetTwoFactor = () => {
    setTwoFactorRequired(false);
    setTwoFactorSource(null);
    setGoogleCredential("");
    setTwoFactorCode("");
    setError("");
  };

  if (authLoading || user) {
    return <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center p-4"><Loader2 className="h-10 w-10 animate-spin text-primary" aria-label="Cargando sesión" /></div>;
  }

  return (
    <div className="auth-shell relative flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden bg-muted/10 py-6">

      <Card className="public-content glass-card max-w-md overflow-hidden rounded-2xl border-border/80 shadow-lg">
        <CardHeader className="space-y-3 pb-5 pt-8 text-center">
          <BrandLogo settings={brand} alt={brand?.academyName || ACADEMY_NAME} className="mx-auto h-14 w-auto max-w-full rounded-lg object-contain" fallback={
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md shadow-primary/20"><GraduationCap className="h-7 w-7" aria-hidden="true" /></div>
          } />
          <h1 className="text-2xl font-semibold tracking-tight">{edition ? "Continúa tu matrícula" : "Accede a tu campus"}</h1>
          {edition && <p className="font-semibold text-primary">{edition.course?.name || edition.name}</p>}
          <CardDescription className="text-sm">{edition ? "Ingresa con Google o con tu cuenta para elegir cómo pagar tu matrícula." : "Inicia sesión con Google o con tu correo y contraseña."}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 px-6 md:px-8">
          {twoFactorRequired ? (
            <form onSubmit={verifyTwoFactor} className="space-y-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <div><p className="text-sm font-semibold">Verificación adicional</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Abre Google Authenticator e ingresa el código de seis dígitos para continuar.</p></div>
              <Input autoFocus inputMode="numeric" maxLength={6} pattern="[0-9]{6}" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" aria-label="Código de autenticación de seis dígitos" className="text-center text-lg tracking-[0.4em]" />
              <Button type="submit" className="w-full" disabled={loading || twoFactorCode.length !== 6}>{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{loading ? "Verificando…" : "Verificar y acceder"}</Button>
              <button type="button" className="w-full text-xs font-semibold text-primary hover:underline cursor-pointer" onClick={resetTwoFactor}>Volver al inicio de sesión</button>
            </form>
          ) : (
            <>
              <div className="space-y-3">
                <GoogleLoginButton onCredential={handleGoogleCredential} disabled={loading} />
              </div>

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-border" />
                <span className="mx-3 shrink-0 text-xs font-medium text-muted-foreground">o ingresa con tu correo</span>
                <div className="grow border-t border-border" />
              </div>

              <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">Correo electrónico</Label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="nombre@correo.com"
                    disabled={loading}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="login-password">Contraseña</Label>
                    <Link href="/forgot-password" className="text-xs font-semibold text-primary hover:underline">
                      ¿Olvidaste tu contraseña?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••"
                      disabled={loading}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {loading ? "Validando tu cuenta…" : "Iniciar sesión"}
                </Button>
              </form>
            </>
          )}

          {error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/10 p-3.5 text-sm font-medium text-destructive">{error}</div>}

        </CardContent>

        <CardFooter className="justify-center border-t border-border/60 bg-muted/20 py-6">
          {edition
            ? <Link href={`/cohorts/${edition.id}`} className="text-sm font-semibold text-primary hover:underline">Volver a la edición</Link>
            : <p className="text-sm text-muted-foreground">¿Necesitas información? <Link href="/#contacto" className="font-semibold text-primary hover:underline">Contáctanos</Link></p>}
        </CardFooter>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center p-4"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>}><LoginContent /></Suspense>;
}
