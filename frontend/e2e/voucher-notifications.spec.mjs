import { test, expect } from '@playwright/test';

async function fixture(page, voucherStatus = 201, installment = false, checkout = {}) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = { voucherStarted: false, release: null, read: false, errors, installments: 0, voucherAttempts: 0, studentPaymentReads: 0, lateReview: false, checkoutCalls: [] };
  let phone = checkout.phone ?? '999111222';
  const gate = new Promise(resolve => { state.release = resolve; });
  await page.addInitScript(() => {
    localStorage.setItem('academy_privacy_consent', JSON.stringify({ choice: 'necessary', version: '2026-09-05', recordedAt: new Date().toISOString() }));
  });
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    let body = [];
    if (path === '/users/me') {
      if (req.method() === 'PATCH') {
        phone = req.postDataJSON().phone;
        state.checkoutCalls.push({ phone });
      }
      body = { id: 'student-fixture', email: 'fixture@example.invalid', firstName: 'Ana', lastName: 'Prueba', roles: ['ESTUDIANTE'], phone, profileComplete: true };
    }
    if (path === '/settings/public') body = { whatsappNumber: checkout.whatsapp ?? '', academyName: 'VALECODE' };
    if (path === '/settings/payment-instructions') body = { yape: checkout.yape ?? null, plin: null };
    if (path === '/academic/public/cohorts/cohort-fixture') body = {
      id: 'cohort-fixture', courseId: 'course-fixture', name: 'Python en vivo',
      course: { id: 'course-fixture', name: 'Python', level: 'BEGINNER', durationHours: 20 },
      price: '100.00', installments: 1, discountPercentage: 0, isActive: true, teachers: [], maxStudents: 30,
      startDate: '2027-01-10T15:00:00Z', endDate: '2027-06-10T15:00:00Z',
    };
    if (path === '/payments/checkout/cohort-fixture') body = { reservation: null };
    if (path === '/payments/checkout') {
      const { method } = req.postDataJSON();
      state.checkoutCalls.push({ method });
      body = { payment: { id: 'payment-fixture', status: 'PENDING', method, amount: '100.00', totalInstallments: 1 }, enrollment: { id: 'enrollment-fixture', status: 'PENDING_PAYMENT' }, operationNumber: 'ORD-TEST' };
    }
    if (path === '/payments/payment-fixture/next-installment') {
      state.installments++;
      return route.fulfill({ status: 201, json: { id: 'payment-fixture', status: 'PENDING' } });
    }
    if (path === '/payments/payment-fixture/voucher') {
      state.voucherAttempts++;
      if (installment) {
        return state.voucherAttempts === 1
          ? route.fulfill({ status: 503, json: { message: 'No se pudo guardar el archivo.' } })
          : route.fulfill({ status: 201, json: { message: 'Comprobante guardado.' } });
      }
      expect(req.headers()['content-type']).toContain('multipart/form-data; boundary=');
      expect(req.postDataBuffer().toString()).toContain('fixture.pdf');
      state.voucherStarted = true;
      await gate;
      return route.fulfill({ status: voucherStatus, json: voucherStatus === 201 ? { id: 'payment-fixture', voucherUrl: 'storage://local/vouchers/fixture.pdf' } : { message: 'El antivirus no está disponible. Intenta nuevamente.' } });
    }
    if (path === '/payments/my-payments') {
      state.studentPaymentReads++;
      if (checkout.payments) return route.fulfill({ json: { data: checkout.payments, pagination: { total: checkout.payments.length } } });
      body = installment ? { data: [{
        id: 'payment-fixture', status: state.lateReview ? 'REJECTED' : state.installments ? 'PENDING' : 'COMPLETED',
        culqiReviewRequiredAt: state.lateReview ? '2026-12-01T01:00:00Z' : null,
        amount: '100.00', method: 'YAPE', paidInstallments: 1,
        installmentNumber: state.installments ? 2 : 1, totalInstallments: 2,
        createdAt: '2026-12-01T00:00:00Z',
        enrollment: { status: 'ACTIVE', cohort: { id: 'cohort-fixture', name: 'Edición <especial>', course: { name: 'Python' } } },
      }], pagination: { total: 1 } } : { data: [], pagination: { total: 0 } };
    }
    if (path === '/communication/notifications') body = [{ id: 'notice-fixture', title: 'Comprobante recibido', message: 'Tu pago está pendiente de revisión', isRead: state.read, type: 'payment', createdAt: new Date().toISOString(), actionUrl: '/dashboard/my-payments' }];
    if (path.includes('/communication/notifications/') && req.method() === 'PATCH') { state.read = true; body = { ok: true }; }
    return route.fulfill({ json: body });
  });
  return state;
}

