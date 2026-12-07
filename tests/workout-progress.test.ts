import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { DEFAULT_EXERCISES } from "../lib/default-exercises";
import { lookupMuscleRegion, MUSCLE_REGIONS } from "../lib/muscle-regions";
import { getWorkoutMuscleProgress } from "../lib/workout-stats";
import { upsertWorkoutForDay } from "../lib/services/workouts";
import { createUser } from "./helpers";

test("lookupMuscleRegion maps all default exercises and resolves compound collisions", () => {
  for (const ex of DEFAULT_EXERCISES) {
    const region = lookupMuscleRegion(ex.name, ex.muscleGroup);
    assert.ok(region, `Expected region for default exercise "${ex.name}"`);
  }

  // Specific disambiguations beat generic substrings
  assert.equal(lookupMuscleRegion("Close-Grip Bench Press"), "triceps");
  assert.equal(lookupMuscleRegion("Romanian Deadlift"), "hamstrings");
  assert.equal(lookupMuscleRegion("DB RDL"), "hamstrings");
  assert.equal(lookupMuscleRegion("Seated Leg Curl"), "hamstrings");
  assert.equal(lookupMuscleRegion("Chest Supported Row"), "back");
  assert.equal(lookupMuscleRegion("Upright Row"), "shoulders");
  assert.equal(lookupMuscleRegion("Overhead Tricep Extension"), "triceps");
  assert.equal(lookupMuscleRegion("Rear Delt Fly"), "shoulders");
  assert.equal(lookupMuscleRegion("Hip Thrust"), "glutes");
  assert.equal(lookupMuscleRegion("Standing Calf Raise"), "calves");
  assert.equal(lookupMuscleRegion("Hanging Leg Raise"), "core");

  // Custom exercise fallback uses stored macro group when unambiguously single-region
  assert.equal(lookupMuscleRegion("Custom Pec Machine", "Chest"), "chest");
  assert.equal(lookupMuscleRegion("Unrecognized Odd Lift", "Arms"), null);
});

