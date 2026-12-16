import { test, expect } from '@playwright/test';

const browserErrors = new WeakMap();
test.afterEach(async ({ page }) => { expect(browserErrors.get(page) || []).toEqual([]); });

const courses = ['HTML', 'React', 'Python', 'SQL'].map((name, i) => ({
  id: `course-${i}`, code: `C${i}`, name, description: `Aprende ${name}`, level: i ? 'INTERMEDIATE' : 'BEGINNER',
  durationHours: 20 + i * 10, isPublished: true,
}));
const cohorts = courses.map((course, i) => ({
  id: `cohort-${i}`, courseId: course.id, name: `${course.name} en vivo`, course,
  startDate: '2027-01-10T15:00:00Z', endDate: '2027-06-10T15:00:00Z', price: `${100 + i * 50}`,
  modality: 'ONLINE', schedule: 'Lunes 19:00 a 21:00', isActive: true,
  maxCapacity: 30, maxStudents: 30, enrolledCount: 5, enrollmentCount: 5, teachers: [],
}));
const enrollment = { id: 'enrollment-1', cohortId: cohorts[0].id, cohort: cohorts[0], status: 'ACTIVE' };
const activity = { id: 'activity-1', title: 'Proyecto final', kind: 'ASSIGNMENT', moduleId: 'module-1', weight: 100,
  maxScore: 20, dueDate: '2027-05-01T00:00:00Z', isPublished: true, allowLate: true, allowResubmit: true,
  rubric: [], questions: [], questionCount: 0, deliverables: [], quizAttempts: [] };
const modules = [{ id: 'module-1', title: 'Primer módulo', description: 'Contenido inicial', sessions: [], materials: [
  { id: 'material-1', title: 'Material completado', type: 'PDF', fileUrl: 'https://example.com/one.pdf' },
  { id: 'material-2', title: 'Material pendiente', type: 'PDF', fileUrl: 'https://example.com/two.pdf' },
] }];

async function fixture(page, role = 'ESTUDIANTE') {
  const errors = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  const state = { userId: 'student-a', enrollmentFailures: 0, submitted: false, mutations: [], overviewGate: null, catalogFailures: false, moduleFailures: 0, cohortVisits: 0, reviewResolved: false };
  await page.addInitScript(() => {
    localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05', recordedAt: new Date().toISOString() }));
  });
  await page.route('**/socket.io/**', (route) => route.abort());
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    let body = [];
    if (path === '/auth/refresh') return route.fulfill({ json: { ok: true } });
    if (path === '/auth/activity') return route.fulfill({ json: { idleExpiresAt: null, serverTime: new Date().toISOString() } });
    if (request.method() !== 'GET') {
      state.mutations.push({ path, body: request.postData() });
      if (path.endsWith('/submit')) state.submitted = true;
      if (path === '/payments/payment-review/culqi-review') state.reviewResolved = true;
      return route.fulfill({ json: { id: 'saved', ok: true } });
    }
    if (path === '/users/me') body = { id: state.userId, email: 'test@example.local', firstName: 'Ana', lastName: 'Prueba', roles: [role], profileComplete: true };
    if (path === '/academic/public/courses') body = courses;
    if (path === '/academic/public/cohorts') body = cohorts;
    if (state.catalogFailures && path.startsWith('/academic/public/')) return route.fulfill({ status: 503, json: { message: 'Catálogo temporalmente no disponible' } });
    if (path === '/academic/enrollments/me') {
      if (state.enrollmentFailures-- > 0) return route.fulfill({ status: 503, json: { message: 'Matrículas temporalmente no disponibles' } });
      body = { data: [enrollment] };
    }
    if (path === '/academic/student/learning-overview') {
      if (state.overviewGate) await state.overviewGate;
      body = { nextClass: null, courses: [{ cohortId: cohorts[0].id, progressPercent: 50 }],
        pendingEvaluations: [{ id: activity.id, title: activity.title, cohortId: cohorts[0].id, courseName: 'HTML' }],
        engagement: { points: 30, streak: 2, badges: [], nextActivity: { type: 'evaluation', title: activity.title, cohortId: cohorts[0].id } } };
    }
    if (path === '/academic/cohorts/cohort-0') { state.cohortVisits++; body = cohorts[0]; }
    if (path.endsWith('/modules')) {
      if (state.moduleFailures > 0) {
        state.moduleFailures--;
        return route.fulfill({ status: 503, json: { message: 'Temario temporalmente no disponible', requestId: 'ref-temario' } });
      }
      body = modules;
    }
    if (path.endsWith('/students')) body = { data: [] };
    if (path.endsWith('/my-progress')) body = { materialProgress: [{ materialId: 'material-1', completed: true }], progressPercent: 50, attendance: { rate: 0, records: [] }, grades: [], completedModules: 0, modules: 1, averageScore: 0 };
    if (path === '/certificates/me') body = { data: [] };
    if (path === '/evaluations/cohort/cohort-0') body = { data: [] };
    if (path === '/classroom/cohorts/cohort-0/evaluations') body = [{ ...activity, deliverables: state.submitted ? [{ id: 'delivery-1', status: 'PENDING', fileUrl: 'https://example.com/work', submittedAt: '2026-11-10T15:00:00Z', revisions: [], grade: null }] : [] }];
    if (path === '/academic/metrics') body = { totalRevenue: '250', totalStudents: 5, activeCohorts: 4, revenueByMonth: [] };
    if (path === '/prospects/stats') body = { byStatus: { NEW: 2 }, overdue: 0 };
    if (path === '/payments/culqi-review') {
      body = { data: state.reviewResolved ? [] : [{
        id: 'payment-review', status: 'REJECTED', amount: '100.00', method: 'TARJETA',
        culqiReviewRequiredAt: '2026-12-01T00:00:00Z', culqiChargeId: 'charge-review-1',
        createdAt: '2026-12-01T00:00:00Z', enrollment,
      }], pagination: { total: state.reviewResolved ? 0 : 1 } };
    }
    if (path === '/payments/pending') body = { data: [], pagination: { total: 0 } };
    if (path === '/payments/history') body = { data: [{ id: 'payment-history', status: 'REJECTED', amount: '100', method: 'YAPE', rejectionReason: 'Comprobante ilegible', createdAt: '2026-11-01T00:00:00Z', enrollment: { user: { firstName: 'Ana', lastName: 'Prueba', email: 'test@example.local' }, cohort: { name: 'HTML', course: { name: 'HTML' } } } }], pagination: { total: 1 } };
    if (path === '/academic/cohorts') body = cohorts;
    if (path === '/academic/data-quality') body = { score: 100, counts: { courses: 0, cohorts: 0, users: 0, payments: 0 } };
    if (path === '/academic/teacher/attention') body = { lowProgressStudents: [], pendingForums: [], pendingDeliverables: [], totals: { lowProgress: 0, pendingForums: 0 } };
    return route.fulfill({ json: body });
  });
  return state;
}

