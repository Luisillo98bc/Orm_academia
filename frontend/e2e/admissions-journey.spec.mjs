import { expect, test } from '@playwright/test';

const person = { id: 'prospect-fixture', name: 'Lucía Demo', phone: '900100200', source: 'FACEBOOK', status: 'INTERESTED', notes: [], createdAt: '2026-12-14T16:00:00Z' };
const cohort = { id: 'cohort-fixture', name: 'Python Verano', course: { name: 'Python Game Lab' } };
const enrollment = { id: 'enrollment-fixture', status: 'PENDING_PAYMENT', reservationExpiresAt: '2099-12-15T20:00:00Z' };
const counts = { reservations: 1, vouchers: 1, 'expired-vouchers': 1, contacts: 1 };
const approvalVersion = 'a'.repeat(64);
const payment = {
  id: 'payment-fixture', status: 'PENDING', method: 'YAPE', voucherUrl: '/uploads/voucher-fixture.pdf',
  createdAt: person.createdAt, amount: '200.00', installmentNumber: 1, totalInstallments: 1, paidInstallments: 0,
  approvalVersion, enrollment: { ...enrollment, cohort, user: { firstName: 'Lucía', lastName: 'Demo', email: 'lucia@example.invalid' } },
};

test('Admisión abre la reserva y el comprobante exactos en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let voucherLookup;
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    const linked = { ...person, cohort, enrollment };
    if (path === '/users/me') return route.fulfill({ json: { id: 'admin-fixture', roles: ['ADMIN'], email: 'admin@example.invalid', profileComplete: true } });
    if (path === '/prospects/admissions-queue') {
      const kind = url.searchParams.get('kind');
      const task = { id: 'task-fixture', name: person.name, cohort, prospectId: person.id };
      const data = kind === 'vouchers' ? [{ ...task, paymentId: 'payment-fixture', amount: '200.00' }]
        : [{ ...task, expiresAt: enrollment.reservationExpiresAt }];
      return route.fulfill({ json: { kind, data, counts, canReviewPayments: true, pagination: { page: 1, total: 1, totalPages: 1 } } });
    }
    if (path === '/prospects') return route.fulfill({ json: { data: [linked], pagination: { total: 1 } } });
    if (path === '/prospects/stats') return route.fulfill({ json: { byStatus: {}, overdue: 0 } });
    if (path === '/prospects/prospect-fixture') return route.fulfill({ json: {
      ...linked,
      enrollment: { ...enrollment, payment: { id: 'payment-fixture', status: 'PENDING', hasVoucher: true, amount: '200.00', installmentNumber: 1, totalInstallments: 1 } },
    } });
    if (path === '/payments/pending') {
      voucherLookup = url.searchParams.get('search');
      return route.fulfill({ json: { data: [payment] } });
    }
    if (path === '/storage/download') return route.fulfill({
      contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF',
      headers: { 'Content-Disposition': 'attachment; filename="comprobante.pdf"', 'X-Frame-Options': 'DENY' },
    });
    return route.fulfill({ json: [] });
  });

  const response = await page.goto('/dashboard/admissions');
  expect(response.headers()['content-security-policy']).toMatch(/frame-src [^;]*\bblob:/);
  await expect(page.getByRole('heading', { name: 'Bandeja de Admisión' })).toBeVisible();
  await expect(page.getByText(/Vence el/)).toBeVisible();
  await page.getByRole('button', { name: /Comprobantes por validar/ }).click();
  await expect(page.getByText('S/ 200.00')).toBeVisible();
  const review = page.getByRole('button', { name: 'Revisar comprobante' });
  await review.click();
  const voucher = page.getByRole('dialog', { name: 'Revisión del comprobante de pago' });
  await expect(voucher.getByText(/Lucía Demo/)).toBeVisible();
  await expect(voucher.getByTitle('Comprobante PDF')).toHaveAttribute('src', /^blob:/);
  expect(voucherLookup).toBe(payment.id);
  await expect(voucher.getByRole('button', { name: 'Aprobar y validar pago' })).toBeEnabled();
  await expect(page).toHaveURL(/\/dashboard\/admissions$/);
  await page.keyboard.press('Escape');
  await expect(voucher).toHaveCount(0);
  await expect(review).toBeFocused();
  await page.getByRole('link', { name: 'Ver seguimiento' }).click();
  await expect(page).toHaveURL(/\/dashboard\/prospects\?prospect=prospect-fixture/);
  const journey = page.getByRole('region', { name: 'Seguimiento de matrícula' });
  await expect(journey).toContainText('Comprobante por validar');
  await expect(journey).toContainText('Pago único');
  await expect(journey).toContainText('Pendiente de activación');
  await expect(journey.getByRole('link', { name: 'Revisar comprobante' })).toHaveAttribute('href', '/dashboard/payments?search=payment-fixture&view=pending');
});

