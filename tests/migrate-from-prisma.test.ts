import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import { migrateFromPrisma } from "../scripts/migrate-from-prisma";
import { db } from "../src/database";
import loginHandler from "../src/pages/api/auth/login";
import mcpHandler from "../src/pages/api/mcp";
import { invokeHandler } from "./helpers";

describe("migrate-from-prisma", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "prisma-mig-"));

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("migrates all 10 Prisma tables and preserves bcrypt login & MCP apiKey", async () => {
    const srcDb = path.join(tempDir, "old-prisma.db");
    const dstDb = path.join(tempDir, "new-kysely.db");

    const src = new Database(srcDb);
    const hash = await bcrypt.hash("legacyPass99!", 10);
    const epochMs = Date.parse("2026-08-01T10:00:00.000Z");

    src.exec(`
      CREATE TABLE "User" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "email" TEXT NOT NULL UNIQUE,
        "passwordHash" TEXT NOT NULL,
        "tokenVersion" INTEGER NOT NULL DEFAULT 0,
        "apiKey" TEXT NOT NULL UNIQUE,
        "dailyCalories" INTEGER,
        "dailyProtein" REAL,
        "dailyCarbs" REAL,
        "dailyFat" REAL,
        "dailyFiber" REAL,
        "dailySugar" REAL,
        "dailySodium" REAL,
        "weightUnit" TEXT NOT NULL DEFAULT 'kg',
        "timezone" TEXT NOT NULL DEFAULT 'UTC',
        "sex" TEXT,
        "birthYear" INTEGER,
        "heightCm" REAL,
        "createdAt" DATETIME NOT NULL
      );
      CREATE TABLE "Product" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "brand" TEXT,
        "barcode" TEXT,
        "basis" TEXT NOT NULL DEFAULT '100g',
        "calories" REAL NOT NULL,
        "protein" REAL NOT NULL DEFAULT 0,
        "carbs" REAL NOT NULL DEFAULT 0,
        "fat" REAL NOT NULL DEFAULT 0,
        "fiber" REAL NOT NULL DEFAULT 0,
        "sugar" REAL NOT NULL DEFAULT 0,
        "sodium" REAL NOT NULL DEFAULT 0,
        "servingSize" REAL,
        "servingUnit" TEXT,
        "source" TEXT NOT NULL DEFAULT 'manual',
        "createdAt" DATETIME NOT NULL,
        "updatedAt" DATETIME NOT NULL
      );
      CREATE TABLE "MealTemplate" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "items" TEXT NOT NULL,
        "createdAt" DATETIME NOT NULL
      );
      CREATE TABLE "WeightLog" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "weight" REAL NOT NULL,
        "unit" TEXT NOT NULL DEFAULT 'kg',
        "loggedAt" DATETIME NOT NULL,
        "createdAt" DATETIME NOT NULL
      );
      CREATE TABLE "Favorite" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "calories" INTEGER NOT NULL,
        "protein" REAL NOT NULL DEFAULT 0,
        "carbs" REAL NOT NULL DEFAULT 0,
        "fat" REAL NOT NULL DEFAULT 0,
        "fiber" REAL NOT NULL DEFAULT 0,
        "sugar" REAL NOT NULL DEFAULT 0,
        "sodium" REAL NOT NULL DEFAULT 0,
        "mealType" TEXT,
        "createdAt" DATETIME NOT NULL
      );
      CREATE TABLE "FoodEntry" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "calories" INTEGER NOT NULL,
        "protein" REAL NOT NULL DEFAULT 0,
        "carbs" REAL NOT NULL DEFAULT 0,
        "fat" REAL NOT NULL DEFAULT 0,
        "fiber" REAL NOT NULL DEFAULT 0,
        "sugar" REAL NOT NULL DEFAULT 0,
        "sodium" REAL NOT NULL DEFAULT 0,
        "mealType" TEXT NOT NULL,
        "productId" TEXT,
        "quantity" REAL,
        "quantityUnit" TEXT,
        "source" TEXT NOT NULL DEFAULT 'ui',
        "consumedAt" DATETIME NOT NULL,
        "createdAt" DATETIME NOT NULL
      );
      CREATE TABLE "Workout" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "date" DATETIME NOT NULL,
        "title" TEXT NOT NULL DEFAULT 'Workout',
        "rawNote" TEXT NOT NULL,
        "notes" TEXT,
        "source" TEXT NOT NULL DEFAULT 'ui',
        "createdAt" DATETIME NOT NULL,
        "updatedAt" DATETIME NOT NULL
      );
      CREATE TABLE "Exercise" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "userId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "normalized" TEXT NOT NULL,
        "muscleGroup" TEXT,
        "createdAt" DATETIME NOT NULL,
        "updatedAt" DATETIME NOT NULL
      );
      CREATE TABLE "WorkoutExercise" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "workoutId" TEXT NOT NULL,
        "exerciseId" TEXT NOT NULL,
        "order" INTEGER NOT NULL DEFAULT 0,
        "notes" TEXT
      );
      CREATE TABLE "WorkoutSet" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "workoutExerciseId" TEXT NOT NULL,
        "setNumber" INTEGER NOT NULL,
        "weight" REAL NOT NULL,
        "unit" TEXT NOT NULL DEFAULT 'kg',
        "reps" INTEGER NOT NULL,
        "isWarmup" BOOLEAN NOT NULL DEFAULT 0,
        "isBodyweight" BOOLEAN NOT NULL DEFAULT 0,
        "rpe" REAL,
        "notes" TEXT,
        "createdAt" DATETIME NOT NULL
      );
    `);

    src
      .prepare(
        `INSERT INTO "User" ("id","email","passwordHash","apiKey","dailyCalories","weightUnit","timezone","createdAt") VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run("u1", "migrated@example.com", hash, "legacyapikey1234567890abcdef1234", 2300, "kg", "UTC", epochMs);
    src
      .prepare(
        `INSERT INTO "Product" ("id","userId","name","calories","protein","carbs","fat","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run("p1", "u1", "Skyr", 65, 11, 4, 0.2, epochMs, epochMs);
    src
      .prepare(
        `INSERT INTO "FoodEntry" ("id","userId","name","calories","protein","mealType","productId","quantity","quantityUnit","consumedAt","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run("e1", "u1", "Skyr", 130, 22, "breakfast", "p1", 200, "g", epochMs, epochMs);
    src
      .prepare(
        `INSERT INTO "WeightLog" ("id","userId","weight","unit","loggedAt","createdAt") VALUES (?,?,?,?,?,?)`,
      )
      .run("w1", "u1", 75.5, "kg", epochMs, epochMs);
    src
      .prepare(
        `INSERT INTO "Workout" ("id","userId","date","title","rawNote","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?)`,
      )
      .run("wk1", "u1", epochMs, "Push", "Bench Press\n- 80kg x 8", epochMs, epochMs);
    src
      .prepare(
        `INSERT INTO "Exercise" ("id","userId","name","normalized","muscleGroup","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?)`,
      )
      .run("ex1", "u1", "Bench Press", "bench press", "Chest", epochMs, epochMs);
    src
      .prepare(
        `INSERT INTO "WorkoutExercise" ("id","workoutId","exerciseId","order") VALUES (?,?,?,?)`,
      )
      .run("we1", "wk1", "ex1", 0);
    src
      .prepare(
        `INSERT INTO "WorkoutSet" ("id","workoutExerciseId","setNumber","weight","unit","reps","isWarmup","isBodyweight","createdAt") VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run("ws1", "we1", 1, 80, "kg", 8, 0, 0, epochMs);
    src.close();

    // Run migration twice to confirm idempotency
    const r1 = await migrateFromPrisma(srcDb, dstDb);
    const r2 = await migrateFromPrisma(srcDb, dstDb);
    assert.equal(r1.users, 1);
    assert.equal(r1.foodEntries, 1);
    assert.equal(r1.workoutSets, 1);
    assert.equal(r2.users, 1);

    // Also migrate into active test DB so we can verify live login + MCP handler
    const activeDbPath = process.env.DATABASE_URL!.replace(/^file:/, "");
    await migrateFromPrisma(srcDb, activeDbPath);

    const row = await db.selectFrom("user").selectAll().where("id", "=", "u1").executeTakeFirst();
    assert.equal(row?.email, "migrated@example.com");

    const loginRes = await invokeHandler(loginHandler, {
      method: "POST",
      body: { email: "migrated@example.com", password: "legacyPass99!" },
    });
    assert.equal(loginRes.statusCode, 200);

    const mcpRes = await invokeHandler(mcpHandler, {
      method: "POST",
      query: { key: "legacyapikey1234567890abcdef1234" },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_summary", arguments: { date: "2026-08-01" } },
      },
    });
    const text = mcpRes.json<{ result: { content: Array<{ text: string }> } }>().result.content[0].text;
    assert.ok(text.includes("130 kcal"));
  });
});