test('Mis Pagos aclara qué puede hacer el alumno en cada estado', async ({ page }) => {
  const base = { status: 'PENDING', method: 'YAPE', amount: '200.00', totalInstallments: 1, paidInstallments: 0, createdAt: '2026-12-14T00:00:00Z' };
  const edition = { id: 'cohort-fixture', name: 'Edición de verano', course: { name: 'Python' } };
  const pending = { status: 'PENDING_PAYMENT', cohort: edition, reservationExpiresAt: '2099-12-15T20:00:00Z' };
  const expired = { ...pending, reservationExpiresAt: '2020-01-01T00:00:00Z' };
  const state = await fixture(page, 201, false, { whatsapp: '51900110022', payments: [
    { ...base, id: 'expired-voucher', voucherUrl: 'storage://local/vouchers/fixture.pdf', enrollment: expired },
    { ...base, id: 'expired-unpaid', enrollment: expired },
    { ...base, id: 'pending-transfer', enrollment: pending },
    { ...base, id: 'pending-cash', method: 'EFECTIVO', enrollment: pending },
    { ...base, id: 'approved', status: 'COMPLETED', paidInstallments: 1, enrollment: { status: 'ACTIVE', cohort: edition } },
  ] });

  await page.goto('/dashboard/my-payments');
  const review = page.locator('#payment-expired-voucher');
  await expect(review.getByText('Comprobante en revisión', { exact: true })).toBeVisible();
  await expect(review.getByText(/revisará tu comprobante aunque la reserva haya vencido/)).toBeVisible();
  await expect(review.getByRole('button', { name: 'Ver comprobante' })).toBeVisible();
  await expect(review.getByRole('link', { name: 'Consultar disponibilidad' })).toHaveCount(0);
  await expect(review.getByLabel('Cambiar comprobante')).toHaveCount(0);

  const unpaid = page.locator('#payment-expired-unpaid');
  await expect(unpaid.getByText('Reserva vencida', { exact: true })).toBeVisible();
  await expect(unpaid.getByRole('link', { name: 'Consultar disponibilidad' })).toHaveAttribute('href', '/dashboard/checkout?cohortId=cohort-fixture');

  const transfer = page.locator('#payment-pending-transfer');
  await expect(transfer.getByText('Pendiente de pago', { exact: true })).toBeVisible();
  await expect(transfer.getByRole('link', { name: 'Ver datos de pago' })).toBeVisible();

  const cash = page.locator('#payment-pending-cash');
  await expect(cash.getByText('Pago por coordinar', { exact: true })).toBeVisible();
  await expect(cash.getByRole('link', { name: 'Coordinar por WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/51900110022\?/);
  await expect(cash.getByLabel('Subir comprobante')).toBeEnabled();

  const approved = page.locator('#payment-approved');
  await expect(approved.getByText('Pago aprobado', { exact: true })).toBeVisible();
  await expect(approved.getByRole('link', { name: 'Entrar al aula' })).toBeVisible();
  expect(state.checkoutCalls).toEqual([]);
});

test('pago único móvil muestra el importe de hoy y los datos de Yape separados de Admisión', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await fixture(page, 201, false, { yape: { number: '900110011', holder: 'VALECODE Pruebas' }, whatsapp: '51900110022' });
  await page.goto('/dashboard/checkout?cohortId=cohort-fixture');
  await expect(page.getByText('Pagas hoy S/ 100.00')).toBeInViewport();
  await expect(page.getByText('Pago único', { exact: true })).toBeInViewport();
  const submit = page.getByRole('button', { name: 'Reservar y ver datos de pago' });
  await expect(submit).toBeInViewport();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Subir comprobante de pago' })).toBeInViewport();
  await expect(page.getByText('900110011', { exact: true })).toBeVisible();
  await expect(page.getByText('VALECODE Pruebas', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar número' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'WhatsApp de Admisión' })).toHaveAttribute('href', /^https:\/\/wa\.me\/51900110022\?/);
});

test('la reserva en efectivo exige y guarda el celular antes de registrarse', async ({ page }) => {
  const state = await fixture(page, 201, false, { phone: '', whatsapp: '51900110022' });
  await page.goto('/dashboard/checkout?cohortId=cohort-fixture');
  await page.getByRole('radio', { name: /^Efectivo/ }).check();
  const action = page.getByRole('button', { name: 'Reservar y coordinar por WhatsApp' });
  await action.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Ingresa un número de celular válido' })).toBeVisible();
  expect(state.checkoutCalls).toEqual([]);
  await page.getByLabel('Celular para coordinar el pago').fill('987 654 321');
  await action.click();
  await expect(page.getByRole('heading', { name: '¡Reserva de matrícula registrada!' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Coordinar por WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/51900110022\?/);
  expect(state.checkoutCalls).toEqual([{ phone: '987654321' }, { method: 'EFECTIVO' }]);
});

test('notificaciones se cierran fuera, con Escape, con X y al salir con teclado', async ({ page }, testInfo) => {
  const state = await fixture(page);
  await page.goto('/dashboard/my-payments');
  const bell = page.getByRole('button', { name: 'Notificaciones', exact: true });
  const panel = page.getByRole('region', { name: 'Notificaciones recientes' });
  await bell.click();
  await expect(panel).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.screenshot({ path: testInfo.outputPath('notifications-open.png') });
  await panel.getByText('Comprobante recibido', { exact: true }).click();
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Marcar leídas', exact: true }).click();
  await expect(panel).toBeVisible();
  await page.mouse.click(8, page.viewportSize().height - 100);
  await expect(panel).toHaveCount(0);
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
  await bell.click();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await bell.click();
  await panel.getByRole('button', { name: 'Cerrar notificaciones' }).click();
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await bell.click();
  await panel.getByRole('link', { name: 'Ver todas las notificaciones' }).focus();
  await page.keyboard.press('Tab');
  await expect(panel).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

for (const status of [201, 503]) {
  test(`comprobante ${status}: termina la carga y muestra el resultado`, async ({ page }) => {
    const state = await fixture(page, status);
    try {
      await page.goto('/dashboard/checkout?cohortId=cohort-fixture');
      await page.getByRole('button', { name: 'Reservar y ver datos de pago' }).click();
      await expect(page.getByRole('heading', { name: 'Subir comprobante de pago' })).toBeVisible();
      await page.locator('#voucher-upload').setInputFiles({ name: 'fixture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nfixture\n%%EOF') });
      const send = page.getByRole('button', { name: 'Enviar comprobante', exact: true });
      await send.click();
      await expect.poll(() => state.voucherStarted).toBe(true);
      await expect(page.getByRole('button', { name: 'Enviando…', exact: true })).toBeDisabled();
      state.release();
      if (status === 201) await expect(page.getByRole('heading', { name: '¡Comprobante enviado a Admisión!' })).toBeVisible();
      else await expect(page.getByText('El antivirus no está disponible. Intenta nuevamente.', { exact: true })).toBeVisible();
      expect(state.errors).toEqual([]);
    } finally { state.release(); }
  });
}

test('si falla el comprobante de una cuota, reintenta solamente la carga', async ({ page }) => {
  const state = await fixture(page, 201, true);
  await page.goto('/dashboard/my-payments');
  await page.getByRole('button', { name: /Pagar Mensualidad 2/i }).first().click();
  const modal = page.getByRole('dialog');
  await modal.locator('input[type=file]').setInputFiles({ name: 'fixture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await modal.getByRole('button', { name: /Registrar y enviar voucher/i }).click();
  await expect(modal.getByRole('heading', { name: 'Mensualidad habilitada, comprobante pendiente' })).toBeVisible();
  await expect(modal.getByRole('alert')).toHaveText('No se pudo guardar el archivo.');
  await expect.poll(() => state.studentPaymentReads).toBeGreaterThan(1);
  await modal.getByRole('button', { name: 'Reintentar carga' }).click();
  await expect(modal).toHaveCount(0);
  expect(state.installments).toBe(1);
  expect(state.voucherAttempts).toBe(2);
});

test('la constancia imprime los datos como texto', async ({ page }) => {
  await fixture(page, 201, true);
  await page.goto('/dashboard/my-payments');
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Constancia PDF' }).first().click();
  const popup = await popupPromise;
  await expect(popup.getByText('Edición: Edición <especial>')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Imprimir / Guardar PDF' })).toBeVisible();
  await popup.close();
});

test('el estudiante ve el cobro en revisión y puede contactar a soporte', async ({ page }) => {
  const state = await fixture(page, 201, true);
  state.lateReview = true;
  await page.goto('/dashboard/my-payments');
  await expect(page.getByText('Cobro en revisión', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Soporte', exact: true }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: /Reintentar Mensualidad/ })).toHaveCount(0);
});
