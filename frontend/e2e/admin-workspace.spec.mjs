import { test, expect } from '@playwright/test';
import ExcelJS from 'exceljs';

const user = { id: 'admin-1', firstName: 'Ana', lastName: 'Torres', email: 'ana@example.local', roles: ['ADMIN'], isActive: true, profileComplete: true, dni: '12345678', phone: '987654321', address: 'Av. Principal 123', district: 'Lima', province: 'Lima', department: 'Lima' };
const course = { id: 'course-1', name: 'React profesional', code: 'REACT', description: 'Construye aplicaciones modernas.', level: 'BEGINNER', durationHours: 40, isPublished: false, whatYouWillLearn: 'Componentes y estado', requirements: 'JavaScript básico' };
const cohort = { id: 'cohort-1', name: 'React enero', courseId: course.id, course, isActive: true, startDate: '2027-01-10T15:00:00Z', endDate: '2027-06-30T15:00:00Z', maxStudents: 20, maxCapacity: 20, enrollmentCount: 5, enrolledCount: 5, price: '150.00', teachers: [], schedule: 'Lunes 19:00' };
const student = { ...user, id: 'student-1', firstName: 'Luis', lastName: 'Pérez', email: 'luis@example.local', roles: ['ESTUDIANTE'] };
const payment = { id: 'd27cad72-c510-41de-950a-f87f132986d5', amount: '150', method: 'YAPE', status: 'PENDING', createdAt: '2026-11-01T15:00:00Z', voucherUrl: null, enrollment: { user: student, cohort } };
const enrollment = { id: 'enrollment-1', status: 'ACTIVE', enrolledAt: '2026-11-01T15:00:00Z', completedAt: null, user: student, cohort, payment };
const contract = { id: 'contract-1', type: 'FIXED_TERM', status: 'SENT', startDate: '2026-11-01', endDate: '2027-05-01', agreedSalary: '2500', isActive: true, worker: { user: student } };
const worker = { id: 'worker-1', user: student, department: 'Académico', position: 'Docente', status: 'ACTIVE', baseSalary: '2500', documentNumber: '12345678' };
const prospect = { id: 'prospect-1', name: 'María Rojas', email: 'maria@example.local', phone: '987654321', source: 'MANUAL', status: 'NEW', nextFollowUpAt: '2026-01-01T15:00:00Z', createdAt: '2026-10-01T15:00:00Z', notes: [], cohort };
const ticket = { id: 'ticket-1', subject: 'Acceso al curso', description: 'Necesito revisar el acceso.', status: 'OPEN', priority: 'HIGH', category: 'ACADEMIC', createdAt: '2026-11-01T15:00:00Z', assignee: null, _count: { messages: 1 }, messages: [{ id: 'reply-1', body: 'Estamos revisando tu solicitud.', createdAt: '2026-11-02T15:00:00Z', author: user }] };
const audit = { id: 'log-1', action: 'LOGIN', entity: 'User', createdAt: '2026-11-01T15:00:00Z', user, newValue: { status: 'success' } };

