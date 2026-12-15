"use client";

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ClassroomWorkspace } from '@/components/classroom/classroom-workspace';
import { useAuth } from '@/components/auth-provider';
import { SectionSkeleton } from '@/components/dashboard/data-section';

export default function ClassroomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const student = Boolean(user?.roles.includes('ESTUDIANTE') && !user.roles.some(role => role === 'ADMIN' || role === 'DOCENTE'));

  useEffect(() => {
    if (!student || isLoading) return;
    const query = new URLSearchParams(window.location.search);
    query.set('seccion', 'tareas');
    router.replace(`/dashboard/my-courses/${encodeURIComponent(id)}?${query}${window.location.hash}`);
  }, [id, isLoading, router, student]);

  return isLoading || student
    ? <SectionSkeleton label="Abriendo el aula virtual" />
    : <ClassroomWorkspace key={id} cohortId={id} />;
}
