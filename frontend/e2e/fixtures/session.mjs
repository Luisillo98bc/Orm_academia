import { setTimeout } from 'node:timers/promises';
import { expect, test as base } from '@playwright/test';

export const api = process.env.PLAYWRIGHT_API_URL || 'http://localhost:3003/api/v1';

const accounts = {
  admin: 'demo100.admin001@academia.local',
  teacher: 'demo100.docente001@academia.local',
  student: 'demo100.estudiante001@academia.local',
};

export const test = base.extend({
  role: [undefined, { option: true }],
  storageState: [async ({ playwright, role }, setStorageState) => {
    if (!role) return setStorageState(undefined);

    // Each test owns its refresh token because the campus rotates it on entry.
    const context = await playwright.request.newContext();
    try {
      const credentials = { email: accounts[role], password: 'Demo@1234!' };
      let response = await context.post(`${api}/auth/login`, { data: credentials });
      for (let attempt = 0; response.status() === 429 && attempt < 2; attempt++) {
        const retryAfter = Number(response.headers()['retry-after']);
        await setTimeout((retryAfter > 0 ? retryAfter + 1 : 61) * 1000);
        response = await context.post(`${api}/auth/login`, { data: credentials });
      }
      expect(response.ok(), `${role} login: ${await response.text()}`).toBeTruthy();
      await setStorageState(await context.storageState());
    } finally {
      await context.dispose();
    }
  }, { timeout: 135_000 }],
});

export { expect };
