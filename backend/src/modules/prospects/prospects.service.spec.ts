import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProspectsService } from './prospects.service';

describe('ProspectsService', () => {
  const prisma = {
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
    prospect: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
    cohort: { count: jest.fn() },
    enrollment: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), count: jest.fn() },
    prospectNote: { create: jest.fn(), findFirst: jest.fn() },
  };
  let service: ProspectsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => unknown) => callback(prisma),
    );
    prisma.prospect.findMany.mockResolvedValue([]);
    prisma.prospect.findUnique.mockResolvedValue(null);
    prisma.prospectNote.findFirst.mockResolvedValue(null);
    service = new ProspectsService(prisma as never);
  });

  it('valida datos públicos antes de guardar un prospecto', async () => {
    await expect(
      service.create({
        name: 'A',
        email: 'ana@test.com',
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ name: 'Ana', privacyConsent: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        name: 'Ana',
        email: 'invalid',
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        name: 'Ana',
        phone: '123',
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        name: 'Ana',
        email: 'ana@test.com',
        privacyConsent: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('crea prospectos normalizados y valida la cohorte', async () => {
    prisma.cohort.count.mockResolvedValue(1);
    prisma.prospect.create.mockResolvedValue({ id: 'prospect-1' });

    await expect(
      service.create({
        name: '  Ana Prueba  ',
        email: ' ANA@TEST.COM ',
        phone: '+51 (999) 111-222',
        message: '  Quiero información  ',
        cohortId: 'cohort-1',
        source: 'landing form!',
        privacyConsent: true,
      }),
    ).resolves.toEqual({ received: true, duplicate: false });
    expect(prisma.prospect.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Ana Prueba',
        email: 'ana@test.com',
        phone: '+51999111222',
        message: 'Quiero información',
        source: 'landingform',
      }) as jest.AsymmetricMatcher,
    });

    prisma.cohort.count.mockResolvedValue(0);
    await expect(
      service.create({
        name: 'Ana',
        email: 'ana@test.com',
        cohortId: 'missing',
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('registra una nueva consulta y una alerta en el prospecto existente', async () => {
    prisma.prospect.findMany.mockResolvedValue([
      {
        id: 'prospect-existing',
        name: 'Ana',
        email: 'ana@test.com',
      },
    ]);
    await expect(
      service.create({
        name: 'Ana',
        email: 'ana@test.com',
        message: 'Nuevo mensaje',
        privacyConsent: true,
      }),
    ).resolves.toEqual({ received: true, duplicate: true });
    expect(prisma.prospect.update).toHaveBeenCalledWith({
      where: { id: 'prospect-existing' },
      data: {
        privacyConsentAt: expect.any(Date) as Date,
        privacyConsentVersion: '2026-09-05',
        notes: {
          create: {
            content:
              'Volvió a solicitar información (LANDING).\n\nNuevo mensaje',
          },
        },
        admissionsAlerts: { create: { isFollowUp: true } },
      },
    });
    expect(prisma.prospect.create).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).toHaveBeenCalledWith(
      expect.any(Array) as TemplateStringsArray,
      'prospects::email:ana@test.com',
    );
  });

  it('lista prospectos, calcula estadísticas y obtiene uno por id', async () => {
    prisma.prospect.findMany.mockResolvedValue([{ id: 'prospect-1' }]);
    prisma.prospect.count.mockResolvedValueOnce(7).mockResolvedValueOnce(2);
    await expect(
      service.list({ page: 2, limit: 5, status: 'CONTACTED', search: 'ana' }),
    ).resolves.toEqual({
      data: [{ id: 'prospect-1' }],
      pagination: { page: 2, limit: 5, total: 7, totalPages: 2 },
    });

    prisma.prospect.groupBy
      .mockResolvedValueOnce([
        { status: 'NEW', _count: { _all: 4 } },
        { status: 'CONTACTED', _count: { _all: 3 } },
      ])
      .mockResolvedValueOnce([
        { source: 'FACEBOOK', _count: { _all: 4 } },
        { source: 'TIKTOK', _count: { _all: 3 } },
      ])
      .mockResolvedValueOnce([{ source: 'FACEBOOK', _count: { _all: 1 } }]);
    await expect(service.stats()).resolves.toEqual({
      byStatus: { NEW: 4, CONTACTED: 3 },
      overdue: 2,
      bySource: [
        { source: 'FACEBOOK', prospects: 4, confirmed: 1 },
        { source: 'TIKTOK', prospects: 3, confirmed: 0 },
      ],
    });
    expect(prisma.prospect.groupBy).toHaveBeenLastCalledWith({
      by: ['source'],
      where: {
        enrollment: {
          deletedAt: null,
          status: { in: ['ACTIVE', 'COMPLETED'] },
        },
      },
      _count: { _all: true },
    });

    prisma.prospect.findUnique.mockResolvedValue({ id: 'prospect-1' });
    await expect(service.findOne('prospect-1')).resolves.toEqual({
      id: 'prospect-1',
    });
    prisma.prospect.findUnique.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('actualiza estado, asignación y seguimiento', async () => {
    prisma.prospect.count.mockResolvedValue(1);
    prisma.prospect.update.mockResolvedValue({
      id: 'prospect-1',
      status: 'INTERESTED',
    });
    await expect(
      service.update('prospect-1', {
        status: 'INTERESTED',
        assignedToId: '',
        nextFollowUpAt: '2026-08-30',
        markContacted: true,
      }),
    ).resolves.toEqual({ id: 'prospect-1', status: 'INTERESTED' });
    expect(prisma.prospect.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prospect-1' },
        data: expect.objectContaining({
          status: 'INTERESTED',
          assignedToId: null,
        }) as jest.AsymmetricMatcher,
      }),
    );

    prisma.prospect.count.mockResolvedValue(0);
    await expect(service.update('missing', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );

    prisma.prospect.count.mockResolvedValueOnce(1);
    await expect(
      service.update('prospect-1', { nextFollowUpAt: 'not-a-date' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('añade notas y protege contenido vacío o prospectos inexistentes', async () => {
    prisma.prospect.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    prisma.prospectNote.create.mockResolvedValue({ id: 'note-1' });
    await expect(
      service.addNote('prospect-1', 'admin-1', '  Llamar mañana  '),
    ).resolves.toEqual({ id: 'note-1' });
    expect(prisma.prospectNote.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          prospectId: 'prospect-1',
          authorId: 'admin-1',
          content: 'Llamar mañana',
        },
      }),
    );
    await expect(
      service.addNote('prospect-1', 'admin-1', ' '),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.addNote('missing', 'admin-1', 'Nota válida'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('permite registrar prospectos manuales desde el panel con validaciones', async () => {
    prisma.cohort.count.mockResolvedValue(1);
    prisma.user.count.mockResolvedValue(1);
    prisma.prospect.create.mockResolvedValue({ id: 'manual-prospect-1' });

    await expect(
      service.createManual({
        name: 'Carlos Ventas',
        email: 'carlos@ventas.pe',
        phone: '+51 987654321',
        message: 'Llamó preguntando por horarios',
        cohortId: 'cohort-1',
        assignedToId: 'seller-1',
      }),
    ).resolves.toEqual({ id: 'manual-prospect-1' });

    expect(prisma.prospect.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Carlos Ventas',
          email: 'carlos@ventas.pe',
          phone: '+51987654321',
          source: 'MANUAL',
        }) as jest.AsymmetricMatcher,
      }),
    );
  });

  it('normaliza celulares peruanos y mantiene separadas las consultas de hermanos', async () => {
    prisma.cohort.count.mockResolvedValue(1);
    prisma.prospect.findMany.mockResolvedValue([
      { id: 'prospect-1', name: 'María Paz', phone: '999888777' },
    ]);

    const inquiry = {
      phone: '+51 999 888 777',
      cohortId: 'cohort-1',
      privacyConsent: true,
    };
    await expect(
      service.create({ ...inquiry, name: 'Maria Paz' }),
    ).resolves.toEqual({ received: true, duplicate: true });
    expect(prisma.prospect.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [
          {
            phone: {
              in: ['+51999888777', '999888777', '51999888777', '0051999888777'],
            },
          },
        ],
      }) as jest.AsymmetricMatcher,
      select: { id: true, name: true, email: true, phone: true },
    });
    await expect(
      service.create({ ...inquiry, name: 'Luis Paz' }),
    ).resolves.toEqual({ received: true, duplicate: false });
    expect(prisma.prospect.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Luis Paz',
        phone: '+51999888777',
      }) as jest.AsymmetricMatcher,
    });
  });

  it('conserva la fuente de campaña al vincular una matrícula y omite consultas de hermanos', async () => {
    prisma.user.findUnique.mockResolvedValue({
      firstName: 'Maria',
      lastName: 'Paz',
      email: 'maria@test.com',
      phone: '999888777',
    });
    prisma.enrollment.findUnique.mockResolvedValue({
      id: 'enrollment-1',
      status: 'PENDING_PAYMENT',
    });
    prisma.prospect.findMany.mockResolvedValue([
      {
        id: 'prospect-1',
        name: 'María Paz',
        source: 'INSTAGRAM',
        status: 'NEW',
      },
      { id: 'prospect-2', name: 'Luis Paz', source: 'FACEBOOK', status: 'NEW' },
      {
        id: 'prospect-3',
        name: 'María Paz',
        email: 'otra.maria@test.com',
        source: 'TIKTOK',
        status: 'NEW',
      },
    ]);

    await service.recordCheckoutIntent({
      userId: 'user-1',
      cohortId: 'cohort-1',
      method: 'EFECTIVO',
    });

    expect(prisma.prospect.update).toHaveBeenCalledWith({
      where: { id: 'prospect-1' },
      data: {
        status: 'INTERESTED',
        enrollmentId: 'enrollment-1',
        notes: {
          create: {
            content:
              'Reserva de vacante iniciada en checkout con método EFECTIVO',
          },
        },
      },
    });
    expect(prisma.prospect.create).not.toHaveBeenCalled();

    prisma.enrollment.findUnique.mockResolvedValue({
      id: 'enrollment-1',
      status: 'ACTIVE',
    });
    prisma.prospect.findUnique.mockResolvedValue({
      id: 'prospect-1',
      status: 'INTERESTED',
    });

    await service.recordEnrollmentCompleted({
      userId: 'user-1',
      cohortId: 'cohort-1',
    });

    expect(prisma.prospect.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.prospect.update).toHaveBeenLastCalledWith({
      where: { id: 'prospect-1' },
      data: { status: 'ENROLLED', enrollmentId: 'enrollment-1' },
    });
  });

  it('crea un prospecto de checkout aparte si no puede identificar una consulta inequívoca', async () => {
    prisma.user.findUnique.mockResolvedValue({
      firstName: 'Ana',
      lastName: 'Paz',
      phone: '999888777',
    });
    prisma.enrollment.findUnique.mockResolvedValue({
      id: 'enrollment-1',
      status: 'ACTIVE',
    });
    prisma.prospect.findMany.mockResolvedValue([
      { id: 'prospect-1', name: 'Ana Paz' },
      { id: 'prospect-2', name: 'Ana Paz' },
    ]);

    await service.recordEnrollmentCompleted({
      userId: 'user-1',
      cohortId: 'cohort-1',
    });
    expect(prisma.prospect.update).not.toHaveBeenCalled();
    await service.recordCheckoutIntent({
      userId: 'user-1',
      cohortId: 'cohort-1',
      method: 'YAPE',
    });
    expect(prisma.prospect.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        enrollmentId: 'enrollment-1',
        source: 'CHECKOUT_YAPE',
        status: 'ENROLLED',
      }) as jest.AsymmetricMatcher,
    });
  });
});
