import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCohortDto } from './create-cohort.dto';

describe('CreateCohortDto', () => {
  it('normalizes numeric prices before validation', () => {
    const dto = plainToInstance(CreateCohortDto, { price: 125 });
    expect(dto.price).toBe('125');
  });

  it('rejects non-positive maxStudents, invalid installments, empty teacherIds and out-of-range discounts', async () => {
    const dto = plainToInstance(CreateCohortDto, {
      courseId: '11111111-1111-4111-8111-111111111111',
      teacherIds: [],
      name: 'Cohorte Inválida',
      maxStudents: 0,
      installments: 0,
      discountPercentage: 150,
      startDate: new Date('2026-08-01'),
      endDate: new Date('2026-09-01'),
    });
    const errors = await validate(dto);
    const props = errors.map((e) => e.property);
    expect(props).toEqual(
      expect.arrayContaining([
        'teacherIds',
        'maxStudents',
        'installments',
        'discountPercentage',
      ]),
    );
  });
});