test('el historial de pagos muestra el motivo sin acciones de validación', async ({ page }) => {
  await fixture(page, 'ADMIN');
  await page.goto('/dashboard/payments');
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByText('Rechazado: Comprobante ilegible')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Validar Pago' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rechazar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pendientes', exact: true }).click();
  await expect(page.getByText('No hay pagos pendientes por validar.')).toBeVisible();
});

test('la bandeja de mensualidades consulta y muestra su propio total paginado', async ({ page }) => {
  await fixture(page, 'ADMIN');
  let received;
  await page.route('**/api/v1/payments/due?*', (route) => {
    received = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: {
      data: [{ id: 'due-payment', status: 'COMPLETED', amount: '100', method: 'PLIN', installmentNumber: 1, paidInstallments: 1, totalInstallments: 3, enrollment }],
      pagination: { total: 41 },
    } });
  });
  await page.goto('/dashboard/payments?view=due');
  await expect(page.getByText('Matrículas con cuotas por cobrar', { exact: true })).toBeVisible();
  await expect(page.getByText('Por cobrar: Mes 2/3')).toBeVisible();
  expect(received.get('limit')).toBe('20');
  expect(received.get('page')).toBe('1');
});

test('una matrícula pendiente no cuenta como curso activo y dirige a pagos', async ({ page }) => {
  await fixture(page, 'ESTUDIANTE');
  await page.route('**/api/v1/academic/enrollments/me', (route) => route.fulfill({
    json: { data: [{ ...enrollment, status: 'PENDING_PAYMENT' }] },
  }));
  await page.goto('/dashboard');
  const metric = page.getByText('Cursos activos', { exact: true }).locator('..');
  await expect(metric.getByText('0', { exact: true })).toBeVisible();
  const pending = page.getByRole('region', { name: 'Matrículas pendientes', exact: true });
  await expect(pending.getByText(cohorts[0].course.name, { exact: true })).toBeVisible();
  await expect(pending.getByRole('link', { name: 'Ver estado del pago' })).toHaveAttribute('href', '/dashboard/my-payments');
});

