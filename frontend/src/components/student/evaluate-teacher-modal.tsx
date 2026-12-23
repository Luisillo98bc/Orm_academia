"use client";

import { Modal } from "@/components/ui/modal";
import type { Cohort } from "@/types/domain";

import { useState } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, X, Star, CheckCircle2, UserCheck, AlertCircle, Heart } from "lucide-react";

const RATING_LABELS: Record<number, { title: string; color: string }> = {
  1: { title: "Deficiente", color: "text-[var(--error-text)]" },
  2: { title: "Regular", color: "text-[var(--warning-foreground)]" },
  3: { title: "Bueno", color: "text-primary" },
  4: { title: "Muy bueno", color: "text-primary" },
  5: { title: "Excelente", color: "text-[var(--success-foreground)] font-black" },
};

export function EvaluateTeacherModal({
  isOpen,
  onClose,
  cohort,
}: {
  isOpen: boolean;
  onClose: () => void;
  cohort: Cohort;
}) {
  const [score, setScore] = useState(5);
  const [hoverScore, setHoverScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");

  if (!isOpen) return null;

  const teachers = cohort.teachers ?? [];
  const activeTeacher = teachers.find(teacher => teacher.id === selectedTeacherId) ?? teachers[0];
  const teacherName = activeTeacher
    ? `${activeTeacher.firstName} ${activeTeacher.lastName}`
    : "Docente del Curso";
  const teacherId = activeTeacher?.id || cohort?.teacherId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      await fetchApi(`/academic/cohorts/${cohort.id}/evaluate`, {
        method: "POST",
        body: JSON.stringify({
          teacherId: teacherId || undefined,
          score,
          comment: comment.trim() || undefined,
        }),
      });

      setSuccess(true);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al registrar la evaluación"));
    } finally {
      setLoading(false);
    }
  };

  const displayScore = hoverScore !== null ? hoverScore : score;

  return (
    <Modal title="Evaluar docente" onClose={() => { if (!loading) onClose(); }}>

      <Card className="w-full max-w-lg bg-card border-border shadow-2xl relative rounded-3xl overflow-hidden">
        <button aria-label="Cerrar ventana"
          onClick={onClose}
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground p-1.5 rounded-full hover:bg-muted transition-colors z-10"
        >
          <X className="h-5 w-5" />
        </button>

        <CardHeader className="pb-2 border-b border-border/40 bg-muted/20">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-bold uppercase tracking-widest mb-2 w-fit">
            <Heart className="h-3.5 w-3.5 fill-primary" />
            <span>Encuesta de Calidad</span>
          </div>
          <CardTitle className="text-2xl font-black text-foreground">
            Evaluar Experiencia Docente
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Si la academia publica tu opinión como testimonio, aparecerá sin tu nombre.
          </p>
        </CardHeader>

        <CardContent className="pt-6 space-y-6">
          {/* Teacher Info Card */}
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-muted/30 border border-border/60">
            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-lg shrink-0">
              <UserCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Docente de la Edición
              </p>
              {teachers.length > 1 && !success ? (
                <select
                  aria-label="Docente a evaluar"
                  value={activeTeacher?.id ?? ""}
                  disabled={loading}
                  onChange={event => {
                    setSelectedTeacherId(event.target.value);
                    setError("");
                  }}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium"
                >
                  {teachers.map(teacher => (
                    <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>
                  ))}
                </select>
              ) : <p className="text-base font-bold text-foreground">{teacherName}</p>}
              <p className="text-xs text-muted-foreground">{cohort?.name}</p>
            </div>
          </div>

          {error && (
            <div role="alert" className="flex items-center gap-2 rounded-xl border border-[var(--error-text)]/20 bg-[var(--error-surface)] p-3 text-sm text-[var(--error-text)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success ? (
            <div className="text-center py-10 space-y-4 animate-in fade-in">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-[var(--success-foreground)]/20 bg-[var(--success)] text-[var(--success-foreground)] shadow-inner">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <h3 className="text-2xl font-black text-foreground">¡Evaluación Registrada!</h3>
              <div className="flex flex-wrap justify-center gap-2">
                {teachers.length > 1 && (
                  <Button variant="outline" onClick={() => {
                    setSelectedTeacherId(teachers.find(teacher => teacher.id !== teacherId)?.id ?? "");
                    setComment("");
                    setScore(5);
                    setHoverScore(null);
                    setSuccess(false);
                  }}>Evaluar a otro docente</Button>
                )}
                <Button onClick={onClose}>Listo</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Star Rating Control */}
              <div className="text-center space-y-3 p-4 rounded-2xl bg-card border border-border/60 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  ¿Cómo calificas la enseñanza del docente?
                </p>
                <div className="flex justify-center items-center gap-2 py-2">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      aria-label={`Calificar con ${val} de 5`}
                      aria-pressed={score === val}
                      onMouseEnter={() => setHoverScore(val)}
                      onMouseLeave={() => setHoverScore(null)}
                      onClick={() => setScore(val)}
                      className="p-1.5 transition-transform duration-200 ease-[var(--ease-out)] hover:scale-125 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                    >
                      <Star
                        className={`h-9 w-9 transition-colors ${
                          displayScore >= val
                            ? "text-[var(--hero-accent)] fill-[var(--hero-accent)] drop-shadow-sm"
                            : "text-muted-foreground/30"
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <div className="h-6 flex items-center justify-center">
                  <span className={`text-sm font-bold transition-colors ${RATING_LABELS[displayScore]?.color}`}>
                    {RATING_LABELS[displayScore]?.title}
                  </span>
                </div>
              </div>

              {/* Comment Textarea */}
              <div className="space-y-2">
                <label htmlFor="student-evaluate-teacher-modal-0" className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  Comentarios Adicionales (Opcional)
                </label>
                <textarea
 id="student-evaluate-teacher-modal-0"                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  className="w-full rounded-xl border border-input bg-background/60 focus:bg-background px-4 py-3 text-base sm:text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-[border-color,box-shadow,background-color] duration-150 resize-none"
                  placeholder="¿Qué aspectos destacarías del profesor o qué sugerencias tienes para las clases?"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="rounded-xl"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={loading}
                  className="rounded-xl px-7 shadow-lg shadow-primary/20 font-bold"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Enviar Evaluación
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </Modal>
  );
}