test('Admisión resuelve el comprobante de una reserva vencida en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const expiresAt = '2020-01-01T20:00:00Z';
  const expiredPayment = {
    ...payment, availableSeats: 2,
    enrollment: { ...payment.enrollment, reservationExpiresAt: expiresAt },
  };
  let decision;
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/users/me') return route.fulfill({ json: { id: 'admin-fixture', roles: ['ADMIN'], email: 'admin@example.invalid', profileComplete: true } });
    if (path === '/prospects/admissions-queue') {
      const kind = url.searchParams.get('kind');
      const data = kind === 'expired-vouchers' && !decision ? [{ id: payment.id, paymentId: payment.id, name: person.name, cohort, amount: payment.amount, expiresAt }] : [];
      return route.fulfill({ json: { kind, data, counts: { ...counts, 'expired-vouchers': decision ? 0 : 1 }, canReviewPayments: true, pagination: { page: 1, total: data.length, totalPages: 1 } } });
    }
    if (path === '/payments/expired-vouchers') {
      const data = decision ? [] : [expiredPayment];
      return route.fulfill({ json: { data, pagination: { total: data.length } } });
    }
    if (path === '/payments/payment-fixture/expired-voucher' && route.request().method() === 'PATCH') {
      decision = route.request().postDataJSON();
      return route.fulfill({ json: { status: 'APPROVED' } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto('/dashboard/admissions');
  await page.getByRole('button', { name: /Pagos por resolver/ }).click();
  await expect(page.getByText(/Reserva vencida el/)).toBeVisible();
  await page.getByRole('button', { name: 'Revisar comprobante' }).click();
  await expect(page).toHaveURL(/\/dashboard\/admissions$/);
  await expect(page.getByText('Reserva vencida · 2 cupos disponibles')).toBeVisible();
  const approve = page.getByRole('button', { name: 'Aprobar y activar' });
  await expect(approve).toBeDisabled();
  const note = 'Se verificó el abono y el cupo.';
  await page.getByLabel('Resultado de la revisión').fill(note);
  await approve.click();
  await expect(page.getByRole('button', { name: /Pagos por resolver/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Pagos por resolver' })).toContainText('Esta lista está al día.');
  expect(decision).toEqual({ approvalVersion, decision: 'ACTIVATE', note });
});

test('un aviso abre el comprobante exacto y muestra el resultado después de resolverlo', async ({ page }) => {
  const paymentId = 'ae96f458-e440-46d1-8073-aa49c6bcd7d9';
  const actionUrl = `/dashboard/admissions?voucher=${paymentId}&installment=1`;
  const expiresAt = '2020-01-01T20:00:00Z';
  let signedIn = true;
  let approved = false;
  let reads = 0;
  let decisions = 0;
  let outcomeReads = 0;
  const notification = () => ({
    id: 'notice-fixture', type: 'admissions_enrollment', title: 'Comprobante de pago recibido',
    isRead: reads > 0, message: 'Revisa el comprobante.', actionUrl, createdAt: expiresAt,
    voucherOutcome: approved ? 'APPROVED' : 'PENDING',
  });

  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: signedIn } });
    if (path === '/users/me' && signedIn) return route.fulfill({ json: { id: 'admin-fixture', roles: ['ADMIN'], profileComplete: true } });
    if (path === '/communication/notifications') return route.fulfill({ json: [notification()] });
    if (path === '/communication/notifications/page') return route.fulfill({ json: { data: [notification()], total: 1, unread: reads ? 0 : 1 } });
    if (path === '/communication/notifications/notice-fixture/read') {
      reads++;
      return route.fulfill({ json: {} });
    }
    if (path === '/prospects/admissions-queue') return route.fulfill({ json: { kind: 'reservations', data: [], counts, canReviewPayments: true, pagination: { page: 1, total: 0, totalPages: 1 } } });
    if (path === `/payments/${paymentId}/voucher-review`) {
      outcomeReads++;
      expect(url.searchParams.get('installment')).toBe('1');
      return route.fulfill({ json: { outcome: approved ? 'APPROVED' : 'PENDING', expiredReview: !approved, payment: {
        ...payment, id: paymentId, status: approved ? 'COMPLETED' : 'PENDING', availableSeats: 1,
        enrollment: { ...payment.enrollment, reservationExpiresAt: expiresAt },
      } } });
    }
    if (path === `/payments/${paymentId}/expired-voucher` && req.method() === 'PATCH') {
      decisions++;
      approved = true;
      expect(req.postDataJSON()).toEqual({ decision: 'ACTIVATE', approvalVersion, note: 'Abono confirmado.' });
      return route.fulfill({ json: { status: 'COMPLETED' } });
    }
    if (path === '/storage/download') return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
    return route.fulfill({ json: [] });
  });

  await page.goto('/dashboard/notifications');
  const history = page.getByRole('region', { name: 'Historial' });
  await expect(history.getByText('Pendiente de revisión')).toBeVisible();
  await history.getByRole('link', { name: 'Revisar comprobante' }).click();
  const voucher = page.getByRole('dialog', { name: 'Revisión del comprobante de pago' });
  await expect(voucher.getByText(/Lucía Demo/)).toBeVisible();
  await expect(voucher.getByText(/Reserva vencida/)).toBeVisible();
  await voucher.getByLabel('Resultado de la revisión').fill('Abono confirmado.');
  await voucher.getByRole('button', { name: 'Aprobar y activar' }).click();
  await expect(voucher.getByText('Pago aprobado · Cuota 1')).toBeVisible();
  await expect(voucher.getByRole('button', { name: 'Aprobar y activar' })).toHaveCount(0);
  expect(decisions).toBe(1);
  expect(outcomeReads).toBe(2);

  await page.goto('/dashboard/notifications');
  await expect(history.getByRole('link', { name: 'Ver resultado' })).toHaveAttribute('href', actionUrl);
  await page.getByRole('button', { name: 'Notificaciones', exact: true }).click();
  const recent = page.getByRole('region', { name: 'Notificaciones recientes' });
  await expect(recent.getByText('Pago aprobado', { exact: true })).toBeVisible();
  await expect(recent.getByRole('link', { name: 'Ver resultado' })).toHaveAttribute('href', actionUrl);

  signedIn = false;
  await page.goto(actionUrl);
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(actionUrl);
  signedIn = true;
  await page.reload();
  await expect(voucher.getByText('Pago aprobado · Cuota 1')).toBeVisible();
  expect(decisions).toBe(1);
});
