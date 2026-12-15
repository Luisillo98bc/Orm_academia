import { test, expect } from '@playwright/test';

test('Google ofrece reintentar tras un fallo de red y reaparece al volver al inicio de sesión', async ({ page }) => {
  let attempts = 0;
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: {} }));
  await page.route('https://accounts.google.com/gsi/client', async (route) => {
    attempts++;
    if (attempts === 1) return route.abort('failed');
    await route.fulfill({
      contentType: 'application/javascript',
      body: `window.google = { accounts: { id: {
        initialize() {},
        renderButton(parent, options) {
          const button = document.createElement('button');
          button.textContent = options.text === 'continue_with' ? 'Continuar con Google' : 'Google';
          parent.append(button);
        }
      } } };`,
    });
  });

  await page.goto('/login');
  const retry = page.getByRole('button', { name: 'Reintentar acceso con Google' });
  await expect(retry).toBeVisible({ timeout: 12_000 });
  await expect(page.getByLabel('Correo electrónico')).toBeEnabled();
  await retry.click();
  const google = page.getByRole('button', { name: 'Continuar con Google', exact: true });
  await expect(google).toBeVisible();

  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page).toHaveURL('/forgot-password');
  await page.locator('main a[href="/login"]').click();
  await expect(google).toBeVisible();
  expect(attempts).toBe(2);
});
