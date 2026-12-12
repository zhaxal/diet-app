interface MeterFillProps {
  fraction: number;
  over?: boolean;
  className?: string;
}

export function MeterFill({ fraction, over = false, className = "" }: MeterFillProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return (
    <div
      className={`h-full origin-left transition-transform duration-300 ${className}`}
      style={{
        transform: `scaleX(${clamped})`,
        background: over ? "var(--over)" : "var(--accent)",
      }}
    />
  );
}

interface MeterProps {
  label: string;
  value: number;
  goal: number | null;
  unit?: string;
  size?: "sm" | "lg";
  bound?: "min" | "max";
}

export default function Meter({
  label,
  value,
  goal,
  unit = "g",
  size = "sm",
  bound,
}: MeterProps) {
  const displayVal = Math.round(value * 10) / 10;
  const hasGoal = goal !== null && goal > 0;
  const over = hasGoal && value > goal;
  const overBy = over ? Math.round((value - goal) * 10) / 10 : 0;
  const fraction = hasGoal ? (over ? 1 : value / goal) : 0;
  const tickPct = hasGoal && over ? (goal / value) * 100 : null;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-ink-dim uppercase tracking-wider text-2xs">
          {label}
          {bound === "min" && <span className="text-ink-faint ml-1">min</span>}
          {bound === "max" && <span className="text-ink-faint ml-1">max</span>}
        </span>
        <span className="num">
          <span className={over ? "text-over font-semibold" : "text-ink font-semibold"}>
            {displayVal}
          </span>
          {unit && <span className="text-ink-faint ml-0.5">{unit}</span>}
          {hasGoal && (
            <span className="text-ink-faint">
              {" "}
              / {goal}
              {over && <span className="text-over ml-1">(+{overBy} over)</span>}
            </span>
          )}
        </span>
      </div>

      {hasGoal ? (
        <div
          className={`relative w-full overflow-hidden rounded-sm ${
            size === "lg" ? "h-2" : "h-1.5"
          }`}
          style={{ background: "var(--line-soft)" }}
        >
          <MeterFill fraction={fraction} over={over} />
          {tickPct !== null && (
            <div
              className="absolute inset-y-0 w-px"
              style={{ left: `${tickPct}%`, background: "var(--panel)" }}
            />
          )}
        </div>
      ) : (
        <div className="h-px w-full" style={{ background: "var(--line)" }} />
      )}
    </div>
  );
}
