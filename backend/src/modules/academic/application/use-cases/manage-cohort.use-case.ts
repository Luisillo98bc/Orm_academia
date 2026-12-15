import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { ICohortRepository } from '../../domain/repositories/cohort.repository.interface';
import { COHORT_REPOSITORY } from '../../domain/repositories/cohort.repository.interface';
import { CreateCohortDto } from '../dtos/create-cohort.dto';
import { CohortEntity } from '../../domain/entities/cohort.entity';

@Injectable()
export class ManageCohortUseCase {
  constructor(
    @Inject(COHORT_REPOSITORY)
    private readonly cohortRepository: ICohortRepository,
  ) {}

  async createCohort(dto: CreateCohortDto): Promise<CohortEntity> {
    if (dto.endDate && dto.startDate && dto.endDate < dto.startDate) {
      throw new BadRequestException(
        'La fecha de fin debe ser igual o posterior a la fecha de inicio',
      );
    }
    return this.cohortRepository.create(dto);
  }

  async getAllCohorts(): Promise<CohortEntity[]> {
    return this.cohortRepository.findAll();
  }

  async getPublicOperationalCohorts(
    now: Date = new Date(),
  ): Promise<CohortEntity[]> {
    if (this.cohortRepository.findPublicOperational) {
      return this.cohortRepository.findPublicOperational(now);
    }
    return this.cohortRepository.findAll();
  }

  async getCohortsForTeacher(teacherId: string): Promise<CohortEntity[]> {
    return this.cohortRepository.findByTeacherId(teacherId);
  }

  async getCohortById(id: string): Promise<CohortEntity | null> {
    return this.cohortRepository.findById(id);
  }

  async updateCohort(
    id: string,
    data: {
      name?: string;
      modality?: string;
      schedule?: string;
      teacherIds?: string[];
      price?: string;
      installments?: number;
      maxStudents?: number;
      startDate?: Date;
      endDate?: Date;
      isActive?: boolean;
      discountPercentage?: number;
      discountEndsAt?: Date | null;
      imageUrl?: string;
    },
  ): Promise<CohortEntity> {
    if (
      data.startDate !== undefined ||
      data.endDate !== undefined ||
      data.maxStudents !== undefined
    ) {
      const existing = await this.cohortRepository.findById(id);
      if (existing) {
        const nextStart = data.startDate ?? existing.startDate;
        const nextEnd = data.endDate ?? existing.endDate;
        if (nextEnd < nextStart) {
          throw new BadRequestException(
            'La fecha de fin debe ser igual o posterior a la fecha de inicio',
          );
        }
        if (
          data.maxStudents !== undefined &&
          data.maxStudents < (existing.enrollmentCount ?? 0)
        ) {
          throw new BadRequestException(
            'No puedes reducir los cupos por debajo de las matrículas vigentes',
          );
        }
      } else if (
        data.startDate &&
        data.endDate &&
        data.endDate < data.startDate
      ) {
        throw new BadRequestException(
          'La fecha de fin debe ser igual o posterior a la fecha de inicio',
        );
      }
    }
    return this.cohortRepository.update(id, data);
  }

  async deleteCohort(id: string): Promise<void> {
    return this.cohortRepository.softDelete(id);
  }

  async getTrashCohorts(): Promise<CohortEntity[]> {
    return this.cohortRepository.findTrash();
  }

  async restoreCohort(id: string): Promise<CohortEntity> {
    return this.cohortRepository.restore(id);
  }
}
