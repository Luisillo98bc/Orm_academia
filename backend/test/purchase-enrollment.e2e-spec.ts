import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { Server } from 'node:http';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';
import { AdmissionsAlertsService } from '../src/modules/communication/admissions-alerts.service';
import * as webPush from 'web-push';

jest.mock('web-push', () => ({
  sendNotification: jest.fn().mockResolvedValue({ statusCode: 201 }),
}));

describe('Compra y matrícula (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let studentCookies: string[];
  let adminCookies: string[];
  let courseId = '';
  let freeCohortId = '';
  let paidCohortId = '';
  let paymentId = '';
  let campaignCohortId = '';
  let campaignPaymentId = '';
  let guardianCohortId = '';
  let guardianPaymentId = '';
  let guardianEnrollmentId = '';
  const expiredReviewCohorts: string[] = [];
  const expiredReviewPayments: string[] = [];
  let admissionsAlerts: AdmissionsAlertsService;
  let admissionsProspectId: string | undefined;
  const suffix = Date.now();
  const email = `e2e_purchase_${suffix}@academia.edu`;
  const adminEmail = `e2e_admin_${suffix}@academia.edu`;
  const adminPassword = 'Admin@1234';

  const httpServer = (): Server => app.getHttpServer() as Server;

  interface CheckoutBody {
    enrollment: { status: string };
    payment?: { id: string; amount: string; status: string };
    resumed?: boolean;
  }

  interface EnrollmentBody {
    cohortId: string;
    status: string;
    cohort: { name: string };
  }

  const checkoutBody = (body: unknown): CheckoutBody => body as CheckoutBody;

  const cookieValues = (value: unknown): string[] => {
    const cookies = Array.isArray(value)
      ? value.filter((cookie): cookie is string => typeof cookie === 'string')
      : typeof value === 'string'
        ? [value]
        : [];
    return cookies.map((cookie) => cookie.split(';')[0]);
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication();
    const config = fixture.get(ConfigService);
    for (const [key, value] of Object.entries({
      FRONTEND_URL: 'https://academia.example.invalid',
      WEB_PUSH_PUBLIC_KEY: 'fixture-public-key',
      WEB_PUSH_PRIVATE_KEY: 'fixture-private-key',
      WEB_PUSH_SUBJECT: 'mailto:fixture@example.invalid',
      ADMISSIONS_WHATSAPP_RECIPIENT: '51900011133',
      ADMISSIONS_WHATSAPP_PHONE_NUMBER_ID: '12345',
      ADMISSIONS_WHATSAPP_TOKEN: 'fixture-token',
      ADMISSIONS_WHATSAPP_GRAPH_VERSION: 'v23.0',
      ADMISSIONS_WHATSAPP_TEMPLATE: 'aviso_admision',
    }))
      config.set(key, value);
    prisma = fixture.get(PrismaService);
    admissionsAlerts = fixture.get(AdmissionsAlertsService);
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    const course = await prisma.course.create({
      data: {
        code: `E2E-${suffix}`.slice(0, 20),
        name: 'Curso E2E de compra',
        isPublished: true,
      },
    });
    courseId = course.id;
    const dates = {
      startDate: new Date(Date.now() + 86_400_000),
      endDate: new Date(Date.now() + 30 * 86_400_000),
    };
    freeCohortId = (
      await prisma.cohort.create({
        data: { courseId, name: 'Cohorte gratuita E2E', price: 0, ...dates },
      })
    ).id;
    paidCohortId = (
      await prisma.cohort.create({
        data: { courseId, name: 'Cohorte pagada E2E', price: 199.9, ...dates },
      })
    ).id;
    await request(httpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'Password@123',
        firstName: 'Compra',
        lastName: 'E2E',
      })
      .expect(201);
    const adminRole = await prisma.role.findUnique({
      where: { name: 'ADMIN' },
      select: { id: true },
    });
    if (!adminRole) throw new Error('El rol ADMIN no está disponible para E2E');
    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await bcrypt.hash(adminPassword, 10),
        firstName: 'Administrador',
        lastName: 'E2E',
        roles: { create: { roleId: adminRole.id } },
      },
    });
    const login = await request(httpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password@123' })
      .expect(200);
    const loginHeaders = login.headers as unknown as Record<string, unknown>;
    studentCookies = cookieValues(loginHeaders['set-cookie']);
    const adminLogin = await request(httpServer())
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: adminPassword })
      .expect(200);
    const adminHeaders = adminLogin.headers as unknown as Record<
      string,
      unknown
    >;
    adminCookies = cookieValues(adminHeaders['set-cookie']);
  });

  afterAll(async () => {
    if (!prisma) return;
    const cohortIds = [
      freeCohortId,
      paidCohortId,
      campaignCohortId,
      guardianCohortId,
      ...expiredReviewCohorts,
    ].filter(Boolean);
    const paymentIds = [
      paymentId,
      campaignPaymentId,
      guardianPaymentId,
      guardianEnrollmentId,
      ...expiredReviewPayments,
    ].filter(Boolean);
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: paymentIds } },
    });
    await prisma.prospect.deleteMany({
      where: {
        OR: [
          { cohortId: { in: cohortIds } },
          ...(admissionsProspectId ? [{ id: admissionsProspectId }] : []),
        ],
      },
    });
    await prisma.enrollment.deleteMany({
      where: { cohortId: { in: cohortIds } },
    });
    await prisma.cohort.deleteMany({
      where: { id: { in: cohortIds } },
    });
    if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.user.deleteMany({ where: { email: adminEmail } });
    await app.close();
    await prisma.$disconnect();
  });

  it('activa inmediatamente una matrícula gratuita', async () => {
    const response = await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: freeCohortId, method: 'EFECTIVO' })
      .expect(201);
    const body = checkoutBody(response.body);
    expect(body.enrollment.status).toBe('ACTIVE');
    expect(body.payment).toBeUndefined();
  });

  it('rechaza métodos online mientras la academia opera con efectivo', async () => {
    await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: paidCohortId, method: 'TARJETA' })
      .expect(400);
  });

  it('crea un pago pendiente con importe decimal', async () => {
    const response = await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: paidCohortId, method: 'EFECTIVO' })
      .expect(201);
    const body = checkoutBody(response.body);
    expect(body.enrollment.status).toBe('PENDING_PAYMENT');
    expect(body.payment?.amount).toBe('199.90');
    paymentId = body.payment?.id ?? '';
  });

  it('reanuda el mismo checkout sin duplicados', async () => {
    const response = await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: paidCohortId, method: 'EFECTIVO' })
      .expect(201);
    const body = checkoutBody(response.body);
    expect(body.resumed).toBe(true);
    expect(body.payment?.id).toBe(paymentId);
    expect(
      await prisma.enrollment.count({ where: { cohortId: paidCohortId } }),
    ).toBe(1);
  });

  it('muestra la matrícula pendiente en el portal del estudiante', async () => {
    const response = await request(httpServer())
      .get('/api/v1/academic/enrollments/me')
      .set('Cookie', studentCookies)
      .expect(200);
    const enrollments = response.body as unknown as EnrollmentBody[];
    const pending = enrollments.find((item) => item.cohortId === paidCohortId);
    if (!pending) throw new Error('No se encontró la matrícula E2E pendiente');
    expect(pending.status).toBe('PENDING_PAYMENT');
    expect(pending.cohort.name).toBe('Cohorte pagada E2E');
  });

  it('impide al estudiante aprobar pagos y permite rechazar/reintentar', async () => {
    await request(httpServer())
      .patch(`/api/v1/payments/${paymentId}/approve`)
      .set('Cookie', studentCookies)
      .expect(403);
    await request(httpServer())
      .patch(`/api/v1/payments/${paymentId}/reject`)
      .set('Cookie', adminCookies)
      .send({ reason: 'Comprobante no legible' })
      .expect(200);
    const rejected = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { enrollment: true },
    });
    expect(rejected?.status).toBe('REJECTED');
    expect(rejected?.enrollment.status).toBe('SUSPENDED');
    expect(rejected?.rejectionReason).toBe('Comprobante no legible');

    const retried = await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: paidCohortId, method: 'EFECTIVO' })
      .expect(201);
    const retriedBody = checkoutBody(retried.body);
    expect(retriedBody.payment?.id).toBe(paymentId);
    expect(retriedBody.payment?.status).toBe('PENDING');
  });

  it('aprueba el pago, activa la matrícula y registra auditoría', async () => {
    await request(httpServer())
      .patch(`/api/v1/payments/${paymentId}/approve`)
      .set('Cookie', adminCookies)
      .expect(200);
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { enrollment: true },
    });
    expect(payment?.status).toBe('COMPLETED');
    expect(payment?.enrollment.status).toBe('ACTIVE');
    expect(
      await prisma.auditLog.count({
        where: { action: 'APPROVE_PAYMENT', entityId: paymentId },
      }),
    ).toBe(1);
  });

  async function expiredVoucherFixture(name: string, fillSeat = false) {
    const [student, admin] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email } }),
      prisma.user.findUniqueOrThrow({ where: { email: adminEmail } }),
    ]);
    const edition = await prisma.cohort.create({
      data: {
        courseId,
        name,
        price: 200,
        maxStudents: 1,
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    expiredReviewCohorts.push(edition.id);
    const reservation = await prisma.enrollment.create({
      data: {
        userId: student.id,
        cohortId: edition.id,
        status: 'PENDING_PAYMENT',
        reservationExpiresAt: new Date(Date.now() - 60_000),
        payment: {
          create: {
            amount: 200,
            method: 'YAPE',
            voucherUrl: 'storage://local/vouchers/expired-fixture.pdf',
          },
        },
      },
      include: { payment: true },
    });
    if (!reservation.payment) throw new Error('No se creó el pago de prueba');
    const payment = reservation.payment;
    expiredReviewPayments.push(payment.id);
    const blocker = fillSeat
      ? await prisma.enrollment.create({
          data: { userId: admin.id, cohortId: edition.id, status: 'ACTIVE' },
        })
      : null;
    const queue = await request(httpServer())
      .get('/api/v1/prospects/admissions-queue?kind=expired-vouchers')
      .set('Cookie', adminCookies)
      .expect(200);
    const queueData = queue.body as { data: Array<{ paymentId?: string }> };
    expect(queueData.data.map((task) => task.paymentId)).toContain(payment.id);
    const response = await request(httpServer())
      .get('/api/v1/payments/expired-vouchers')
      .query({ search: payment.id })
      .set('Cookie', adminCookies)
      .expect(200);
    const {
      data: [review],
    } = response.body as {
      data: Array<{
        id: string;
        approvalVersion: string;
        availableSeats: number;
      }>;
    };
    expect(review).toMatchObject({
      id: payment.id,
      availableSeats: fillSeat ? 0 : 1,
    });
    return { edition, reservation, payment, review, blocker, admin };
  }

  it('protege el comprobante vencido y activa la matrícula solo con un cupo disponible', async () => {
    const { edition, reservation, payment, review, blocker, admin } =
      await expiredVoucherFixture('Comprobante vencido E2E', true);
    const path = `/api/v1/payments/${payment.id}/expired-voucher`;
    const decision = {
      decision: 'ACTIVATE',
      approvalVersion: review.approvalVersion,
      note: 'Abono verificado por Admisión',
    };
    await request(httpServer())
      .patch(path)
      .set('Cookie', studentCookies)
      .send(decision)
      .expect(403);
    await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: edition.id, method: 'YAPE' })
      .expect(409);
    expect(
      await prisma.payment.findUnique({ where: { id: payment.id } }),
    ).toMatchObject({
      status: 'PENDING',
      voucherUrl: payment.voucherUrl,
    });
    await request(httpServer())
      .patch(path)
      .set('Cookie', adminCookies)
      .send(decision)
      .expect(400);
    expect(
      await prisma.auditLog.count({ where: { entityId: payment.id } }),
    ).toBe(0);
    if (!blocker)
      throw new Error(
        'La prueba necesita una matrícula que ocupe el último cupo',
      );
    await prisma.enrollment.update({
      where: { id: blocker.id },
      data: { status: 'DROPPED' },
    });
    await request(httpServer())
      .patch(path)
      .set('Cookie', adminCookies)
      .send({ ...decision, approvalVersion: '0'.repeat(64) })
      .expect(409);
    await request(httpServer())
      .patch(path)
      .set('Cookie', adminCookies)
      .send(decision)
      .expect(200);
    await request(httpServer())
      .patch(path)
      .set('Cookie', adminCookies)
      .send(decision)
      .expect(409);
    expect(
      await prisma.enrollment.findUnique({
        where: { id: reservation.id },
        include: { payment: true },
      }),
    ).toMatchObject({
      status: 'ACTIVE',
      reservationExpiresAt: null,
      payment: { status: 'COMPLETED', voucherUrl: payment.voucherUrl },
    });
    const audits = await prisma.auditLog.findMany({
      where: { entityId: payment.id, action: 'APPROVE_EXPIRED_VOUCHER' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      userId: admin.id,
      newValue: { note: decision.note },
    });
  });

  it('registra el cierre de la revisión sin activar ni cobrar el pago', async () => {
    const { reservation, payment, review, admin } = await expiredVoucherFixture(
      'Cierre de comprobante vencido E2E',
    );
    await request(httpServer())
      .patch(`/api/v1/payments/${payment.id}/expired-voucher`)
      .set('Cookie', adminCookies)
      .send({
        decision: 'CLOSE',
        approvalVersion: review.approvalVersion,
        note: 'Operación atendida con el estudiante',
      })
      .expect(200);
    expect(
      await prisma.enrollment.findUnique({
        where: { id: reservation.id },
        include: { payment: true },
      }),
    ).toMatchObject({
      status: 'SUSPENDED',
      payment: { status: 'REJECTED', voucherUrl: payment.voucherUrl },
    });
    expect(
      await prisma.auditLog.findFirst({
        where: { entityId: payment.id, action: 'CLOSE_EXPIRED_VOUCHER' },
      }),
    ).toMatchObject({
      userId: admin.id,
      newValue: { note: 'Operación atendida con el estudiante' },
    });
  });

  it('convierte una consulta de campaña en matrícula y acceso al aula tras validar Yape', async () => {
    const phone = '900123456';
    const cohort = await prisma.cohort.create({
      data: {
        courseId,
        name: 'Cohorte de campaña E2E',
        price: 100,
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    campaignCohortId = cohort.id;
    await prisma.user.update({ where: { email }, data: { phone } });
    await request(httpServer())
      .post('/api/v1/prospects')
      .send({
        name: 'Compra E2E',
        phone,
        cohortId: cohort.id,
        source: 'FACEBOOK',
        privacyConsent: true,
      })
      .expect(201);
    const prospect = await prisma.prospect.findFirstOrThrow({
      where: { cohortId: cohort.id, name: 'Compra E2E', phone: `+51${phone}` },
    });
    expect(prospect).toMatchObject({ source: 'FACEBOOK', status: 'NEW' });
    const sibling = await prisma.prospect.create({
      data: {
        cohortId: cohort.id,
        name: 'Hermano E2E',
        phone,
        source: 'INSTAGRAM',
      },
    });

    const checkout = await request(httpServer())
      .post('/api/v1/payments/checkout')
      .set('Cookie', studentCookies)
      .send({ cohortId: cohort.id, method: 'YAPE' })
      .expect(201);
    const payment = checkoutBody(checkout.body).payment;
    if (!payment) throw new Error('No se generó el pago de prueba');
    campaignPaymentId = payment.id;
    expect(payment.status).toBe('PENDING');
    const classroomUrl = `/api/v1/classroom/cohorts/${cohort.id}/evaluations`;
    await request(httpServer())
      .get(classroomUrl)
      .set('Cookie', studentCookies)
      .expect(403);

    const voucher = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8x8AAAAASUVORK5CYII=',
      'base64',
    );
    await request(httpServer())
      .post(`/api/v1/payments/${payment.id}/voucher`)
      .set('Cookie', studentCookies)
      .attach('file', voucher, {
        filename: 'yape-prueba.png',
        contentType: 'image/png',
      })
      .expect(201);
    const voucherUrl = `/api/v1/payments/${payment.id}/voucher-review?installment=1`;
    const noticeUrl = `/dashboard/admissions?voucher=${payment.id}&installment=1`;
    await request(httpServer())
      .get(voucherUrl)
      .set('Cookie', studentCookies)
      .expect(403);
    const beforeReview = await request(httpServer())
      .get(voucherUrl)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(beforeReview.body).toMatchObject({
      outcome: 'PENDING',
      payment: { id: payment.id },
      expiredReview: false,
    });
    const beforeInbox = await request(httpServer())
      .get(
        '/api/v1/communication/notifications/page?type=admissions_enrollment&limit=100',
      )
      .set('Cookie', adminCookies)
      .expect(200);
    const inbox = beforeInbox.body as {
      data: Array<{ actionUrl: string; voucherOutcome?: string }>;
    };
    expect(
      inbox.data.find((item) => item.actionUrl === noticeUrl)?.voucherOutcome,
    ).toBe('PENDING');
    await request(httpServer())
      .get(classroomUrl)
      .set('Cookie', studentCookies)
      .expect(403);
    const review = await request(httpServer())
      .get('/api/v1/payments/pending')
      .query({ search: payment.id })
      .set('Cookie', adminCookies)
      .expect(200);
    const { approvalVersion } = (
      review.body as { data: Array<{ approvalVersion: string }> }
    ).data[0];
    await request(httpServer())
      .patch(`/api/v1/payments/${payment.id}/approve`)
      .set('Cookie', adminCookies)
      .send({ approvalVersion })
      .expect(200);
    await request(httpServer())
      .get(classroomUrl)
      .set('Cookie', studentCookies)
      .expect(200);

    const savedPayment = await prisma.payment.findUniqueOrThrow({
      where: { id: payment.id },
      include: { enrollment: true },
    });
    expect(savedPayment.status).toBe('COMPLETED');
    const afterReview = await request(httpServer())
      .get(voucherUrl)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(afterReview.body).toMatchObject({
      outcome: 'APPROVED',
      payment: { id: payment.id, status: 'COMPLETED' },
    });
    const afterInbox = await request(httpServer())
      .get(
        '/api/v1/communication/notifications/page?type=admissions_enrollment&limit=100',
      )
      .set('Cookie', adminCookies)
      .expect(200);
    const reviewedInbox = afterInbox.body as typeof inbox;
    expect(
      reviewedInbox.data.find((item) => item.actionUrl === noticeUrl)
        ?.voucherOutcome,
    ).toBe('APPROVED');
    expect(savedPayment.enrollment.status).toBe('ACTIVE');
    expect(savedPayment.voucherUrl).toMatch(/^storage:\/\//);
    let converted = prospect;
    for (
      let attempt = 0;
      attempt < 20 && converted.status !== 'ENROLLED';
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      converted = await prisma.prospect.findUniqueOrThrow({
        where: { id: prospect.id },
      });
    }
    expect(converted).toMatchObject({
      status: 'ENROLLED',
      source: 'FACEBOOK',
      enrollmentId: savedPayment.enrollment.id,
    });
    expect(
      await prisma.prospect.findUniqueOrThrow({ where: { id: sibling.id } }),
    ).toMatchObject({ status: 'NEW', enrollmentId: null });
  });

  it('aprueba el pago y activa el acceso al aula directamente sin exigir autorización del apoderado', async () => {
    await prisma.course.update({
      where: { id: courseId },
      data: { requiresGuardian: true },
    });
    const student = await prisma.user.findUniqueOrThrow({ where: { email } });
    const cohort = await prisma.cohort.create({
      data: {
        courseId,
        name: 'Cohorte directa E2E',
        price: 200,
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    guardianCohortId = cohort.id;
    const reservation = {
      studentId: student.id,
      cohortId: cohort.id,
      method: 'EFECTIVO',
    };
    await request(httpServer())
      .post('/api/v1/academic/enrollment-management/assisted-reservation')
      .set('Cookie', studentCookies)
      .send(reservation)
      .expect(403);
    const checkout = await request(httpServer())
      .post('/api/v1/academic/enrollment-management/assisted-reservation')
      .set('Cookie', adminCookies)
      .send(reservation)
      .expect(201);
    const payment = checkoutBody(checkout.body).payment;
    if (!payment) throw new Error('No se generó el pago asistido');
    guardianPaymentId = payment.id;
    const enrollment = await prisma.enrollment.findUniqueOrThrow({
      where: { userId_cohortId: { userId: student.id, cohortId: cohort.id } },
    });
    guardianEnrollmentId = enrollment.id;
    expect(enrollment.status).toBe('PENDING_PAYMENT');
    const approveUrl = `/api/v1/payments/${payment.id}/approve`;
    await request(httpServer())
      .patch(approveUrl)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(
      await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }),
    ).toMatchObject({ status: 'COMPLETED' });
    expect(
      await prisma.enrollment.findUniqueOrThrow({
        where: { id: enrollment.id },
      }),
    ).toMatchObject({ status: 'ACTIVE' });
  });

  it('manda avisos de admisión a dispositivos autorizados y evita avisos duplicados', async () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic-device';
    const subscription = {
      endpoint,
      p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString(
        'base64url',
      ),
      auth: Buffer.alloc(16, 2).toString('base64url'),
    };
    const baseUrl = '/api/v1/communication/device-push';
    await request(httpServer())
      .post(`${baseUrl}/subscription`)
      .send(subscription)
      .expect(401);
    await request(httpServer())
      .post(`${baseUrl}/subscription`)
      .set('Cookie', adminCookies)
      .send({ ...subscription, endpoint: 'https://127.0.0.1/private' })
      .expect(400);
    await request(httpServer())
      .post(`${baseUrl}/subscription`)
      .set('Cookie', adminCookies)
      .send(subscription)
      .expect(201);
    await request(httpServer())
      .post(`${baseUrl}/test`)
      .set('Cookie', studentCookies)
      .send({ endpoint })
      .expect(201, { accepted: false });
    const prospectData = {
      name: 'Contacto sintético',
      phone: '900000222',
      source: 'FACEBOOK',
      privacyConsent: true,
    };
    await request(httpServer())
      .post('/api/v1/prospects')
      .send(prospectData)
      .expect(201);
    await request(httpServer())
      .post('/api/v1/prospects')
      .send(prospectData)
      .expect(201, { received: true, duplicate: true });
    const prospect = await prisma.prospect.findFirstOrThrow({
      where: { phone: `+51${prospectData.phone}` },
    });
    admissionsProspectId = prospect.id;

    const external = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    try {
      await admissionsAlerts.process();
      await admissionsAlerts.process();
      const admin = await prisma.user.findUniqueOrThrow({
        where: { email: adminEmail },
      });
      const notifications = await prisma.notification.findMany({
        where: { userId: admin.id },
      });
      const signup = notifications.filter(
        (item) => item.type === 'admissions_signup',
      );
      const inquiry = notifications.filter(
        (item) =>
          item.actionUrl === `/dashboard/prospects?prospect=${prospect.id}`,
      );
      expect(signup).toHaveLength(1);
      expect(inquiry.map((item) => item.title).sort()).toEqual([
        'Nueva solicitud de información',
        'Un prospecto volvió a solicitar información',
      ]);
      const pushed = jest
        .mocked(webPush.sendNotification)
        .mock.calls.map((call) => call[1]);
      expect(pushed).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Nueva solicitud de información'),
        ]),
      );
      expect(pushed.join(' ')).not.toContain(prospectData.phone);
      const student = await prisma.user.findUniqueOrThrow({ where: { email } });
      const templateRequests = external.mock.calls.filter(([url, options]) => {
        const body = typeof options?.body === 'string' ? options.body : '';
        return (
          typeof url === 'string' &&
          url.includes('graph.facebook.com') &&
          (body.includes(`/dashboard/prospects?prospect=${prospect.id}`) ||
            body.includes(`/dashboard/users?user=${student.id}`))
        );
      });
      expect(templateRequests).toHaveLength(3);
      const [, options] = templateRequests[0];
      expect(options?.body).toEqual(
        expect.stringContaining('"to":"51900011133"'),
      );
      expect(options?.body).toEqual(
        expect.stringContaining('"type":"template"'),
      );
    } finally {
      external.mockRestore();
      await request(httpServer())
        .delete(`${baseUrl}/subscription`)
        .set('Cookie', adminCookies)
        .send({ endpoint })
        .expect(200);
    }
  });
});
