"use client";

import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { AcademicAccent } from "@/components/ui/academic-accent";
import { ArrowDown, ClipboardList, Clock3, ListChecks, Megaphone, MessageSquare, Plus, Search } from "lucide-react";
import { ClassroomHeader } from "./classroom-header";

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';
import { useConfirm } from '@/components/confirm-provider';
import { fetchApi, getErrorMessage, resolveFileUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSubmissionDraft } from '@/lib/use-submission-draft';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { QueryState } from '@/components/dashboard/query-state';
import { useSessionClock } from '@/lib/class-sessions';
import { ActivityEditor, QuestionFields } from './activity-editor';
import { QuizRunner } from './quiz-runner';
import { type Activity, type Attempt, type ClassroomPost, type Question, type Submission, dateLabel, localDate } from './types';

const textarea = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm';
const statusLabel: Record<string, string> = { PENDING: 'En revisión', LATE: 'Entregado con retraso', RETURNED: 'Devuelto para corregir', GRADED: 'Calificado' };
const submissionTone: Record<string, StatusTone> = { PENDING: "warning", LATE: "warning", RETURNED: "error", GRADED: "success" };

function studentActivityState(activity: Activity, now: number) {
  const submission = activity.deliverables[0];
  const openAttempt = activity.quizAttempts.find((attempt) => !attempt.submittedAt);
  const deadlinePassed = Boolean(activity.dueDate && Date.parse(activity.dueDate) <= now);

  if (activity.kind === 'QUIZ') {
    const running = Boolean(openAttempt && Date.parse(openAttempt.expiresAt) > now);
    const firstAttempt = !deadlinePassed && activity.quizAttempts.length === 0 && activity.maxAttempts > 0;
    const tone: StatusTone = running ? 'info' : firstAttempt ? 'warning' : 'neutral';
    return {
      needsAction: running || firstAttempt,
      canSubmit: false,
      openAttempt,
      quizAction: openAttempt ? (running ? 'Retomar intento' : 'Consultar resultado') : activity.quizAttempts.length ? 'Volver a intentar' : 'Comenzar cuestionario',
      canStartQuiz: Boolean(openAttempt) || (!deadlinePassed && activity.quizAttempts.length < activity.maxAttempts),
      label: running ? 'En curso' : openAttempt ? 'Intento vencido' : submission ? null : deadlinePassed ? 'Cuestionario cerrado' : firstAttempt ? 'Por responder' : 'Respondido',
      tone,
      actionDeadline: Date.parse(running && openAttempt ? openAttempt.expiresAt : activity.dueDate ?? ''),
    };
  }

  const closed = deadlinePassed && !activity.allowLate;
  const returned = submission?.status === 'RETURNED';
  const tone: StatusTone = closed ? 'neutral' : 'warning';
  return {
    needsAction: !closed && (!submission || returned),
    canSubmit: !closed && (!submission || returned || (activity.allowResubmit && submission.grade?.status !== 'PUBLISHED')),
    openAttempt: undefined,
    quizAction: '',
    canStartQuiz: false,
    label: closed && (!submission || returned) ? 'Plazo cerrado' : submission ? null : deadlinePassed ? 'Entrega con retraso habilitada' : 'Por entregar',
    tone,
    actionDeadline: deadlinePassed ? NaN : Date.parse(activity.dueDate ?? ''),
  };
}

const needsReview = (delivery: Submission) => delivery.status === 'PENDING' || delivery.status === 'LATE';

type ClassroomSection = 'activities' | 'posts' | 'modules' | 'bank';

const workspaceSections = [
  { key: 'activities', title: 'Actividades', icon: ClipboardList },
  { key: 'posts', title: 'Anuncios del curso', icon: Megaphone },
  { key: 'bank', title: 'Banco de preguntas', icon: ListChecks },
] as const;

function ClassroomLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-card p-4 text-sm">
    <p>{message}</p>
    <Button variant="outline" onClick={onRetry}>Reintentar</Button>
  </div>;
}

