import 'dotenv/config';
import { getTestDatabaseUrl } from './test-db';

// Runs in each worker before the app module loads, so the Nest app boots against
// the test database and stays quiet.
process.env.DATABASE_URL = getTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
