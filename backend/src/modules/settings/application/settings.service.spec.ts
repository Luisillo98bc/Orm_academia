import {
  SettingsService,
  DEFAULT_CERTIFICATE_TEMPLATE,
} from './settings.service';

function settingsRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'settings-1',
    academyName: 'Academia Virtual',
    legalName: null,
    taxId: null,
    tagline: null,
    description: null,
    logoUrl: null,
    darkLogoUrl: null,
    faviconUrl: null,
    primaryColor: null,
    whatsappNumber: null,
    supportEmail: null,
    salesEmail: null,
    address: null,
    facebookUrl: null,
    instagramUrl: null,
    linkedinUrl: null,
    youtubeUrl: null,
    tiktokUrl: null,
    xUrl: null,
    heroEyebrow: null,
    heroTitle: null,
    heroSubtitle: null,
    termsUrl: null,
    privacyUrl: null,
    certificateTemplate: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  };
}

describe('SettingsService', () => {
  it('returns complete transfer accounts separately from the public contact', async () => {
    const row = settingsRow({
      whatsappNumber: '51900110022',
      yapeNumber: '900110011',
      yapeHolder: 'VALECODE Pruebas',
      plinNumber: '900110033',
    });
    const prisma = {
      platformSettings: { findUnique: jest.fn().mockResolvedValue(row) },
    };
    const service = new SettingsService(prisma as never, {} as never);

    await expect(service.getPaymentInstructions()).resolves.toEqual({
      yape: { number: '900110011', holder: 'VALECODE Pruebas' },
      plin: null,
    });
    const publicSettings = await service.getPublicSettings();
    expect(publicSettings.whatsappNumber).toBe('51900110022');
    expect(publicSettings).not.toHaveProperty('yapeNumber');
    expect(publicSettings).not.toHaveProperty('yapeHolder');
  });

  it('creates default settings when the platform has not been configured', async () => {
    const created = settingsRow();
    const prisma = {
      platformSettings: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(created),
        update: jest.fn(),
      },
    };
    const service = new SettingsService(prisma as never, {} as never);

    await expect(service.getSettings()).resolves.toMatchObject({
      id: 'settings-1',
      academyName: 'Academia Virtual',
      certificateTemplate: DEFAULT_CERTIFICATE_TEMPLATE,
    });
    expect(prisma.platformSettings.create).toHaveBeenCalledWith({
      data: { isCurrent: true, academyName: 'VALTEKIA ACADEMY' },
    });
  });

  it('cleans legacy contact placeholders and merges certificate defaults', async () => {
    const legacy = settingsRow({
      whatsappNumber: '51999999999',
      supportEmail: 'soporte@academia.com',
      certificateTemplate: { primaryColor: '#111827' },
    });
    const prisma = {
      platformSettings: {
        findUnique: jest.fn().mockResolvedValue(legacy),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({
          ...legacy,
          whatsappNumber: null,
          supportEmail: null,
        }),
      },
    };
    const service = new SettingsService(prisma as never, {} as never);

    const result = await service.getSettings();

    expect(result.whatsappNumber).toBeUndefined();
    expect(result.supportEmail).toBeUndefined();
    expect(result.certificateTemplate).toMatchObject({
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      primaryColor: '#111827',
    });
    expect(prisma.platformSettings.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'settings-1' },
        data: { whatsappNumber: null, supportEmail: null },
      }),
    );
  });

  it('exposes only public fields and normalizes update values', async () => {
    const current = settingsRow({ academyName: '  Academia  ' });
    const updated = settingsRow({
      academyName: 'Academia',
      primaryColor: '#2563eb',
    });
    const updateMock = jest
      .fn<Promise<unknown>, [unknown]>()
      .mockResolvedValue(updated);
    const prisma = {
      platformSettings: {
        findUnique: jest.fn().mockResolvedValue(current),
        create: jest.fn(),
        update: updateMock,
      },
    };
    const service = new SettingsService(prisma as never, {} as never);

    const publicSettings = await service.getPublicSettings();
    const result = await service.updateSettings({
      academyName: '  Academia  ',
      description: '   ',
      certificateTemplate: { academyLabel: 'MI ACADEMIA' },
    });

    expect(publicSettings).toEqual(
      expect.objectContaining({
        academyName: '  Academia  ',
        logoUrl: undefined,
        darkLogoUrl: undefined,
      }),
    );
    const updateCall = updateMock.mock.calls[0]?.[0] as {
      where: { id: string };
      data: Record<string, unknown>;
    };
    expect(updateCall.where).toEqual({ id: 'settings-1' });
    expect(updateCall.data).toMatchObject({
      academyName: 'Academia',
      description: null,
    });
    const certificateTemplate = updateCall.data.certificateTemplate as Record<
      string,
      unknown
    >;
    expect(certificateTemplate).toMatchObject({
      version: 'v2',
      academyLabel: 'MI ACADEMIA',
    });
    expect(result.academyName).toBe('Academia');
  });

  it('elimina las nuevas cargas cuando falla el guardado de la configuración', async () => {
    const uploadFile = jest
      .fn()
      .mockResolvedValue('storage://local/courses/logo.png');
    const deleteFile = jest.fn().mockResolvedValue(undefined);
    const service = new SettingsService(
      {} as never,
      { uploadFile, deleteFile } as never,
    );
    const update = jest
      .spyOn(service, 'updateSettings')
      .mockRejectedValue(new Error('db down'));
    const file = {
      originalname: 'logo.png',
      mimetype: 'application/octet-stream',
    } as Express.Multer.File;
    await expect(
      service.updateWithLogos(
        { darkLogoUrl: 'https://example.test/logo.png' },
        { logoUrl: [file] },
      ),
    ).rejects.toThrow('db down');
    expect(uploadFile).toHaveBeenCalledWith(
      { ...file, mimetype: 'image/png' },
      'courses',
    );
    expect(update).toHaveBeenCalledWith({
      logoUrl: 'storage://local/courses/logo.png',
      darkLogoUrl: 'https://example.test/logo.png',
    });
    expect(deleteFile).toHaveBeenCalledWith('storage://local/courses/logo.png');
  });
});
