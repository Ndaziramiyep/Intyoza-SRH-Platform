// Runs the test suite against TEST_DATABASE_URL, never against the shared DATABASE_URL.
// The tests delete rows (deleteMany), so they must only ever touch a throwaway database,
// for example a Neon branch made for testing.
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) {
  console.error('Refusing to run tests: TEST_DATABASE_URL is not set.');
  console.error('The tests delete data. Point TEST_DATABASE_URL at a separate test database (e.g. a Neon branch).');
  process.exit(1);
}
if (testUrl === process.env.DATABASE_URL) {
  console.error('Refusing to run tests: TEST_DATABASE_URL is the same as DATABASE_URL (the shared database).');
  process.exit(1);
}

const files = readdirSync('tests')
  .filter((name) => name.endsWith('.test.js'))
  .map((name) => `tests/${name}`);

// dotenv does not override variables that are already set, so the app inside the tests uses the test DB.
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...process.argv.slice(2), ...files], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: testUrl, NODE_ENV: 'test' },
});
process.exit(result.status ?? 1);
