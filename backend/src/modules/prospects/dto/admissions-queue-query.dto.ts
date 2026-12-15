import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../shared/pagination/pagination-query.dto';

export type AdmissionsQueue =
  | 'contacts'
  | 'reservations'
  | 'vouchers'
  | 'expired-vouchers';

export class AdmissionsQueueQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['contacts', 'reservations', 'vouchers', 'expired-vouchers'])
  kind?: AdmissionsQueue;
}
