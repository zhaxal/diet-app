import { useEffect, useState } from "react";
import type { MuscleRegionId } from "@/lib/muscle-regions";
import type { WorkoutMuscleProgress } from "@/lib/workout-stats";
import { LineChart } from "./MiniChart";
import MuscleBodyDiagram, {
  formatDeltaLabel,
  statusColorToken,
  type ProgressMetric,
} from "./MuscleBodyDiagram";

interface WorkoutProgressProps {
  refreshToken: number;
}

export default function WorkoutProgress({ refreshToken }: WorkoutProgressProps) {
  const [range, setRange] = useState<7 | 30 | 90>(7);
  const [metric, setMetric] = useState<ProgressMetric>("strength");
  const [progress, setProgress] = useState<WorkoutMuscleProgress | null>(null);
  const [selectedId, setSelectedId] = useState<MuscleRegionId>("chest");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/workouts/progress?days=${range}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Failed"))))
      .then((json: { progress: WorkoutMuscleProgress }) => {
        if (!active) return;
        setProgress(json.progress);
        const firstTrained = json.progress.regions.find(
          (r) => r.currentSets > 0 || r.previousSets > 0,
        );
        if (firstTrained) setSelectedId(firstTrained.id);
      })
      .catch(() => {
        if (active) setProgress(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, refreshToken]);

  if (loading) {
    return (
      <section className="panel p-4">
        <div className="text-xs text-ink-faint">Loading muscle progress…</div>
      </section>
    );
  }

  if (!progress || !progress.hasAnyData) {
    return (
      <section className="panel p-4 space-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
          Muscle progress
        </h2>
        <p className="text-xs text-ink-faint">
          Log workouts across consecutive {range}-day windows to track strength and volume changes.
        </p>
      </section>
    );
  }

  const selectedRegion = progress.regions.find((r) => r.id === selectedId) ?? progress.regions[0];
  const totals = metric === "strength" ? progress.totals.strength : progress.totals.volume;

  return (
    <section className="panel p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
            Muscle progress
          </h2>
          <p className="text-2xs text-ink-faint num">
            {progress.window.currentFrom}..{progress.window.currentTo} vs{" "}
            {progress.window.previousFrom}..{progress.window.previousTo}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded border border-line bg-panel-2 p-0.5">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRange(d)}
                className={`cell-btn px-2 py-1 text-2xs uppercase rounded-sm cursor-pointer ${
                  range === d ? "bg-panel text-ink font-semibold" : "text-ink-dim"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
          <div className="inline-flex rounded border border-line bg-panel-2 p-0.5">
            {(["strength", "volume"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`cell-btn px-2 py-1 text-2xs uppercase rounded-sm cursor-pointer ${
                  metric === m ? "bg-panel text-ink font-semibold" : "text-ink-dim"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-2xs num border-y border-line-soft py-1.5">
        <span style={{ color: "var(--ok)" }}>{totals.up} up</span>
        <span className="text-ink-dim">{totals.flat} flat</span>
        <span style={{ color: "var(--over)" }}>{totals.down} down</span>
        <span className="text-accent">{totals.baseline} new</span>
      </div>

      <MuscleBodyDiagram
        regions={progress.regions}
        metric={metric}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />

      {selectedRegion && (
        <div className="pt-2 border-t border-line-soft space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {selectedRegion.label}
            </span>
            <span className="num text-xs text-ink-dim">
              {selectedRegion.currentSets} sets (prev {selectedRegion.previousSets})
            </span>
          </div>

          {selectedRegion.exercises.length === 0 ? (
            <p className="text-xs text-ink-faint">No working sets logged for this muscle group.</p>
          ) : (
            <div className="space-y-2">
              {selectedRegion.exercises.map((ex) => {
                const delta =
                  metric === "strength" ? ex.strengthDeltaPct : ex.volumeDeltaPct;
                const status =
                  metric === "strength" ? ex.strengthStatus : ex.volumeStatus;
                const chartData = ex.history.map((h) => ({
                  label: h.date,
                  value:
                    metric === "strength"
                      ? ex.isBodyweightOnly
                        ? h.bestReps
                        : h.top1RM
                      : ex.isBodyweightOnly
                        ? h.totalReps
                        : h.volume,
                }));

                return (
                  <div key={ex.exerciseId} className="panel bg-panel-2 p-2.5 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium">{ex.name}</span>
                      <span
                        className="num text-xs font-bold"
                        style={{ color: statusColorToken(status) }}
                      >
                        {formatDeltaLabel(delta, status)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-2xs text-ink-faint num">
                      <span>Now: {ex.currentTopSet ?? "—"}</span>
                      <span>Prev: {ex.previousTopSet ?? "—"}</span>
                    </div>
                    {chartData.length > 1 && <LineChart data={chartData} height={56} />}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