async function fixture(page) {
  const state = { mutations: [], requests: [], drafts: [], paymentFailures: false };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    if (window.top === window) localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05', recordedAt: new Date().toISOString() }));
  });
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    state.requests.push({ path, query: Object.fromEntries(url.searchParams) });
    if (path === '/auth/activity') {
      const now = Date.now();
      return route.fulfill({ json: { idleExpiresAt: new Date(now + 30 * 60_000).toISOString(), serverTime: new Date(now).toISOString() } });
    }
    if (request.method() !== 'GET') {
      const body = request.postDataJSON();
      state.mutations.push({ path, body });
      if (path === '/communication/announcements') state.drafts.push({ id: 'announcement-1', ...body, createdAt: new Date().toISOString(), author: user });
      return route.fulfill({ json: { executed: true, ok: true, id: 'saved' } });
    }
    let body = [];
    if (path.endsWith('/contracts/contract-1/pdf')) return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF' });
    const pageData = data => ({ data, pagination: { total: data.length, page: 1, limit: 20, totalPages: 1 } });
    if (path === '/users/me') body = user;
    if (path === '/users') body = pageData(url.searchParams.get('role') === 'DOCENTE' ? [] : [student]);
    if (path === '/users/trash') body = [{ ...student, deletedAt: '2026-11-01' }];
    if (path === '/academic/courses') body = [course];
    if (path === '/academic/cohorts') body = [cohort];
    if (path === '/academic/metrics') body = { totalRevenue: '150', totalStudents: 5, activeCohorts: 1, revenueByMonth: [{ month: 'Oct', revenue: '100' }, { month: 'Nov', revenue: '150' }] };
    if (path === '/academic/data-quality') body = { score: 80, counts: { courses: 1, cohorts: 1, users: 0, payments: 0 } };
    if (path === '/academic/enrollment-management') body = { ...pageData([enrollment]), summary: { total: 1, active: 1, pending: 0, completed: 0 } };
    if (path === '/academic/calendar-events') body = [{ id: 'event-1', type: 'class', title: 'Sesión de componentes', date: new Date().toISOString(), courseName: course.name, cohortName: cohort.name }];
    if (path === '/prospects') body = pageData([prospect]);
    if (path === '/prospects/stats') body = { byStatus: { NEW: 1 }, overdue: 1 };
    if (path === '/payments/pending') {
      if (state.paymentFailures) return route.fulfill({ status: 503, json: { message: 'Pagos temporalmente no disponibles' } });
      body = pageData([payment]);
    }
    if (path === '/payments/history') body = pageData([{ ...payment, status: 'REJECTED', rejectionReason: 'Comprobante ilegible' }]);
    if (path === '/rrhh/workers') body = pageData([worker]);
    if (path === '/rrhh/attendance') body = [{ worker: { ...worker, name: 'Luis Pérez' }, attendance: { status: 'PRESENT' } }];
    if (path === '/rrhh/attendance/monthly') body = [{ ...worker, name: 'Luis Pérez', counts: { PRESENT: 10, LATE: 2, ABSENT: 1 } }];
    if (path === '/rrhh/payroll') body = { ...pageData([{ id: 'payroll-1', worker, period: '2026-11', baseSalary: '2500', bonuses: '100', deductions: '0', totalAmount: '2600', status: 'PENDING' }]), summary: { totalAmount: '2600' } };
    if (path === '/rrhh/contracts') body = pageData([contract]);
    if (path === '/rrhh/contracts/me') body = [contract];
    if (path === '/certificates' || path === '/certificates/pending') body = pageData([]);
    if (path === '/communication/announcements/manage') body = state.drafts;
    if (path === '/communication/cohorts/cohort-1/forums') body = [{ id: 'forum-1', title: 'Dudas de React', description: 'Comparte tus dudas', isActive: true, createdAt: '2026-11-01', _count: { messages: 0 } }];
    if (path === '/communication/direct-messages/contacts') body = [student];
    if (path === '/communication/direct-messages/unread-by-contact') body = { 'student-1': 2 };
    if (path === '/communication/direct-messages/student-1') body = [{ id: 'message-1', senderId: student.id, receiverId: user.id, content: 'Consulta sobre React', isRead: false, createdAt: '2026-11-01T15:00:00Z', sender: student }];
    if (path === '/communication/notifications/page') body = { data: [{ id: 'notification-1', title: 'Pago por revisar', message: 'Valida el comprobante.', type: 'payment', isRead: false, actionUrl: '/dashboard/payments', createdAt: '2026-11-01T15:00:00Z' }], total: 1, unread: 1 };
    if (path === '/communication/notifications/preferences') body = {};
    if (path === '/settings' || path === '/settings/public') body = { academyName: 'Academia Virtual', primaryColor: '#168f80', certificateTemplate: {} };
    if (path === '/auth/2fa/status') body = { enabled: false };
    if (path === '/audit-logs') body = { data: [audit], total: 1 };
    if (path === '/audit-logs/security-summary') body = { failedLogins: 0, successfulLogins: 1, activeSessions: 1, adminsWithoutTwoFactor: 0, riskLevel: 'NORMAL' };
    if (path === '/automation/status') body = { enabled: false, lastRunAt: null, lastResult: null, history: [] };
    if (path === '/health/details') body = { status: 'ok', database: 'up', databaseLatencyMs: 10, timestamp: new Date().toISOString(), environment: 'test', version: '1', integrations: { smtp: false, whatsapp: false, storage: 'local' }, schedulers: {} };
    if (path === '/health/metrics') body = { users: 1, activeEnrollments: 1, openTickets: 1, failedDeliveries: 0, failedLogins: 0, responseTimeMs: 10 };
    if (path === '/support/tickets') body = [ticket];
    if (path === '/support/tickets/ticket-1') body = ticket;
    if (path === '/academic/trash') body = { courses: [{ ...course, deletedAt: '2026-11-01' }], cohorts: [] };
    if (path === '/reports/summary') body = { totalUsers: 1, totalCourses: 1, activeCohorts: 1, totalEnrollments: 1, totalRevenue: '150', pendingPayments: 1 };
    if (path === '/reports/financial-profitability') body = { revenue: '150', costs: '50', profit: '100', margin: 66, projectedRevenue: '200', costsCount: 1 };
    if (path === '/analytics/conversion') body = { days: 30, funnel: [], landingToCheckoutRate: 0, checkoutConversionRate: 0, whatsappClicks: 0, failures: 0, pendingPayments: 1, completedRevenue: '150' };
    if (path === '/analytics/retention') body = { days: 180, summary: { enrolled: 1, active: 1, completed: 0, atRisk: 0, retention7d: 100, retention30d: 100 }, cohorts: [] };
    if (path === '/analytics/operational-overview') body = { notificationDeliveries: [] };
    return route.fulfill({ json: body });
  });
  return { state, errors };
}

