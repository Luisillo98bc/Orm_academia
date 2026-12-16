import path from 'node:path';
import { test, expect } from '@playwright/test';

test.describe('Experiencia offline y operación comercial', () => {
  test.describe('recuperación de red', () => {
    test.use({ serviceWorkers: 'allow' });

    test('muestra el fallback del service worker y reintenta la ruta al reconectar', async ({ page, context }) => {
      await page.goto('/offline');
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        }
      });
      await context.setOffline(true);
      await page.goto('/privacy');
      await expect(page.getByRole('heading', { name: 'No hay conexión disponible' })).toBeVisible();
      await context.setOffline(false);
      await page.getByRole('link', { name: 'Reintentar' }).click();
      await expect(page.getByRole('heading', { name: 'Política de privacidad' })).toBeVisible();
    });
  });

  test.describe('administrador', () => {
    test.use({ storageState: path.resolve('.auth', 'admin.json') });

    test('muestra el embudo visual del CRM', async ({ page }) => {
      await page.goto('/dashboard/prospects');
      const funnel = page.getByRole('region', { name: 'Prospectos por etapa' });
      await expect(funnel).toBeVisible();
      const stage = funnel.getByRole('button', { name: /nuevo/i });
      await stage.click();
      await expect(stage).toHaveAttribute('aria-pressed', 'true');
    });
  });
});
