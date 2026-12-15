import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('academy_privacy_consent', JSON.stringify({
      choice: 'necessary',
      version: '2026-09-05',
      recordedAt: new Date().toISOString(),
    }));
  });
});

test('el menú y los filtros del catálogo se cierran al tocar fuera', async ({ page }) => {
  await page.goto('/');
  const menuButton = page.getByRole('button', { name: 'Menú principal' });
  const menu = page.locator('#mobile-navigation');
  await menuButton.tap();
  await expect(menu).toBeVisible();
  await menu.getByText('Apariencia', { exact: true }).tap();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  const bounds = await menu.boundingBox();
  await page.touchscreen.tap(8, bounds.y + bounds.height + 16);
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toHaveCount(0);

  await page.goto('/cursos');
  const filtersButton = page.getByRole('button', { name: /^Filtros/ });
  const level = page.getByRole('combobox', { name: 'Filtrar por nivel' });
  await filtersButton.tap();
  await level.selectOption('BEGINNER');
  await expect(filtersButton).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('heading', { level: 1 }).tap();
  await expect(level).toBeHidden();
  await filtersButton.tap();
  await expect(level).toHaveValue('BEGINNER');
});

test('los paneles móviles del campus se cierran al tocar fuera', async ({ page }) => {
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/auth/session') return route.fulfill({ json: { authenticated: true } });
    if (path === '/users/me') return route.fulfill({ json: {
      id: 'admin-fixture', email: 'admin@example.invalid', firstName: 'Admin', roles: ['ADMIN'], profileComplete: true,
    } });
    if (path.startsWith('/payments/')) return route.fulfill({ json: { data: [], pagination: { total: 0, totalPages: 1 } } });
    return route.fulfill({ json: [] });
  });
  await page.goto('/dashboard/payments');

  const notifications = page.getByRole('region', { name: 'Notificaciones recientes' });
  await page.getByRole('button', { name: 'Notificaciones', exact: true }).tap();
  await expect(notifications).toBeVisible();
  await page.touchscreen.tap(8, 650);
  await expect(notifications).toHaveCount(0);

  const drawer = page.getByRole('dialog', { name: 'Navegación del campus' });
  await page.getByRole('button', { name: 'Abrir menú', exact: true }).tap();
  await expect(drawer).toBeVisible();
  await page.touchscreen.tap(370, 350);
  await expect(drawer).toHaveCount(0);

  const search = page.getByRole('dialog', { name: 'Buscar en el campus' });
  await page.getByRole('button', { name: 'Buscar en el campus', exact: true }).tap();
  await expect(search).toBeVisible();
  await search.getByRole('textbox').tap();
  await expect(search).toBeVisible();
  await page.touchscreen.tap(8, 80);
  await expect(search).toHaveCount(0);

  const filters = page.getByRole('button', { name: /^Filtros/ });
  const method = page.getByRole('combobox', { name: 'Método de pago' });
  await filters.tap();
  await method.selectOption('PLIN');
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('heading', { name: 'Control de pagos' }).tap();
  await expect(method).toHaveCount(0);
  await filters.tap();
  await expect(method).toHaveValue('PLIN');
});
