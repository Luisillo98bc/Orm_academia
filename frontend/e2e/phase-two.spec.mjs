import { api, test, expect } from './fixtures/session.mjs';

test.describe('Portal docente', () => {
  test.use({ role: 'teacher' });

  test('ve alertas y accion de acompanamiento', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByText('Portal docente')).toBeVisible();
    await expect(page.getByText('Estudiantes con bajo progreso')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pendientes docentes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar recordatorio' }).first()).toBeVisible();
    const attention = await page.request.get(`${api}/academic/teacher/attention`);
    expect(attention.ok()).toBeTruthy();
  });
});

test.describe('Operacion administrativa', () => {
  test.use({ role: 'admin' });

  test('consulta retencion, salud de avisos y auditoria filtrable', async ({ page }) => {
    const retention = await page.request.get(`${api}/analytics/retention?days=180`);
    const operations = await page.request.get(`${api}/analytics/operational-overview?days=30`);
    const deliveries = await page.request.get(`${api}/communication/notifications/admin/deliveries?limit=5`);
    expect(retention.ok()).toBeTruthy();
    expect(operations.ok()).toBeTruthy();
    expect(deliveries.ok()).toBeTruthy();
    await page.goto('/dashboard/reports');
    await page.getByRole('tab', { name: 'Seguimiento académico' }).click();
    await expect(page.getByText(/Reten.*riesgo.*acad/i)).toBeVisible();
    await page.getByRole('tab', { name: 'Comunicación y testimonios' }).click();
    await expect(page.getByText(/Salud de notificaciones/i)).toBeVisible();
    await page.goto('/dashboard/audit');
    await page.getByLabel(/Fecha inicial de auditor/i).fill('2020-01-01');
    await expect(page.getByText('Actividad reciente')).toBeVisible();
  });
});

test.describe('Campus del estudiante', () => {
  test.use({ role: 'student' });

  test('ve siguiente actividad, puntos y racha', async ({ page }) => {
    const engagement = await page.request.get(`${api}/academic/student/engagement`);
    expect(engagement.ok()).toBeTruthy();
    await page.goto('/dashboard');
    await expect(page.getByText('Tu campus de aprendizaje')).toBeVisible();
    await expect(page.getByText(/puntos de aprendizaje/i)).toBeVisible();
    await expect(page.getByText('Siguiente actividad')).toBeVisible();
  });
});
