import { ensureTestDatabaseMigrated } from './test-db';

// Runs once before the whole e2e suite: create enroldesk_test (if missing) and
// migrate it to a clean, known schema.
export default async function globalSetup(): Promise<void> {
  await ensureTestDatabaseMigrated();
}
