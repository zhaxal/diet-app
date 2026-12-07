import { prisma } from "./prisma";
import { calculate1RM } from "./workout-parser";
import { fromKg, type WeightUnit } from "./units";
import {
  localDateInTz,
  todayInTz,
  dayBoundsInTz,
  shiftCalendarDate,
} from "./time";
import { lookupMuscleGroup } from "./default-exercises";
import {
  MUSCLE_REGIONS,
  MUSCLE_REGION_META,
  lookupMuscleRegion,
  type MuscleRegionId,
} from "./muscle-regions";
import { formatSetSummary } from "./services/workouts";

export interface ExerciseSummaryStats {
  exerciseId: string;
  exerciseName: string;
  normalized: string;
  lastPerformance?: string;
  lastDate?: string;
  bestWeightKg: number;
  best1RMKg: number;
  totalSetsLogged: number;
}

type LogWithWorkoutAndSets = {
  workoutId: string;
  exerciseId: string;
  notes: string | null;
  workout: { date: Date; title: string };
  sets: Array<{
    id: string;
    setNumber: number;
    weight: number;
    unit: string;
    reps: number;
    isWarmup: boolean;
    isBodyweight: boolean;
    rpe: number | null;
  }>;
};

function formatSummaryFromLogs(
  exercise: { id: string; name: string; normalized: string },
  logs: LogWithWorkoutAndSets[],
  displayUnit: WeightUnit,
  timezone: string,
): ExerciseSummaryStats {
  let bestWeightKg = 0;
  let best1RMKg = 0;
  let totalSetsLogged = 0;

  for (const log of logs) {
    for (const s of log.sets) {
      if (s.isWarmup) continue;
      totalSetsLogged++;
      if (s.weight > bestWeightKg) {
        bestWeightKg = s.weight;
      }
      const est1RM = calculate1RM(s.weight, s.reps);
      if (est1RM > best1RMKg) {
        best1RMKg = est1RM;
      }
    }
  }

  let lastPerformance: string | undefined;
  let lastDate: string | undefined;

  // Find the immediately preceding workout with actual sets (skipping note-only logs).
  const lastLog = logs.find((l) => l.sets.length > 0);
  if (lastLog) {
    lastDate = localDateInTz(lastLog.workout.date, timezone);
    const workingSets = lastLog.sets.filter((s) => !s.isWarmup);
    const setsToFormat = workingSets.length > 0 ? workingSets : lastLog.sets;

    const firstWeight = fromKg(setsToFormat[0].weight, displayUnit);
    const allSameWeight = setsToFormat.every(
      (s) =>
        fromKg(s.weight, displayUnit) === firstWeight &&
        s.isBodyweight === setsToFormat[0].isBodyweight,
    );

    if (allSameWeight) {
      const repsList = setsToFormat.map((s) => s.reps).join(", ");
      const weightLabel = setsToFormat[0].isBodyweight
        ? firstWeight > 0
          ? `+${firstWeight}${displayUnit}`
          : firstWeight < 0
            ? `${firstWeight}${displayUnit}`
            : "BW"
        : `${firstWeight}${displayUnit}`;
      lastPerformance = `${weightLabel} × ${repsList}`;
    } else {
      lastPerformance = setsToFormat
        .map((s) => {
          const w = fromKg(s.weight, displayUnit);
          const wLabel = s.isBodyweight
            ? w > 0
              ? `+${w}${displayUnit}`
              : w < 0
                ? `${w}${displayUnit}`
                : "BW"
            : `${w}${displayUnit}`;
          return `${wLabel} × ${s.reps}`;
        })
        .join(", ");
    }
  }

  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    normalized: exercise.normalized,
    lastPerformance,
    lastDate,
    bestWeightKg,
    best1RMKg,
    totalSetsLogged,
  };
}

/**
 * Batch-load summary stats for many exercises in a single query.
 */
