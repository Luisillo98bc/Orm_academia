"use client";

import type { Cohort, Deliverable, Evaluation, User } from "@/types/domain";

import { useState, useEffect, useEffectEvent } from "react";
import { fetchApi } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { Loader2, ClipboardList, BookOpen, Calendar, CheckCircle2, Clock, AlertCircle, ChevronRight, FileText } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";

export default function TeacherEvaluationsPage() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<Cohort[]>([]);
  const [evaluationsByClass, setEvaluationsByClass] = useState<Record<string, Evaluation[]>>({});
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const allCohorts = await fetchApi("/academic/cohorts");
      const isAdmin = Boolean(user?.roles?.some((r) => {
        const name = typeof r === "string" ? r : (r as { role?: { name?: string }; name?: string })?.role?.name || (r as { name?: string })?.name;
        return name?.toUpperCase() === "ADMIN";
      }));
      const myClasses = isAdmin
        ? allCohorts
        : allCohorts.filter((c: Cohort) => c.teachers?.some((t: User) => t.id === user?.id));
      setClasses(myClasses);

      // Load evaluations for each class
      const evalMap: Record<string, Evaluation[]> = {};
      await Promise.all(
        myClasses.map(async (cls: Cohort) => {
          try {
            const evals = await fetchApi(`/evaluations/cohort/${cls.id}`);
            const evalsData = evals?.data || evals || [];
            evalMap[cls.id] = Array.isArray(evalsData) ? evalsData : [];
          } catch {
            evalMap[cls.id] = [];
          }
        })
      );
      setEvaluationsByClass(evalMap);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

    const loadDataEffect = useEffectEvent(loadData);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadDataEffect();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  if (loading) {
    return <div className="flex justify-center p-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (classes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center border rounded-xl bg-card/50 glass">
        <ClipboardList className="h-12 w-12 text-muted-foreground mb-4" />
        <h3 className="text-xl font-bold">Sin evaluaciones</h3>
        <p className="text-muted-foreground mt-2 max-w-md">
          No tienes clases asignadas. Las evaluaciones aparecerán aquí cuando tengas ediciones activas.
        </p>
      </div>
    );
  }

  const isPendingDeliverable = (d: Deliverable) =>
    (d.status === "PENDING" || d.status === "LATE") && !d.grade;
  const totalEvaluations = Object.values(evaluationsByClass).reduce((sum, evals) => sum + evals.length, 0);
  const pendingGrading = Object.values(evaluationsByClass).reduce((sum, evals) => {
    return sum + evals.filter((e: Evaluation) => (e.deliverables || []).some(isPendingDeliverable)).length;
  }, 0);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Seguimiento académico" title="Evaluaciones" description="Gestiona las evaluaciones y calificaciones de tus clases." />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard icon={ClipboardList} label="Total evaluaciones" value={totalEvaluations} tone="primary" />
        <MetricCard icon={Clock} label="Por calificar" value={pendingGrading} tone="warning" />
        <MetricCard icon={BookOpen} label="Clases activas" value={classes.length} tone="success" />
      </div>

      {/* Evaluations by Class */}
      <div className="space-y-6">
        {classes.map((cls) => {
          const evals = evaluationsByClass[cls.id] || [];

          return (
            <div key={cls.id} className="bg-card rounded-xl border border-border/50 overflow-hidden glass">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-primary/10">
                    <BookOpen className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg">{cls.name}</h3>
                    <p className="text-sm text-muted-foreground">{cls.course?.name}</p>
                  </div>
                </div>
                <Link href={`/dashboard/classes/${cls.id}`}>
                  <Button variant="outline" size="sm" className="gap-1.5">
                    Entrar al Salón <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>

              {evals.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  <FileText className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No hay evaluaciones creadas para esta clase.</p>
                  <Link href={`/dashboard/classes/${cls.id}`}>
                    <Button variant="link" size="sm" className="mt-1">Crear desde el Salón →</Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {evals.map((ev: Evaluation) => {
                    const deliverables = ev.deliverables || [];
                    const submitted = deliverables.filter(isPendingDeliverable).length;
                    const graded = deliverables.filter((d: Deliverable) => d.status === "GRADED" || (d.grade !== null && d.grade !== undefined)).length;
                    const total = deliverables.length;

                    return (
                      <div key={ev.id} className="p-4 flex items-center gap-4 hover:bg-muted/30 transition-colors">
                        <div className="p-2 rounded-lg bg-muted/50">
                          <ClipboardList className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold truncate">{ev.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              Vence: {ev.dueDate ? new Date(ev.dueDate).toLocaleDateString() : "Sin límite"}
                            </span>
                            <span className="flex items-center gap-1">
                              <FileText className="h-3 w-3" />
                              {total} entregas
                            </span>
                            {submitted > 0 && (
                              <span className="flex items-center gap-1 text-warning-foreground">
                                <AlertCircle className="h-3 w-3" />
                                {submitted} por calificar
                              </span>
                            )}
                            {graded > 0 && (
                              <span className="flex items-center gap-1 text-success-foreground">
                                <CheckCircle2 className="h-3 w-3" />
                                {graded} calificadas
                              </span>
                            )}
                          </div>
                        </div>
                        <Link href={`/dashboard/classes/${cls.id}`}>
                          <Button variant="ghost" size="sm">
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