test('directorio busca en el servidor y abre la ficha con pestañas', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/users');
  await page.getByLabel('Buscar en el directorio').fill('Luis');
  await expect.poll(() => state.requests.some(request => request.path === '/users' && request.query.search === 'Luis')).toBe(true);
  await page.getByRole('button', { name: 'Ver ficha de Luis Pérez' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ficha de Luis Pérez' });
  await dialog.getByRole('tab', { name: 'Matrículas', exact: true }).click();
  await expect(dialog.getByText('React profesional', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  expect(errors).toEqual([]);
});

test('cursos muestran faltantes y ediciones muestran ocupación', async ({ page }) => {
  const { errors } = await fixture(page);
  await page.goto('/dashboard/courses');
  await page.getByRole('button', { name: 'Vista previa', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Revisa antes de publicar: portada.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/dashboard/cohorts');
  await expect(page.getByRole('heading', { name: 'Gestión de ediciones y docentes' })).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Ocupación de React enero' })).toHaveAttribute('aria-valuenow', '5');
  await page.getByLabel('Buscar edición').fill('No existe');
  await expect(page.getByText('No hay ediciones que coincidan con esta vista.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('reportes y configuración separan áreas y conservan cambios', async ({ page }) => {
  const { errors } = await fixture(page);
  await page.goto('/dashboard/reports');
  await page.getByRole('tab', { name: 'Finanzas y costos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rentabilidad financiera' })).toBeVisible();
  await page.goto('/dashboard/settings');
  await page.getByLabel('Nombre comercial', { exact: true }).fill('Academia renovada');
  await expect(page.getByText('Tienes cambios sin guardar')).toBeVisible();
  await page.getByRole('tab', { name: 'Certificados', exact: true }).click();
  await page.getByRole('tab', { name: 'Institución', exact: true }).click();
  await expect(page.getByLabel('Nombre comercial', { exact: true })).toHaveValue('Academia renovada');
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await expect(page.getByText('Configuración guardada', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('reportes descarga un libro Excel con importes y encabezados visibles', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/v1/reports/export/payments*', route => route.fulfill({
    contentType: 'text/csv',
    body: 'Estudiante,Monto,FechaInscripcion\nAlumno de prueba,150.25,2026-12-14\n',
  }));
  await page.goto('/dashboard/reports');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Pagos', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('reporte-pagos.xlsx');
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(await download.path());
  const sheet = book.getWorksheet('Pagos');
  expect(sheet.getCell('C1').value).toBe('Fecha de inscripción');
  expect(sheet.getCell('B2').value).toBe(150.25);
  expect(sheet.getCell('B2').numFmt).toContain('S/');
  expect(sheet.views[0].state).toBe('frozen');
});

test('calendario y prospectos ofrecen vistas de trabajo', async ({ page }) => {
  const { errors } = await fixture(page);
  await page.goto('/dashboard/calendar');
  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await expect(page.getByRole('listitem').getByText('Sesión de componentes')).toBeVisible();
  await page.goto('/dashboard/prospects');
  await page.getByRole('button', { name: 'Tablero por etapas', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tablero comercial' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tablero comercial' }).getByText('María Rojas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('recordatorios antiguos aplican la búsqueda y vencidos se consultan en el servidor', async ({ page }) => {
  const { state } = await fixture(page);
  await page.goto('/dashboard/prospects?search=Mar%C3%ADa+Rojas');
  const search = page.getByPlaceholder('Buscar por nombre, correo o teléfono...');
  await expect(search).toHaveValue('María Rojas');
  await expect.poll(() => state.requests.some(({ path, query }) => path === '/prospects' && query.search === 'María Rojas')).toBe(true);
  await page.getByRole('button', { name: 'Ver seguimientos vencidos' }).click();
  await expect.poll(() => state.requests.some(({ path, query }) => path === '/prospects' && query.overdue === 'true' && !query.search)).toBe(true);
  await page.goto(`/dashboard/prospects?prospect=${prospect.id}`);
  await expect(page.getByRole('heading', { name: 'María Rojas', exact: true })).toBeVisible();
});

test('finanzas permite reintentar la rentabilidad y mantener disponible el registro de costos', async ({ page }) => {
  await fixture(page);
  let available = false;
  await page.route('**/api/v1/reports/financial-profitability*', route => available
    ? route.fulfill({ json: { revenue: '150', costs: '50', profit: '100', margin: 66, projectedRevenue: '200', costsCount: 1 } })
    : route.fulfill({ status: 503, json: { message: 'Finanzas temporalmente fuera de servicio' } }));
  await page.goto('/dashboard/reports');
  await page.getByRole('tab', { name: 'Finanzas y costos', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos cargar la rentabilidad' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registrar costo' })).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Reintentar la rentabilidad' }).click();
  await expect(page.getByRole('heading', { name: 'Rentabilidad financiera' })).toBeVisible();
});

test('reportes conserva el último periodo aunque una consulta anterior termine después', async ({ page }) => {
  await fixture(page);
  let releaseEarlier;
  const earlier = new Promise(resolve => { releaseEarlier = resolve; });
  await page.route('**/api/v1/reports/summary*', async route => {
    const date = new URL(route.request().url()).searchParams.get('startDate');
    if (date === '2026-11-01') await earlier;
    await route.fulfill({ json: {
      totalUsers: 1, totalCourses: 1, activeCohorts: 1, totalEnrollments: 1,
      pendingPayments: 0, totalRevenue: date === '2026-11-01' ? '775' : date === '2026-12-01' ? '500' : '150',
    } });
  });
  await page.goto('/dashboard/reports');
  await expect(page.getByText('S/ 150.00', { exact: true })).toBeVisible();
  const startDate = page.getByLabel('Desde', { exact: true });
  const earlierPattern = '**/api/v1/reports/summary?startDate=2026-11-01';
  const firstRequest = page.waitForRequest(earlierPattern);
  await startDate.fill('2026-11-01');
  await firstRequest;
  await startDate.fill('2026-12-01');
  await expect(page.getByText('S/ 500.00', { exact: true })).toBeVisible();
  const lateResponse = page.waitForResponse(earlierPattern);
  releaseEarlier();
  await (await lateResponse).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(startDate).toHaveValue('2026-12-01');
  await expect(page.getByText('S/ 500.00', { exact: true })).toBeVisible();
  await expect(page.getByText('S/ 775.00', { exact: true })).toHaveCount(0);
});

test('reportes conserva otras áreas cuando un indicador falla', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/v1/reports/attendance-summary', route => route.fulfill({ status: 503, json: { message: 'Servicio no disponible' } }));
  await page.route('**/api/v1/analytics/operational-overview?days=30', route => route.fulfill({ json: {
    notificationDeliveries: [
      { channel: 'PUSH', status: 'SENT', count: 9 },
      { channel: 'WHATSAPP_ADMISSIONS', status: 'UNCERTAIN', count: 2 },
    ],
  } }));
  await page.goto('/dashboard/reports');
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos cargar asistencia.' })).toBeVisible();
  await page.getByRole('tab', { name: 'Comunicación y testimonios' }).click();
  const deliveries = page.getByRole('region', { name: 'Salud de notificaciones' });
  await expect(deliveries.getByText('Notificaciones del dispositivo')).toBeVisible();
  await expect(deliveries.getByText('WhatsApp de Admisión')).toBeVisible();
  await expect(deliveries.getByText('Sin confirmación')).toBeVisible();
});

test('el detalle móvil de un prospecto devuelve el foco a su fila', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto('/dashboard/prospects');
  const row = page.getByRole('button', { name: /María Rojas/ }).first();
  await row.focus();
  await row.click();
  const details = page.getByRole('dialog', { name: 'María Rojas' });
  await expect(details.getByRole('heading', { name: 'María Rojas' })).toBeInViewport();
  await details.getByRole('button', { name: 'Volver a la lista' }).click();
  await expect(details).toBeHidden();
  await expect(row).toBeFocused();
});

test('la actividad de sesión no recarga Prospectos y los cambios reales respetan el borrador', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { errors } = await fixture(page);
  await page.goto('/dashboard/prospects');
  const note = page.getByPlaceholder('Escribe una nota de la llamada o acuerdo...');
  await expect(note).toBeVisible();
  await page.evaluate(() => {
    window.prospectSyncEndpoints = [];
    window.addEventListener('academy:data-changed', (event) => {
      window.prospectSyncEndpoints.push(event.detail?.endpoint);
    });
  });

  const activity = page.waitForResponse(response => response.url().endsWith('/auth/activity') && response.request().method() === 'POST');
  await note.click();
  await activity;
  await note.fill('Nota en edición');

  let refreshStarted = false;
  let finishRefresh;
  const refreshDelay = new Promise(resolve => { finishRefresh = resolve; });
  await page.route('**/api/v1/prospects?*', async (route) => {
    refreshStarted = true;
    await refreshDelay;
    const updated = { ...prospect, notes: [{ id: 'remote-note', content: 'Nota de otro asesor', createdAt: new Date().toISOString(), author: user }] };
    await route.fulfill({ json: { data: [updated], pagination: { total: 1 } } });
  });

  try {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('academy:api-mutation', {
      detail: { method: 'PATCH', endpoint: '/prospects/prospect-1' },
    })));
    await expect.poll(() => refreshStarted).toBe(true);
    expect(await page.evaluate(() => window.prospectSyncEndpoints)).toContain('/prospects/prospect-1');
    expect(await page.evaluate(() => window.prospectSyncEndpoints)).not.toContain('/auth/activity');
    await expect(note).toBeFocused();
    await expect(note).toHaveValue('Nota en edición');
  } finally {
    finishRefresh();
  }

  await expect(page.getByText('Nota de otro asesor')).toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveValue('Nota en edición');
  expect(errors).toEqual([]);
});

test('soporte diferencia una falla del listado y abre la conversación en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  let available = false;
  await page.route('**/api/v1/support/tickets?*', (route) => available
    ? route.fulfill({ json: [ticket] })
    : route.fulfill({ status: 503, json: { message: 'Soporte no disponible' } }));
  await page.goto('/dashboard/support');
  const failure = page.getByRole('alert').filter({ hasText: 'No pudimos cargar las solicitudes' });
  await expect(failure).toBeVisible();
  await expect(page.getByText('No hay solicitudes para estos filtros.')).toHaveCount(0);
  available = true;
  await failure.getByRole('button', { name: /Reintentar/ }).click();
  const row = page.getByRole('button', { name: /Acceso al curso/ });
  await row.focus();
  await row.click();
  const details = page.getByRole('dialog', { name: 'Conversación de soporte' });
  await expect(details.getByRole('textbox', { name: 'Respuesta' })).toBeInViewport();
  await details.getByRole('button', { name: 'Volver a solicitudes' }).click();
  await expect(details).toBeHidden();
  await expect(row).toBeFocused();
});

