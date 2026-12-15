import {
  ValidationPipe,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaClient, type PlatformSettings } from '@prisma/client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { AuditService } from '../src/modules/audit/audit.service';
import { JwtAuthGuard } from '../src/modules/auth/infrastructure/guards/jwt-auth.guard';
import { SettingsService } from '../src/modules/settings/application/settings.service';
import { SettingsController } from '../src/modules/settings/presentation/settings.controller';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';
import { StorageController } from '../src/shared/infrastructure/storage/storage.controller';
import { StorageService } from '../src/shared/infrastructure/storage/storage.service';

describe('Institutional logo uploads', () => {
  const db = new PrismaClient();
  const testDirectoryPrefix = join(resolve(tmpdir()), 'academia-logos-');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8x8AAAAASUVORK5CYII=',
    'base64',
  );
  let app: INestApplication;
  let storageRoot: string;
  let previous: PlatformSettings | null;
  let settingsId: string | undefined;

  beforeAll(async () => {
    previous = await db.platformSettings.findUnique({
      where: { isCurrent: true },
    });
    storageRoot = mkdtempSync(testDirectoryPrefix);
    const module = await Test.createTestingModule({
      controllers: [SettingsController, StorageController],
      providers: [
        SettingsService,
        StorageService,
        { provide: AuditService, useValue: { log: jest.fn() } },
        { provide: PrismaService, useValue: db },
        {
          provide: ConfigService,
          useValue: new ConfigService({
            STORAGE_PROVIDER: 'local',
            PRIVATE_STORAGE_DIR: storageRoot,
          }),
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest<{
            headers: Record<string, string>;
            user?: { id: string; roles: string[] };
          }>();
          const role = req.headers['x-fixture-role'];
          if (!role) return false;
          req.user = { id: 'fixture-user', roles: [role] };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (previous) {
      await db.platformSettings.update({
        where: { id: previous.id },
        data: { logoUrl: previous.logoUrl, darkLogoUrl: previous.darkLogoUrl },
      });
    } else if (settingsId) {
      await db.platformSettings.delete({ where: { id: settingsId } });
    }
    await db.$disconnect();
    if (storageRoot?.startsWith(testDirectoryPrefix))
      rmSync(storageRoot, { recursive: true, force: true });
  });

  it('persists two independent logos, serves public image bytes, and keeps accepting URLs', async () => {
    const client = request(
      app.getHttpServer() as Parameters<typeof request>[0],
    );
    await client
      .patch('/settings/with-logos')
      .set('x-fixture-role', 'ESTUDIANTE')
      .field('settings', '{}')
      .attach('logoUrl', png, 'claro.png')
      .expect(403);

    const saved = await client
      .patch('/settings/with-logos')
      .set('x-fixture-role', 'ADMIN')
      .field('settings', JSON.stringify({ academyName: '   ' }))
      .attach('logoUrl', png, {
        filename: 'claro.png',
        contentType: 'image/png',
      })
      .attach('darkLogoUrl', png, {
        filename: 'oscuro.png',
        contentType: 'image/png',
      })
      .expect(200);
    const { id, logoUrl, darkLogoUrl } = saved.body as {
      id: string;
      logoUrl: string;
      darkLogoUrl: string;
    };
    settingsId = id;
    const originalName = previous?.academyName ?? 'Academia Virtual';
    expect(saved.body).toMatchObject({ academyName: originalName });
    expect(logoUrl).toMatch(/^storage:\/\/local\/courses\//);
    expect(darkLogoUrl).not.toBe(logoUrl);
    const logo = await client
      .get('/storage/public')
      .query({ ref: darkLogoUrl })
      .expect('Content-Type', /image\/png/)
      .expect(200);
    expect(logo.body).toEqual(png);

    await client
      .patch('/settings/with-logos')
      .set('x-fixture-role', 'ADMIN')
      .field('settings', '{}')
      .attach('darkLogoUrl', Buffer.from('not an image'), {
        filename: 'invalid.png',
        contentType: 'image/png',
      })
      .expect(400);
    await client
      .get('/settings/public')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ logoUrl, darkLogoUrl });
      });

    const externalUrl = 'https://example.test/logo.svg';
    await client
      .patch('/settings')
      .set('x-fixture-role', 'ADMIN')
      .send({ academyName: null, darkLogoUrl: externalUrl })
      .expect(200);
    await client
      .get('/settings/public')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          academyName: originalName,
          logoUrl,
          darkLogoUrl: externalUrl,
        });
      });
  });

  it('initializes one current settings row across simultaneous public requests and persists both edits', async () => {
    const existing = await db.platformSettings.findUnique({
      where: { isCurrent: true },
    });
    if (existing) {
      await db.platformSettings.update({
        where: { id: existing.id },
        data: { isCurrent: null },
      });
    }
    const client = request(
      app.getHttpServer() as Parameters<typeof request>[0],
    );
    try {
      await Promise.all(
        Array.from({ length: 8 }, () =>
          client.get('/settings/public').expect(200),
        ),
      );
      expect(
        await db.platformSettings.count({ where: { isCurrent: true } }),
      ).toBe(1);
      for (const academyName of [
        'Academia de prueba uno',
        'Academia de prueba dos',
      ]) {
        await client
          .patch('/settings')
          .set('x-fixture-role', 'ADMIN')
          .send({ academyName })
          .expect(200);
        await client
          .get('/settings/public')
          .expect(200)
          .expect(({ body }) => {
            expect(body).toMatchObject({ academyName });
          });
      }
    } finally {
      const created = await db.platformSettings.findUnique({
        where: { isCurrent: true },
      });
      if (created && created.id !== existing?.id) {
        await db.platformSettings.delete({ where: { id: created.id } });
      }
      if (existing) {
        await db.platformSettings.update({
          where: { id: existing.id },
          data: { isCurrent: true },
        });
      }
    }
  });
});
