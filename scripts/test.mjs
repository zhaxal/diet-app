import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempDir = mkdtempSync(join(tmpdir(), "rationd-test-"));
const templateDb = join(tempDir, "template.db");
const env = {
  ...process.env,
  DATABASE_URL: `file:${templateDb}`,
  BETTER_AUTH_SECRET: "test-only-secret-32-chars-minimum",
};

try {
  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { env, stdio: "inherit" });

  const requested = process.argv.slice(2);
  const files =
    requested.length > 0
      ? requested
      : readdirSync("tests")
          .filter((f) => f.endsWith(".test.ts"))
          .sort()
          .map((f) => join("tests", f));

  const run = spawnSync(
    process.execPath,
    ["--import", "tsx", "--import", "./tests/setup.mjs", "--test", ...files],
    {
      env: { ...env, TEST_DB_TEMPLATE: templateDb, TEST_DB_DIR: tempDir },
      stdio: "inherit",
    },
  );

  process.exitCode = run.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
