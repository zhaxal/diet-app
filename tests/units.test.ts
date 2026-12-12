import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resizePortion, restateAmount } from "../src/lib/entry-portion";
import { scaleMacros } from "../src/lib/macros";
import { fromKg, scaleFactor, toBase, toKg } from "../src/lib/units";

describe("units & macros", () => {
  it("converts kg <-> lb accurately", () => {
    const kg = toKg(165, "lb");
    assert.equal(fromKg(kg, "lb", 2), 165);
    assert.equal(fromKg(80.25, "kg", 2), 80.25);
  });

  it("rejects incompatible mass vs volume conversions", () => {
    assert.equal(toBase(200, "ml", "100g"), null);
    assert.equal(toBase(200, "g", "100ml"), null);
    assert.equal(toBase(1, "serving", "100g", null), null);
    assert.equal(toBase(2, "serving", "100g", { size: 30, unit: "g" }), 60);
  });

  it("scales macros with integer kcal/sodium and 1-decimal grams", () => {
    const scaled = scaleMacros(
      { calories: 100, protein: 10.2, carbs: 12.3, fat: 3.1, fiber: 2, sugar: 1, sodium: 250 },
      1.5,
    );
    assert.deepEqual(scaled, {
      calories: 150,
      protein: 15.3,
      carbs: 18.5,
      fat: 4.7,
      fiber: 3,
      sugar: 1.5,
      sodium: 375,
    });
  });

  it("resizes entry portions and restates units", () => {
    const resized = resizePortion(
      {
        calories: 200,
        protein: 20,
        carbs: 10,
        fat: 8,
        fiber: 2,
        sugar: 1,
        sodium: 100,
        quantity: 100,
        quantityUnit: "g",
      },
      150,
      "g",
    );
    assert.equal(resized?.calories, 300);
    assert.equal(resized?.protein, 30);
    assert.equal(scaleFactor({ amount: 1, unit: "oz" }, { amount: 100, unit: "g" }) !== null, true);
    assert.equal(Number(restateAmount("28.349523125", "g", "oz")), 1);
  });
});
