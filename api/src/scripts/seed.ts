import 'reflect-metadata';
import { faker } from '@faker-js/faker';
import AppDataSource from '../data-source';
import {
  Application,
  ApplicationStatus,
  EligibilityProgram,
} from '../applications/application.entity';
import { DEFAULT_PROVIDER_ID } from '../providers/provider.constants';

/**
 * Seed the `applications` table with synthetic US data for performance work.
 *
 * Run with: `npm run seed` (optionally `SEED_COUNT=100000 npm run seed`).
 *
 * The data is 100% fake (faker). Never put real applicant data in here.
 *
 * Why this exists: Milestone 1.2 needs a realistically large table so that
 * EXPLAIN (ANALYZE, BUFFERS) shows the difference between a sequential scan
 * and an index scan. On 20 rows Postgres would just scan the table every time.
 */

const COUNT = Number(process.env.SEED_COUNT ?? 100_000);
const BATCH_SIZE = 1_000;

const PROGRAMS = Object.values(EligibilityProgram);

function randomDateOfBirth(): string {
  // ~2% minors so the UNDER_18 compliance rule (Milestone 3.2) has real cases.
  const minor = faker.number.int({ min: 1, max: 100 }) <= 2;
  const dob = minor
    ? faker.date.birthdate({ min: 5, max: 17, mode: 'age' })
    : faker.date.birthdate({ min: 18, max: 90, mode: 'age' });
  return dob.toISOString().slice(0, 10); // YYYY-MM-DD
}

function buildRow(): Partial<Application> {
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  return {
    // All synthetic rows belong to the seeded default provider.
    providerId: DEFAULT_PROVIDER_ID,
    firstName,
    lastName,
    dateOfBirth: randomDateOfBirth(),
    // ~15% have no email, to exercise the nullable column.
    email:
      faker.number.int({ min: 1, max: 100 }) <= 15
        ? null
        : faker.internet.email({ firstName, lastName }).toLowerCase(),
    phone: `+1${faker.string.numeric({ length: 10, allowLeadingZeros: false })}`,
    addressLine1: faker.location.streetAddress(),
    city: faker.location.city(),
    state: faker.location.state({ abbreviated: true }),
    zipCode: faker.location.zipCode('#####'),
    eligibilityProgram: faker.helpers.arrayElement(PROGRAMS),
    // Weighted so most are freshly submitted but every status is represented.
    status: faker.helpers.weightedArrayElement([
      { weight: 70, value: ApplicationStatus.SUBMITTED },
      { weight: 15, value: ApplicationStatus.IN_REVIEW },
      { weight: 8, value: ApplicationStatus.APPROVED },
      { weight: 7, value: ApplicationStatus.REJECTED },
    ]),
    // Spread createdAt over the last two years so ORDER BY created_at DESC
    // actually has to sort/scan rather than returning rows in insert order.
    createdAt: faker.date.between({
      from: new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1_000),
      to: new Date(),
    }),
  };
}

async function main(): Promise<void> {
  const started = Date.now();
  const ds = await AppDataSource.initialize();
  try {
    console.log(`Truncating applications and seeding ${COUNT} rows...`);
    // CASCADE: compliance_findings has a FK to applications.
    await ds.query('TRUNCATE TABLE "applications" CASCADE');

    const repo = ds.getRepository(Application);
    for (let inserted = 0; inserted < COUNT; inserted += BATCH_SIZE) {
      const size = Math.min(BATCH_SIZE, COUNT - inserted);
      const batch = Array.from({ length: size }, buildRow);
      await repo.insert(batch);
      if ((inserted + size) % 10_000 === 0) {
        console.log(`  ${inserted + size} / ${COUNT}`);
      }
    }

    const total = await repo.count();
    console.log(
      `Done: ${total} rows in ${((Date.now() - started) / 1_000).toFixed(1)}s`,
    );
  } finally {
    await ds.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