test('los pendientes docentes abren la entrega y el foro exactos desde una sola lista', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page, 'DOCENTE');
  await page.route('**/api/v1/academic/teacher/attention', (route) => route.fulfill({ json: {
    lowProgressStudents: [],
    pendingForums: [{ id: 'forum-1', title: 'Dudas del proyecto', cohortId: cohorts[0].id, cohortName: cohorts[0].name, lastMessage: 'Consulta', lastActivityAt: null }],
    pendingDeliverables: [{ id: 'submission-1', cohortId: cohorts[0].id, courseName: cohorts[0].course.name, cohortName: cohorts[0].name, evaluationId: activity.id, evaluationTitle: 'Proyecto sin calificar' }],
    totals: { lowProgress: 0, pendingForums: 1 },
  } }));
  await page.goto('/dashboard');
  const queue = page.getByRole('region', { name: 'Pendientes docentes' });
  await expect(page.getByText('Dudas del proyecto', { exact: true })).toHaveCount(1);
  await expect(queue.getByRole('link', { name: 'Abrir foro' })).toHaveAttribute('href', '/dashboard/forums/forum-1');
  await expect(queue.getByRole('link', { name: 'Calificar' })).toHaveAttribute('href', '/dashboard/aula/cohort-0?submission=submission-1#activity-activity-1');
});

test('los filtros se comparten en la URL y sobreviven a recarga y retorno', async ({ page }) => {
  await fixture(page);
  await page.goto('/cursos?level=BEGINNER&sort=PRICE_ASC');
  await expect(page.getByLabel('Filtrar por nivel')).toHaveValue('BEGINNER');
  await expect(page.getByRole('heading', { name: 'HTML', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'React', exact: true })).toHaveCount(0);
  await page.getByLabel('Buscar programas', { exact: true }).fill('HTML');
  await expect(page).toHaveURL(/q=HTML/);
  await page.reload();
  await expect(page.getByLabel('Buscar programas', { exact: true })).toHaveValue('HTML');
  const filteredUrl = page.url();
  await page.goto('/login');
  await page.goBack();
  await expect(page).toHaveURL(filteredUrl);
  await expect(page.getByLabel('Filtrar por nivel')).toHaveValue('BEGINNER');
  await page.getByRole('button', { name: 'Limpiar filtros' }).first().click();
  await expect(page.getByLabel('Ordenar programas')).toHaveValue('START_ASC');
});

test('compara hasta tres programas y el foco permanece dentro de la ventana', async ({ page }, testInfo) => {
  await fixture(page);
  await page.goto('/cursos');
  for (const name of ['HTML', 'React', 'Python']) await page.getByRole('checkbox', { name: `Comparar ${name}`, exact: true }).check();
  await expect(page.getByRole('checkbox', { name: 'Comparar SQL', exact: true })).toBeDisabled();
  await expect(page).toHaveURL(/compare=/);
  const trigger = page.getByRole('button', { name: 'Comparar programas', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Comparar programas', exact: true });
  await expect(dialog.getByRole('cell', { name: /S\/ 100\.00/ })).toBeVisible();
  await expect(dialog.getByRole('rowheader', { name: 'Horario', exact: true })).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBeTruthy();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath('comparador.png') });
  await page.emulateMedia({ media: 'print' });
  await expect(dialog).toHaveCSS('overflow', 'visible');
  await page.emulateMedia({ media: 'screen' });
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Quitar selección' }).click();
  await expect(trigger).toHaveCount(0);
});

test('un fallo de catálogo muestra recuperación y no se confunde con cero resultados', async ({ page }) => {
  const state = await fixture(page);
  state.catalogFailures = true;
  await page.goto('/cursos');
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos conectar' })).toBeVisible();
  await expect(page.getByText('No encontramos programas con esos filtros.', { exact: true })).toHaveCount(0);
  state.catalogFailures = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'HTML', exact: true })).toBeVisible();
});

