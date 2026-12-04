import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EligibilityProgram } from '../application.entity';
import { CreateApplicationDto } from './create-application.dto';

const validInput = {
  firstName: 'Maria',
  lastName: 'Lopez',
  dateOfBirth: '1985-04-12',
  phone: '+15125550123',
  addressLine1: '100 Main St',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  eligibilityProgram: EligibilityProgram.SNAP,
};

async function errorsFor(input: object): Promise<string[]> {
  const dto = plainToInstance(CreateApplicationDto, input);
  const errors = await validate(dto);
  return errors.map((e) => e.property);
}

describe('CreateApplicationDto', () => {
  it('accepts a valid application', async () => {
    expect(await errorsFor(validInput)).toEqual([]);
  });

  it('accepts a missing email because it is optional', async () => {
    expect(await errorsFor(validInput)).not.toContain('email');
  });

  it('rejects an invalid zip code', async () => {
    expect(await errorsFor({ ...validInput, zipCode: 'ABC' })).toContain(
      'zipCode',
    );
  });

  it('rejects an unknown eligibility program', async () => {
    expect(
      await errorsFor({ ...validInput, eligibilityProgram: 'lottery' }),
    ).toContain('eligibilityProgram');
  });

  it('rejects a missing first name', async () => {
    const { firstName: _omit, ...rest } = validInput;
    expect(await errorsFor(rest)).toContain('firstName');
  });
});
