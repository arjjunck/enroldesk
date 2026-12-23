import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../applications/application.entity';
import { minimiseApplicationForLlm } from './pii';

const NOW = new Date('2026-01-01T00:00:00Z');

function makeApplication(overrides: Partial<Application> = {}): Application {
  return {
    id: 'app-1',
    providerId: 'provider-1',
    firstName: 'Maria',
    lastName: 'Lopez',
    dateOfBirth: '1985-04-12',
    email: 'maria@example.com',
    phone: '+15125550123',
    addressLine1: '100 Main St',
    city: 'Austin',
    state: 'tx',
    zipCode: '78701-4567',
    eligibilityProgram: EligibilityProgram.SNAP,
    status: ApplicationStatus.SUBMITTED,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const application = makeApplication();

describe('minimiseApplicationForLlm', () => {
  it('keeps only de-identified, quasi-identifier fields', () => {
    const min = minimiseApplicationForLlm(application, NOW);
    expect(min).toEqual({
      applicationId: 'app-1',
      ageYears: 40,
      state: 'TX',
      zipPrefix: '787',
      eligibilityProgram: 'snap',
      status: 'submitted',
      hasEmail: true,
    });
  });

  it('never leaks direct identifiers', () => {
    const serialized = JSON.stringify(
      minimiseApplicationForLlm(application, NOW),
    );
    for (const pii of [
      'Maria',
      'Lopez',
      '1985-04-12',
      'maria@example.com',
      '+15125550123',
      '100 Main St',
      'Austin',
      '78701-4567',
    ]) {
      expect(serialized).not.toContain(pii);
    }
  });

  it('reports hasEmail=false when email is absent', () => {
    const min = minimiseApplicationForLlm(
      makeApplication({ email: null }),
      NOW,
    );
    expect(min.hasEmail).toBe(false);
  });
});
