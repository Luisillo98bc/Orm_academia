import { test, expect } from '@playwright/test';

test('VALTEKIA ACADEMY usa sus logos por tema y el símbolo de la app instalada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await page.addInitScript(() => localStorage.setItem('theme', 'system'));
  await page.route('**/api/v1/**', route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith('/settings/public') ? { academyName: 'VALTEKIA ACADEMY' } : [] }));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const logo = page.locator('.public-navbar').getByRole('link', { name: 'VALTEKIA ACADEMY', exact: true }).locator('img:visible');
  await expect(page).toHaveTitle(/VALTEKIA ACADEMY/);
  await expect(logo).toHaveAttribute('src', '/branding/valtekia-light.webp');
  await expect.poll(() => logo.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(logo).toHaveAttribute('src', '/branding/valtekia-dark.webp');
  await expect.poll(() => logo.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('footer img[src="/branding/valtekia-icon-192.png"]')).toHaveCount(1);

  const result = await page.request.get('/manifest.webmanifest');
  expect(result.ok()).toBeTruthy();
  const manifest = await result.json();
  expect(manifest.name).toBe('VALTEKIA ACADEMY');
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ src: '/branding/valtekia-icon-512.png', purpose: 'any' }),
    expect.objectContaining({ src: '/branding/valtekia-maskable.png', purpose: 'maskable' }),
  ]));
});

test('landing aligns its sections and animates real totals accessibly', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    let body = [];
    if (path.endsWith('/settings/public')) body = { academyName: 'Academia' };
    if (path.endsWith('/stats')) body = { students: 1240, courses: 24, cohorts: 12, certificates: 860 };
    if (path.endsWith('/cohorts')) body = [{ id: 'preview', name: 'Excel en vivo', isActive: true,
      startDate: '2099-01-10', endDate: '2099-06-10', price: '150', teachers: [], course: { id: 'excel', name: 'Excel', level: 'BEGINNER', description: 'Aprende desde cero.' } }];
    if (path.endsWith('/announcements/public')) body = [{ id: 'offer', title: 'Impulsa tu aprendizaje', content: 'Promociones para nuevos estudiantes.', ctaText: 'Ver programas', ctaUrl: '/programs' }];
    return route.fulfill({ json: body });
  });
  await page.goto('/');
  const stats = page.locator('.landing-stats');
  await expect(stats).toBeVisible();
  await expect(page.locator('#cohortes')).toBeVisible();
  expect(await page.locator('#cohortes').evaluate((programs) =>
    Boolean(programs.compareDocumentPosition(document.querySelector('.landing-proof-strip')) & Node.DOCUMENT_POSITION_FOLLOWING),
  )).toBe(true);
  await expect(page.locator('.landing-advisor')).toBeVisible();
  await expect(page.locator('.landing-announcements-section h3')).toHaveText('Impulsa tu aprendizaje');
  // Scroll without smooth behavior to observe the counter's intermediate value.
  await stats.evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
  const total = stats.locator('span[aria-hidden="true"]').filter({ hasText: /^\+/ }).first();
  await expect.poll(() => total.textContent()).not.toBe('+1,240');
  await expect(total).toHaveText('+1,240');
  await expect(stats.locator('.sr-only').filter({ hasText: '+1,240' })).toHaveCount(1);
  await expect(stats.locator('[data-landing-revealed="true"]')).toHaveCount(1);
  const advanced = page.locator('.landing-advisor button').filter({ hasText: 'Avanzado' });
  await advanced.click();
  await expect(advanced).toHaveAttribute('aria-pressed', 'true');
  for (const width of [390, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await page.evaluate(() => {
      const hero = document.querySelector('.landing-hero-shell');
      const rect = hero.getBoundingClientRect();
      const style = getComputedStyle(hero);
      const left = rect.left + parseFloat(style.paddingLeft);
      const right = rect.right - parseFloat(style.paddingRight);
      return { overflow: document.documentElement.scrollWidth > innerWidth,
        aligned: [...document.querySelectorAll('.landing-section > .max-w-7xl, .landing-stats > .max-w-7xl')]
          .every(el => Math.abs(el.getBoundingClientRect().left - left) < 2 && Math.abs(el.getBoundingClientRect().right - right) < 2) };
    });
    expect(bounds).toEqual({ overflow: false, aligned: true });
    await page.locator('.landing-advisor').screenshot({ path: test.info().outputPath(`advisor-${width}.png`) });
    if (width === 1440) await page.locator('.landing-announcements-section').screenshot({ path: test.info().outputPath('offers.png') });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.landing-stats span[aria-hidden="true"]').filter({ hasText: '+1,240' })).toHaveCount(1);
  await page.locator('.landing-advisor').scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('.landing-page').evaluate(el => el.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)).toBe(0);
  expect(errors).toEqual([]);
});

test('la matrícula y las opciones de privacidad se pueden pulsar en la primera visita móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const consent = page.getByRole('dialog', { name: 'Tu privacidad importa' });
  await expect(consent.getByRole('button', { name: 'Solo necesarias' })).toBeVisible();
  const enroll = page.getByRole('link', { name: /^Ver cursos (disponibles|de verano)$/ }).first();
  await expect.poll(() => enroll.evaluate(link => {
    const rect = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBeTruthy();

  const hero = page.locator('.landing-hero');
  const bottomOffset = () => hero.evaluate(el => Math.abs(el.getBoundingClientRect().bottom - innerHeight));
  await expect.poll(bottomOffset).toBeLessThan(2);
  await consent.getByRole('button', { name: 'Solo necesarias' }).click();
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(bottomOffset).toBeLessThan(2);
  }
});

test('WhatsApp queda integrado al catálogo móvil y vuelve a flotar en escritorio', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ json: pathname.endsWith('/settings/public') ? { whatsappNumber: '51914067799' } : [] });
  });
  await page.goto('/cursos');
  const contact = page.getByRole('link', { name: 'Contactar por WhatsApp con un asesor' });
  for (const width of [320, 390, 767]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(contact).toBeVisible();
    await expect(contact).toHaveText('Asesoría');
    await expect(page.getByTestId('hero-whatsapp-floating')).toBeHidden();
    expect((await contact.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await expect(contact).toHaveAttribute('href', /^https:\/\/wa\.me\//);
  await contact.focus();
  await expect(contact).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(contact.locator('span')).toHaveText('Hablar con asesor');
  await expect(contact.locator('span')).toBeVisible();
});