test('los parámetros desconocidos no bloquean filtros ni el comparador', async ({ page }) => {
  await fixture(page);
  await page.goto('/cursos?level=INVALID&sort=INVALID&compare=missing,course-0,course-0');
  await expect(page.getByLabel('Filtrar por nivel')).toHaveValue('ALL');
  await expect(page.getByLabel('Ordenar programas')).toHaveValue('START_ASC');
  await expect(page.getByRole('checkbox', { name: 'Comparar HTML', exact: true })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Comparar React', exact: true }).check();
  await expect(page.getByRole('button', { name: 'Comparar programas', exact: true })).toBeEnabled();
});

test('los cursos cargan aunque la sección de progreso siga pendiente', async ({ page }) => {
  const state = await fixture(page);
  let release;
  state.overviewGate = new Promise((resolve) => { release = resolve; });
  await page.goto('/dashboard');
  try {
    await expect(page.getByRole('heading', { name: 'Mis cursos', exact: true })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Cargando tu progreso y actividades' })).toBeVisible();
  } finally { release(); }
  await expect(page.getByRole('link', { name: /Continuar curso/ })).toHaveAttribute('href', '/dashboard/my-courses/cohort-0?resume=1');
});

test('un fallo de matrículas tiene reintento y no muestra métricas de cero cursos', async ({ page }) => {
  const state = await fixture(page);
  state.enrollmentFailures = 1;
  await page.goto('/dashboard');
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos cargar tus cursos' })).toBeVisible();
  await expect(page.getByText('Matrículas vigentes', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reintentar tus cursos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mis cursos', exact: true })).toBeVisible();
});

test('continuar selecciona y enfoca el primer material sin completar', async ({ page }, testInfo) => {
  await fixture(page);
  await page.goto('/dashboard/my-courses/cohort-0?resume=1');
  await expect(page.getByText('Siguiente material pendiente', { exact: true })).toBeVisible();
  await expect(page.locator('#material-material-2')).toBeFocused();
  await expect(page.locator('#material-material-1')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath('continuar-curso.png') });
});

test('el estudiante envía valoraciones distintas para dos docentes de la cohorte', async ({ page }) => {
  const state = await fixture(page);
  const teachers = [
    { id: 'teacher-1', firstName: 'Eva', lastName: 'Luna' },
    { id: 'teacher-2', firstName: 'Jose', lastName: 'Paz' },
  ];
  await page.route('**/api/v1/academic/enrollments/me', route => route.fulfill({
    json: { data: [{ ...enrollment, cohort: { ...enrollment.cohort, teachers } }] },
  }));
  await page.goto('/dashboard/my-courses/cohort-0');
  await page.getByRole('button', { name: 'Evaluar docente', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Evaluar docente' });
  const selector = dialog.getByRole('combobox', { name: 'Docente a evaluar' });
  await selector.selectOption('teacher-1');
  await dialog.getByRole('button', { name: 'Enviar Evaluación' }).click();
  await dialog.getByRole('button', { name: 'Evaluar a otro docente' }).click();
  await expect(selector).toHaveValue('teacher-2');
  await dialog.getByRole('button', { name: 'Calificar con 3 de 5' }).click();
  await dialog.getByRole('button', { name: 'Enviar Evaluación' }).click();
  await expect(dialog.getByRole('heading', { name: '¡Evaluación Registrada!' })).toBeVisible();
  expect(state.mutations.filter(({ path }) => path.endsWith('/evaluate')).map(({ body }) => JSON.parse(body))).toEqual([
    { teacherId: 'teacher-1', score: 5 },
    { teacherId: 'teacher-2', score: 3 },
  ]);
});

test('la evaluación pendiente abre y enfoca su actividad exacta', async ({ page }) => {
  await fixture(page);
  await page.goto('/dashboard');
  const link = page.getByRole('link', { name: 'Abrir actividad Proyecto final' });
  await expect(link).toHaveAttribute('href', '/dashboard/my-courses/cohort-0?seccion=tareas#activity-activity-1');
  await link.click();
  await expect(page).toHaveURL(/\/dashboard\/my-courses\/cohort-0\?seccion=tareas#activity-activity-1$/, { timeout: 15000 });
  await expect(page.locator('#activity-activity-1')).toBeFocused({ timeout: 15000 });
  await expect(page.getByRole('form', { name: 'Entregar Proyecto final' })).toBeVisible();
});

test('el estudiante entra a una sola aula y usa sus cuatro secciones', async ({ page }) => {
  await fixture(page);
  const createdAt = new Date().toISOString();
  await page.route('**/api/v1/classroom/cohorts/cohort-0/posts', route => route.fulfill({ json: [{ id: 'notice', title: 'Aviso de bienvenida', content: 'Empezamos el lunes.', publishedAt: createdAt, author: { firstName: 'Ana', lastName: 'Docente' } }] }));
  await page.route('**/api/v1/communication/cohorts/cohort-0/forums', route => route.fulfill({ json: [{ id: 'forum-intro', title: 'Presentaciones', isActive: true, createdAt, _count: { messages: 1 } }] }));
  await page.route('**/api/v1/communication/forums/forum-intro/messages', route => route.fulfill({ json: [{ id: 'intro', content: 'Cuéntanos qué quieres aprender.', parentId: null, createdAt, author: { id: 'teacher-1', firstName: 'Ana', lastName: 'Docente' } }] }));

  await page.goto('/dashboard/my-courses');
  await expect(page.getByText('Temario y notas', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Entrar al aula virtual' }).click();
  const navigation = page.getByRole('navigation', { name: 'Secciones del aula' });
  await expect(navigation.getByRole('link')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Clases en vivo y grabaciones' })).toBeVisible();

  await navigation.getByRole('link', { name: 'Semanas y materiales' }).click();
  await expect(page.getByRole('heading', { name: 'Material de estudio' })).toBeVisible();
  await navigation.getByRole('link', { name: 'Tareas y notas' }).click();
  await expect(page.getByRole('form', { name: 'Entregar Proyecto final' })).toBeVisible();
  await page.getByRole('link', { name: 'Notas y progreso' }).click();
  await expect(page.getByRole('heading', { name: 'Calificaciones' })).toBeVisible();
  await navigation.getByRole('link', { name: 'Anuncios y foro' }).click();
  await expect(page.getByRole('heading', { name: 'Aviso de bienvenida' })).toBeVisible();
  await expect(page.getByText('Cuéntanos qué quieres aprender.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL('/dashboard/my-courses/cohort-0?seccion=comunidad');

  await page.goto('/dashboard/aula/cohort-0#activity-activity-1');
  await expect(page).toHaveURL('/dashboard/my-courses/cohort-0?seccion=tareas#activity-activity-1');
  await expect(page.locator('#activity-activity-1')).toBeFocused();
});

test('los pendientes distinguen las correcciones, los cuestionarios y los plazos', async ({ page }) => {
  await fixture(page);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
  const quiz = { ...activity, kind: 'QUIZ', questionCount: 3, timeLimitMinutes: 30, maxAttempts: 2, dueDate: tomorrow };
  const attempt = { id: 'attempt-1', number: 1, expiresAt: tomorrow, submittedAt: null };
  await page.route('**/api/v1/classroom/cohorts/cohort-0/evaluations', route => route.fulfill({ json: [
    { ...activity, id: 'correction', title: 'Corregir proyecto', dueDate: tomorrow, deliverables: [{ id: 'returned-1', status: 'RETURNED', fileUrl: 'https://example.com/work', submittedAt: yesterday, revisions: [], grade: null }] },
    { ...activity, id: 'closed', title: 'Tarea cerrada', dueDate: yesterday, allowLate: false },
    { ...quiz, id: 'quiz-running', title: 'Cuestionario en marcha', quizAttempts: [attempt] },
    { ...quiz, id: 'quiz-completed', title: 'Cuestionario respondido', quizAttempts: [{ ...attempt, submittedAt: yesterday, score: 20 }] },
    { ...quiz, id: 'quiz-expired', title: 'Intento vencido', dueDate: yesterday, quizAttempts: [{ ...attempt, expiresAt: yesterday }] },
  ] }));

  await page.goto('/dashboard/aula/cohort-0');
  await expect(page.getByRole('heading', { name: '2 actividades pendientes' })).toBeVisible();
  const closed = page.locator('#activity-closed');
  await expect(closed.getByText('Plazo cerrado')).toBeVisible();
  await expect(closed.getByRole('form')).toHaveCount(0);
  await expect(page.locator('#activity-quiz-expired').getByRole('button', { name: 'Consultar resultado' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Filtrar' }).selectOption('pending');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('form', { name: 'Entregar Corregir proyecto' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retomar intento' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Buscar actividad' }).fill('corregir');
  await page.getByRole('button', { name: 'Ir a la actividad' }).click();
  await expect(page.locator('#activity-quiz-running')).toBeFocused();
  await page.getByRole('combobox', { name: 'Filtrar' }).selectOption('submitted');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.locator('#activity-quiz-completed')).toBeVisible();
});

test('las actividades siguen disponibles cuando fallan los anuncios', async ({ page }) => {
  await fixture(page);
  let fail = true;
  await page.route('**/api/v1/classroom/cohorts/cohort-0/posts', route => fail
    ? route.fulfill({ status: 503, json: { message: 'Error temporal' } })
    : route.fulfill({ json: [{ id: 'post-1', title: 'Cambio de horario', content: 'Nos vemos el lunes.', pinned: true, publishedAt: new Date().toISOString(), author: { firstName: 'Ana', lastName: 'Docente' } }] }));
  await page.goto('/dashboard/aula/cohort-0');
  await expect(page.getByRole('form', { name: 'Entregar Proyecto final' })).toBeVisible();
  await page.getByRole('link', { name: 'Anuncios y foro' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos actualizar los anuncios.' })).toBeVisible();
  await expect(page.getByText('Todavía no hay anuncios del curso.')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Cambio de horario' })).toBeVisible();
});

test('al elegir otra semana en móvil se enfoca su contenido', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 720 });
  await page.route('**/api/v1/academic/cohorts/cohort-0/modules', route => route.fulfill({ json: [
    ...modules, { id: 'module-2', title: 'Segundo módulo', description: 'Contenido de la segunda semana', sessions: [], materials: [] },
  ] }));
  await page.goto('/dashboard/my-courses/cohort-0');
  await page.getByRole('link', { name: 'Semanas y materiales' }).click();
  await page.getByRole('button', { name: 'Semana 2: Segundo módulo' }).click();
  await expect(page.locator('#contenido-semana')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Segundo módulo', exact: true })).toBeInViewport();
});

test('el aula distingue la siguiente clase de la grabación en una pantalla estrecha', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const artwork = '/course-images/tech-summer-2027-v2/web-creators-ai.webp';
  await page.route('**/api/v1/academic/enrollments/me', route => route.fulfill({ json: { data: [{ ...enrollment, cohort: { ...cohorts[0], imageUrl: artwork } }] } }));
  await page.route('**/api/v1/academic/cohorts/cohort-0/modules', route => route.fulfill({ json: [{
    ...modules[0],
    sessions: [
      { id: 'next-live', title: 'Diseño de una página web para el proyecto final', date: new Date(Date.now() + 86_400_000).toISOString(), meetLink: 'https://meet.google.com/example' },
      { id: 'last-recording', title: 'Estructura inicial y buenas prácticas', date: new Date(Date.now() - 86_400_000).toISOString(), recordingUrl: 'https://example.com/recording' },
    ],
  }] }));
  await page.goto('/dashboard/my-courses/cohort-0');
  const cover = page.locator(`header img[src="${artwork}"]`);
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByRole('progressbar', { name: 'Tu progreso' })).toHaveAttribute('aria-valuenow', '50');
  const sessions = page.getByRole('region', { name: 'Clases en vivo y grabaciones' });
  await expect(sessions.getByText('Próxima clase', { exact: true })).toBeVisible();
  await expect(sessions.getByRole('link', { name: 'Entrar a clase' })).toHaveAttribute('href', 'https://meet.google.com/example');
  await expect(sessions.getByText('Última grabación', { exact: true })).toBeVisible();
  await expect(sessions.getByRole('link', { name: 'Ver grabación' })).toHaveAttribute('href', 'https://example.com/recording');
  await expect.poll(() => page.locator('#campus-content').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
});

test('el aula móvil recupera la semana y la posición al volver de las tareas', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/dashboard/my-courses/cohort-0?seccion=semanas');

  const navigation = page.getByRole('navigation', { name: 'Secciones del aula' });
  const week = page.getByRole('button', { name: /Semana 1/ }).first();
  await expect(week).toHaveAttribute('aria-current', 'page');
  await navigation.getByRole('link', { name: 'Tareas y notas' }).evaluate(element => element.focus({ preventScroll: true }));
  const panel = page.locator('#campus-content');
  const position = await panel.evaluate(element => {
    element.scrollTop = 450;
    return element.scrollTop;
  });
  expect(position).toBeGreaterThan(150);

  await page.keyboard.press('Enter');
  await page.waitForURL('**/dashboard/my-courses/cohort-0?seccion=tareas');
  await page.goBack();

  await expect(week).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBe(position);
});

test('la cola docente abre tareas antiguas sin rúbrica y permite calificarlas', async ({ page }) => {
  await fixture(page, 'DOCENTE');
  const delivery = { id: 'legacy-delivery', status: 'PENDING', student: { firstName: 'Ana', lastName: 'Demo' }, fileUrl: 'https://example.com/entrega', submittedAt: '2026-11-10T15:00:00Z', revisions: [], grade: null };
  await page.route('**/api/v1/classroom/cohorts/cohort-0/evaluations', route => route.fulfill({ json: [{
    ...activity,
    rubric: null,
    deliverables: [delivery, { ...delivery, id: 'graded-delivery', status: 'GRADED', grade: { status: 'PUBLISHED', score: 18 } }],
  }] }));
  await page.goto('/dashboard/aula/cohort-0?review=1');
  await expect(page.getByRole('combobox').first()).toHaveValue('review');
  await page.getByText('Entregas y calificaciones (1)', { exact: true }).click();
  await page.locator('summary').filter({ hasText: /Ana Demo.*En revisión/ }).click();
  await expect(page.getByRole('spinbutton', { name: /Nota \(máximo 20\)/ })).toBeVisible();
  await expect(page.locator('#submission-graded-delivery')).toHaveCount(0);
  await page.getByRole('button', { name: 'Solo entregas por revisar' }).click();
  await expect(page.getByText('Entregas y calificaciones (2)', { exact: true })).toBeVisible();
});

test('el borrador se recupera por usuario y se elimina después de enviar', async ({ page }) => {
  const state = await fixture(page);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/dashboard/aula/cohort-0');
  const form = page.getByRole('form', { name: 'Entregar Proyecto final' });
  await form.getByLabel('Enlace a tu trabajo', { exact: true }).fill('https://example.com/work');
  await form.getByLabel('Comentario al docente').fill('Mi borrador');
  await page.reload();
  await expect(form.getByLabel('Comentario al docente')).toHaveValue('Mi borrador');
  state.userId = 'student-b';
  await page.reload();
  await expect(form.getByLabel('Comentario al docente')).toHaveValue('');
  state.userId = 'student-a';
  await page.reload();
  await expect(form.getByLabel('Comentario al docente')).toHaveValue('Mi borrador');
  await form.getByRole('button', { name: 'Enviar entrega' }).click();
  await expect.poll(() => state.submitted).toBeTruthy();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('academy:submission-draft:student-a:activity-1'))).toBeNull();
  expect(state.mutations.filter((request) => request.path.endsWith('/submit'))).toHaveLength(1);
});

test('salir con una entrega pendiente permite cancelar o conservar el borrador', async ({ page }) => {
  await fixture(page);
  await page.goto('/dashboard/aula/cohort-0');
  await page.getByLabel('Comentario al docente').fill('Sin enviar');
  const back = page.getByRole('link', { name: 'Semanas y materiales', exact: true });
  await back.click();
  const dialog = page.getByRole('alertdialog', { name: '¿Salir sin enviar la entrega?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page).toHaveURL(/\/my-courses\/cohort-0\?seccion=tareas$/);
  await back.click();
  await dialog.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(page).toHaveURL(/\/my-courses\/cohort-0\?seccion=semanas$/);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('academy:submission-draft:student-a:activity-1')).comment)).toBe('Sin enviar');
});

test('formularios administrativos mantienen etiquetas, validación y foco al cerrar', async ({ page }) => {
  const state = await fixture(page, 'ADMIN');
  await page.goto('/dashboard');
  const trigger = page.getByRole('button', { name: /Crear Curso Añadir nuevo curso/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Crear curso', exact: true });
  await expect(dialog.getByLabel('Código', { exact: true })).toBeVisible();
  await dialog.getByLabel('Código', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Crear', exact: true }).click();
  expect(state.mutations).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('la navegación móvil queda visible sin cubrir el contenido', async ({ page, isMobile }, testInfo) => {
  await fixture(page);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Tu campus de aprendizaje' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Accesos rápidos del campus' });
  if (isMobile) {
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
    const geometry = await page.evaluate(() => ({
      content: document.querySelector('.dashboard-content').getBoundingClientRect().bottom,
      nav: document.querySelector('.mobile-campus-nav').getBoundingClientRect().top,
    }));
    expect(geometry.content).toBeLessThanOrEqual(geometry.nav + 1);
    await nav.getByRole('link', { name: 'Mis cursos', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/my-courses$/);
  } else await expect(nav).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath('campus.png') });
});

test('docente y administración conservan las secciones disponibles cuando falla otra consulta', async ({ page }) => {
  await fixture(page, 'DOCENTE');
  await page.route('**/api/v1/academic/teacher/attention', (route) => route.fulfill({ status: 503, json: { message: 'Servicio temporalmente no disponible' } }));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Mis grupos de clase', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar acompañamiento de alumnos' })).toBeVisible();
  await expect(page.getByText('No hay alertas de progreso por atender.', { exact: true })).toHaveCount(0);
  await page.unroute('**/api/v1/academic/teacher/attention');
  await page.getByRole('button', { name: 'Reintentar acompañamiento de alumnos' }).click();
  await expect(page.getByText('No hay alertas de progreso por atender.', { exact: true })).toBeVisible();
});

test('un error de finanzas no oculta indicadores ni muestra pagos pendientes falsos', async ({ page }) => {
  await fixture(page, 'ADMIN');
  await page.route('**/api/v1/payments/pending?*', (route) => route.fulfill({ status: 503, json: { message: 'Finanzas no disponibles' } }));
  await page.goto('/dashboard');
  await expect(page.getByText('Ingresos totales', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar prioridades operativas' })).toBeVisible();
  await expect(page.getByText('Pagos por validar', { exact: true })).toHaveCount(0);
});

test('una entrega fallida conserva el borrador y la validación evita enviar enlaces inválidos', async ({ page }) => {
  const state = await fixture(page);
  await page.route('**/api/v1/classroom/evaluations/activity-1/submit', (route) => route.fulfill({ status: 503, json: { message: 'No se pudo enviar' } }));
  await page.goto('/dashboard/aula/cohort-0');
  const form = page.getByRole('form', { name: 'Entregar Proyecto final' });
  await form.getByLabel('Enlace a tu trabajo', { exact: true }).fill('enlace-invalido');
  await form.getByRole('button', { name: 'Enviar entrega' }).click();
  expect(state.mutations.filter(({ path }) => path.endsWith('/submit'))).toHaveLength(0);
  await form.getByLabel('Enlace a tu trabajo', { exact: true }).fill('https://example.com/work');
  await form.getByLabel('Comentario al docente').fill('Conservar este trabajo');
  await form.getByRole('button', { name: 'Enviar entrega' }).click();
  await expect(form.getByRole('alert')).toHaveText('No se pudo enviar');
  await form.getByRole('button', { name: 'Consultar estado de la entrega' }).click();
  await expect(form.getByText(/No hay una entrega registrada/)).toBeVisible();
  await expect(form.getByLabel('Comentario al docente')).toHaveValue('Conservar este trabajo');
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('academy:submission-draft:student-a:activity-1')).comment)).toBe('Conservar este trabajo');
});

test('el catálogo y el campus conservan su ancho en móvil pequeño, tablet y escritorio amplio', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Los tamaños adicionales se validan una vez en el proyecto de escritorio.');
  await fixture(page);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/cursos');
    await expect(page.getByRole('checkbox', { name: 'Comparar HTML', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Tu campus de aprendizaje' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const heading = document.querySelector('.page-intro h1');
      const sample = document.createElement('span');
      sample.style.color = 'hsl(var(--foreground))';
      heading.append(sample);
      const matches = getComputedStyle(heading).color === getComputedStyle(sample).color;
      sample.remove();
      return matches;
    })).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width === 768) await page.screenshot({ path: testInfo.outputPath('campus-tablet-oscuro.png') });
  }
});

test('el catálogo permite filtrar en móvil y el comparador adapta cada registro al ancho', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/cursos');
  const filters = page.getByRole('button', { name: 'Filtros', exact: true });
  await expect(page.getByLabel('Filtrar por nivel')).toBeHidden();
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await page.getByLabel('Filtrar por nivel').selectOption('BEGINNER');
  await expect(page.getByRole('heading', { name: 'HTML', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).first().click();
  for (const name of ['HTML', 'React']) {
    await page.getByRole('checkbox', { name: 'Comparar ' + name, exact: true }).check();
  }
  await page.getByRole('button', { name: 'Comparar programas' }).click();
  const table = page.getByRole('dialog').locator('table');
  const row = table.locator('tbody tr').first();
  await expect(row).toHaveCSS('display', 'grid');
  await expect(row.locator('td').first()).toHaveAttribute('data-label', 'HTML');
  expect(await table.evaluate(el => el.scrollWidth <= el.parentElement.clientWidth)).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(row).toHaveCSS('display', 'table-row');
});

test('el catálogo filtra por una edición futura compatible aunque otra ya haya iniciado', async ({ page }) => {
  await fixture(page);
  const today = Date.now();
  const days = 86_400_000;
  const started = { ...cohorts[0], startDate: new Date(today - 5 * days).toISOString(), endDate: new Date(today + 40 * days).toISOString() };
  const future = { ...cohorts[1], modality: 'HYBRID', startDate: new Date(today + 15 * days).toISOString(), endDate: new Date(today + 50 * days).toISOString() };
  await page.route('**/api/v1/academic/public/cohorts', route => route.fulfill({ json: [started, future] }));
  await page.goto('/cursos?start=SOON&modality=HIBRIDA');
  const results = page.locator('article.public-program-card');
  await expect(results).toHaveCount(1);
  await expect(results.getByRole('heading', { name: future.course.name, exact: true })).toBeVisible();
  await page.goto('/cursos?start=SOON');
  await expect(results).toHaveCount(1);
  await expect(results.getByRole('heading', { name: future.course.name, exact: true })).toBeVisible();
  await expect(page.locator('#ediciones').getByRole('heading', { name: started.name, exact: true })).toHaveCount(0);
});

test('el aula docente aísla y permite recuperar el temario que falló', async ({ page }) => {
  const state = await fixture(page, 'DOCENTE');
  state.moduleFailures = 1;
  await page.goto('/dashboard/classes/cohort-0');
  const alert = page.getByRole('alert').filter({ hasText: 'ref-temario' });
  await expect(alert).toBeVisible();
  await expect(page.getByRole('button', { name: /Lista de Estudiantes/ })).toBeVisible();
  await alert.getByRole('button', { name: 'Reintentar temario' }).click();
  await expect(page.getByText('Primer módulo', { exact: true }).first()).toBeVisible();
  await expect(alert).toHaveCount(0);
  expect(state.cohortVisits).toBe(1);
});

test('la bandeja de Culqi registra la resolución y refresca la lista', async ({ page }) => {
  const state = await fixture(page, 'ADMIN');
  await page.goto('/dashboard/payments');
  await page.getByRole('button', { name: 'Revisión Culqi', exact: true }).click();
  await page.getByRole('button', { name: 'Registrar resolución', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Registrar resolución de Culqi' });
  await expect(modal.getByText('charge-review-1')).toBeVisible();
  await modal.getByLabel('Detalle de la resolución').fill('Culqi confirmó la devolución.');
  await modal.getByRole('button', { name: 'Guardar resolución' }).click();
  await expect(page.getByText('No hay cobros de Culqi por revisar.')).toBeVisible();
  expect(state.mutations).toContainEqual({
    path: '/payments/payment-review/culqi-review', body: JSON.stringify({ resolution: 'Culqi confirmó la devolución.' }),
  });
});
