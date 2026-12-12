import type { Macros } from "./macros";

export const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealType = (typeof MEALS)[number];

export function isMealType(v: unknown): v is MealType {
  return typeof v === "string" && (MEALS as readonly string[]).includes(v);
}

export function mealForNow(now: Date = new Date()): MealType {
  const h = now.getHours();
  if (h < 10) return "breakfast";
  if (h < 15) return "lunch";
  if (h < 21) return "dinner";
  return "snack";
}

export const WEIGHT_UNITS = ["kg", "lb"] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

const LB_IN_KG = 0.45359237;
export const BODY_WEIGHT_DECIMALS = 2;

export function isWeightUnit(v: unknown): v is WeightUnit {
  return typeof v === "string" && (WEIGHT_UNITS as readonly string[]).includes(v);
}

export function toKg(value: number, unit: WeightUnit): number {
  return unit === "lb" ? value * LB_IN_KG : value;
}

export function fromKg(kg: number, unit: WeightUnit, decimals = 1): number {
  const v = unit === "lb" ? kg / LB_IN_KG : kg;
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export const QUANTITY_UNITS = ["g", "oz", "ml", "floz", "serving"] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export const SERVING_UNITS = ["g", "oz", "ml", "floz"] as const;
export type ServingUnit = (typeof SERVING_UNITS)[number];

export type Basis = "100g" | "100ml";

const MASS_IN_G: Record<string, number> = { g: 1, oz: 28.349523125 };
const VOLUME_IN_ML: Record<string, number> = { ml: 1, floz: 29.5735295625 };

export const isMassUnit = (u: string) => u in MASS_IN_G;
export const isVolumeUnit = (u: string) => u in VOLUME_IN_ML;

export function isQuantityUnit(v: unknown): v is QuantityUnit {
  return typeof v === "string" && (QUANTITY_UNITS as readonly string[]).includes(v);
}

export function isServingUnit(v: unknown): v is ServingUnit {
  return typeof v === "string" && (SERVING_UNITS as readonly string[]).includes(v);
}

export const baseUnitFor = (basis: Basis): "g" | "ml" => (basis === "100ml" ? "ml" : "g");

export function unitLabel(unit: QuantityUnit | ServingUnit): string {
  return unit === "floz" ? "fl oz" : unit;
}

export function formatQuantity(amount: number, unit: QuantityUnit | ServingUnit): string {
  const n = Math.round(amount * 100) / 100;
  if (unit === "serving") return `${n} ${n === 1 ? "serving" : "servings"}`;
  if (unit === "floz") return `${n} fl oz`;
  return `${n}${unit}`;
}

export function toBase(
  quantity: number,
  unit: QuantityUnit,
  basis: Basis,
  serving?: { size: number; unit: ServingUnit } | null,
): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const base = baseUnitFor(basis);

  if (unit === "serving") {
    if (!serving || !(serving.size > 0)) return null;
    const per = toBase(serving.size, serving.unit, basis, null);
    return per === null ? null : per * quantity;
  }

  if (base === "g") {
    if (!isMassUnit(unit)) return null;
    return quantity * MASS_IN_G[unit];
  }
  if (!isVolumeUnit(unit)) return null;
  return quantity * VOLUME_IN_ML[unit];
}

export function unitsFor(basis: Basis, hasServing: boolean): QuantityUnit[] {
  const base: QuantityUnit[] = basis === "100ml" ? ["ml", "floz"] : ["g", "oz"];
  return hasServing ? [...base, "serving"] : base;
}

export function normaliseQuantity(input: {
  quantity?: number | null;
  quantityUnit?: QuantityUnit | null;
  quantityGrams?: number | null;
}): { quantity: number | null; quantityUnit: QuantityUnit | null } {
  if (input.quantity != null) {
    return { quantity: input.quantity, quantityUnit: input.quantityUnit ?? "g" };
  }
  if (input.quantityGrams != null) {
    return { quantity: input.quantityGrams, quantityUnit: "g" };
  }
  return { quantity: null, quantityUnit: null };
}

export function normaliseServing(
  input: {
    servingSize?: number | null;
    servingUnit?: ServingUnit | null;
    servingGrams?: number | null;
  },
  basis: Basis,
): { servingSize: number | null; servingUnit: ServingUnit | null } {
  if (input.servingSize != null) {
    return {
      servingSize: input.servingSize,
      servingUnit: input.servingUnit ?? baseUnitFor(basis),
    };
  }
  if (input.servingGrams != null) {
    return { servingSize: input.servingGrams, servingUnit: baseUnitFor(basis) };
  }
  return { servingSize: null, servingUnit: null };
}

export type Dimension = "mass" | "volume" | "serving";

export function dimensionOf(unit: QuantityUnit): Dimension {
  if (isMassUnit(unit)) return "mass";
  if (isVolumeUnit(unit)) return "volume";
  return "serving";
}

export function comparableUnits(unit: QuantityUnit): QuantityUnit[] {
  const d = dimensionOf(unit);
  return d === "mass" ? ["g", "oz"] : d === "volume" ? ["ml", "floz"] : ["serving"];
}

function canonical(
  amount: number,
  unit: QuantityUnit,
  serving?: { size: number; unit: ServingUnit } | null,
): { dim: Dimension; value: number } | null {
  if (unit === "serving") {
    if (!serving || !(serving.size > 0)) return { dim: "serving", value: amount };
    const inner = canonical(serving.size, serving.unit, null);
    return inner ? { dim: inner.dim, value: inner.value * amount } : null;
  }
  if (isMassUnit(unit)) return { dim: "mass", value: amount * MASS_IN_G[unit] };
  if (isVolumeUnit(unit)) return { dim: "volume", value: amount * VOLUME_IN_ML[unit] };
  return null;
}

export function scaleFactor(
  want: { amount: number; unit: QuantityUnit },
  per: { amount: number; unit: QuantityUnit },
  serving?: { size: number; unit: ServingUnit } | null,
): number | null {
  if (!Number.isFinite(want.amount) || want.amount <= 0) return null;
  if (!Number.isFinite(per.amount) || per.amount <= 0) return null;
  const a = canonical(want.amount, want.unit, serving);
  const b = canonical(per.amount, per.unit, serving);
  if (!a || !b || a.dim !== b.dim) return null;
  return a.value / b.value;
}

export function parseStrictNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export type { Macros };
