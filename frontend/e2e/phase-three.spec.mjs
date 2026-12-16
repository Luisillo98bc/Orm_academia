import { api, test, expect } from './fixtures/session.mjs';

test.describe('Operacion y soporte del campus', () => {
  test.describe('estudiante', () => {
    test.use({ role: 'student' });

    test('PWA, soporte y paginas operativas estan disponibles', async ({ page }) => {
      const manifest = await page.request.get('/manifest.webmanifest');
      expect(manifest.ok()).toBeTruthy();
      const settings = await page.request.get(`${api}/settings/public`);
      expect(settings.ok()).toBeTruthy();
      expect(await manifest.json()).toMatchObject({
        name: (await settings.json()).academyName,
        start_url: '/dashboard',
        display: 'standalone',
      });
      await page.goto('/dashboard/support');
      await expect(page.getByRole('heading', { name: /Soporte y seguimiento/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Enviar solicitud/i })).toBeVisible();
      const suffix = Date.now();
      const created = await page.request.post(`${api}/support/tickets`, { data: { subject: `Prueba de soporte ${suffix}`, description: 'Validacion automatizada del flujo de atencion.' } });
      expect(created.ok(), await created.text()).toBeTruthy();
      const ticket = await created.json();
      const message = await page.request.post(`${api}/support/tickets/${ticket.id}/messages`, { data: { body: 'Respuesta de validacion automatizada.' } });
      expect(message.ok(), await message.text()).toBeTruthy();
    });
  });

  test.describe('administrador', () => {
    test.use({ role: 'admin' });

    test('consulta monitoreo, busqueda, finanzas y automatizaciones', async ({ page }) => {
      for (const endpoint of ['/health/details', '/health/metrics', '/automation/status', '/reports/financial-profitability', '/reports/operating-costs', '/academic/data-quality', '/communication/notifications/admin/deliveries', '/search?q=demo', '/support/tickets']) {
        const response = await page.request.get(`${api}${endpoint}`);
        expect(response.ok(), `${endpoint}: ${await response.text()}`).toBeTruthy();
      }
      const retry = await page.request.post(`${api}/communication/notifications/admin/deliveries/retry?limit=5`);
      expect(retry.ok(), await retry.text()).toBeTruthy();
      await page.goto('/dashboard/system');
      await expect(page.getByRole('heading', { name: /Estado del sistema/i })).toBeVisible();
      await page.getByText('Ver diagnóstico técnico e integraciones', { exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Rendimiento HTTP reciente' })).toBeVisible();
      await page.goto('/dashboard/reports');
      await expect(page.getByRole('heading', { name: /Reportes y estad/i })).toBeVisible();
    });
  });
});
