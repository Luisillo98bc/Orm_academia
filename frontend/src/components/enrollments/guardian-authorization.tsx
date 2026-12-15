"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { dateLabel, type GuardianAuthorization as Authorization } from "./model";

export function GuardianAuthorization({ enrollmentId, initial, onSaved }: {
  enrollmentId: string;
  initial?: Authorization | null;
  onSaved: (authorization: Authorization) => void;
}) {
  const [authorization, setAuthorization] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const result: Authorization = await fetchApi(`/academic/enrollment-management/${enrollmentId}/guardian-authorization`, {
        method: "PATCH",
        body: JSON.stringify({
          guardianName: String(form.get("guardianName") ?? "").trim(),
          guardianPhone: String(form.get("guardianPhone") ?? "").trim(),
          evidenceReference: String(form.get("evidenceReference") ?? "").trim(),
          verified: form.has("verified"),
        }),
      });
      setAuthorization(result);
      setEditing(false);
      onSaved(result);
    } catch (failure) {
      setError(getErrorMessage(failure, "No se pudo guardar la autorización."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-border p-4" aria-label="Autorización del apoderado">
      <h3 className="font-semibold">Autorización del apoderado para el aula</h3>
      <p role="status" className="mt-1 text-sm text-muted-foreground">
        {authorization ? `Verificada el ${dateLabel(authorization.verifiedAt)}` : "Pendiente de verificar"}
      </p>
      {!authorization && <p className="mt-2 text-sm text-muted-foreground">Puedes validar el pago desde Pagos. Esta verificación se utiliza para habilitar el acceso al aula.</p>}
      {editing ? (
        <form className="mt-4 space-y-3" onSubmit={save}>
          <label className="block text-sm">Nombre del apoderado
            <Input name="guardianName" minLength={2} maxLength={150} required defaultValue={authorization?.guardianName} className="mt-1" />
          </label>
          <label className="block text-sm">Celular del apoderado
            <Input name="guardianPhone" type="tel" minLength={8} maxLength={30} required defaultValue={authorization?.guardianPhone} className="mt-1" />
          </label>
          <label className="block text-sm">Referencia de la autorización firmada
            <Input name="evidenceReference" minLength={3} maxLength={200} required defaultValue={authorization?.evidenceReference} className="mt-1" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="verified" required className="mt-1 size-4 accent-primary" />
            Confirmo que revisé la autorización firmada y comprobé el vínculo del apoderado con el estudiante.
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving}>{saving ? "Guardando…" : "Registrar verificación"}</Button>
            {authorization && <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>}
          </div>
        </form>
      ) : authorization && (
        <div className="mt-4 space-y-2 text-sm">
          <p className="break-words">{authorization.guardianName} · {authorization.guardianPhone}</p>
          <p className="break-words text-muted-foreground">{authorization.evidenceReference}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Actualizar autorización</Button>
        </div>
      )}
    </section>
  );
}
