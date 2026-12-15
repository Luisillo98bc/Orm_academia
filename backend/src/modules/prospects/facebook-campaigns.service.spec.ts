import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import { FacebookCampaignsService } from './facebook-campaigns.service';

const cohortId = '954b3429-7e2a-49d2-9edb-b862ca872573';
const anyDate = expect.any(Date) as jest.AsymmetricMatcher;

describe('FacebookCampaignsService', () => {
  const cohort = {
    name: 'Excel en vivo',
    startDate: new Date('2099-01-10'),
    schedule: 'Lunes y miércoles',
    course: {
      name: 'Excel profesional',
      description: 'Aprende a trabajar con datos.',
    },
    facebookCampaign: null,
  };
  const findFirst = jest.fn();
  const createMany = jest.fn();
  const update = jest.fn();
  const remove = jest.fn<
    Promise<{ count: number }>,
    [{ where: { facebookPostId: string | null; createdAt: { lte: Date } } }]
  >();
  const config = new Map<string, string>();
  const service = new FacebookCampaignsService(
    {
      cohort: { findFirst },
      facebookCampaign: { createMany, updateMany: update, deleteMany: remove },
    } as unknown as PrismaService,
    {
      get: (key: string) => config.get(key),
      getOrThrow: (key: string) => config.get(key),
    } as ConfigService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    config.set('FRONTEND_URL', 'https://academy.example');
    config.set('FACEBOOK_PAGE_ID', '123');
    config.set('FACEBOOK_PAGE_ACCESS_TOKEN', 'test-token');
    findFirst.mockResolvedValue(cohort);
    createMany.mockResolvedValue({ count: 1 });
    update.mockResolvedValue({ count: 1 });
    remove.mockResolvedValue({ count: 1 });
  });

  afterEach(() => jest.restoreAllMocks());

  it('prepares a draft and public links while direct publishing is disconnected', async () => {
    config.delete('FACEBOOK_PAGE_ACCESS_TOKEN');
    const preview = await service.preview(cohortId);
    expect(preview.message).toContain('Excel profesional');
    expect(preview).toMatchObject({
      academyUrl: 'https://academy.example',
      cohortUrl: `https://academy.example/cohorts/${cohortId}/facebook/detalle`,
      inquiryUrl: `https://academy.example/cohorts/${cohortId}/facebook#solicitar-informacion`,
      connected: false,
      status: 'draft',
    });
    await expect(
      service.publish(cohortId, 'Texto revisado'),
    ).rejects.toMatchObject({ status: 503 });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('publishes the approved copy and records the Facebook post id', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(Response.json({ id: '123_456' }));
    await expect(service.publish(cohortId, 'Texto revisado')).resolves.toEqual({
      postUrl: 'https://www.facebook.com/123_456',
    });
    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v27.0/123/feed');
    expect(options?.headers).toEqual({ Authorization: 'Bearer test-token' });
    const body = options?.body as URLSearchParams;
    expect(body.get('link')).toBe(
      `https://academy.example/cohorts/${cohortId}/facebook/detalle`,
    );
    expect(body.get('message')).toContain(
      'Visita la academia: https://academy.example',
    );
    expect(body.get('message')).toContain('#solicitar-informacion');
    expect(update).toHaveBeenCalledWith({
      where: { cohortId, facebookPostId: null, createdAt: anyDate },
      data: { facebookPostId: '123_456' },
    });
  });

  it('prevents a concurrent submission from creating a second post', async () => {
    createMany.mockResolvedValue({ count: 0 });
    const request = jest.spyOn(global, 'fetch');
    await expect(
      service.publish(cohortId, 'Texto revisado'),
    ).rejects.toMatchObject({ status: 409 });
    expect(request).not.toHaveBeenCalled();
  });

  it('allows a retry after a definite rejection from Facebook', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        Response.json({ error: { code: 200 } }, { status: 400 }),
      );
    await expect(
      service.publish(cohortId, 'Texto revisado'),
    ).rejects.toMatchObject({ status: 502 });
    expect(remove).toHaveBeenCalledWith({
      where: { cohortId, facebookPostId: null, createdAt: anyDate },
    });
  });

  it('preserves the reservation if the outcome is unknown', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new TypeError('Network unavailable'));
    await expect(
      service.publish(cohortId, 'Texto revisado'),
    ).rejects.toMatchObject({ status: 409 });
    expect(remove).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('links an existing post on the configured page without sending another post', async () => {
    const request = jest.spyOn(global, 'fetch');
    await expect(
      service.resolvePending(cohortId, 'published', '123_456'),
    ).resolves.toEqual({
      status: 'published',
      postUrl: 'https://www.facebook.com/123_456',
    });
    expect(update).toHaveBeenCalledWith({
      where: {
        cohortId,
        facebookPostId: null,
        createdAt: { lte: anyDate },
      },
      data: { facebookPostId: '123_456' },
    });
    await expect(
      service.resolvePending(cohortId, 'published', '99_456'),
    ).rejects.toMatchObject({ status: 400 });
    expect(request).not.toHaveBeenCalled();
  });

  it('releases only an expired reservation and refuses to clear a concurrent send', async () => {
    await expect(
      service.resolvePending(cohortId, 'not_published'),
    ).resolves.toEqual({ status: 'draft', postUrl: null });
    const removedWhere = remove.mock.calls[0][0].where;
    expect(removedWhere.facebookPostId).toBeNull();
    expect(removedWhere.createdAt.lte.getTime()).toBeLessThanOrEqual(
      Date.now() - 120_000,
    );
    remove.mockResolvedValue({ count: 0 });
    await expect(
      service.resolvePending(cohortId, 'not_published'),
    ).rejects.toMatchObject({ status: 409 });
  });
});
