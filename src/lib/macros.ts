export interface Macros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
}

export type MacroKey = keyof Macros;

export function scaleMacros(m: Macros, factor: number): Macros {
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const g = (n: number) => Math.round(n * f * 10) / 10;
  return {
    calories: Math.round(m.calories * f),
    protein: g(m.protein),
    carbs: g(m.carbs),
    fat: g(m.fat),
    fiber: g(m.fiber),
    sugar: g(m.sugar),
    sodium: Math.round(m.sodium * f),
  };
}

export type MacroStrings = Record<MacroKey, string>;

export const EMPTY_MACRO_STRINGS: MacroStrings = {
  calories: "",
  protein: "",
  carbs: "",
  fat: "",
  fiber: "",
  sugar: "",
  sodium: "",
};

export function parseMacros(s: MacroStrings): Macros {
  const n = (v: string) => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  return {
    calories: Math.round(n(s.calories)),
    protein: n(s.protein),
    carbs: n(s.carbs),
    fat: n(s.fat),
    fiber: n(s.fiber),
    sugar: n(s.sugar),
    sodium: n(s.sodium),
  };
}

export function macroStrings(m: Macros): MacroStrings {
  return {
    calories: String(m.calories),
    protein: String(m.protein),
    carbs: String(m.carbs),
    fat: String(m.fat),
    fiber: String(m.fiber),
    sugar: String(m.sugar),
    sodium: String(m.sodium),
  };
}

export function hasTrace(m: Macros): boolean {
  return m.fiber > 0 || m.sugar > 0 || m.sodium > 0;
}
