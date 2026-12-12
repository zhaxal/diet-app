import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";
import type { DB } from "@/types/db";

export function resolveSqlitePath(rawUrl = process.env.DATABASE_URL || "file:./dev.db"): string {
  if (rawUrl === ":memory:" || rawUrl === "file::memory:") {
    return ":memory:";
  }
  const stripped = rawUrl.startsWith("file:") ? rawUrl.slice(5) : rawUrl;
  return path.resolve(stripped);
}

const dbPath = resolveSqlitePath();
if (dbPath !== ":memory:") {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
sqlite.pragma("busy_timeout = 5000");

export const dialect = new SqliteDialect({
  database: sqlite,
});

export const db = new Kysely<DB>({
  dialect,
});
