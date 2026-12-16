import type { Notification } from '@prisma/client';
import { enrichNotificationsWithOutcomes } from './notification-case-outcome';

function makeNotification(overrides: Partial<Notification>): Notification {
  return {
    id: 'notif-1',
    userId: 'user-1',
    title: 'Aviso',
    message: 'Detalle',
    type: 'info',
    isRead: false,
    actionUrl: null,
    createdAt: new Date('2026-12-16T10:00:00Z'),
    ...overrides,
  };
}

describe('enrichNotificationsWithOutcomes', () => {
  const paymentId = '11111111-1111-4111-8111-111111111111';
  const prospectId = '22222222-2222-4222-8222-222222222222';
  const enrollmentId = '33333333-3333-4333-8333-333333333333';
  const ticketId = '44444444-4444-4444-8444-444444444444';
  const contractId = '55555555-5555-4555-8555-555555555555';

  const prisma = {
    payment: { findMany: jest.fn() },
    prospect: { findMany: jest.fn() },
    enrollment: { findMany: jest.fn() },
    supportTicket: { findMany: jest.fn() },
    contract: { findMany: jest.fn() },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.prospect.findMany.mockResolvedValue([]);
    prisma.enrollment.findMany.mockResolvedValue([]);
    prisma.supportTicket.findMany.mockResolvedValue([]);
    prisma.contract.findMany.mockResolvedValue([]);
  });

  it('muestra el resultado cuando un miembro del equipo ya atendió el caso', async () => {
    prisma.payment.findMany.mockResolvedValue([
      {
        id: paymentId,
        installmentNumber: 1,
        totalInstallments: 1,
        paidInstallments: 1,
        status: 'COMPLETED',
        voucherUrl: '/uploads/v.jpg',
        rejectionReason: null,
        culqiReviewRequiredAt: null,
        culqiReviewResolvedAt: null,
        culqiReviewResolution: null,
        enrollment: { userId: 'student-1' },
      },
    ]);
    prisma.prospect.findMany.mockResolvedValue([
      {
        id: prospectId,
        status: 'CONTACTED',
        lastContactAt: new Date(),
        nextFollowUpAt: null,
        assignedTo: { firstName: 'Lucía', lastName: 'Pérez' },
        enrollment: null,
      },
    ]);
    prisma.enrollment.findMany.mockResolvedValue([
      {
        id: enrollmentId,
        status: 'ACTIVE',
        deletedAt: null,
        payment: { status: 'COMPLETED' },
      },
    ]);
    prisma.supportTicket.findMany.mockResolvedValue([
      {
        id: ticketId,
        status: 'RESOLVED',
        assignee: { firstName: 'Carlos', lastName: 'Ruiz' },
      },
    ]);
    prisma.contract.findMany.mockResolvedValue([
      {
        id: contractId,
        status: 'APPROVED',
        rejectionReason: null,
        worker: { userId: 'teacher-1' },
      },
    ]);

    const result = await enrichNotificationsWithOutcomes(
      prisma as never,
      [
        makeNotification({
          id: 'n1',
          type: 'admissions_enrollment',
          actionUrl: `/dashboard/admissions?voucher=${paymentId}&installment=1`,
        }),
        makeNotification({
          id: 'n2',
          type: 'admissions_prospect',
          actionUrl: `/dashboard/prospects?prospect=${prospectId}`,
        }),
        makeNotification({
          id: 'n3',
          type: 'admissions_enrollment',
          actionUrl: `/dashboard/rrhh/enrollments?enrollment=${enrollmentId}`,
        }),
        makeNotification({
          id: 'n4',
          type: 'support',
          actionUrl: `/dashboard/support?ticket=${ticketId}`,
        }),
        makeNotification({
          id: 'n5',
          type: 'INFO',
          actionUrl: `/dashboard/rrhh/contracts?contract=${contractId}`,
        }),
      ],
      {
        userId: 'admin-1',
        payments: true,
        prospects: true,
        enrollments: true,
        supportAll: true,
        contractsAll: true,
      },
    );

    expect(result[0]).toMatchObject({
      voucherOutcome: 'APPROVED',
      caseOutcome: { status: 'HANDLED', label: 'Pago aprobado' },
    });
    expect(result[1]).toMatchObject({
      caseOutcome: {
        status: 'HANDLED',
        label: 'Atendido · Contactado',
        detail: 'Responsable: Lucía Pérez',
      },
    });
    expect(result[2]).toMatchObject({
      caseOutcome: { status: 'HANDLED', label: 'Matrícula activa' },
    });
    expect(result[3]).toMatchObject({
      caseOutcome: {
        status: 'HANDLED',
        label: 'Ticket resuelto',
        detail: 'Atendido por Carlos Ruiz',
      },
    });
    expect(result[4]).toMatchObject({
      caseOutcome: { status: 'HANDLED', label: 'Contrato aprobado' },
    });
  });
});