test("getWorkoutMuscleProgress computes 7d vs prior 7d deltas, bodyweight fallback, warmup exclusion, and 90d history", async () => {
  const user = await createUser("muscle-progress@example.com", {
    timezone: "America/New_York",
  });

  try {
    const log = async (date: string, rawNote: string, title = "Session") => {
      await prisma.$transaction((tx) =>
        upsertWorkoutForDay(tx, user.id, {
          date,
          title,
          rawNote,
          source: "ui",
          timezone: "America/New_York",
          defaultUnit: "kg",
        }),
      );
    };

    // Older history (outside 14d, inside 90d) -> builds 3-point curve for Bench Press
    await log(
      "2026-08-15",
      "Bench Press\n- 75kg x 8",
    );

    // Previous 7d window (for anchor 2026-09-14: previous is 2026-09-01..2026-09-07)
    await log(
      "2026-09-02",
      [
        "Bench Press",
        "- 40kg x 10 (warmup)", // warmup must be ignored
        "- 80kg x 8",
        "- 80kg x 8",
        "",
        "Pullups",
        "- BW x 8",
        "- BW x 8",
        "",
        "Barbell Back Squat",
        "- 100kg x 5",
        "",
        "Hanging Leg Raise",
        "- BW x 10",
      ].join("\n"),
    );

    // Current 7d window (2026-09-08..2026-09-14)
    await log(
      "2026-09-10",
      [
        "Bench Press",
        "- 50kg x 10 (warmup)",
        "- 85kg x 8", // up from 80x8 -> +6.3% 1RM
        "- 85kg x 8",
        "",
        "Pullups",
        "- BW x 10", // up from 8 reps -> +25% strength & +25% reps volume (10 vs 16? wait 2 sets)
        "- BW x 10",
        "",
        "Barbell Back Squat",
        "- 90kg x 5", // down from 100x5 -> -10%
        "",
        "Barbell Curl",
        "- 30kg x 10", // NEW baseline (only this week)
      ].join("\n"),
    );
    // Hanging Leg Raise was trained last week only -> idle this week

    const progress = await getWorkoutMuscleProgress(
      user.id,
      "kg",
      "America/New_York",
      "2026-09-14",
    );

    assert.equal(progress.periodDays, 7);
    assert.equal(progress.hasAnyData, true);
    assert.deepEqual(progress.window, {
      currentFrom: "2026-09-08",
      currentTo: "2026-09-14",
      previousFrom: "2026-09-01",
      previousTo: "2026-09-07",
    });
    assert.equal(progress.regions.length, MUSCLE_REGIONS.length);

    const chest = progress.regions.find((r) => r.id === "chest")!;
    assert.equal(chest.currentSets, 2); // warmups excluded
    assert.equal(chest.previousSets, 2);
    assert.equal(chest.strengthStatus, "up");
    assert.ok(chest.strengthDeltaPct !== null && chest.strengthDeltaPct > 5);
    assert.equal(chest.volumeStatus, "up");
    assert.equal(chest.exercises[0].history.length, 3); // includes 2026-08-15
    assert.equal(chest.exercises[0].history[0].date, "2026-08-15");
    assert.equal(chest.exercises[0].history[2].date, "2026-09-10");
    assert.equal(chest.exercises[0].currentTopSet, "85kg × 8");
    assert.equal(chest.exercises[0].previousTopSet, "80kg × 8");

    const back = progress.regions.find((r) => r.id === "back")!;
    assert.equal(back.exercises[0].isBodyweightOnly, true);
    assert.equal(back.strengthStatus, "up");
    assert.equal(back.strengthDeltaPct, 25);
    assert.equal(back.volumeStatus, "up");
    assert.equal(back.volumeDeltaPct, 25);

    const quads = progress.regions.find((r) => r.id === "quads")!;
    assert.equal(quads.strengthStatus, "down");
    assert.equal(quads.strengthDeltaPct, -10);

    const biceps = progress.regions.find((r) => r.id === "biceps")!;
    assert.equal(biceps.strengthStatus, "baseline");
    assert.equal(biceps.strengthDeltaPct, null);

    const core = progress.regions.find((r) => r.id === "core")!;
    assert.equal(core.strengthStatus, "idle");
    assert.equal(core.strengthDeltaPct, null);
    assert.equal(core.previousSets, 1);

    assert.equal(progress.totals.strength.up, 2);
    assert.equal(progress.totals.strength.down, 1);
    assert.equal(progress.totals.strength.baseline, 1);
    assert.equal(progress.totals.strength.idle, 6);

    // 30d window: 2026-08-16..2026-09-14 vs prior 30d 2026-07-17..2026-08-15
    const progress30 = await getWorkoutMuscleProgress(
      user.id,
      "kg",
      "America/New_York",
      "2026-09-14",
      30,
    );
    assert.equal(progress30.periodDays, 30);
    assert.deepEqual(progress30.window, {
      currentFrom: "2026-08-16",
      currentTo: "2026-09-14",
      previousFrom: "2026-07-17",
      previousTo: "2026-08-15",
    });
    const chest30 = progress30.regions.find((r) => r.id === "chest")!;
    // Current 30d has 2026-09-02 (80kg x 8) + 2026-09-10 (85kg x 8) = 4 sets;
    // Prior 30d has 2026-08-15 (75kg x 8) = 1 set -> +13.3% strength!
    assert.equal(chest30.currentSets, 4);
    assert.equal(chest30.previousSets, 1);
    assert.equal(chest30.strengthStatus, "up");
    assert.ok(chest30.strengthDeltaPct !== null && chest30.strengthDeltaPct > 10);
  } finally {
    await prisma.workout.deleteMany({ where: { userId: user.id } });
    await prisma.exercise.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
});
