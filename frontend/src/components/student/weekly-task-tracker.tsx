"use client";

import type { Evaluation } from "@/types/domain";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Upload,
  FileText,
  Calendar,
  Award,
  Filter,
} from "lucide-react";

interface WeeklyTaskTrackerProps {
  evaluations: Evaluation[];
}

export function WeeklyTaskTracker({ evaluations }: WeeklyTaskTrackerProps) {
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "SUBMITTED">("ALL");
  const router = useRouter();

  const getTaskStatus = (evalItem: Evaluation) => {
    const deliverable = evalItem.deliverables?.[0];
    if (deliverable) {
      if (deliverable.status === "RETURNED") {
        return {
          type: "RETURNED",
          label: "Devuelto para corregir",
          color: "bg-warning text-warning-foreground border-warning-foreground/25",
          icon: AlertTriangle,
          deliverable,
        };
      }
      if (deliverable.score !== null && deliverable.score !== undefined) {
        return {
          type: "GRADED",
          label: `Calificado: ${deliverable.score}/${evalItem.maxScore || 20}`,
          color: "bg-success text-success-foreground border-success-foreground/25",
          icon: Award,
          deliverable,
        };
      }
      return {
        type: "SUBMITTED",
        label: deliverable.status === "LATE" ? "Entregado fuera de plazo (Pendiente)" : "Entregado (Pendiente de Nota)",
        color: "bg-primary/10 text-primary border-primary/30",
        icon: CheckCircle2,
        deliverable,
      };
    }

    if (!evalItem.dueDate) {
      return {
        type: "PENDING",
        label: "Sin fecha límite",
        color: "bg-muted/50 text-muted-foreground border-border",
        icon: Clock,
      };
    }

    const dueDate = new Date(evalItem.dueDate);
    const now = new Date();
    const diffHours = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (diffHours < 0) {
      return {
        type: "OVERDUE",
        label: "Vencida",
        color: "bg-[var(--error-surface)] text-[var(--error-text)] border-[var(--error-text)]/25",
        icon: AlertTriangle,
      };
    } else if (diffHours <= 48) {
      return {
        type: "URGENT",
        label: `Vence pronto (${Math.ceil(diffHours)}h restantes)`,
        color: "bg-warning text-warning-foreground border-warning-foreground/25",
        icon: Clock,
      };
    }
    return {
      type: "PENDING",
      label: "Pendiente",
      color: "bg-muted/50 text-muted-foreground border-border",
      icon: Clock,
    };
  };

  const filteredEvals = evaluations.filter((ev) => {
    const status = getTaskStatus(ev);
    if (filter === "PENDING") return status.type === "PENDING" || status.type === "URGENT" || status.type === "OVERDUE" || status.type === "RETURNED";
    if (filter === "SUBMITTED") return status.type === "SUBMITTED" || status.type === "GRADED";
    return true;
  }).sort((a, b) => {
    const aOverdue = getTaskStatus(a).type === "OVERDUE" ? 0 : 1;
    const bOverdue = getTaskStatus(b).type === "OVERDUE" ? 0 : 1;
    return aOverdue - bOverdue;
  });
  const overdueCount = evaluations.filter((evaluation) => getTaskStatus(evaluation).type === "OVERDUE").length;

  return (
    <div className="space-y-4">
      {overdueCount > 0 && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-[var(--error-text)]/25 bg-[var(--error-surface)] p-4 text-[var(--error-text)] ">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div><p className="font-semibold">Tienes {overdueCount} {overdueCount === 1 ? "tarea vencida" : "tareas vencidas"}</p><p className="mt-1 text-sm">Aparecen primero en la lista para que puedas priorizarlas.</p></div>
        </div>
      )}
      {/* Barra de Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/40 p-3 rounded-xl border border-border/50">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Filter className="h-4 w-4 text-primary" />
          <span>Filtrar Tareas:</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setFilter("ALL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filter === "ALL"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            Todas ({evaluations.length})
          </button>
          <button
            onClick={() => setFilter("PENDING")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filter === "PENDING"
                ? "bg-warning text-warning-foreground shadow-sm"
                : "bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            Por Entregar ({evaluations.filter(e => !e.deliverables?.[0]).length})
          </button>
          <button
            onClick={() => setFilter("SUBMITTED")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filter === "SUBMITTED"
                ? "bg-success text-success-foreground shadow-sm"
                : "bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            Completadas ({evaluations.filter(e => e.deliverables?.[0]).length})
          </button>
        </div>
      </div>

      {/* Lista de Evaluaciones / Tareas */}
      {filteredEvals.length === 0 ? (
        <div className="text-center p-8 border rounded-xl bg-card/50 text-muted-foreground">
          No hay tareas en esta categoría.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredEvals.map((ev) => {
            const status = getTaskStatus(ev);
            const StatusIcon = status.icon;

            return (
              <div
                key={ev.id}
                className="bg-card border border-border/60 rounded-xl p-4 shadow-sm hover:border-primary/40 transition-colors flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-foreground text-base">{ev.title}</span>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${status.color}`}>
                      <StatusIcon className="h-3.5 w-3.5" />
                      {status.label}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {ev.description || "Sin descripción adicional"}
                  </p>
                  <div className="flex items-center gap-4 pt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-primary" />
                      Fecha Límite: {ev.dueDate ? new Date(ev.dueDate).toLocaleString("es-ES") : "Sin fecha límite"}
                    </span>
                    <span>Puntaje Máximo: {ev.maxScore || 20} pts</span>
                  </div>
                  {/* Feedback si fue calificado o devuelto */}
                  {status.deliverable?.feedback && (
                    <div className={`mt-2 p-2.5 rounded-lg border text-xs ${
                      status.type === "RETURNED"
                        ? "bg-warning border-warning-foreground/25 text-warning-foreground"
                        : "bg-success border-success-foreground/25 text-success-foreground"
                    }`}>
                      <strong>Comentario del Profesor:</strong> {`“${status.deliverable.feedback}”`}
                    </div>
                  )}
                </div>

                <div className="shrink-0 w-full sm:w-auto">
                  {!status.deliverable ? (
                    <Button
                      size="sm"
                      onClick={() => router.push(`/dashboard/aula/${ev.cohortId}`)}
                      className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
                    >
                      <Upload className="h-4 w-4" />
                      Subir Tarea
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => router.push(`/dashboard/aula/${ev.cohortId}`)}
                      className="w-full sm:w-auto text-xs gap-1.5"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Reenviar / Ver Entrega
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
