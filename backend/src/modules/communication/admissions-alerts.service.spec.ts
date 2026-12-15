import { ConfigService } from '@nestjs/config';
import { AdmissionsAlertsService } from './admissions-alerts.service';

describe('AdmissionsAlertsService WhatsApp delivery', () => {
  const config = new ConfigService({
    ADMISSIONS_WHATSAPP_RECIPIENT: '51900000000',
    ADMISSIONS_WHATSAPP_PHONE_NUMBER_ID: '123',
    ADMISSIONS_WHATSAPP_TOKEN: 'test-token',
    ADMISSIONS_WHATSAPP_GRAPH_VERSION: 'v99.0',
    ADMISSIONS_WHATSAPP_TEMPLATE: 'test_template',
    FRONTEND_URL: 'https://example.invalid',
  });
  const prisma = {
    admissionsAlert: { updateMany: jest.fn(), findMany: jest.fn() },
  };
  const lock = {
    runExclusive: (_name: string, work: () => Promise<void>) => work(),
  };
  const service = new AdmissionsAlertsService(
    prisma as never,
    config,
    {} as never,
    lock as never,
  );
  const now = new Date('2026-12-14T16:00:00Z');
  const alert = {
    id: 'alert-id',
    prospectId: 'prospect-id',
    createdAt: now,
    notifiedAt: now,
    whatsappStatus: 'PENDING',
    whatsappAttempts: 0,
    whatsappNextAttemptAt: null,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(now);
    prisma.admissionsAlert.updateMany.mockResolvedValue({ count: 1 });
    prisma.admissionsAlert.findMany.mockResolvedValue([alert]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('honors the retry interval on explicit temporary rejection', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 429,
        headers: { 'retry-after': '90' },
      }),
    );
    await service.process();
    expect(prisma.admissionsAlert.updateMany).toHaveBeenLastCalledWith({
      where: { id: alert.id, whatsappStatus: 'SENDING', whatsappAttempts: 1 },
      data: {
        whatsappStatus: 'PENDING',
        whatsappNextAttemptAt: new Date(now.getTime() + 90_000),
        whatsappLastError: 'WhatsApp rechazó el envío (HTTP 429)',
      },
    });
  });

  it('retains an uncertain outcome without scheduling a duplicate send', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network error'));
    await service.process();
    expect(prisma.admissionsAlert.updateMany).toHaveBeenLastCalledWith({
      where: { id: alert.id, whatsappStatus: 'SENDING', whatsappAttempts: 1 },
      data: {
        whatsappStatus: 'UNCERTAIN',
        whatsappNextAttemptAt: null,
        whatsappLastError: 'WhatsApp no confirmó el envío',
      },
    });
  });
});
