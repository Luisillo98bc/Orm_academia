const campusDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Lima',
});

export function hasCohortEnded(endDate: Date, now = new Date()) {
  const stored = endDate.toISOString();
  // Cohort forms store a calendar date at UTC midnight. Preserve that date in Lima.
  const lastDay = stored.endsWith('T00:00:00.000Z')
    ? stored.slice(0, 10)
    : campusDate.format(endDate);
  return campusDate.format(now) > lastDay;
}

export function certificateEligibility({
  enrollmentStatus,
  cohortEnded,
  evaluationCount,
  missingGrades,
  finalGrade,
}: {
  enrollmentStatus: string;
  cohortEnded: boolean;
  evaluationCount: number;
  missingGrades: number;
  finalGrade: number | null;
}) {
  let reason: string | undefined;
  if (enrollmentStatus !== 'ACTIVE' && enrollmentStatus !== 'COMPLETED') {
    reason = 'La matrícula debe estar activa o finalizada.';
  } else if (!cohortEnded) {
    reason = 'La cohorte aún no ha finalizado.';
  } else if (missingGrades > 0) {
    reason = `Faltan ${missingGrades} calificación(es) publicada(s).`;
  } else if (evaluationCount > 0 && (finalGrade ?? 0) < 13) {
    reason = 'La nota final mínima para aprobar es 13.';
  } else if (!evaluationCount && enrollmentStatus !== 'COMPLETED') {
    reason =
      'Finaliza la matrícula antes de emitir un certificado sin evaluaciones.';
  }

  return {
    readyForGradesCertificate: !reason && evaluationCount > 0,
    readyForCompletionCertificate: !reason,
    reason,
  };
}
