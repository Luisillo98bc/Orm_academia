import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const course = { id: 'excel', name: 'Excel profesional', description: 'Aprende a trabajar con datos.', isPublished: true };
const cohort = {
  id: '954b3429-7e2a-49d2-9edb-b862ca872573',
  name: 'Excel en vivo',
  courseId: course.id,
  course,
  isActive: true,
  startDate: '2099-01-10',
  endDate: '2099-06-10',
  price: '150.00',
  installments: 3,
  imageUrl: '/course-images/fullstack.png',
  schedule: 'Lunes y miércoles',
  teachers: [],
};

test.describe('precios y fechas del catálogo', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('distingue el pago único y las cuotas, conserva la fecha de Perú y el curso al acceder', async ({ page }) => {
    const secondCourse = { ...course, id: 'excel-once', name: 'Excel en un pago' };
    const firstCohort = { ...cohort, startDate: '2099-01-10T05:00:00.000Z' };
    const secondCohort = { ...firstCohort, id: 'edition-once', courseId: secondCourse.id, course: secondCourse, installments: 1 };
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      if (path === '/academic/public/cohorts') return route.fulfill({ json: [firstCohort, secondCohort] });
      if (path === '/academic/public/courses') return route.fulfill({ json: [course, secondCourse] });
      if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia' } });
      if (path === '/auth/session') return route.fulfill({ json: { authenticated: false } });
      return route.fulfill({ json: [] });
    });
    await page.goto('/cursos');
    await page.getByRole('button', { name: 'Solo necesarias' }).click();
    const firstCard = page.locator('article').filter({ has: page.getByRole('heading', { name: course.name, exact: true }) }).first();
    await expect(firstCard.locator('dl')).toContainText(/10 ene/);
    await page.getByRole('checkbox', { name: `Comparar ${course.name}` }).check();
    await page.getByRole('checkbox', { name: `Comparar ${secondCourse.name}` }).check();
    await page.getByRole('button', { name: 'Comparar programas', exact: true }).click();
    const comparison = page.getByRole('dialog', { name: 'Comparar programas' });
    const prices = comparison.getByRole('row', { name: /Precio y cuotas/ });
    await expect(prices).toContainText('S/ 150.00 al mes × 3 cuotas · S/ 450.00 en total');
    await expect(prices).toContainText('S/ 150.00 · pago único');

    await page.goto(`/login?cohortId=${cohort.id}`);
    await expect(page.getByRole('heading', { name: 'Continúa tu matrícula' })).toBeVisible();
    await expect(page.getByText(course.name, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver a la edición' })).toHaveAttribute('href', `/cohorts/${cohort.id}`);
  });
});