function SubmissionForm({ activity, cohortId, onSaved }: { activity: Activity; cohortId: string; onSaved: () => Promise<void> }) {
  const { draft, updateDraft, clearDraft, notice, ready } = useSubmissionDraft(activity.id);
  const { fileUrl, comment } = draft;
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [sendStatus, setSendStatus] = useState('');
  useUnsavedChanges(Boolean(fileUrl || comment || file));
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; setBusy(true); setError(''); setSendStatus('');
    try {
      if (file) {
        if (file.size > 100 * 1024 * 1024) throw new Error('El archivo debe pesar como máximo 100 MB');
        const body = new FormData(); body.append('file', file); body.append('comment', comment);
        await fetchApi(`/classroom/evaluations/${activity.id}/upload`, { method: 'POST', body });
      } else await fetchApi(`/classroom/evaluations/${activity.id}/submit`, { method: 'POST', body: JSON.stringify({ fileUrl, comment }) });
      clearDraft();
      setFile(null);
      form.reset();
      await onSaved();
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  }

  async function checkSubmission() {
    setChecking(true);
    setSendStatus('');
    try {
      const activities: Activity[] = await fetchApi(`/classroom/cohorts/${cohortId}/evaluations`);
      const current = activities.find(item => item.id === activity.id);
      if (!current) {
        setSendStatus('La actividad ya no está disponible. Tu borrador sigue abierto.');
        return;
      }
      const receipt = current.deliverables[0];
      const previous = activity.deliverables[0];
      if (!receipt) setSendStatus('No hay una entrega registrada. Puedes intentar el envío de nuevo.');
      else if (previous && receipt.submittedAt === previous.submittedAt && receipt.id === previous.id) {
        setSendStatus(`La última entrega sigue siendo la del ${dateLabel(receipt.submittedAt)}. Puedes volver a intentar el envío.`);
      } else {
        await onSaved();
        setSendStatus('Hay una nueva entrega registrada. Puedes consultar su estado en la actividad.');
      }
    } catch {
      setSendStatus('No pudimos consultar el estado de la entrega. Intenta consultarlo de nuevo.');
    } finally {
      setChecking(false);
    }
  }
  return <form onSubmit={submit} className="mt-4 space-y-4 rounded-xl border bg-muted/50 p-3 sm:p-5" aria-label={`Entregar ${activity.title}`}>
    <p className="flex items-center gap-2 text-base font-semibold"><ClipboardList aria-hidden="true" className="size-4 text-primary" />{activity.deliverables.length ? 'Enviar una nueva versión' : 'Entregar trabajo'}</p>
    <fieldset disabled={busy || checking || !ready} className="space-y-3">
    <label className="block text-sm">Enlace a tu trabajo<Input type="url" required={!file} disabled={Boolean(file)} value={fileUrl} onChange={(e) => updateDraft({ ...draft, fileUrl: e.target.value })} placeholder="https://github.com/… o https://drive.google.com/…" /></label>
    <label className="block text-sm">O adjunta un archivo (hasta 100 MB)<Input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.zip,.png,.jpg,.jpeg,.webp,.mp4,.webm" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
    <label className="block text-sm">Comentario al docente<textarea className={textarea} maxLength={10000} value={comment} onChange={(e) => updateDraft({ ...draft, comment: e.target.value })} /></label>
    <p className="text-xs text-muted-foreground">Los enlaces y comentarios se conservan en esta pestaña. Los archivos deben seleccionarse de nuevo al volver.</p>
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {error && <div className="space-y-2 rounded-lg border border-destructive/30 bg-card p-3">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <p className="text-sm text-muted-foreground">Consulta el estado antes de volver a enviar. Puedes seguir editando tu borrador.</p>
      <Button type="button" variant="outline" onClick={() => void checkSubmission()}>{checking ? 'Consultando…' : 'Consultar estado de la entrega'}</Button>
      {sendStatus && <p role="status" className="text-sm">{sendStatus}</p>}
    </div>}
    <Button type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar entrega'}</Button>
    </fieldset>
  </form>;
}

