import { expect, test } from '@playwright/test';

const person = { id: 'prospect-fixture', name: 'Lucía Demo', phone: '900100200', source: 'FACEBOOK', status: 'INTERESTED', notes: [], createdAt: '2026-12-14T16:00:00Z' };
const cohort = { id: 'cohort-fixture', name: 'Python Verano', course: { name: 'Python Game Lab' } };
const enrollment = { id: 'enrollment-fixture', status: 'PENDING_PAYMENT', reservationExpiresAt: '2099-12-15T20:00:00Z' };
const counts = { reservations: 1, vouchers: 1, 'expired-vouchers': 1, contacts: 1 };

test('Admisión abre la reserva y el comprobante exactos en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
    return route.fulfill({ json: [] });
  });

  await page.goto('/dashboard/admissions');
  await expect(page.getByRole('heading', { name: 'Bandeja de Admisión' })).toBeVisible();
  await expect(page.getByText(/Vence el/)).toBeVisible();
  await page.getByRole('button', { name: /Comprobantes por validar/ }).click();
  await expect(page.getByText('S/ 200.00')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revisar comprobante' })).toHaveAttribute('href', '/dashboard/payments?view=pending&search=payment-fixture');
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
  const approvalVersion = 'a'.repeat(64);
  const payment = {
    id: 'payment-fixture', status: 'PENDING', method: 'YAPE', voucherUrl: '/uploads/voucher-fixture.png',
    createdAt: expiresAt, amount: '200.00', installmentNumber: 1, totalInstallments: 1, paidInstallments: 0,
    approvalVersion, availableSeats: 2,
    enrollment: { ...enrollment, reservationExpiresAt: expiresAt, cohort, user: { firstName: 'Lucía', lastName: 'Demo', email: 'lucia@example.invalid' } },
  };
  let decision;
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/users/me') return route.fulfill({ json: { id: 'admin-fixture', roles: ['ADMIN'], email: 'admin@example.invalid', profileComplete: true } });
    if (path === '/prospects/admissions-queue') {
      const kind = url.searchParams.get('kind');
      const data = kind === 'expired-vouchers' ? [{ id: payment.id, paymentId: payment.id, name: person.name, cohort, amount: payment.amount, expiresAt }] : [];
      return route.fulfill({ json: { kind, data, counts, canReviewPayments: true, pagination: { page: 1, total: data.length, totalPages: 1 } } });
    }
    if (path === '/payments/expired-vouchers') {
      const data = decision ? [] : [payment];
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
  await page.getByRole('link', { name: 'Revisar comprobante' }).click();
  await expect(page).toHaveURL(/\/dashboard\/payments\?view=expired-vouchers&search=payment-fixture/);
  await page.getByRole('button', { name: 'Ver Comprobante' }).click();
  await expect(page.getByText('Reserva vencida · 2 cupos disponibles')).toBeVisible();
  const approve = page.getByRole('button', { name: 'Aprobar y activar' });
  await expect(approve).toBeDisabled();
  const note = 'Se verificó el abono y el cupo.';
  await page.getByLabel('Resultado de la revisión').fill(note);
  await approve.click();
  await expect(page.getByText('No hay comprobantes de reservas vencidas por resolver.')).toBeVisible();
  expect(decision).toEqual({ approvalVersion, decision: 'ACTIVATE', note });
});
