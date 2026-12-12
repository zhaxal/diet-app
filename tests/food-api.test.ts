import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/database";
import entriesHandler from "../src/pages/api/entries/index";
import entryIdHandler from "../src/pages/api/entries/[id]";
import copyHandler from "../src/pages/api/entries/copy";
import exportHandler from "../src/pages/api/export";
import favoritesHandler from "../src/pages/api/favorites/index";
import goalsHandler from "../src/pages/api/goals";
import productsHandler from "../src/pages/api/products/index";
import summaryHandler from "../src/pages/api/summary";
import templatesHandler from "../src/pages/api/templates/index";
import templateApplyHandler from "../src/pages/api/templates/[id]/apply";
import trendsHandler from "../src/pages/api/trends";
import weightHandler from "../src/pages/api/weight/index";
import { createTestUser, invokeHandler } from "./helpers";

describe("food, products, weight & export API", () => {
  let cookie = "";

  beforeEach(async () => {
    await db.deleteFrom("user").execute();
    const u = await createTestUser();
    cookie = u.cookie;
  });

  it("creates, updates, copies, summarizes, and exports food entries (with CSV injection protection)", async () => {
    const prodRes = await invokeHandler(productsHandler, {
      method: "POST",
      headers: { cookie },
      body: { name: "Oats", calories: 380, protein: 13, carbs: 66, fat: 7, servingGrams: 50 },
    });
    assert.equal(prodRes.statusCode, 201);
    const prod = prodRes.json<{ product: { id: string; servingSize: number; servingUnit: string } }>().product;
    assert.equal(prod.servingSize, 50);
    assert.equal(prod.servingUnit, "g");

    const createRes = await invokeHandler(entriesHandler, {
      method: "POST",
      headers: { cookie },
      body: {
        name: "=CMD|'/C calc'!A0",
        calories: 380,
        protein: 13,
        mealType: "breakfast",
        productId: prod.id,
        quantityGrams: 100,
        consumedAt: "2026-08-10T09:00:00.000Z",
      },
    });
    assert.equal(createRes.statusCode, 201);
    const entry = createRes.json<{ entry: { id: string; quantity: number; quantityUnit: string } }>().entry;
    assert.equal(entry.quantity, 100);
    assert.equal(entry.quantityUnit, "g");

    const patchRes = await invokeHandler(entryIdHandler, {
      method: "PATCH",
      query: { id: entry.id },
      headers: { cookie },
      body: { calories: 400, quantity: null },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json<{ entry: { calories: number; quantityUnit: null } }>().entry.quantityUnit, null);

    const copyRes = await invokeHandler(copyHandler, {
      method: "POST",
      headers: { cookie },
      body: { from: "2026-08-10", to: "2026-08-11" },
    });
    assert.equal(copyRes.statusCode, 200);
    assert.equal(copyRes.json<{ copied: number }>().copied, 1);

    const sumRes = await invokeHandler(summaryHandler, {
      method: "GET",
      query: { date: "2026-08-11" },
      headers: { cookie },
    });
    assert.equal(sumRes.json<{ total: { calories: number } }>().total.calories, 400);

    const csvRes = await invokeHandler(exportHandler, {
      method: "GET",
      query: { format: "csv" },
      headers: { cookie },
    });
    assert.equal(csvRes.statusCode, 200);
    assert.ok(csvRes.body.includes("'=CMD|'/C calc'!A0"));
  });

  it("handles weight canonical kg conversion, goals, templates, favorites, and trends", async () => {
    const gRes = await invokeHandler(goalsHandler, {
      method: "PUT",
      headers: { cookie },
      body: { dailyCalories: 2400, weightUnit: "lb", timezone: "UTC" },
    });
    assert.equal(gRes.statusCode, 200);

    const wRes = await invokeHandler(weightHandler, {
      method: "POST",
      headers: { cookie },
      body: { weight: 176.37, unit: "lb" },
    });
    assert.equal(wRes.statusCode, 201);
    assert.equal(wRes.json<{ log: { weight: number; enteredUnit: string } }>().log.weight, 176.37);

    const favRes = await invokeHandler(favoritesHandler, {
      method: "POST",
      headers: { cookie },
      body: { name: "Black Coffee", calories: 5, mealType: "breakfast" },
    });
    assert.equal(favRes.statusCode, 201);

    const tplRes = await invokeHandler(templatesHandler, {
      method: "POST",
      headers: { cookie },
      body: {
        name: "Morning",
        items: [{ name: "Eggs", calories: 210, mealType: "breakfast" }],
      },
    });
    assert.equal(tplRes.statusCode, 201);
    const tplId = tplRes.json<{ template: { id: string } }>().template.id;

    const applyRes = await invokeHandler(templateApplyHandler, {
      method: "POST",
      query: { id: tplId },
      headers: { cookie },
      body: { date: "2026-08-15" },
    });
    assert.equal(applyRes.statusCode, 200);
    assert.equal(applyRes.json<{ added: number }>().added, 1);

    const trendsRes = await invokeHandler(trendsHandler, {
      method: "GET",
      query: { days: "all" },
      headers: { cookie },
    });
    assert.equal(trendsRes.statusCode, 200);
    assert.ok(trendsRes.json<{ weight: Array<{ value: number }> }>().weight.length >= 1);
  });
});