export async function getExerciseSummariesBatch(
  userId: string,
  exercises: Array<{ id: string; name: string; normalized: string }>,
  beforeDate?: Date,
  displayUnit: WeightUnit = "kg",
  timezone: string = "UTC",
): Promise<Record<string, ExerciseSummaryStats>> {
  if (exercises.length === 0) return {};
  const ids = exercises.map((e) => e.id);

  const logs = await prisma.workoutExercise.findMany({
    where: {
      exerciseId: { in: ids },
      workout: {
        userId,
        ...(beforeDate ? { date: { lt: beforeDate } } : {}),
      },
    },
    include: {
      workout: { select: { date: true, title: true } },
      sets: { orderBy: { setNumber: "asc" } },
    },
    orderBy: { workout: { date: "desc" } },
  });

  const logsByExercise = new Map<string, LogWithWorkoutAndSets[]>();
  for (const log of logs) {
    const arr = logsByExercise.get(log.exerciseId);
    if (arr) arr.push(log);
    else logsByExercise.set(log.exerciseId, [log]);
  }

  const out: Record<string, ExerciseSummaryStats> = {};
  for (const ex of exercises) {
    out[ex.id] = formatSummaryFromLogs(
      ex,
      logsByExercise.get(ex.id) ?? [],
      displayUnit,
      timezone,
    );
  }
  return out;
}

/**
 * Returns summary stats for a given exercise:
 * - The most recent workout session prior to `beforeDate` (formatted as e.g. "80kg × 8, 8, 7")
 * - Lifetime best weight and lifetime best estimated 1RM
 */
export async function getExerciseSummary(
  userId: string,
  exerciseId: string,
  beforeDate: Date = new Date(),
  displayUnit: WeightUnit = "kg",
  timezone: string = "UTC",
): Promise<ExerciseSummaryStats | null> {
  const exercise = await prisma.exercise.findFirst({
    where: { id: exerciseId, userId },
    select: { id: true, name: true, normalized: true },
  });

  if (!exercise) return null;

  const logs = await prisma.workoutExercise.findMany({
    where: {
      exerciseId,
      workout: {
        userId,
        date: { lt: beforeDate },
      },
    },
    include: {
      workout: { select: { date: true, title: true } },
      sets: { orderBy: { setNumber: "asc" } },
    },
    orderBy: { workout: { date: "desc" } },
  });

  return formatSummaryFromLogs(exercise, logs, displayUnit, timezone);
}

/**
 * Returns full history for an exercise (for charts & detail modal)
 */
export async function getExerciseFullHistory(
  userId: string,
  exerciseId: string,
  displayUnit: WeightUnit = "kg",
  timezone: string = "UTC",
) {
  const exercise = await prisma.exercise.findFirst({
    where: { id: exerciseId, userId },
  });

  if (!exercise) return null;

  const logs = await prisma.workoutExercise.findMany({
    where: {
      exerciseId,
      workout: { userId },
    },
    include: {
      workout: true,
      sets: {
        orderBy: { setNumber: "asc" },
      },
    },
    orderBy: {
      workout: { date: "asc" }, // chronological for charts
    },
  });

  let bestWeightKg = 0;
  let best1RMKg = 0;
  let totalVolumeKg = 0;

  const sessions = logs.map((log) => {
    let sessionTopWeightKg = 0;
    let sessionTop1RMKg = 0;
    let sessionVolumeKg = 0;

    const formattedSets = log.sets.map((s) => {
      if (!s.isWarmup) {
        if (s.weight > sessionTopWeightKg) sessionTopWeightKg = s.weight;
        const est1RM = calculate1RM(s.weight, s.reps);
        if (est1RM > sessionTop1RMKg) sessionTop1RMKg = est1RM;
        sessionVolumeKg += Math.max(0, s.weight) * s.reps;
      }

      return {
        id: s.id,
        setNumber: s.setNumber,
        weight: fromKg(s.weight, displayUnit),
        weightKg: s.weight,
        unit: displayUnit,
        reps: s.reps,
        isWarmup: s.isWarmup,
        isBodyweight: s.isBodyweight,
        rpe: s.rpe,
      };
    });

    if (sessionTopWeightKg > bestWeightKg) bestWeightKg = sessionTopWeightKg;
    if (sessionTop1RMKg > best1RMKg) best1RMKg = sessionTop1RMKg;
    totalVolumeKg += sessionVolumeKg;

    return {
      workoutId: log.workoutId,
      date: localDateInTz(log.workout.date, timezone),
      workoutTitle: log.workout.title,
      notes: log.notes,
      topWeight: fromKg(sessionTopWeightKg, displayUnit),
      top1RM: fromKg(sessionTop1RMKg, displayUnit),
      volume: fromKg(sessionVolumeKg, displayUnit),
      sets: formattedSets,
    };
  });

  return {
    exercise: {
      id: exercise.id,
      name: exercise.name,
      normalized: exercise.normalized,
      muscleGroup: exercise.muscleGroup ?? lookupMuscleGroup(exercise.name) ?? null,
    },
    lifetime: {
      bestWeight: fromKg(bestWeightKg, displayUnit),
      best1RM: fromKg(best1RMKg, displayUnit),
      totalVolume: fromKg(totalVolumeKg, displayUnit),
      totalSessions: sessions.length,
    },
    sessions,
  };
}

