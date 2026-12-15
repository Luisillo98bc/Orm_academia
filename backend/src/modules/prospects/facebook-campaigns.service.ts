import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';

const facebookRequestTimeoutMs = 15_000;
const pendingReviewAfterMs = 2 * 60_000;
const facebookPostIdPattern = /^\d+(?:_\d+)?$/;

@Injectable()
export class FacebookCampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async preview(cohortId: string) {
    const cohort = await this.prisma.cohort.findFirst({
      where: {
        id: cohortId,
        isActive: true,
        deletedAt: null,
        endDate: { gte: new Date() },
        course: { isPublished: true, deletedAt: null },
      },
      select: {
        name: true,
        startDate: true,
        schedule: true,
        course: { select: { name: true, description: true } },
        facebookCampaign: {
          select: { facebookPostId: true, message: true, createdAt: true },
        },
      },
    });
    if (!cohort) {
      throw new NotFoundException(
        'La edición debe estar activa y el curso publicado.',
      );
    }

    const academyUrl = new URL(
      this.config.get<string>('FRONTEND_URL') || 'http://localhost:3002',
    );
    const cohortUrl = new URL(
      `/cohorts/${cohortId}/facebook/detalle`,
      academyUrl,
    );
    const inquiryUrl = new URL(`/cohorts/${cohortId}/facebook`, academyUrl);
    inquiryUrl.hash = 'solicitar-informacion';
    const pageId = this.config.get<string>('FACEBOOK_PAGE_ID')?.trim();
    const connected = Boolean(
      pageId &&
      /^\d+$/.test(pageId) &&
      this.config.get<string>('FACEBOOK_PAGE_ACCESS_TOKEN')?.trim() &&
      academyUrl.protocol === 'https:',
    );
    const postId = cohort.facebookCampaign?.facebookPostId;
    const message = [
      `Inscripciones abiertas | ${cohort.course.name}`,
      cohort.name !== cohort.course.name ? cohort.name : undefined,
      cohort.course.description?.trim().slice(0, 800),
      `Inicio: ${cohort.startDate.toISOString().slice(0, 10).split('-').reverse().join('/')}`,
      cohort.schedule ? `Horario: ${cohort.schedule}` : undefined,
      'Consulta el precio y déjanos tu número para que un asesor te llame.',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      message: cohort.facebookCampaign?.message ?? message,
      cohortUrl: cohortUrl.href,
      inquiryUrl: inquiryUrl.href,
      academyUrl: academyUrl.origin,
      connected,
      status: postId
        ? 'published'
        : cohort.facebookCampaign
          ? 'pending'
          : 'draft',
      postUrl: postId ? `https://www.facebook.com/${postId}` : null,
      canResolvePending: Boolean(
        cohort.facebookCampaign &&
        !postId &&
        cohort.facebookCampaign.createdAt.getTime() <=
          Date.now() - pendingReviewAfterMs,
      ),
    };
  }

  async publish(cohortId: string, draft: string) {
    const campaign = await this.preview(cohortId);
    if (campaign.status === 'published') return { postUrl: campaign.postUrl };
    if (campaign.status === 'pending') this.throwPending();
    if (!campaign.connected) {
      throw new ServiceUnavailableException(
        'Configura la página de Facebook y la dirección pública HTTPS de la academia.',
      );
    }

    const message = draft.trim();
    if (!message)
      throw new BadRequestException('Escribe el texto de la publicación.');
    const pageId = this.config.getOrThrow<string>('FACEBOOK_PAGE_ID').trim();
    const token = this.config
      .getOrThrow<string>('FACEBOOK_PAGE_ACCESS_TOKEN')
      .trim();
    const createdAt = new Date();
    const reservation = { cohortId, createdAt, facebookPostId: null };
    const reserved = await this.prisma.facebookCampaign.createMany({
      data: { cohortId, message, createdAt },
      skipDuplicates: true,
    });
    if (!reserved.count) this.throwPending();

    const postText = `${message}\n\nSolicita información: ${campaign.inquiryUrl}\nVisita la academia: ${campaign.academyUrl}`;
    const result = await fetch(
      `https://graph.facebook.com/v27.0/${pageId}/feed`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: new URLSearchParams({
          message: postText,
          link: campaign.cohortUrl,
          published: 'true',
        }),
        signal: AbortSignal.timeout(facebookRequestTimeoutMs),
        redirect: 'error',
      },
    )
      .then(async (response) => ({
        status: response.status,
        ok: response.ok,
        body: (await response.json()) as {
          id?: unknown;
          error?: unknown;
        } | null,
      }))
      .catch(() => null);

    if (result && !result.ok && result.status < 500 && result.body?.error) {
      await this.prisma.facebookCampaign.deleteMany({ where: reservation });
      throw new BadGatewayException(
        'Facebook rechazó la publicación. Revisa los permisos de la página e inténtalo de nuevo.',
      );
    }
    const postId = result?.body?.id;
    if (
      !result?.ok ||
      typeof postId !== 'string' ||
      !facebookPostIdPattern.test(postId) ||
      postId.length > 100
    ) {
      this.throwPending();
    }

    const saved = await this.prisma.facebookCampaign.updateMany({
      where: reservation,
      data: { facebookPostId: postId },
    });
    if (!saved.count) this.throwPending();
    return { postUrl: `https://www.facebook.com/${postId}` };
  }

  async resolvePending(
    cohortId: string,
    outcome: 'published' | 'not_published',
    postId?: string,
  ) {
    const where = {
      cohortId,
      facebookPostId: null,
      createdAt: { lte: new Date(Date.now() - pendingReviewAfterMs) },
    };

    if (outcome === 'not_published') {
      const removed = await this.prisma.facebookCampaign.deleteMany({ where });
      if (!removed.count) this.throwPending();
      return { status: 'draft', postUrl: null };
    }

    const id = postId?.trim();
    const pageId = this.config.get<string>('FACEBOOK_PAGE_ID')?.trim();
    if (
      !id ||
      id.length > 100 ||
      !facebookPostIdPattern.test(id) ||
      (pageId && id.includes('_') && !id.startsWith(`${pageId}_`))
    ) {
      throw new BadRequestException(
        'Ingresa el ID numérico de la publicación de tu página de Facebook.',
      );
    }
    const saved = await this.prisma.facebookCampaign.updateMany({
      where,
      data: { facebookPostId: id },
    });
    if (!saved.count) this.throwPending();
    return { status: 'published', postUrl: `https://www.facebook.com/${id}` };
  }

  private throwPending(): never {
    throw new ConflictException(
      'Hay un envío pendiente de confirmación. Revisa la página de Facebook antes de volver a publicar.',
    );
  }
}
