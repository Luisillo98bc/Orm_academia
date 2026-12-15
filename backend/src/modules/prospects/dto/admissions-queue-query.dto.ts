import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../shared/pagination/pagination-query.dto';

export class AdmissionsQueueQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['contacts', 'reservations', 'vouchers'])
  kind?: 'contacts' | 'reservations' | 'vouchers';
}