test('la barra de matrícula queda disponible mientras se decide el consentimiento móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 690 });
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [cohort] });
    if (path === `/academic/public/cohorts/${cohort.id}`) return route.fulfill({ json: cohort });
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia' } });
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: false } });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/cohorts/${cohort.id}`);
  const consent = page.getByRole('dialog', { name: 'Tu privacidad importa' });
  const enroll = page.getByRole('button', { name: 'Matricularme ahora', exact: true });
  await expect(consent).toBeVisible();
  await enroll.click({ trial: true });
  await consent.getByRole('button', { name: 'Solo necesarias' }).click();
  await expect(consent).toBeHidden();
  await enroll.click({ trial: true });
});

test('el acceso a WhatsApp deja espacio al aviso de privacidad y usa el número configurado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 690 });
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia', whatsappNumber: '+51 900 123 456' } });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [cohort] });
    if (path === '/academic/public/courses') return route.fulfill({ json: [course] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/cursos');
  await expect(page.getByRole('dialog', { name: 'Tu privacidad importa' })).toBeVisible();
  const contact = page.getByRole('link', { name: 'Contactar por WhatsApp con un asesor' });
  await expect(contact).toHaveAttribute('href', /^https:\/\/wa.me\/51900123456\?/);
  await contact.click({ trial: true });
});

test('la ficha integra WhatsApp sin cubrir el formulario ni duplicar la barra móvil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05' })));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia', whatsappNumber: '+51 900 123 456' } });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [cohort] });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/cohorts/${cohort.id}`);
  const mobileBar = page.locator('.cohort-enrollment-bar');
  const mobileContact = mobileBar.getByRole('link', { name: 'Consultar por WhatsApp' });
  await expect(mobileContact).toHaveAttribute('href', /^https:\/\/wa.me\/51900123456\?/);
  await mobileContact.click({ trial: true });
  await mobileBar.getByRole('button', { name: 'Matricularme ahora' }).click({ trial: true });
  await mobileBar.getByRole('link', { name: 'Solicitar información' }).click();
  await expect(page.getByRole('textbox', { name: 'Nombre completo' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.setViewportSize({ width: 1440, height: 900 });
  const inquiry = page.getByRole('region', { name: 'Solicita información' });
  await expect(inquiry.getByRole('link', { name: 'Hablar con asesor' })).toBeVisible();
  await inquiry.getByRole('textbox', { name: 'Nombre completo' }).click({ trial: true });
  await expect(page.getByTestId('hero-whatsapp-floating')).toHaveCount(0);
});

test('el pago móvil presenta los medios antes de registrar la solicitud', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05' })));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === `/academic/public/cohorts/${cohort.id}`) return route.fulfill({ json: cohort });
    if (path === `/payments/checkout/${cohort.id}`) return route.fulfill({ json: { reservation: null } });
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: true } });
    if (path === '/users/me') return route.fulfill({ json: { id: 'student-checkout', firstName: 'Ana', lastName: 'Flores', email: 'ana@example.test', roles: ['ESTUDIANTE'], profileComplete: true } });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/dashboard/checkout?cohortId=${cohort.id}`);
  await expect(page.getByRole('heading', { name: 'Completa tu inscripción' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Elige cómo pagar' })).toBeInViewport();
  await expect(page.getByText('Solicitud registrada de forma segura')).toHaveCount(0);
  const submit = page.getByRole('button', { name: 'Reservar y ver datos de pago' });
  await expect(submit).toBeInViewport();
  const plin = page.getByRole('radio', { name: /^Plin/ });
  await plin.check();
  await expect(plin).toBeChecked();
  await expect(submit).toBeInViewport();
});

test('una reserva vigente conserva el último cupo al recargar el pago', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const paymentId = 'saved-payment';
  const capacity = 10;
  let reservation = null;
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/users/me') {
      return route.fulfill({ json: { id: 'student-checkout', firstName: 'Ana', lastName: 'Flores', email: 'ana@example.test', roles: ['ESTUDIANTE'], profileComplete: true } });
    }
    if (path === `/academic/public/cohorts/${cohort.id}`) {
      return route.fulfill({ json: { ...cohort, maxCapacity: capacity, enrolledCount: capacity } });
    }
    if (path === `/payments/checkout/${cohort.id}`) return route.fulfill({ json: { reservation } });
    return route.fulfill({ json: [] });
  });
  const url = `/dashboard/checkout?cohortId=${cohort.id}`;
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Cupos agotados' })).toBeVisible();

  reservation = {
    paymentId,
    method: 'PLIN',
    amount: '125.00',
    totalInstallments: 3,
    voucherUploaded: false,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    operationNumber: 'ORD-RESERVADA',
  };
  await page.reload();
  await expect(page.getByRole('heading', { name: '¡Reserva de matrícula registrada!' })).toBeVisible();
  await expect(page.getByText('S/ 125.00', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver estado de mi matrícula' })).toHaveAttribute('href', `/dashboard/my-payments?paymentId=${paymentId}`);
  await page.getByRole('button', { name: 'Ver datos de pago y adjuntar comprobante' }).click();
  await expect(page.getByRole('heading', { name: 'Subir comprobante de pago' })).toBeVisible();
  await expect(page.getByText(/el número y el titular de Plin/)).toBeVisible();

  reservation.expiresAt = new Date(Date.now() - 3600_000).toISOString();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tu reserva venció' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Consultar disponibilidad' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver datos de pago y adjuntar comprobante' })).toHaveCount(0);
});

test('una campaña conserva la red al elegir el curso y permite solicitar una llamada', async ({ page }) => {
  let requestBody;
  let signedIn = false;
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/prospects' && request.method() === 'POST') {
      requestBody = request.postDataJSON();
      return route.fulfill({ json: { received: true, duplicate: false } });
    }
    if (path === '/prospects') {
      const data = requestBody ? [{ ...requestBody, id: 'prospect-1', status: 'NEW', cohort, notes: [], createdAt: new Date().toISOString() }] : [];
      return route.fulfill({ json: { data, pagination: { total: data.length, page: 1, limit: 20, totalPages: 1 } } });
    }
    if (path === '/prospects/stats') return route.fulfill({ json: { byStatus: { NEW: 1 }, overdue: 0, bySource: [{ source: 'INSTAGRAM', prospects: 1, confirmed: 0 }] } });
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: signedIn } });
    if (signedIn && path === '/auth/activity') return route.fulfill({ json: { idleExpiresAt: null, serverTime: new Date().toISOString() } });
    if (signedIn && path === '/auth/refresh') return route.fulfill({ json: { ok: true } });
    if (path === '/users/me' && signedIn) {
      return route.fulfill({ json: { id: 'admin-1', firstName: 'Luis', lastName: 'Torres', roles: ['ADMIN'], profileComplete: true } });
    }
    if (path === '/academic/public/courses') return route.fulfill({ json: [course] });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [cohort] });
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia' } });
    if (path === '/users/me' || path.startsWith('/auth/')) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });

  await page.goto('/cursos?utm_source=instagram');
  await page.getByRole('button', { name: 'Solo necesarias' }).click();
  await page.locator(`a[href="/programas/${course.id}?utm_source=instagram"]`).click();
  await page.getByRole('link', { name: 'Ver edición' }).click();
  await expect(page).toHaveURL(`/cohorts/${cohort.id}?utm_source=instagram#solicitar-informacion`);
  await page.reload();
  const paymentMethods = page.getByText('Medios de pago disponibles', { exact: true }).locator('..');
  await expect(paymentMethods.locator('span')).toHaveText(['Yape', 'Plin', 'Efectivo']);
  const inquiry = page.getByRole('region', { name: 'Solicita información' });
  await expect(inquiry.getByRole('heading')).toBeInViewport();
  await expect(inquiry.getByText('S/ 450.00', { exact: true })).toBeVisible();
  await expect(inquiry.getByText('3 cuotas mensuales de S/ 150.00')).toBeVisible();
  await inquiry.getByLabel('Nombre completo').fill('Ana Flores');
  await inquiry.getByLabel('Celular').fill('987654321');
  const submit = inquiry.getByRole('button', { name: 'Quiero que me llamen' });
  await submit.click();
  expect(requestBody).toBeUndefined();
  await inquiry.getByRole('checkbox').check();
  await submit.click();
  await expect(inquiry.getByRole('status')).toContainText('Un asesor te llamará');
  expect(requestBody).toMatchObject({
    name: 'Ana Flores',
    phone: '987654321',
    cohortId: cohort.id,
    privacyConsent: true,
    source: 'INSTAGRAM',
  });

  signedIn = true;
  await page.goto('/dashboard/prospects');
  await expect(page.getByText('Ana Flores', { exact: true }).first()).toBeVisible();
  await page.getByText('Matrículas por canal de origen', { exact: true }).click();
  await expect(page.locator('details').getByText('Instagram', { exact: true })).toBeVisible();
  await expect(page.getByText('1 prospecto · 0 matrículas', { exact: true })).toBeVisible();

  signedIn = false;
  await page.goto(`/cohorts/${cohort.id}/facebook/detalle`);
  await expect(page.getByRole('heading', { name: course.name, exact: true })).toBeInViewport();
  await page.goto(`/cohorts/${cohort.id}/facebook#solicitar-informacion`);
  await expect(inquiry.getByRole('heading')).toBeInViewport();
  await expect(inquiry.getByRole('link', { name: 'Visitar la web de la academia' })).toHaveAttribute('href', '/');
  await inquiry.getByLabel('Nombre completo').fill('Elena Ríos');
  await inquiry.getByLabel('Celular').fill('987654322');
  await inquiry.getByRole('checkbox').check();
  await submit.click();
  await expect(inquiry.getByRole('status')).toBeVisible();
  expect(requestBody).toMatchObject({ cohortId: cohort.id, source: 'FACEBOOK' });
});

