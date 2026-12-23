"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowLeft, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { BrandLogo, usePublicBrand } from "@/components/brand-logo";
import { ACADEMY_NAME } from "@/lib/brand";
import { API_URL, getErrorMessage } from "@/lib/api";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(`${API_URL}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Error al restablecer la contraseña");
      }

      setSuccess(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="text-center space-y-4">
        <div className="inline-flex p-3 rounded-full bg-[var(--error-surface)] mb-2">
          <XCircle className="h-8 w-8 text-[var(--error-text)]" />
        </div>
        <h2 className="text-xl font-bold">Token Inválido</h2>
        <p className="text-muted-foreground text-sm">
          El enlace de recuperación no es válido. Solicita uno nuevo.
        </p>
        <Link
          href="/forgot-password"
          className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          Solicitar nuevo enlace
        </Link>
      </div>
    );
  }

  return success ? (
    <div className="text-center space-y-4">
      <div className="inline-flex p-3 rounded-full bg-[var(--success)] mb-2">
        <CheckCircle2 className="h-8 w-8 text-[var(--success-foreground)]" />
      </div>
      <h2 className="text-xl font-bold">¡Contraseña Actualizada!</h2>
      <p className="text-muted-foreground text-sm">
        Tu contraseña ha sido cambiada exitosamente. Ya puedes iniciar sesión con tu nueva contraseña.
      </p>
      <Link
        href="/login"
        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors mt-2"
      >
        Ir al Login
      </Link>
    </div>
  ) : (
    <>
      <div className="text-center mb-6">
        <h2 className="text-xl font-bold mb-1">Nueva Contraseña</h2>
        <p className="text-sm text-muted-foreground">
          Ingresa y confirma tu nueva contraseña.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="password" className="block text-sm font-medium mb-1.5">
            Nueva Contraseña
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-background text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-[border-color,box-shadow] duration-150"
            />
          </div>
        </div>

        <div>
          <label htmlFor="confirm" className="block text-sm font-medium mb-1.5">
            Confirmar Contraseña
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-background text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-[border-color,box-shadow] duration-150"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-[var(--error-text)] bg-[var(--error-surface)] px-3 py-2 rounded-lg">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading || !password || !confirm}
          className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Actualizando...
            </>
          ) : (
            "Restablecer Contraseña"
          )}
        </button>
      </form>

      <div className="mt-6 text-center">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio de sesión
        </Link>
      </div>
    </>
  );
}

export default function ResetPasswordPage() {
  const brand = usePublicBrand();
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="public-content max-w-md">
        <div className="mb-8 flex justify-center">
          <BrandLogo settings={brand} alt={brand?.academyName || ACADEMY_NAME} className="h-14 w-auto max-w-full rounded-lg object-contain" />
        </div>

        <div className="rounded-2xl border border-border/50 bg-card p-8 shadow-lg">
          <Suspense fallback={<div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
