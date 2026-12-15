"use client";

import { Modal } from "@/components/ui/modal";
import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import type { Evaluation, User } from "@/types/domain";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";

import { downloadWorkbook } from "@/lib/export-utils";
import { readGradeFile, type GradeImportRow } from "@/lib/grade-workbook";

export function ImportGradesModal({
  isOpen,
  onClose,
  cohortId,
  evaluations,
  students,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  cohortId: string;
  evaluations: Evaluation[];
  students: User[];
  onSuccess: () => void;
}) {
  const [evaluationId, setEvaluationId] = useState("");
  const [rows, setRows] = useState<GradeImportRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fileRequest = useRef(0);
  const [reading, setReading] = useState(false);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError("");
    const request = ++fileRequest.current;
    setRows([]);
    setReading(true);
    setFileName(file.name);
    try {
      const importedRows = await readGradeFile(file);
      if (request === fileRequest.current) setRows(importedRows);
    } catch (requestError: unknown) {
      if (request === fileRequest.current) setError(getErrorMessage(requestError, "No se pudo leer el archivo de notas."));
    } finally {
      if (request === fileRequest.current) setReading(false);
    }
  };

  const handleSubmit = async () => {
    if (!evaluationId) {
      setError("Selecciona la evaluación que deseas calificar");
      return;
    }
    if (!rows.length) {
      setError("Selecciona un archivo con al menos una nota");
      return;
    }
    const evaluation = evaluations.find(item => item.id === evaluationId);
    if (evaluation && rows.some(row => row.score > evaluation.maxScore)) {
      setError(`La nota supera el máximo de ${evaluation.maxScore} para esta evaluación.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await fetchApi(`/academic/cohorts/${cohortId}/grades/import`, {
        method: "POST",
        body: JSON.stringify({ evaluationId, rows }),
      });
      onSuccess();
      onClose();
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "No se pudo importar las notas"));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal title="Importar notas" onClose={() => { if (!saving) onClose(); }}>

      <div className="w-full min-w-0 max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Carga académica</p>
            <h2 id="import-grades-title" className="mt-1 flex items-center gap-2 text-xl font-bold">
              <FileSpreadsheet className="h-5 w-5 text-primary" /> Importar notas
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Las notas se publican inmediatamente y actualizan el promedio del estudiante.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar importación">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="grade-evaluation" className="mb-1.5 block text-sm font-semibold">Evaluación</label>
            <select id="grade-evaluation" value={evaluationId} onChange={(event) => setEvaluationId(event.target.value)} className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40">
              <option value="">Selecciona una evaluación</option>
              {evaluations.map((evaluation) => <option key={evaluation.id} value={evaluation.id}>{evaluation.title} · máximo {evaluation.maxScore}</option>)}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-4">
            <div className="text-sm"><p className="font-semibold">Formato esperado</p><p className="text-muted-foreground">Correo · Nota · Comentario</p></div>
            <Button type="button" variant="outline" size="sm" onClick={() => void downloadWorkbook(["Correo", "Nota", "Comentario"], students.map(student => [student.email, null, null]), "plantilla-notas", "Notas").catch(() => setError("No se pudo descargar la plantilla."))} className="gap-2"><Download className="h-4 w-4" /> Descargar plantilla</Button>
          </div>

          <label htmlFor="grades-csv" className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-border bg-muted/20 px-4 py-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/5">
            <Upload className="h-7 w-7 text-primary" />
            <span className="mt-2 text-sm font-semibold">Seleccionar Excel o CSV</span>
            <span className="mt-1 max-w-full break-all text-xs text-muted-foreground">{fileName || "Completa solo las notas que deseas publicar."}</span>
            <input id="grades-csv" type="file" disabled={saving} accept=".xlsx,.csv" className="sr-only" onChange={(event) => { void handleFile(event.target.files?.[0]); event.target.value = ""; }} />
          </label>

          {reading && <p role="status" className="text-sm text-muted-foreground">Leyendo archivo…</p>}
          {rows.length > 0 && <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">{rows.length} fila(s) listas para importar.</p>}
          {error && <p className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        </div>

        <div className="mt-6 flex justify-end gap-3 border-t border-border/50 pt-4">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="button" onClick={() => void handleSubmit()} disabled={saving || reading || !rows.length} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {saving ? "Importando…" : "Importar notas"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