test('en móvil una consulta de campaña continúa hasta la guía de la primera clase', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.addInitScript(() => localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05' })));
  await page.route('**/socket.io/**', route => route.abort());
  const student = { id: 'student-campaign', firstName: 'Ana', lastName: 'Flores', email: 'ana@example.test', phone: '+51987654321', roles: ['ESTUDIANTE'], profileComplete: true };
  const program = { ...course, name: 'Python Game Lab', code: 'VM-2027-02', targetAudience: 'De 11 a 15 años', requirements: 'Instala la aplicación indicada por el docente y prueba el micrófono.' };
  const robotics = { ...course, id: 'robotica', name: 'RoboTech Lab' };
  const edition = { ...cohort, course: program, modality: 'ONLINE', maxStudents: 20, enrollmentCount: 0 };
  const expiresAt = new Date(Date.now() + 90 * 60_000).toISOString();
  let signedIn = false;
  let inquiry;
  let reserved = false;
  let uploaded = false;
  let approved = false;
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const enrollment = { id: 'enrollment-campaign', cohortId: edition.id, cohort: edition, status: approved ? 'ACTIVE' : 'PENDING_PAYMENT', reservationExpiresAt: approved ? null : expiresAt };
    const payment = { id: 'payment-campaign', method: 'YAPE', status: approved ? 'COMPLETED' : 'PENDING', amount: '150.00', totalInstallments: 3, operationNumber: 'ORD-CAMPAIGN', voucherUrl: uploaded ? 'storage://local/vouchers/demo.pdf' : null, enrollment };
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: signedIn } });
    if (path === '/auth/login') { signedIn = true; return route.fulfill({ json: { user: student } }); }
    if (path === '/users/me') return signedIn ? route.fulfill({ json: student }) : route.fulfill({ status: 401, json: {} });
    if (path === '/auth/refresh') return signedIn ? route.fulfill({ json: { ok: true } }) : route.fulfill({ status: 401, json: {} });
    if (path === '/auth/activity') return route.fulfill({ json: { idleExpiresAt: null, serverTime: new Date().toISOString() } });
    if (path === '/academic/public/courses') return route.fulfill({ json: [program, robotics] });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [edition] });
    if (path === `/academic/public/cohorts/${edition.id}`) return route.fulfill({ json: edition });
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'Academia', whatsappNumber: '51912345678' } });
    if (path === '/prospects') {
      inquiry = route.request().postDataJSON();
      return route.fulfill({ json: { received: true, duplicate: false } });
    }
    if (path === `/payments/checkout/${edition.id}`) return route.fulfill({ json: { reservation: reserved ? { paymentId: payment.id, method: payment.method, amount: payment.amount, totalInstallments: 3, voucherUploaded: uploaded, expiresAt, operationNumber: payment.operationNumber } : null } });
    if (path === '/payments/checkout-options') return route.fulfill({ json: { culqiPublicKey: null } });
    if (path === '/payments/checkout') { reserved = true; return route.fulfill({ json: { enrollment, payment, operationNumber: payment.operationNumber } }); }
    if (path === '/payments/payment-campaign/voucher') { uploaded = true; return route.fulfill({ status: 201, json: { id: payment.id } }); }
    if (path === '/payments/my-payments') return route.fulfill({ json: { data: [payment], pagination: { total: 1 } } });
    if (path === '/academic/enrollments/me') return route.fulfill({ json: { data: [enrollment] } });
    if (path.endsWith('/my-progress')) return route.fulfill({ json: { progressPercent: 0, completedModules: 0, modules: 0, materialProgress: [] } });
    return route.fulfill({ json: [] });
  });

  await page.goto('/cursos?utm_source=tiktok');
  await page.getByRole('button', { name: 'Filtros', exact: true }).click();
  await page.getByRole('combobox', { name: 'Filtrar por área' }).selectOption('Videojuegos');
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: program.name, exact: true }) }).first();
  await expect(card).toContainText('Videojuego de recolección');
  await expect(card).toContainText('S/ 450.00');
  await expect(page.getByRole('heading', { name: robotics.name, exact: true })).toHaveCount(0);
  await card.getByRole('link', { name: 'Ver programa' }).click();
  await page.locator('.cohort-enrollment-bar').getByRole('link', { name: 'Solicitar información' }).click();
  const contact = page.getByRole('region', { name: 'Solicita información' });
  await contact.getByLabel('Nombre completo').fill('Ana Flores');
  await contact.getByLabel('Celular').fill('987654321');
  await contact.getByRole('checkbox').check();
  await contact.getByRole('button', { name: 'Quiero que me llamen' }).click();
  await expect(contact.getByRole('status')).toBeVisible();
  expect(inquiry).toMatchObject({ cohortId: edition.id, source: 'TIKTOK' });

  await page.getByRole('button', { name: 'Matricularme ahora', exact: true }).click();
  await expect(page).toHaveURL(`/login?cohortId=${edition.id}`);
  await page.getByLabel('Correo electrónico').fill(student.email);
  await page.getByLabel('Contraseña', { exact: true }).fill('test-only-123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page).toHaveURL(`/dashboard/checkout?cohortId=${edition.id}`, { timeout: 15_000 });
  await expect(page.getByText('Pagas hoy S/ 150.00')).toBeVisible();
  await expect(page.getByText('Cuota 1 de 3')).toBeVisible();
  await page.getByRole('button', { name: 'Reservar y ver datos de pago' }).click();
  await expect(page.getByText(/Reserva activa por/)).toBeVisible();
  await page.locator('#voucher-upload').setInputFiles({ name: 'comprobante-demo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\ndemo\n%%EOF') });
  await page.getByRole('button', { name: 'Enviar comprobante', exact: true }).click();
  await expect(page.getByRole('heading', { name: '¡Comprobante enviado a Admisión!' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver estado de mi matrícula' }).click();
  await expect(page.getByText('Comprobante en revisión', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar al aula' })).toHaveCount(0);

  approved = true;
  await page.reload();
  await page.getByRole('link', { name: 'Entrar al aula' }).click();
  const guide = page.getByRole('region', { name: 'Prepara tu primera clase' });
  await expect(guide).toBeFocused();
  await expect(guide).toContainText(program.requirements);
});

test('la ficha móvil muestra el precio de la única edición y permite inscribirse o consultar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.addInitScript(() => localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05' })));
  const featuredCourse = { ...course, name: 'Python Game Lab', code: 'VM-2027-02', targetAudience: 'De 11 a 15 años', requiresGuardian: true, level: 'BEGINNER' };
  const featuredEdition = { ...cohort, course: featuredCourse, name: 'Python enero' };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/academic/public/courses') return route.fulfill({ json: [featuredCourse] });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [featuredEdition] });
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'V&M Academy' } });
    if (path === '/users/me') return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/programas/${featuredCourse.id}`);
  const summary = page.locator('section').filter({ has: page.getByRole('heading', { level: 1, name: featuredCourse.name }) }).getByLabel('Datos de la edición', { exact: true });
  await expect(summary).toContainText('S/ 450.00');
  await expect(summary).toContainText('3 cuotas mensuales de S/ 150.00');
  await expect(summary).toContainText(featuredEdition.schedule);
  await expect(page.getByRole('link', { name: 'Matricularme', exact: true })).toHaveAttribute('href', `/checkout/${cohort.id}`);
  await expect(page.getByLabel('Datos de la edición', { exact: true })).toHaveCount(1);
  await expect(page.getByText('De 11 a 15 años', { exact: true })).toBeVisible();
  await expect(page.locator('video[aria-label="Demostración de Videojuego de recolección"]')).toHaveAttribute('src', '/course-demos/python-game-lab.mp4');
  await page.locator('.cohort-enrollment-bar').getByRole('link', { name: 'Solicitar información' }).click();
  await expect(page).toHaveURL(`/cohorts/${cohort.id}#solicitar-informacion`);
  await expect(page.getByRole('region', { name: 'Solicita información' }).getByLabel('Nombre completo')).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: 'Matricularme', exact: true }).click();
  await expect(page).toHaveURL(`/login?cohortId=${cohort.id}`);
  await expect(page.getByRole('heading', { name: 'Continúa tu matrícula' })).toBeVisible();
});