export interface MacroWorkoutSummary {
  periodDays: number;
  totalWorkouts: number;
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  displayUnit: WeightUnit;
  muscleGroups: Record<string, { sets: number; percentage: number }>;
  recentWorkouts: Array<{
    id: string;
    date: string;
    title: string;
    exercisesCount: number;
    setsCount: number;
    volume: number;
  }>;
}

/**
 * Computes macro-level workout analytics for a user over a time window.
 */
export async function getWorkoutMacroSummary(
  userId: string,
  days: number = 30,
  displayUnit: WeightUnit = "kg",
  timezone: string = "UTC",
): Promise<MacroWorkoutSummary> {
  const today = todayInTz(timezone);
  const { end } = dayBoundsInTz(today, timezone);
  const since = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);

  const workouts = await prisma.workout.findMany({
    where: {
      userId,
      date: { gte: since, lt: end },
    },
    include: {
      exercises: {
        include: {
          exercise: true,
          sets: true,
        },
      },
    },
    orderBy: { date: "desc" },
  });

  let totalVolumeKg = 0;
  let totalSets = 0;
  let totalReps = 0;
  const muscleSets: Record<string, number> = {};

  const recentWorkouts = workouts.map((w) => {
    let sessionVol = 0;
    let sessionSets = 0;

    for (const we of w.exercises) {
      const muscle =
        we.exercise.muscleGroup || lookupMuscleGroup(we.exercise.name) || "Other";
      for (const s of we.sets) {
        if (!s.isWarmup) {
          sessionSets++;
          totalSets++;
          totalReps += s.reps;
          const vol = Math.max(0, s.weight) * s.reps;
          sessionVol += vol;
          totalVolumeKg += vol;
          muscleSets[muscle] = (muscleSets[muscle] || 0) + 1;
        }
      }
    }

    return {
      id: w.id,
      date: localDateInTz(w.date, timezone),
      title: w.title,
      exercisesCount: w.exercises.length,
      setsCount: sessionSets,
      volume: fromKg(sessionVol, displayUnit),
    };
  });

  // Calculate percentage for each muscle group
  const muscleGroups: Record<string, { sets: number; percentage: number }> = {};
  for (const [group, count] of Object.entries(muscleSets)) {
    muscleGroups[group] = {
      sets: count,
      percentage: totalSets > 0 ? Math.round((count / totalSets) * 100) : 0,
    };
  }

  return {
    periodDays: days,
    totalWorkouts: workouts.length,
    totalVolume: fromKg(totalVolumeKg, displayUnit),
    totalSets,
    totalReps,
    displayUnit,
    muscleGroups,
    recentWorkouts,
  };
}

export type ProgressStatus = "up" | "flat" | "down" | "baseline" | "idle";

export interface ExerciseHistoryPoint {
  date: string;
  topWeight: number;
  top1RM: number;
  volume: number;
  bestReps: number;
  totalReps: number;
}

export interface ExerciseProgressItem {
  exerciseId: string;
  name: string;
  currentSets: number;
  previousSets: number;
  currentTopSet: string | null;
  previousTopSet: string | null;
  current1RM: number | null;
  previous1RM: number | null;
  currentVolume: number;
  previousVolume: number;
  strengthDeltaPct: number | null;
  volumeDeltaPct: number | null;
  strengthStatus: ProgressStatus;
  volumeStatus: ProgressStatus;
  isBodyweightOnly: boolean;
  history: ExerciseHistoryPoint[];
}

export interface MuscleRegionProgress {
  id: MuscleRegionId;
  label: string;
  shortLabel: string;
  side: "front" | "back";
  currentSets: number;
  previousSets: number;
  currentVolume: number;
  previousVolume: number;
  strengthDeltaPct: number | null;
  volumeDeltaPct: number | null;
  strengthStatus: ProgressStatus;
  volumeStatus: ProgressStatus;
  matchedExercisesCount: number;
  exercises: ExerciseProgressItem[];
}

