import { copyFileSync } from "node:fs";
import { join } from "node:path";

const template = process.env.TEST_DB_TEMPLATE;
const dir = process.env.TEST_DB_DIR;

if (!template || !dir) {
  throw new Error("Run tests via `npm test` so each worker gets an isolated SQLite DB.");
}

const dbPath = join(dir, `test-${process.pid}.db`);
copyFileSync(template, dbPath);

process.env.DATABASE_URL = `file:${dbPath}`;
process.env.BETTER_AUTH_SECRET = "test-only-secret-32-chars-minimum";
delete process.env.INVITE_CODE;