test('con varias ediciones la ficha permite comparar horarios y abrir la edición elegida', async ({ page }) => {
  const afternoon = { ...cohort, id: 'excel-tarde', name: 'Excel por la tarde', schedule: 'Martes y jueves de 17:00 a 19:00' };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/academic/public/courses') return route.fulfill({ json: [course] });
    if (path === '/academic/public/cohorts') return route.fulfill({ json: [cohort, afternoon] });
    if (path === '/settings/public') return route.fulfill({ json: { academyName: 'V&M Academy' } });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/programas/${course.id}`);
  await expect(page.getByRole('link', { name: 'Ver horarios y precios' })).toHaveAttribute('href', '#ediciones-del-programa');
  const editions = page.locator('#ediciones-del-programa').getByRole('article');
  await expect(editions).toHaveCount(2);
  const choice = editions.filter({ has: page.getByRole('heading', { name: afternoon.name }) });
  await expect(choice).toContainText(afternoon.schedule);
  await expect(choice.getByRole('link', { name: 'Ver edición' })).toHaveAttribute('href', `/cohorts/${afternoon.id}`);
  await expect(page.getByRole('link', { name: 'Matricularme', exact: true })).toHaveCount(0);
});

test('el administrador puede revisar la publicación y confirmar el envío a Facebook', async ({ page }) => {
  const endpoint = `/prospects/facebook-campaigns/${cohort.id}`;
  let published;
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: true } });
    if (path === '/users/me') return route.fulfill({ json: { id: 'admin-1', firstName: 'Luis', lastName: 'Torres', roles: ['ADMIN'], profileComplete: true } });
    if (path === '/academic/cohorts') return route.fulfill({ json: [{ ...cohort, course: { id: course.id, name: course.name } }] });
    if (path === endpoint && request.method() === 'POST') {
      published = request.postDataJSON();
      return route.fulfill({ json: { postUrl: 'https://www.facebook.com/123_456' } });
    }
    if (path === endpoint) return route.fulfill({ json: {
      message: 'Inscripciones abiertas | Excel profesional',
      academyUrl: 'https://academy.example',
      cohortUrl: `https://academy.example/cohorts/${cohort.id}/facebook/detalle`,
      inquiryUrl: `https://academy.example/cohorts/${cohort.id}/facebook#solicitar-informacion`,
      connected: true,
      status: 'draft',
      postUrl: null,
    } });
    return route.fulfill({ json: [] });
  });

  await page.goto('/dashboard/cohorts');
  await page.getByRole('button', { name: 'Preparar publicaciones para Excel en vivo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publicaciones de la edición' });
  await dialog.getByLabel('Texto de la publicación').fill('Conoce Excel profesional');
  const facebookUrl = `https://academy.example/cohorts/${cohort.id}/facebook/detalle`;
  await expect(dialog.getByRole('link', { name: 'Abrir detalle de Excel en vivo' })).toHaveAttribute('href', facebookUrl);
  await expect(dialog.getByRole('link', { name: 'Abrir tarjeta en Facebook' })).toHaveAttribute('href', `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: facebookUrl })}`);
  await expect(dialog.getByRole('link', { name: `https://academy.example/cohorts/${cohort.id}/facebook#solicitar-informacion`, exact: true })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'https://academy.example', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Publicar en Facebook' }).click();
  expect(published).toBeUndefined();
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog.getByRole('link', { name: 'Ver publicación en Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/123_456');
  expect(published).toEqual({ message: 'Conoce Excel profesional' });

  await dialog.getByRole('button', { name: 'Instagram', exact: true }).click();
  await expect(dialog.getByLabel('Texto para Instagram')).toHaveValue(/Inscripciones abiertas.*Excel profesional/);
  await expect(dialog.getByRole('link', { name: /utm_source=instagram/ })).toHaveAttribute('href', /utm_source=instagram#solicitar-informacion$/);
  await dialog.getByRole('region', { name: 'Borrador de Instagram' }).getByLabel('Fotos adicionales').setInputFiles('public/course-images/cloud.png');
  await expect(dialog.getByText('2 de 2 · cloud.png')).toBeVisible();
  await dialog.getByRole('button', { name: 'Pausar fotos' }).click();
  const jpgReady = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Descargar JPG' }).click();
  const jpg = await jpgReady;
  expect(jpg.suggestedFilename()).toMatch(/\.jpg$/);

  await dialog.getByRole('button', { name: 'TikTok', exact: true }).click();
  await expect(dialog.getByLabel('Texto para TikTok')).toHaveValue(/¿Quieres aprender Excel profesional\?/);
  await expect(dialog.getByRole('link', { name: /utm_source=tiktok/ })).toHaveAttribute('href', /utm_source=tiktok#solicitar-informacion$/);
  const supportsVideo = await page.evaluate(() => ['video/mp4', 'video/webm;codecs=vp8'].some(type => MediaRecorder.isTypeSupported(type)));
  if (supportsVideo) {
    const videoReady = page.waitForEvent('download', { timeout: 25000 });
    await dialog.getByRole('button', { name: 'Descargar video' }).click();
    const video = await videoReady;
    const bytes = await readFile(await video.path());
    expect(video.suggestedFilename()).toMatch(/\.(mp4|webm)$/);
    if (video.suggestedFilename().endsWith('.mp4')) expect(bytes.subarray(4, 8).toString('ascii')).toBe('ftyp');
    else expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  }
});

test('una publicación pendiente se puede vincular sin reenviarla', async ({ page }) => {
  const endpoint = `/prospects/facebook-campaigns/${cohort.id}`;
  const actions = [];
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: true } });
    if (path === '/auth/activity') return route.fulfill({ json: { idleExpiresAt: null, serverTime: new Date().toISOString() } });
    if (path === '/users/me') return route.fulfill({ json: { id: 'admin-1', firstName: 'Luis', lastName: 'Torres', roles: ['ADMIN'], profileComplete: true } });
    if (path === '/academic/cohorts') return route.fulfill({ json: [cohort] });
    if (path === `${endpoint}/pending` && request.method() === 'PATCH') {
      actions.push(request.postDataJSON());
      return route.fulfill({ json: { status: 'published', postUrl: 'https://www.facebook.com/123_456' } });
    }
    if (path === endpoint && request.method() === 'GET') {
      return route.fulfill({ json: {
        status: 'pending', connected: true, canResolvePending: true, postUrl: null, message: 'Borrador anterior',
        cohortUrl: 'https://academy.example/edicion', inquiryUrl: 'https://academy.example/informes', academyUrl: 'https://academy.example',
      } });
    }
    if (path === endpoint && request.method() === 'POST') actions.push('unexpected-post');
    return route.fulfill({ json: [] });
  });
  await page.goto('/dashboard/cohorts');
  await page.getByRole('button', { name: 'Preparar publicaciones para Excel en vivo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publicaciones de la edición' });
  await dialog.getByLabel('ID numérico de la publicación').fill('123_456');
  await dialog.getByRole('button', { name: 'Vincular publicación' }).click();
  await expect(dialog.getByRole('link', { name: 'Ver publicación en Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/123_456');
  expect(actions).toEqual([{ outcome: 'published', postId: '123_456' }]);
});
