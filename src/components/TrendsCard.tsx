import { useEffect, useState } from "react";
import Meter from "./Meter";
import { BarChart, LineChart } from "./MiniChart";
import { MEALS, type WeightUnit } from "@/lib/units";

interface TrendsDay {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  count: number;
}

interface TrendsResponse {
  days: number;
  from: string;
  to: string;
  nutrition: TrendsDay[];
  weight: Array<{ date: string; value: number }>;
  meals: Record<string, { calories: number; count: number }>;
}

interface TrendsCardProps {
  weightUnit: WeightUnit;
  goals: {
    dailyCalories: number | null;
    dailyProtein: number | null;
    dailyCarbs: number | null;
    dailyFat: number | null;
    dailyFiber: number | null;
    dailySugar: number | null;
    dailySodium: number | null;
  };
}

export default function TrendsCard({ weightUnit, goals }: TrendsCardProps) {
  const [range, setRange] = useState<"7" | "30" | "90" | "all">("30");
  const [metric, setMetric] = useState<"calories" | "protein" | "weight">("calories");
  const [data, setData] = useState<TrendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<TrendsDay | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/trends?days=${range}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed to load trends"))))
      .then((json: TrendsResponse) => {
        if (!active) return;
        setData(json);
        setSelectedDay(null);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range]);

  if (loading) {
    return <div className="py-6 text-center text-xs text-ink-faint">Loading trends…</div>;
  }

  if (!data) {
    return <div className="py-6 text-center text-xs text-over">Failed to load trends.</div>;
  }

  const loggedDays = data.nutrition.filter((d) => d.count > 0);
  const avg = (key: keyof Omit<TrendsDay, "date" | "count">) =>
    loggedDays.length > 0
      ? loggedDays.reduce((sum, d) => sum + d[key], 0) / loggedDays.length
      : 0;

  const avgCalories = Math.round(avg("calories"));
  const firstWeight = data.weight[0]?.value;
  const lastWeight = data.weight[data.weight.length - 1]?.value;
  const weightDelta =
    firstWeight !== undefined && lastWeight !== undefined
      ? Math.round((lastWeight - firstWeight) * 100) / 100
      : null;

  const chartPoints =
    metric === "weight"
      ? data.weight.map((w) => ({ label: w.date, value: w.value }))
      : data.nutrition.map((d) => ({
          label: d.date,
          value: metric === "calories" ? d.calories : Math.round(d.protein * 10) / 10,
        }));

  const vals = chartPoints.map((p) => p.value).filter((v) => v > 0);
  const minVal = vals.length ? Math.min(...vals) : 0;
  const maxVal = vals.length ? Math.max(...vals) : 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const medVal = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;

  const totalMealCalories = Object.values(data.meals).reduce((s, m) => s + m.calories, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded border border-line bg-panel-2 p-0.5">
          {(["7", "30", "90", "all"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`cell-btn px-2 py-1 text-2xs uppercase tracking-wider rounded-sm cursor-pointer ${
                range === r ? "bg-panel text-ink font-semibold" : "text-ink-dim"
              }`}
            >
              {r === "all" ? "All" : `${r}d`}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded border border-line bg-panel-2 p-0.5">
          {(["calories", "protein", "weight"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              className={`cell-btn px-2 py-1 text-2xs uppercase tracking-wider rounded-sm cursor-pointer ${
                metric === m ? "bg-panel text-ink font-semibold" : "text-ink-dim"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 border border-line rounded p-2.5 bg-panel-2">
        <div>
          <div className="text-2xs uppercase tracking-wider text-ink-faint">Logged</div>
          <div className="num text-sm font-semibold">
            {loggedDays.length} / {data.days}d
          </div>
        </div>
        <div>
          <div className="text-2xs uppercase tracking-wider text-ink-faint">Avg kcal</div>
          <div className="num text-sm font-semibold">{avgCalories}</div>
        </div>
        <div>
          <div className="text-2xs uppercase tracking-wider text-ink-faint">Weight Δ</div>
          <div className="num text-sm font-semibold">
            {weightDelta !== null
              ? `${weightDelta > 0 ? "+" : ""}${weightDelta} ${weightUnit}`
              : "—"}
          </div>
        </div>
      </div>

      <div>
        {chartPoints.length === 0 ? (
          <div className="py-6 text-center text-xs text-ink-faint">No data in this window.</div>
        ) : metric === "weight" ? (
          <LineChart data={chartPoints} height={96} />
        ) : (
          <BarChart
            data={chartPoints}
            reference={metric === "calories" ? goals.dailyCalories : goals.dailyProtein}
            height={96}
          />
        )}
        <div className="mt-1.5 flex items-center justify-between text-2xs text-ink-faint num">
          <span>min {minVal}</span>
          <span>med {medVal}</span>
          <span>max {maxVal}</span>
        </div>
      </div>

      {data.nutrition.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-2xs uppercase tracking-wider text-ink-faint">
            Calendar adherence {selectedDay ? `· ${selectedDay.date}: ${selectedDay.calories} kcal` : ""}
          </div>
          <div className="flex flex-wrap gap-1">
            {data.nutrition.slice(-90).map((d) => {
              const goal = goals.dailyCalories;
              let bg = "var(--line-soft)";
              if (d.count > 0) {
                if (goal && d.calories > goal * 1.05) bg = "var(--over)";
                else if (goal && d.calories >= goal * 0.8) bg = "var(--ok)";
                else bg = "var(--accent)";
              }
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  title={`${d.date}: ${d.calories} kcal (${d.count} entries)`}
                  aria-label={`${d.date}: ${d.calories} kcal`}
                  className="cell-btn h-3 w-3 rounded-[2px] cursor-pointer"
                  style={{
                    background: bg,
                    outline: selectedDay?.date === d.date ? "1px solid var(--ink)" : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-2 pt-2 border-t border-line-soft">
        <div className="text-2xs uppercase tracking-wider text-ink-faint">Average logged day</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Meter label="Calories" value={avg("calories")} goal={goals.dailyCalories} unit="kcal" />
          <Meter label="Protein" value={avg("protein")} goal={goals.dailyProtein} unit="g" bound="min" />
          <Meter label="Carbs" value={avg("carbs")} goal={goals.dailyCarbs} unit="g" />
          <Meter label="Fat" value={avg("fat")} goal={goals.dailyFat} unit="g" />
        </div>
      </div>

      {totalMealCalories > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-line-soft">
          <div className="text-2xs uppercase tracking-wider text-ink-faint">By meal</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MEALS.map((m) => {
              const slot = data.meals[m] ?? { calories: 0, count: 0 };
              const pct = Math.round((slot.calories / totalMealCalories) * 100);
              return (
                <div key={m} className="panel bg-panel-2 px-2 py-1.5">
                  <div className="text-2xs uppercase tracking-wider text-ink-faint">{m}</div>
                  <div className="num text-xs font-semibold">
                    {pct}% <span className="text-ink-faint font-normal">({slot.count})</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