test('el certificado permite reintentar una falla y el diploma se adapta a móvil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await fixture(page);
  await page.route('**/api/v1/settings/public', (route) => route.fulfill({ json: { academyName: 'V&M Academy' } }));
  let available = false;
  await page.route('**/api/v1/certificates/verify/AUDIT-VALIDO', (route) => available
    ? route.fulfill({ json: { data: { code: 'AUDIT-VALIDO', issueDate: '2026-12-07T15:00:00Z', enrollment: { ...enrollment, user: { firstName: 'Ana Valentina', lastName: 'Fernández de la Cruz' } } } } })
    : route.fulfill({ status: 503, json: { message: 'Verificación no disponible' } }));
  await page.route('**/api/v1/certificates/verify/AUDIT-INVALIDO', (route) => route.fulfill({ status: 404, json: { message: 'Código inexistente' } }));
  await page.goto('/verify/AUDIT-INVALIDO');
  await expect(page.getByRole('heading', { name: 'No encontramos un certificado con ese código' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Código de certificado a verificar' }).fill('AUDIT-VALIDO');
  await page.getByRole('button', { name: 'Verificar código' }).click();
  await expect(page.getByRole('heading', { name: 'No pudimos verificar el certificado' })).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Certificado de Finalización' });
  await expect(heading).toBeVisible();
  await expect(heading.locator('..').getByText('V&M Academy', { exact: true })).toBeVisible();
  expect(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('las categorías de notificaciones se buscan en todo el historial', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  let query;
  await page.route('**/communication/notifications/page?*', (route) => {
    query = new URL(route.request().url()).searchParams;
    const item = {
      id: 'n1', title: 'Nueva solicitud', type: 'admissions_prospect',
      isRead: false, createdAt: '2026-12-09T15:00:00Z',
    };
    return route.fulfill({
      json: {
        data: [query.get('type') === 'payment' ? { ...item, id: 'n2', title: 'Pago anterior', type: 'payment' } : item],
        types: ['admissions_prospect', 'payment'],
        total: query.get('type') ? 1 : 16,
        unread: 16,
      },
    });
  });
  await page.goto('/dashboard/notifications');
  await expect(page.getByRole('heading', { name: 'Avisos en este dispositivo' })).toBeInViewport();
  await expect(page.getByText('Nueva solicitud', { exact: true })).toBeVisible();
  await page.getByLabel('Tipo de notificación').selectOption('payment');
  await expect(page.getByText('Pago anterior', { exact: true })).toBeVisible();
  await expect(page.getByText('Nueva solicitud', { exact: true })).toHaveCount(0);
  expect(query.get('type')).toBe('payment');
  expect(query.get('page')).toBe('1');
});

test('pagos filtra toda la colección y permite recuperarse de errores', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/payments');
  await page.getByLabel('Buscar por nombre, curso, método...').fill('Luis');
  await expect.poll(() => state.requests.some(request => request.path === '/payments/pending' && request.query.search === 'Luis')).toBe(true);
  await page.getByRole('button', { name: 'Filtros', exact: true }).click();
  await page.getByLabel('Método de pago', { exact: true }).selectOption('YAPE');
  await expect(page.getByRole('button', { name: 'Filtros (1)', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByText('Rechazado: Comprobante ilegible')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Validar Pago', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('asistencia mensual y restauración conservan controles claros', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/rrhh/attendance');
  await page.getByRole('tab', { name: 'Resumen mensual', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Tardanzas', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '10', exact: true })).toBeVisible();
  await page.goto('/dashboard/trash');
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await page.getByRole('button', { name: 'Restaurar registro', exact: true }).click();
  await expect.poll(() => state.mutations.some(mutation => mutation.path === '/academic/courses/course-1/restore')).toBe(true);
  expect(errors).toEqual([]);
});

test('anuncios guardan borradores y muestran su vista previa', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/announcements');
  await page.getByRole('button', { name: /Nuevo Anuncio/i }).click();
  await page.getByPlaceholder('Ej: ¡Nuevos cursos disponibles para el próximo mes!').fill('Nuevo programa');
  await page.getByPlaceholder('Escribe el mensaje detallado...').fill('Inscripciones abiertas para el programa de React.');
  await page.getByLabel('Publicar al guardar.', { exact: false }).uncheck();
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
  await expect.poll(() => state.mutations.some(mutation => mutation.path === '/communication/announcements' && mutation.body.isActive === false)).toBe(true);
  expect(errors).toEqual([]);
});

test('favoritos persisten y las pestañas se operan con teclado', async ({ page }) => {
  const { errors } = await fixture(page);
  await page.goto('/dashboard/users');
  await expect(page.getByRole('heading', { name: 'Directorio de usuarios', exact: true })).toBeVisible();
  if (await page.getByRole('button', { name: 'Abrir menú', exact: true }).isVisible()) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir Usuarios a favoritos', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Favoritos', exact: true })).toBeVisible();
  if (await page.getByRole('dialog', { name: 'Navegación del campus', exact: true }).isVisible()) {
    for (let index = 0; index < 8; index++) {
      await page.keyboard.press('Tab');
      await expect.poll(() => page.evaluate(() => document.querySelector('dialog[open]')?.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Directorio de usuarios', exact: true })).toBeVisible();
  if (await page.getByRole('button', { name: 'Abrir menú', exact: true }).isVisible()) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Favoritos', exact: true })).toBeVisible();
  if (await page.getByRole('dialog', { name: 'Navegación del campus', exact: true }).isVisible()) await page.keyboard.press('Escape');
  await page.goto('/dashboard/settings');
  await page.getByRole('tab', { name: 'Institución', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Certificados', exact: true })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Certificados', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
});

test('configuración advierte al salir y un fallo de pagos permite reintentar', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/settings');
  await page.getByLabel('Nombre comercial', { exact: true }).fill('Cambios pendientes');
  await page.getByRole('navigation', { name: 'Ubicación actual' }).getByRole('link', { name: 'Administración', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: '¿Salir sin guardar la configuración?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  state.paymentFailures = true;
  await page.goto('/dashboard/payments');
  await expect(page.getByRole('alert').getByText('Pagos temporalmente no disponibles')).toBeVisible();
  state.paymentFailures = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText('luis@example.local', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('todos los módulos cargan sin errores y sin desbordar la pantalla', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const { errors } = await fixture(page);
  const modules = ['', 'courses', 'users', 'cohorts', 'calendar', 'rrhh/enrollments', 'rrhh/workers', 'rrhh/attendance', 'rrhh/payroll', 'rrhh/contracts', 'my-contracts', 'payments', 'certificates', 'messages', 'announcements', 'forums', 'reports', 'prospects', 'audit', 'system', 'automations', 'trash', 'settings', 'notifications', 'support', 'profile'];
  const overflows = [];
  for (const section of modules) {
    await page.goto(`/dashboard/${section}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.dashboard-content .animate-spin')).toHaveCount(0);
    await expect(page.locator('.dashboard-content .shimmer-loading')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), { message: `Overflow en ${section || 'inicio'}` }).toBe(true);
    const dimensions = await page.locator('.dashboard-content').evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    if (dimensions.scroll > dimensions.client + 1) overflows.push({ section, ...dimensions });
    expect(errors, section).toEqual([]);
    if (['', 'users', 'cohorts', 'reports', 'settings'].includes(section)) await page.screenshot({ path: testInfo.outputPath(`${section || 'inicio'}.png`) });
  }
  expect(overflows).toEqual([]);
});

test('el modo oscuro y movimiento reducido conservan las vistas en móvil, tablet y escritorio', async ({ page }, testInfo) => {
  const { errors } = await fixture(page);
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Panel de administración', exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('.dashboard-content .shimmer-loading')).toHaveCount(0);
    await expect.poll(() => page.locator('.dashboard-content').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.getByRole('tab', { name: 'Calidad de datos', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Calidad de datos', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => page.getByRole('tab', { name: 'Calidad de datos', exact: true }).evaluate(element => getComputedStyle(element).borderBottomColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect.poll(() => page.getByRole('tab', { name: 'Prioridades de hoy', exact: true }).evaluate(element => getComputedStyle(element).borderBottomColor)).toBe('rgba(0, 0, 0, 0)');
    await expect(page.getByRole('region', { name: 'Calidad de datos', exact: true })).toBeVisible();
    await expect.poll(() => page.getByRole('heading', { name: 'Panel de administración', exact: true }).evaluate(element => {
      const sample = document.createElement('span');
      sample.style.color = 'hsl(var(--foreground))';
      element.append(sample);
      const matches = getComputedStyle(element).color === getComputedStyle(sample).color;
      sample.remove();
      return matches;
    })).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`dark-${width}.png`) });
  }
  expect(errors).toEqual([]);
});

test('contratos cargan documentos protegidos y nómina confirma antes de registrar pagos', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/rrhh/contracts');
  await page.getByRole('button', { name: 'Ver documento', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Documento del contrato', exact: true }).locator('iframe')).toHaveAttribute('src', /^blob:/);
  await page.keyboard.press('Escape');
  await page.goto('/dashboard/rrhh/payroll');
  await page.getByRole('button', { name: 'Pagar', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'Registrar pago de nómina', exact: true })).toBeVisible();
  expect(state.mutations.some(mutation => mutation.path.endsWith('/payroll-1/pay'))).toBe(false);
  await page.getByRole('button', { name: 'Registrar pago', exact: true }).click();
  await expect.poll(() => state.mutations.some(mutation => mutation.path.endsWith('/payroll-1/pay'))).toBe(true);
  expect(errors).toEqual([]);
});

test('comunicación permite buscar mensajes y priorizar soporte', async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto('/dashboard/messages');
  await page.getByRole('button').filter({ hasText: 'Luis Pérez' }).click();
  await page.getByLabel('Buscar en mensajes cargados', { exact: true }).fill('Consulta');
  await expect(page.getByText('Consulta sobre React', { exact: true })).toBeVisible();
  await page.goto('/dashboard/forums');
  await page.getByLabel('Sin respuestas (1)', { exact: true }).check();
  await expect(page.getByRole('heading', { name: 'Dudas de React', exact: true })).toBeVisible();
  await page.goto('/dashboard/support');
  await page.getByRole('combobox', { name: 'Prioridad', exact: true }).selectOption('HIGH');
  await expect.poll(() => state.requests.some(request => request.path === '/support/tickets' && request.query.priority === 'HIGH')).toBe(true);
  await expect(page.getByText('Sin responsable', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('guarda logos desde archivo, portapapeles y URL y cambia con el tema', async ({ page }) => {
  await fixture(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8x8AAAAASUVORK5CYII=', 'base64');
  const storageRef = 'storage://local/courses/claro.png';
  const darkUrl = 'https://example.test/oscuro.png';
  const requests = [];
  const settings = { academyName: 'Academia de pruebas' };
  await page.route('**/example.test/oscuro.png', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route('**/api/v1/storage/public?*', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route('**/api/v1/settings/public', route => route.fulfill({ json: settings }));
  await page.route('**/api/v1/settings', route => route.fulfill({ json: settings }));
  await page.route('**/api/v1/settings/with-logos', route => {
    requests.push(route.request().postDataBuffer().toString());
    settings.logoUrl = storageRef;
    settings.darkLogoUrl = requests.length === 1 ? 'storage://local/courses/oscuro.png' : darkUrl;
    return route.fulfill({ json: settings });
  });
  await page.goto('/dashboard/settings');
  const light = page.getByRole('group', { name: 'Logo para modo claro' });
  const dark = page.getByRole('group', { name: 'Logo para modo oscuro' });
  await light.getByLabel('Subir imagen').setInputFiles({ name: 'claro.png', mimeType: 'image/png', buffer: png });
  await dark.getByLabel('Enlace o imagen del portapapeles').evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], 'clipboard.png', { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, png.toString('base64'));
  await expect(light.getByRole('img')).toBeVisible();
  await expect(dark.getByRole('img')).toBeVisible();
  const save = page.getByRole('button', { name: 'Guardar cambios' });
  await save.click();
  await expect(light.getByText('Imagen guardada')).toBeVisible();
  expect(requests[0]).toContain('name="logoUrl"; filename="claro.png"');
  expect(requests[0]).toContain('name="darkLogoUrl"; filename="logo.png"');
  await dark.getByLabel('Enlace o imagen del portapapeles').fill(darkUrl);
  await light.getByLabel('Subir imagen').setInputFiles({ name: 'claro.png', mimeType: 'image/png', buffer: png });
  await save.click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toContain('"darkLogoUrl":"' + darkUrl + '"');
  await expect(save).toBeEnabled();
  await page.evaluate(() => localStorage.setItem('theme', 'light'));
  await page.goto('/cursos');
  const publicBrand = page.locator('.public-navbar').getByRole('link', { name: 'Academia de pruebas', exact: true });
  const publicLogo = publicBrand.locator('img');
  await expect(publicLogo).toHaveAttribute('src', /courses%2Fclaro\.png/);
  await expect(publicBrand).toHaveText('');
  const themeToggle = page.getByRole('button', { name: 'Cambiar tema de color', exact: true }).filter({ visible: true });
  if (!await themeToggle.isVisible()) {
    await page.getByRole('button', { name: 'Menú principal' }).click();
  }
  await themeToggle.click();
  await expect(publicLogo).toHaveAttribute('src', darkUrl);
  settings.darkLogoUrl = undefined;
  await page.evaluate(() => sessionStorage.removeItem('academy:public-catalog:settings'));
  await page.reload();
  await expect(publicLogo).toHaveAttribute('src', /courses%2Fclaro\.png/);
  settings.logoUrl = undefined;
  await page.evaluate(() => sessionStorage.removeItem('academy:public-catalog:settings'));
  await page.reload();
  await expect(publicBrand).toHaveText('Academia de pruebas');
});
