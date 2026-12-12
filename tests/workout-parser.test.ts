import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lookupMuscleGroup } from "../src/lib/default-exercises";
import { lookupMuscleRegion } from "../src/lib/muscle-regions";
import { highlightWorkoutNote } from "../src/lib/workout-highlight";
import {
  calculate1RM,
  formatWorkoutNote,
  parseMultiWorkoutMarkdown,
  parseWorkoutNote,
} from "../src/lib/workout-parser";

describe("workout parser & highlighter", () => {
  it("parses bullets, inline colon, BW, weighted BW, warmup, RPE, and // comments", () => {
    const note = `# Push Day

Bench Press
- 60kg x 10 (warmup)
- 80kg x 8 @8.5 // felt smooth

Pullups
- BW x 10
- +15kg x 6

Incline DB: 30kg x 10, 10, 9

## Notes
Good session overall.`;

    const parsed = parseWorkoutNote(note, "kg");
    assert.equal(parsed.title, "Push Day");
    assert.equal(parsed.notes, "Good session overall.");
    assert.equal(parsed.exercises.length, 3);
    assert.equal(parsed.exercises[0].sets[0].isWarmup, true);
    assert.equal(parsed.exercises[0].sets[1].rpe, 8.5);
    assert.equal(parsed.exercises[0].sets[1].notes, "felt smooth");
    assert.equal(parsed.exercises[1].sets[0].isBodyweight, true);
    assert.equal(parsed.exercises[1].sets[1].weight, 15);
    assert.equal(parsed.exercises[2].sets.length, 3);
    assert.equal(parsed.exercises[2].sets[2].reps, 9);

    const roundTrip = formatWorkoutNote(parsed);
    const reparsed = parseWorkoutNote(roundTrip, "kg");
    assert.equal(reparsed.exercises.length, 3);
  });

  it("splits multi-day Obsidian markdown", () => {
    const md = `# Workout Vault Export
Generated on 2026-09-10

## 2026-09-08 · Push
Bench Press
- 80kg x 8

---

## 2026-09-09 · Pull
Barbell Row
- 70kg x 8`;

    const items = parseMultiWorkoutMarkdown(md, "kg");
    assert.equal(items.length, 2);
    assert.equal(items[0].date, "2026-09-08");
    assert.equal(items[1].date, "2026-09-09");
  });

  it("reassembles highlighted tokens character-for-character", () => {
    const input = `# Push Day\nBench Press: 80kg x 8, 8 // prev: 75kg\n- 60kg x 10 (warmup) @7`;
    const lines = highlightWorkoutNote(input, "kg");
    const reconstructed = lines.map((l) => l.map((t) => t.text).join("")).join("\n");
    assert.equal(reconstructed, input);
  });

  it("calculates Epley 1RM and resolves muscle groups/regions", () => {
    assert.equal(calculate1RM(100, 1), 100);
    assert.equal(calculate1RM(100, 10), 133.3);
    assert.equal(lookupMuscleGroup("Close-Grip Bench Press"), "Arms");
    assert.equal(lookupMuscleRegion("Close-Grip Bench Press"), "triceps");
    assert.equal(lookupMuscleRegion("RDL"), "hamstrings");
  });
});
