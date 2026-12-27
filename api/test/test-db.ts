import 'dotenv/config';
import { DataSource } from 'typeorm';
import { Application } from '../src/applications/application.entity';
import { ComplianceFinding } from '../src/compliance/compliance-finding.entity';
import { Provider } from '../src/providers/provider.entity';
import { AuditEvent } from '../src/audit/audit-event.entity';
import { OutboxEvent } from '../src/events/outbox-event.entity';
import { CreateApplications1796404826753 } from '../src/migrations/1796404826753-CreateApplications';
import { AddApplicationsStatusCreatedAtIndex1796404900000 } from '../src/migrations/1796404900000-AddApplicationsStatusCreatedAtIndex';
import { CreateComplianceFindings1796920000000 } from '../src/migrations/1796920000000-CreateComplianceFindings';
import { CreateProvidersAndAddProviderId1797000000000 } from '../src/migrations/1797000000000-CreateProvidersAndAddProviderId';
import { ProviderIdNotNullAndIndexes1797100000000 } from '../src/migrations/1797100000000-ProviderIdNotNullAndIndexes';
import { EnableRowLevelSecurity1797200000000 } from '../src/migrations/1797200000000-EnableRowLevelSecurity';
import { CreateAuditEvents1797300000000 } from '../src/migrations/1797300000000-CreateAuditEvents';
import { CreateOutboxEvents1797400000000 } from '../src/migrations/1797400000000-CreateOutboxEvents';
import { AddExternalFindingEnums1797500000000 } from '../src/migrations/1797500000000-AddExternalFindingEnums';

const TEST_DB_NAME = 'enroldesk_test';

function requireBaseUrl(): string {
  const base = process.env.DATABASE_URL;
  if (!base) {
    throw new Error('DATABASE_URL must be set (api/.env) to run e2e tests');
  }
  return base;
}

/** Return `url` with its database name swapped for `dbName`. */
function swapDatabase(url: string, dbName: string): string {
  return url.replace(/\/[^/?]+(\?.*)?$/, `/${dbName}$1`);
}

/**
 * The test database URL: the real DATABASE_URL with its db name swapped to
 * `enroldesk_test`. This reuses the real host/credentials rather than needing a
 * second secret, and guarantees we never run destructive tests against the dev
 * database.
 */
export function getTestDatabaseUrl(): string {
  return swapDatabase(requireBaseUrl(), TEST_DB_NAME);
}

function testDataSource(): DataSource {
  return new DataSource({
    type: 'postgres',
    url: getTestDatabaseUrl(),
    entities: [
      Application,
      ComplianceFinding,
      Provider,
      AuditEvent,
      OutboxEvent,
    ],
    migrations: [
      CreateApplications1796404826753,
      AddApplicationsStatusCreatedAtIndex1796404900000,
      CreateComplianceFindings1796920000000,
      CreateProvidersAndAddProviderId1797000000000,
      ProviderIdNotNullAndIndexes1797100000000,
      EnableRowLevelSecurity1797200000000,
      CreateAuditEvents1797300000000,
      CreateOutboxEvents1797400000000,
      AddExternalFindingEnums1797500000000,
    ],
    synchronize: false,
  });
}

/**
 * Create `enroldesk_test` if it doesn't exist and run all migrations against it.
 * Idempotent, so it's safe to call from a global setup once per run.
 */
export async function ensureTestDatabaseMigrated(): Promise<void> {
  // Connect to the maintenance `postgres` db to create the test db if needed.
  const admin = new DataSource({
    type: 'postgres',
    url: swapDatabase(requireBaseUrl(), 'postgres'),
  });
  await admin.initialize();
  try {
    const exists: unknown[] = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DB_NAME],
    );
    if (exists.length === 0) {
      await admin.query(`CREATE DATABASE ${TEST_DB_NAME}`);
    }
  } finally {
    await admin.destroy();
  }

  const ds = testDataSource();
  await ds.initialize();
  try {
    await ds.runMigrations();
  } finally {
    await ds.destroy();
  }
}