function GradeForm({ activity, submission, onSaved }: { activity: Activity; submission: Submission; onSaved: () => Promise<void> }) {
  const rubric = activity.rubric ?? [];
  const [score, setScore] = useState(submission.grade?.score ?? 0);
  const [feedback, setFeedback] = useState(submission.grade?.feedback || '');
  const [rubricScores, setRubricScores] = useState<number[]>(submission.grade?.rubricScores || rubric.map(() => 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function grade(action: 'draft' | 'publish' | 'return') {
    setBusy(true); setError('');
    try {
      if (action === 'return' && !feedback.trim()) throw new Error('Explica qué debe corregir el estudiante');
      await fetchApi(`/classroom/deliverables/${submission.id}/${action === 'return' ? 'return' : 'grade'}`, { method: 'POST', body: JSON.stringify(action === 'return' ? { feedback } : { score, feedback, rubricScores: rubric.length ? rubricScores : undefined, draft: action === 'draft' }) });
      await onSaved();
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  }
  return <div className="mt-4 space-y-3">
    {rubric.length ? rubric.map((c, i) => <label key={i} className="flex flex-wrap items-center justify-between gap-2 text-sm">{c.title} · máximo {c.points}<Input aria-label={`Puntaje: ${c.title}`} className="w-28" type="number" min={0} max={c.points} step="0.01" value={rubricScores[i]} onChange={(e) => setRubricScores(rubricScores.map((old, index) => index === i ? Number(e.target.value) : old))} /></label>) : <label className="block text-sm">Nota (máximo {activity.maxScore})<Input type="number" min={0} max={activity.maxScore} step="0.01" value={score} onChange={(e) => setScore(Number(e.target.value))} /></label>}
    <label className="block text-sm">Retroalimentación<textarea className={textarea} value={feedback} maxLength={10000} onChange={(e) => setFeedback(e.target.value)} /></label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy || submission.status === 'RETURNED'} onClick={() => void grade('publish')}>Publicar nota</Button><Button variant="outline" disabled={busy || submission.status === 'RETURNED'} onClick={() => void grade('draft')}>Guardar borrador</Button><Button variant="outline" disabled={busy} onClick={() => void grade('return')}>Devolver para corregir</Button></div>
  </div>;
}

function PostEditor({ cohortId, post, onClose, onSaved }: { cohortId: string; post?: ClassroomPost; onClose: () => void; onSaved: () => Promise<void> }) {
  const [title, setTitle] = useState(post?.title || '');
  const [content, setContent] = useState(post?.content || '');
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const [publishedAt, setPublishedAt] = useState(localDate(post?.publishedAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await fetchApi(`/classroom/cohorts/${cohortId}/posts${post ? `/${post.id}` : ''}`, { method: post ? 'PATCH' : 'POST', body: JSON.stringify({ title, content, pinned, publishedAt: publishedAt ? new Date(publishedAt).toISOString() : undefined }) });
      await onSaved(); onClose();
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-4 rounded-xl border bg-card p-5" aria-label="Publicar anuncio del curso"><h2 className="text-lg font-semibold">{post ? 'Editar anuncio' : 'Nuevo anuncio del curso'}</h2><label className="block text-sm">Título<Input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label><label className="block text-sm">Mensaje<textarea className={textarea} required maxLength={10000} rows={4} value={content} onChange={(e) => setContent(e.target.value)} /></label><label className="block text-sm">Programar publicación (opcional)<Input type="datetime-local" value={publishedAt} onChange={(e) => setPublishedAt(e.target.value)} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />Fijar al inicio</label>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex gap-2"><Button disabled={busy} type="submit">{busy ? 'Guardando…' : 'Guardar anuncio'}</Button><Button disabled={busy} type="button" variant="ghost" onClick={onClose}>Cancelar</Button></div></form>;
}

function QuestionBank({ cohortId, bank, onSaved }: { cohortId: string; bank: Question[]; onSaved: () => Promise<void> }) {
  const [question, setQuestion] = useState<Question>({ prompt: '', options: ['', '', '', ''], correctIndex: 0, points: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirm();
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await fetchApi(`/classroom/cohorts/${cohortId}/questions`, { method: 'POST', body: JSON.stringify(question) });
      setQuestion({ prompt: '', options: ['', '', '', ''], correctIndex: 0, points: 1 }); await onSaved();
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!await confirm({ title: 'Quitar pregunta del banco', description: 'Los cuestionarios ya creados conservan su copia de esta pregunta.', confirmLabel: 'Quitar' })) return;
    try { await fetchApi(`/classroom/questions/${id}`, { method: 'DELETE' }); await onSaved(); } catch (err) { setError(getErrorMessage(err)); }
  }
  return <div className="space-y-5"><form onSubmit={save} className="space-y-4 rounded-xl border bg-card p-5"><h2 className="text-lg font-semibold">Banco de preguntas</h2><p className="text-sm text-muted-foreground">Prepara preguntas y reutilízalas al crear cuestionarios de este curso.</p><QuestionFields question={question} onChange={setQuestion} />{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar en el banco'}</Button></form><div className="divide-y rounded-xl border bg-card">{bank.length ? bank.map((q) => <div key={q.id} className="flex items-start justify-between gap-3 p-4"><div><p className="font-medium">{q.prompt}</p><p className="mt-1 text-sm text-muted-foreground">Correcta: {q.options[q.correctIndex]} · {q.points} puntos</p></div><Button variant="ghost" onClick={() => void remove(q.id!)}>Quitar</Button></div>) : <p className="p-5 text-sm text-muted-foreground">Todavía no hay preguntas guardadas.</p>}</div></div>;
}

export function ClassroomWorkspace({ cohortId, section }: { cohortId: string; section?: 'activities' | 'posts' }) {
  const { user } = useAuth();
  const now = useSessionClock();
  const manager = Boolean(user?.roles.some((role) => ['ADMIN', 'DOCENTE'].includes(role)));
  const [localTab, setTab] = useState<'activities' | 'posts' | 'bank'>('activities');
  const tab = section ?? localTab;
  const [activities, setActivities] = useState<Activity[]>([]);
  const [posts, setPosts] = useState<ClassroomPost[]>([]);
  const [modules, setModules] = useState<{ id: string; title: string }[]>([]);
  const [bank, setBank] = useState<Question[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailures, setLoadFailures] = useState<Partial<Record<ClassroomSection, string>>>({});
  const loadGeneration = useRef(0);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<Activity | 'new' | null>(null);
  const [postEditor, setPostEditor] = useState<ClassroomPost | 'new' | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [busyId, setBusyId] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const confirm = useConfirm();
  async function load() {
    const generation = ++loadGeneration.current;
    setError('');
    const base = `/classroom/cohorts/${cohortId}`;
    const [items, announcements, syllabus, questions] = await Promise.allSettled([
      section === 'posts' ? Promise.resolve([]) : fetchApi(`${base}/evaluations`),
      section === 'activities' ? Promise.resolve([]) : fetchApi(`${base}/posts`),
      section === 'posts' ? Promise.resolve([]) : fetchApi(`/academic/cohorts/${cohortId}/modules`),
      manager && section !== 'posts' ? fetchApi(`${base}/questions`) : Promise.resolve([]),
    ]);
    if (generation !== loadGeneration.current) return;

    const failures: Partial<Record<ClassroomSection, string>> = {};
    if (items.status === 'fulfilled') setActivities(items.value);
    else failures.activities = 'No pudimos actualizar las actividades.';
    if (announcements.status === 'fulfilled') setPosts(announcements.value);
    else failures.posts = 'No pudimos actualizar los anuncios.';
    if (syllabus.status === 'fulfilled') setModules(syllabus.value);
    else failures.modules = 'El filtro por módulo no se pudo actualizar.';
    if (questions.status === 'fulfilled') setBank(questions.value);
    else failures.bank = 'No pudimos actualizar el banco de preguntas.';
    setLoadFailures(failures);
    setLoading(false);
  }
  useEffect(() => {
    if (loading) return;
    const focusActivity = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (!target?.id.startsWith('activity-')) return;
      const deliveryId = new URLSearchParams(window.location.search).get('submission');
      const delivery = deliveryId ? document.getElementById(`submission-${deliveryId}`) : null;
      if (delivery instanceof HTMLDetailsElement && target.contains(delivery)) {
        delivery.open = true;
        const group = delivery.parentElement?.closest('details');
        if (group) group.open = true;
        delivery.scrollIntoView({ block: 'center' });
        delivery.querySelector('summary')?.focus({ preventScroll: true });
      } else {
        target.scrollIntoView({ block: 'start' });
        target.focus({ preventScroll: true });
      }
    };
    const timer = window.setTimeout(focusActivity, 0);
    window.addEventListener('hashchange', focusActivity);
    return () => { window.clearTimeout(timer); window.removeEventListener('hashchange', focusActivity); };
  }, [loading, cohortId, loadFailures.activities]);
  const loadEffect = useEffectEvent(load);
  useEffect(() => { if (user) { const timer = window.setTimeout(() => void loadEffect(), 0); return () => window.clearTimeout(timer); } }, [cohortId, section, user]);
  async function remove(path: string, title: string) {
    if (!await confirm({ title, description: 'El contenido dejará de estar visible para los estudiantes. Se conservarán las entregas para el registro académico.', confirmLabel: 'Retirar' })) return;
    setBusyId(path);
    try { await fetchApi(path, { method: 'DELETE' }); await load(); } catch (err) { setError(getErrorMessage(err)); } finally { setBusyId(''); }
  }
  async function start(activity: Activity, attemptId?: string) {
    setBusyId(activity.id); setError('');
    try {
      const nextAttempt: Attempt = await fetchApi(`/classroom/evaluations/${activity.id}/attempts`, { method: 'POST', body: JSON.stringify({ attemptId }) });
      if (nextAttempt.submittedAt) await load();
      else setAttempt(nextAttempt);
    }
    catch (err) { setError(getErrorMessage(err)); } finally { setBusyId(''); }
  }
  const activityRows = activities.map((activity) => ({
    activity,
    studentState: studentActivityState(activity, now),
    reviewCount: activity.deliverables.filter(needsReview).length,
    submitted: activity.kind === 'QUIZ'
      ? activity.quizAttempts.some(attempt => attempt.submittedAt)
      : activity.deliverables.some(delivery => delivery.status !== 'RETURNED'),
  }));
  const pending = activityRows.filter(({ studentState }) => studentState.needsAction);
  const reviewCount = activityRows.reduce((sum, row) => sum + row.reviewCount, 0);
  const next = pending.sort((a, b) =>
    Number(Boolean(b.studentState.openAttempt)) - Number(Boolean(a.studentState.openAttempt)) ||
    (a.studentState.actionDeadline || Infinity) - (b.studentState.actionDeadline || Infinity),
  )[0];
  const term = search.trim().toLocaleLowerCase('es');
  const visible = activityRows.filter(({ activity, studentState, reviewCount, submitted }) =>
    activity.title.toLocaleLowerCase('es').includes(term) &&
    (filter === 'all' || activity.moduleId === filter ||
      (filter === 'pending' && studentState.needsAction) || (filter === 'submitted' && submitted) || (filter === 'review' && reviewCount > 0)),
  );

  function openNextActivity(id: string) {
    setSearch('');
    setFilter('all');
    window.requestAnimationFrame(() => {
      const target = document.getElementById(`activity-${id}`);
      target?.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    });
  }

  return <section aria-label={section === 'posts' ? 'Anuncios del curso' : 'Trabajo del curso'} className={`w-full min-w-0 space-y-5 ${section ? '' : 'pb-12'}`}>
    {!section && <div className="overflow-hidden rounded-3xl border bg-card">
      <ClassroomHeader title="Trabajo del curso" backLabel="Volver al curso" backScroll={manager} backHref={manager ? `/dashboard/classes/${cohortId}` : `/dashboard/my-courses/${cohortId}`}>
        <Button asChild variant="outline" className="min-h-11 w-fit gap-2 border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white dark:border-white/25 dark:bg-white/10 dark:hover:bg-white/20">
          <Link href={`/dashboard/classes/${cohortId}/forum`}><MessageSquare aria-hidden="true" className="size-4" />Foros del curso</Link>
        </Button>
      </ClassroomHeader>
      <nav className="flex flex-wrap gap-1.5 p-2 sm:gap-2 sm:px-4" aria-label="Secciones del aula">
        {workspaceSections.filter(({ key }) => key !== 'bank' || manager).map(({ key, title, icon: Icon }) => (
          <Button key={key} type="button" variant="ghost" className={`min-h-11 gap-2 px-3 ${tab === key ? 'bg-primary/10 text-primary' : 'text-muted-foreground'}`} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
            <Icon aria-hidden="true" className="size-4" />{title}
          </Button>
        ))}
      </nav>
    </div>}
    <QueryState onChange={params => { if (manager && params.get("review") === "1") setFilter("review"); }} />
    {error && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-card p-4 text-sm"><span>{error}</span><Button onClick={() => void load()}>Reintentar</Button><Button asChild variant="outline"><Link href="/dashboard/calendar">Volver al calendario</Link></Button></div>}
    {loadFailures[tab] && <ClassroomLoadError message={loadFailures[tab]} onRetry={() => void load()} />}
    {loading ? (
      <div role="status" aria-label="Cargando el aula" className="space-y-4 py-6">
        <div className="h-12 w-full rounded-xl shimmer-loading" />
        <div className="h-36 w-full rounded-2xl shimmer-loading" />
        <div className="h-36 w-full rounded-2xl shimmer-loading" />
      </div>
    ) : <>
      {tab === 'activities' && <>
        {attempt ? <QuizRunner key={attempt.id} attempt={attempt} onFinished={load} onClose={() => setAttempt(null)} /> : <>
          {!loadFailures.activities && activities.length > 0 && (manager ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-warning-foreground/15 bg-warning p-4 sm:p-5">
              <div className="flex min-w-0 items-center gap-3 text-warning-foreground">
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-warning-foreground/10"><ListChecks className="size-5" /></span>
                <div><h2 className="text-base font-bold">Entregas por revisar</h2>
                  <p className="text-sm">{reviewCount === 0 ? 'Estás al día con las entregas.' : `${reviewCount} ${reviewCount === 1 ? 'entrega espera' : 'entregas esperan'} revisión.`}</p></div>
              </div>
              {reviewCount > 0 && <Button variant="outline" aria-pressed={filter === 'review'} onClick={() => { setSearch(''); setFilter(filter === 'review' ? 'all' : 'review'); }}>Solo entregas por revisar</Button>}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-info-foreground/15 bg-info p-4 sm:p-5">
              <div className="flex min-w-0 items-start gap-3 text-info-foreground">
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-info-foreground/10"><ClipboardList className="size-5" /></span>
                <div className="min-w-0"><h2 className="text-base font-bold">{pending.length === 0 ? 'Estás al día con tus actividades' : `${pending.length} ${pending.length === 1 ? 'actividad pendiente' : 'actividades pendientes'}`}</h2>
                {next && <>
                  <p className="mt-1 break-words text-sm">{next.activity.title}</p>
                  {Number.isFinite(next.studentState.actionDeadline) && <p className="mt-1 text-xs">Hasta {dateLabel(new Date(next.studentState.actionDeadline).toISOString())}</p>}
                </>}
                </div>
              </div>
              {next && <Button className="gap-2" onClick={() => openNextActivity(next.activity.id)}>Ir a la actividad <ArrowDown aria-hidden="true" className="size-4" /></Button>}
            </div>
          ))}
          {editor && <ActivityEditor key={editor === 'new' ? 'new' : editor.id} cohortId={cohortId} activity={editor === 'new' ? undefined : editor} modules={modules} bank={bank ?? []} onSaved={load} onClose={() => setEditor(null)} />}
          {loadFailures.modules && <ClassroomLoadError message={loadFailures.modules} onRetry={() => void load()} />}
          {(!loadFailures.activities || activities.length > 0) && <>
          <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-end lg:flex">
            <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium">Buscar actividad<span className="relative block"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="min-h-10 pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Título de la tarea o cuestionario" /></span></label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">Filtrar<select className={`${textarea} min-h-10 lg:w-60`} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Todas las actividades</option><option value={manager ? 'review' : 'pending'}>{manager ? 'Entregas por revisar' : 'Pendientes por hacer'}</option>{!manager && <option value="submitted">Ya entregadas o respondidas</option>}{modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
            {manager && <Button className="min-h-10 gap-2" onClick={() => setEditor('new')}><Plus aria-hidden="true" className="size-4" />Crear actividad</Button>}
          </div>
          <p className="text-sm text-muted-foreground" role="status">{visible.length} {visible.length === 1 ? 'actividad' : 'actividades'}</p>
          {visible.length === 0 && <div className="rounded-xl border border-dashed p-8 text-center"><h2 className="font-semibold">No hay actividades en esta vista</h2>{(search || filter !== 'all') && <Button variant="outline" className="mt-3" onClick={() => { setSearch(''); setFilter('all'); }}>Ver todas las actividades</Button>}</div>}
          {visible.map(({ activity, studentState }) => {
            const rubric = activity.rubric ?? [];
            const submission = activity.deliverables[0];
            const deliveries = filter === 'review' ? activity.deliverables.filter(needsReview) : activity.deliverables;
            const kind = activity.kind === 'QUIZ' ? 'Cuestionario' : 'Tarea';
            const ActivityIcon = activity.kind === 'QUIZ' ? ListChecks : ClipboardList;
            return <article id={`activity-${activity.id}`} tabIndex={-1} className="min-w-0 scroll-mt-5 overflow-hidden rounded-2xl border bg-card focus:outline-2 focus:outline-primary" key={activity.id}>
              <header className="flex flex-wrap items-start justify-between gap-3 border-b bg-muted/45 p-4 sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-2">
                    <AcademicAccent tone={activity.kind === 'QUIZ' ? 'violet' : 'blue'}><ActivityIcon aria-hidden="true" className="size-4" />{kind}{manager && !activity.isPublished ? ' · Borrador' : ''}</AcademicAccent>
                    {!manager && studentState.label && <StatusBadge tone={studentState.tone}>{studentState.label}</StatusBadge>}
                  </div>
                  <h2 className="mt-2 break-words text-lg font-bold tracking-tight sm:text-xl">{activity.title}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><Clock3 aria-hidden="true" className="size-4 shrink-0" />{activity.dueDate ? `Hasta ${dateLabel(activity.dueDate)}` : 'Sin fecha límite'}</span>
                    <span>{activity.maxScore} puntos · Peso {activity.weight}%</span>
                  </div>
                </div>
                {manager && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setEditor(activity)}>Editar</Button><Button size="sm" variant="ghost" disabled={Boolean(busyId)} onClick={() => void remove(`/classroom/evaluations/${activity.id}`, 'Retirar actividad')}>Retirar</Button></div>}
              </header>
              <div className="space-y-4 p-4 empty:hidden sm:p-5">
                {activity.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{activity.description}</p>}
                {rubric.length > 0 && <details className="rounded-lg bg-muted/30 p-3"><summary className="cursor-pointer text-sm font-semibold">Criterios de evaluación</summary><ul className="mt-3 space-y-2 text-sm">{rubric.map((c, i) => <li className="flex justify-between gap-3" key={i}><span>{c.title}</span><span>{c.points} puntos</span></li>)}</ul></details>}
                {activity.kind === 'QUIZ' && <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">{activity.questionCount} preguntas · {activity.timeLimitMinutes} minutos · {activity.maxAttempts} intento(s)</p>
                  {!manager && studentState.canStartQuiz && <Button disabled={busyId === activity.id} onClick={() => void start(activity, studentState.openAttempt?.id)}>
                    {studentState.quizAction}
                  </Button>}
                  {activity.quizAttempts.length > 0 && <details>
                    <summary className="cursor-pointer text-sm font-medium">Historial de intentos ({activity.quizAttempts.length})</summary>
                    <ul className="mt-2 space-y-2 text-sm">
                      {activity.quizAttempts.map((attempt) => <li key={attempt.id}>
                        Intento {attempt.number}{manager ? ` · ${activity.deliverables.find((delivery) => delivery.studentId === attempt.studentId)?.student.firstName || 'Estudiante'}` : ''} · {attempt.submittedAt ? `${attempt.score}/${activity.maxScore}` : Date.parse(attempt.expiresAt) <= now ? 'Pendiente de calificación' : 'En curso'}
                      </li>)}
                    </ul>
                  </details>}
                </div>}
                {!manager && submission && <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4"><StatusBadge tone={submissionTone[submission.status] ?? "neutral"}>{statusLabel[submission.status] || submission.status}{submission.grade?.status === 'PUBLISHED' ? ` · ${submission.grade.score}/${activity.maxScore}` : ''}</StatusBadge>{activity.kind === 'ASSIGNMENT' && <a className="text-sm text-primary underline" href={resolveFileUrl(submission.fileUrl)} target="_blank" rel="noreferrer">Ver trabajo entregado</a>}<p className="text-xs text-muted-foreground">Entregado: {dateLabel(submission.submittedAt)}</p>{(submission.grade?.feedback || submission.returnFeedback) && <p className="whitespace-pre-wrap text-sm">Comentario del docente: {submission.grade?.feedback || submission.returnFeedback}</p>}{submission.revisions.length > 0 && <details><summary className="cursor-pointer text-sm">Versiones anteriores ({submission.revisions.length})</summary><ul className="mt-2 space-y-2">{submission.revisions.map((r) => <li key={r.id}><a className="text-sm text-primary underline" href={resolveFileUrl(r.fileUrl)} target="_blank" rel="noreferrer">Entrega del {dateLabel(r.submittedAt)}</a></li>)}</ul></details>}</div>}
                {!manager && studentState.canSubmit && <SubmissionForm key={`${activity.id}-${submission?.submittedAt || 'new'}`} activity={activity} cohortId={cohortId} onSaved={load} />}
              </div>
              {manager && <div className="border-t bg-muted/10 px-5 sm:px-6"><details className="py-4"><summary className="cursor-pointer text-sm font-semibold">Entregas y calificaciones ({deliveries.length})</summary>{deliveries.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Aún no hay entregas.</p>}<div className="mt-3 divide-y">{deliveries.map((delivery) => <details id={`submission-${delivery.id}`} key={`${delivery.id}-${delivery.submittedAt}-${delivery.grade?.status}-${delivery.status}`} className="py-4"><summary className="cursor-pointer text-sm font-medium">{delivery.student.firstName} {delivery.student.lastName} <StatusBadge tone={submissionTone[delivery.status] ?? "neutral"}>{statusLabel[delivery.status] || delivery.status}</StatusBadge>{delivery.grade && !delivery.grade.status.includes('DELETED') ? ` · ${delivery.grade.score}/${activity.maxScore} (${delivery.grade.status === 'PUBLISHED' ? 'publicada' : 'borrador'})` : ''}</summary><div className="mt-3 space-y-2">{activity.kind === 'ASSIGNMENT' && <a className="text-sm text-primary underline" href={resolveFileUrl(delivery.fileUrl)} target="_blank" rel="noreferrer">Abrir entrega</a>}<p className="text-xs text-muted-foreground">{dateLabel(delivery.submittedAt)}</p>{delivery.comment && <p className="whitespace-pre-wrap text-sm">{delivery.comment}</p>}{delivery.revisions.map((r) => <div key={r.id} className="text-sm"><a href={resolveFileUrl(r.fileUrl)} className="text-primary underline" target="_blank" rel="noreferrer">Versión del {dateLabel(r.submittedAt)}</a>{r.gradeSnapshot && <span> · Nota anterior {r.gradeSnapshot.score}</span>}</div>)}{activity.kind === 'ASSIGNMENT' && <GradeForm activity={activity} submission={delivery} onSaved={load} />}</div></details>)}</div></details></div>}
            </article>;
          })}
          </>}
        </>}
      </>}
      {tab === 'posts' && <div className="space-y-5">{manager && <Button onClick={() => setPostEditor('new')}>Publicar anuncio</Button>}{postEditor && <PostEditor key={postEditor === 'new' ? 'new' : postEditor.id} cohortId={cohortId} post={postEditor === 'new' ? undefined : postEditor} onSaved={load} onClose={() => setPostEditor(null)} />}{posts.length === 0 && !loadFailures.posts && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Todavía no hay anuncios del curso.</p>}{posts.map((post) => <article className="rounded-2xl border bg-card p-5 sm:p-6" key={post.id}><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs text-muted-foreground">{post.pinned ? 'Fijado · ' : ''}{post.author.firstName} {post.author.lastName} · {dateLabel(post.publishedAt)}</p><h2 className="mt-2 text-xl font-semibold">{post.title}</h2></div>{manager && <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => setPostEditor(post)}>Editar</Button><Button size="sm" variant="ghost" disabled={Boolean(busyId)} onClick={() => void remove(`/classroom/posts/${post.id}`, 'Retirar anuncio')}>Retirar</Button></div>}</div><p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{post.content}</p></article>)}</div>}
      {tab === 'bank' && manager && bank && <QuestionBank cohortId={cohortId} bank={bank} onSaved={load} />}
    </>}
  </section>;
}
