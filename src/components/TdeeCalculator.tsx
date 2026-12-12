import { useState } from "react";
import type { WeightUnit } from "@/lib/units";

interface TdeeCalculatorProps {
  weightUnit: WeightUnit;
  initialWeight: number | null;
  initialSex: string | null;
  initialBirthYear: number | null;
  initialHeightCm: number | null;
  onApply: (targets: {
    dailyCalories: number;
    dailyProtein: number;
    dailyCarbs: number;
    dailyFat: number;
    sex: "male" | "female";
    birthYear: number;
    heightCm: number;
  }) => void;
}

const ACTIVITIES = [
  { label: "Sedentary (desk job)", factor: 1.2 },
  { label: "Light (1–3 days/wk)", factor: 1.375 },
  { label: "Moderate (3–5 days/wk)", factor: 1.55 },
  { label: "Active (6–7 days/wk)", factor: 1.725 },
  { label: "Athlete (2×/day)", factor: 1.9 },
];

export default function TdeeCalculator({
  weightUnit,
  initialWeight,
  initialSex,
  initialBirthYear,
  initialHeightCm,
  onApply,
}: TdeeCalculatorProps) {
  const currentYear = new Date().getFullYear();
  const [sex, setSex] = useState<"male" | "female">(
    initialSex === "female" ? "female" : "male",
  );
  const [age, setAge] = useState(
    initialBirthYear ? String(Math.max(15, currentYear - initialBirthYear)) : "28",
  );
  const [heightCm, setHeightCm] = useState(
    initialHeightCm ? String(initialHeightCm) : "175",
  );
  const [weight, setWeight] = useState(
    initialWeight ? String(initialWeight) : weightUnit === "lb" ? "165" : "75",
  );
  const [activity, setActivity] = useState(1.55);
  const [goalDelta, setGoalDelta] = useState(0);

  const wNum = parseFloat(weight) || 0;
  const weightKg = weightUnit === "lb" ? wNum * 0.45359237 : wNum;
  const hNum = parseFloat(heightCm) || 0;
  const aNum = parseInt(age, 10) || 25;

  const valid = weightKg > 20 && hNum >= 100 && aNum >= 12 && aNum <= 100;
  const bmr =
    sex === "male"
      ? 10 * weightKg + 6.25 * hNum - 5 * aNum + 5
      : 10 * weightKg + 6.25 * hNum - 5 * aNum - 161;
  const tdee = Math.round(bmr * activity);
  const targetCalories = Math.max(1200, Math.round((tdee + goalDelta) / 10) * 10);
  const protein = Math.round(weightKg * 1.8);
  const fat = Math.round((targetCalories * 0.25) / 9);
  const carbs = Math.max(0, Math.round((targetCalories - protein * 4 - fat * 9) / 4));

  return (
    <div className="panel bg-panel-2 p-3 space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Sex</label>
          <select
            value={sex}
            onChange={(e) => setSex(e.target.value as "male" | "female")}
            className="field w-full"
          >
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Age</label>
          <input
            type="number"
            value={age}
            onChange={(e) => setAge(e.target.value)}
            className="field num w-full"
          />
        </div>
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Height (cm)</label>
          <input
            type="number"
            value={heightCm}
            onChange={(e) => setHeightCm(e.target.value)}
            className="field num w-full"
          />
        </div>
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
            Weight ({weightUnit})
          </label>
          <input
            type="number"
            step="0.1"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            className="field num w-full"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Activity</label>
          <select
            value={activity}
            onChange={(e) => setActivity(Number(e.target.value))}
            className="field w-full"
          >
            {ACTIVITIES.map((a) => (
              <option key={a.factor} value={a.factor}>
                {a.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Goal</label>
          <select
            value={goalDelta}
            onChange={(e) => setGoalDelta(Number(e.target.value))}
            className="field w-full"
          >
            <option value={-500}>Lose weight (−500 kcal)</option>
            <option value={0}>Maintain (TDEE)</option>
            <option value={300}>Gain muscle (+300 kcal)</option>
          </select>
        </div>
      </div>

      {valid && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line-soft">
          <div className="text-xs text-ink-dim">
            Est. TDEE <span className="num text-ink font-semibold">{tdee}</span> · Target{" "}
            <span className="num text-accent font-semibold">{targetCalories} kcal</span>{" "}
            <span className="num text-ink-faint">
              (P {protein}g · C {carbs}g · F {fat}g)
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onApply({
                dailyCalories: targetCalories,
                dailyProtein: protein,
                dailyCarbs: carbs,
                dailyFat: fat,
                sex,
                birthYear: currentYear - aNum,
                heightCm: hNum,
              })
            }
            className="btn btn-primary"
          >
            Apply to goals
          </button>
        </div>
      )}
    </div>
  );
}