export interface WorkoutMuscleProgress {
  periodDays: number;
  displayUnit: WeightUnit;
  window: {
    currentFrom: string;
    currentTo: string;
    previousFrom: string;
    previousTo: string;
  };
  totals: {
    strength: Record<ProgressStatus, number>;
    volume: Record<ProgressStatus, number>;
  };
  hasAnyData: boolean;
  regions: MuscleRegionProgress[];
}

interface RawSetEntry {
  weight: number;
  reps: number;
  isBodyweight: boolean;
}

interface WindowBucket {
  sets: RawSetEntry[];
  best1RMKg: number;
  bestReps: number;
  totalVolumeKg: number;
  totalReps: number;
}

function createWindowBucket(): WindowBucket {
  return {
    sets: [],
    best1RMKg: 0,
    bestReps: 0,
    totalVolumeKg: 0,
    totalReps: 0,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function statusFor(deltaPct: number | null, currentSets: number): ProgressStatus {
  if (deltaPct !== null) {
    if (deltaPct >= 0.5) return "up";
    if (deltaPct <= -0.5) return "down";
    return "flat";
  }
  return currentSets > 0 ? "baseline" : "idle";
}

function pickTopSet(
  sets: RawSetEntry[],
  displayUnit: WeightUnit,
): string | null {
  if (sets.length === 0) return null;
  const hasPositiveWeight = sets.some((s) => s.weight > 0);
  let best = sets[0];
  let bestScore = hasPositiveWeight
    ? calculate1RM(Math.max(0, best.weight), best.reps)
    : best.reps;

  for (let i = 1; i < sets.length; i++) {
    const s = sets[i];
    const score = hasPositiveWeight
      ? calculate1RM(Math.max(0, s.weight), s.reps)
      : s.reps;
    if (
      score > bestScore ||
      (score === bestScore &&
        (s.weight > best.weight ||
          (s.weight === best.weight && s.reps > best.reps)))
    ) {
      best = s;
      bestScore = score;
    }
  }
  return formatSetSummary(best, displayUnit);
}

/**
 * Computes period-over-period muscle-region progressive overload (rolling
 * `days` vs prior `days`, defaulting to 7d) plus per-exercise progression
 * history for charts.
 */
export async function getWorkoutMuscleProgress(
  userId: string,
  displayUnit: WeightUnit = "kg",
  timezone: string = "UTC",
  anchorDate?: string,
  days: number = 7,
): Promise<WorkoutMuscleProgress> {
  const periodDays = Math.max(1, Math.min(180, Math.floor(days)));
  const anchor = anchorDate ?? todayInTz(timezone);
  const currentFrom = shiftCalendarDate(anchor, -(periodDays - 1));
  const currentTo = anchor;
  const previousFrom = shiftCalendarDate(anchor, -(periodDays * 2 - 1));
  const previousTo = shiftCalendarDate(anchor, -periodDays);
  const historyDays = Math.max(periodDays * 2, 90);
  const historyFrom = shiftCalendarDate(anchor, -(historyDays - 1));

  const workouts = await prisma.workout.findMany({
    where: {
      userId,
      date: {
        gte: dayBoundsInTz(historyFrom, timezone).start,
        lt: dayBoundsInTz(anchor, timezone).end,
      },
    },
    include: {
      exercises: {
        include: {
          exercise: true,
          sets: { orderBy: { setNumber: "asc" } },
        },
      },
    },
    orderBy: { date: "asc" },
  });

  type ExerciseAccumulator = {
    exerciseId: string;
    name: string;
    region: MuscleRegionId | null;
    current: WindowBucket;
    previous: WindowBucket;
    historyByDate: Map<
      string,
      {
        topWeightKg: number;
        top1RMKg: number;
        volumeKg: number;
        bestReps: number;
        totalReps: number;
      }
    >;
  };

  const byExercise = new Map<string, ExerciseAccumulator>();

  for (const w of workouts) {
    const workoutDate = localDateInTz(w.date, timezone);
    const inCurrent = workoutDate >= currentFrom && workoutDate <= currentTo;
    const inPrevious = workoutDate >= previousFrom && workoutDate <= previousTo;

    for (const we of w.exercises) {
      const workingSets = we.sets.filter((s) => !s.isWarmup);
      if (workingSets.length === 0) continue;

      let acc = byExercise.get(we.exerciseId);
      if (!acc) {
        acc = {
          exerciseId: we.exerciseId,
          name: we.exercise.name,
          region: lookupMuscleRegion(
            we.exercise.name,
            we.exercise.muscleGroup,
          ),
          current: createWindowBucket(),
          previous: createWindowBucket(),
          historyByDate: new Map(),
        };
        byExercise.set(we.exerciseId, acc);
      }

      let dayEntry = acc.historyByDate.get(workoutDate);
      if (!dayEntry) {
        dayEntry = {
          topWeightKg: 0,
          top1RMKg: 0,
          volumeKg: 0,
          bestReps: 0,
          totalReps: 0,
        };
        acc.historyByDate.set(workoutDate, dayEntry);
      }

      const targetBucket = inCurrent
        ? acc.current
        : inPrevious
          ? acc.previous
          : null;

      for (const s of workingSets) {
        const effectiveWeightKg = Math.max(0, s.weight);
        const est1RMKg = calculate1RM(effectiveWeightKg, s.reps);
        const volKg = effectiveWeightKg * s.reps;

        if (effectiveWeightKg > dayEntry.topWeightKg) {
          dayEntry.topWeightKg = effectiveWeightKg;
        }
        if (est1RMKg > dayEntry.top1RMKg) {
          dayEntry.top1RMKg = est1RMKg;
        }
        dayEntry.volumeKg += volKg;
        dayEntry.totalReps += s.reps;
        if (s.reps > dayEntry.bestReps) {
          dayEntry.bestReps = s.reps;
        }

        if (targetBucket) {
          targetBucket.sets.push({
            weight: s.weight,
            reps: s.reps,
            isBodyweight: s.isBodyweight,
          });
          if (est1RMKg > targetBucket.best1RMKg) {
            targetBucket.best1RMKg = est1RMKg;
          }
          if (s.reps > targetBucket.bestReps) {
            targetBucket.bestReps = s.reps;
          }
          targetBucket.totalVolumeKg += volKg;
          targetBucket.totalReps += s.reps;
        }
      }
    }
  }

  const exercisesByRegion = new Map<
    MuscleRegionId,
    Array<{
      item: ExerciseProgressItem;
      curVolumeKg: number;
      prevVolumeKg: number;
      curReps: number;
      prevReps: number;
    }>
  >();
  for (const id of MUSCLE_REGIONS) {
    exercisesByRegion.set(id, []);
  }

  for (const acc of byExercise.values()) {
    if (!acc.region) continue;
    const currentSets = acc.current.sets.length;
    const previousSets = acc.previous.sets.length;
    if (currentSets === 0 && previousSets === 0) continue;

    const allWindowSets = [...acc.current.sets, ...acc.previous.sets];
    const isBodyweightOnly = allWindowSets.every(
      (s) => Math.max(0, s.weight) === 0,
    );

    let strengthDeltaPct: number | null = null;
    let volumeDeltaPct: number | null = null;

    if (isBodyweightOnly) {
      if (acc.current.bestReps > 0 && acc.previous.bestReps > 0) {
        strengthDeltaPct = round1(
          ((acc.current.bestReps - acc.previous.bestReps) /
            acc.previous.bestReps) *
            100,
        );
      }
      if (acc.current.totalReps > 0 && acc.previous.totalReps > 0) {
        volumeDeltaPct = round1(
          ((acc.current.totalReps - acc.previous.totalReps) /
            acc.previous.totalReps) *
            100,
        );
      }
    } else {
      if (acc.current.best1RMKg > 0 && acc.previous.best1RMKg > 0) {
        strengthDeltaPct = round1(
          ((acc.current.best1RMKg - acc.previous.best1RMKg) /
            acc.previous.best1RMKg) *
            100,
        );
      }
      if (acc.current.totalVolumeKg > 0 && acc.previous.totalVolumeKg > 0) {
        volumeDeltaPct = round1(
          ((acc.current.totalVolumeKg - acc.previous.totalVolumeKg) /
            acc.previous.totalVolumeKg) *
            100,
        );
      }
    }

    const history: ExerciseHistoryPoint[] = Array.from(
      acc.historyByDate.entries(),
    )
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-20)
      .map(([date, h]) => ({
        date,
        topWeight: fromKg(h.topWeightKg, displayUnit),
        top1RM: fromKg(h.top1RMKg, displayUnit),
        volume: fromKg(h.volumeKg, displayUnit),
        bestReps: h.bestReps,
        totalReps: h.totalReps,
      }));

    const item: ExerciseProgressItem = {
      exerciseId: acc.exerciseId,
      name: acc.name,
      currentSets,
      previousSets,
      currentTopSet: pickTopSet(acc.current.sets, displayUnit),
      previousTopSet: pickTopSet(acc.previous.sets, displayUnit),
      current1RM:
        acc.current.best1RMKg > 0
          ? fromKg(acc.current.best1RMKg, displayUnit)
          : null,
      previous1RM:
        acc.previous.best1RMKg > 0
          ? fromKg(acc.previous.best1RMKg, displayUnit)
          : null,
      currentVolume: fromKg(acc.current.totalVolumeKg, displayUnit),
      previousVolume: fromKg(acc.previous.totalVolumeKg, displayUnit),
      strengthDeltaPct,
      volumeDeltaPct,
      strengthStatus: statusFor(strengthDeltaPct, currentSets),
      volumeStatus: statusFor(volumeDeltaPct, currentSets),
      isBodyweightOnly,
      history,
    };

    exercisesByRegion.get(acc.region)!.push({
      item,
      curVolumeKg: acc.current.totalVolumeKg,
      prevVolumeKg: acc.previous.totalVolumeKg,
      curReps: acc.current.totalReps,
      prevReps: acc.previous.totalReps,
    });
  }

  const emptyCounts = (): Record<ProgressStatus, number> => ({
    up: 0,
    flat: 0,
    down: 0,
    baseline: 0,
    idle: 0,
  });
  const strengthTotals = emptyCounts();
  const volumeTotals = emptyCounts();

  const regions: MuscleRegionProgress[] = MUSCLE_REGIONS.map((id) => {
    const meta = MUSCLE_REGION_META[id];
    const entries = exercisesByRegion.get(id)!;
    entries.sort(
      (a, b) =>
        b.item.currentSets - a.item.currentSets ||
        b.item.previousSets - a.item.previousSets ||
        a.item.name.localeCompare(b.item.name),
    );

    const exercises = entries.map((e) => e.item);
    const currentSets = exercises.reduce((sum, e) => sum + e.currentSets, 0);
    const previousSets = exercises.reduce((sum, e) => sum + e.previousSets, 0);
    const curVolKg = entries.reduce((sum, e) => sum + e.curVolumeKg, 0);
    const prevVolKg = entries.reduce((sum, e) => sum + e.prevVolumeKg, 0);
    const curReps = entries.reduce((sum, e) => sum + e.curReps, 0);
    const prevReps = entries.reduce((sum, e) => sum + e.prevReps, 0);

    const matchedStrength = exercises
      .map((e) => e.strengthDeltaPct)
      .filter((d): d is number => d !== null);

    const strengthDeltaPct =
      matchedStrength.length > 0
        ? round1(
            matchedStrength.reduce((sum, d) => sum + d, 0) /
              matchedStrength.length,
          )
        : null;

    let volumeDeltaPct: number | null = null;
    if (curVolKg > 0 && prevVolKg > 0) {
      volumeDeltaPct = round1(((curVolKg - prevVolKg) / prevVolKg) * 100);
    } else if (
      exercises.length > 0 &&
      exercises.every((e) => e.isBodyweightOnly) &&
      curReps > 0 &&
      prevReps > 0
    ) {
      volumeDeltaPct = round1(((curReps - prevReps) / prevReps) * 100);
    }

    const strengthStatus = statusFor(strengthDeltaPct, currentSets);
    const volumeStatus = statusFor(volumeDeltaPct, currentSets);
    strengthTotals[strengthStatus] += 1;
    volumeTotals[volumeStatus] += 1;

    return {
      id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      side: meta.side,
      currentSets,
      previousSets,
      currentVolume: fromKg(curVolKg, displayUnit),
      previousVolume: fromKg(prevVolKg, displayUnit),
      strengthDeltaPct,
      volumeDeltaPct,
      strengthStatus,
      volumeStatus,
      matchedExercisesCount: matchedStrength.length,
      exercises,
    };
  });

  const hasAnyData = regions.some(
    (r) => r.currentSets > 0 || r.previousSets > 0,
  );

  return {
    periodDays,
    displayUnit,
    window: {
      currentFrom,
      currentTo,
      previousFrom,
      previousTo,
    },
    totals: {
      strength: strengthTotals,
      volume: volumeTotals,
    },
    hasAnyData,
    regions,
  };
}

