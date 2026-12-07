export const MUSCLE_REGIONS = [
  "chest",
  "shoulders",
  "biceps",
  "core",
  "quads",
  "back",
  "triceps",
  "glutes",
  "hamstrings",
  "calves",
] as const;

export type MuscleRegionId = (typeof MUSCLE_REGIONS)[number];

export interface MuscleRegionMeta {
  id: MuscleRegionId;
  label: string;
  shortLabel: string;
  side: "front" | "back";
  macroGroup: string;
}

export const MUSCLE_REGION_META: Record<MuscleRegionId, MuscleRegionMeta> = {
  shoulders: {
    id: "shoulders",
    label: "Shoulders",
    shortLabel: "Delts",
    side: "front",
    macroGroup: "Shoulders",
  },
  chest: {
    id: "chest",
    label: "Chest",
    shortLabel: "Chest",
    side: "front",
    macroGroup: "Chest",
  },
  biceps: {
    id: "biceps",
    label: "Biceps",
    shortLabel: "Biceps",
    side: "front",
    macroGroup: "Arms",
  },
  core: {
    id: "core",
    label: "Core",
    shortLabel: "Core",
    side: "front",
    macroGroup: "Core",
  },
  quads: {
    id: "quads",
    label: "Quads",
    shortLabel: "Quads",
    side: "front",
    macroGroup: "Legs",
  },
  back: {
    id: "back",
    label: "Back",
    shortLabel: "Back",
    side: "back",
    macroGroup: "Back",
  },
  triceps: {
    id: "triceps",
    label: "Triceps",
    shortLabel: "Triceps",
    side: "back",
    macroGroup: "Arms",
  },
  glutes: {
    id: "glutes",
    label: "Glutes",
    shortLabel: "Glutes",
    side: "back",
    macroGroup: "Legs",
  },
  hamstrings: {
    id: "hamstrings",
    label: "Hamstrings",
    shortLabel: "Hams",
    side: "back",
    macroGroup: "Legs",
  },
  calves: {
    id: "calves",
    label: "Calves",
    shortLabel: "Calves",
    side: "back",
    macroGroup: "Legs",
  },
};

export const FRONT_MUSCLE_REGIONS: readonly MuscleRegionId[] = [
  "shoulders",
  "chest",
  "biceps",
  "core",
  "quads",
];

export const BACK_MUSCLE_REGIONS: readonly MuscleRegionId[] = [
  "back",
  "triceps",
  "glutes",
  "hamstrings",
  "calves",
];

const EXACT_REGION_ALIASES: Record<string, MuscleRegionId> = {
  ohp: "shoulders",
  rdl: "hamstrings",
  abs: "core",
};

/**
 * Longest-match-wins table mapping normalized exercise names and keywords to
 * the 10 anatomical regions. Specific compound overrides (e.g. close-grip bench
 * -> triceps, Romanian deadlift -> hamstrings, leg curl -> hamstrings, chest
 * supported row -> back) outrank shorter substrings.
 */
const REGION_PATTERNS: Array<{ key: string; region: MuscleRegionId }> = [
  // Chest
  { key: "inclinebenchpress", region: "chest" },
  { key: "dumbbellbenchpress", region: "chest" },
  { key: "inclinedumbbellpress", region: "chest" },
  { key: "declinebenchpress", region: "chest" },
  { key: "inclinecableflyes", region: "chest" },
  { key: "chestpressmachine", region: "chest" },
  { key: "benchpress", region: "chest" },
  { key: "cableflyes", region: "chest" },
  { key: "pecdeckfly", region: "chest" },
  { key: "chestdips", region: "chest" },
  { key: "pushups", region: "chest" },
  { key: "pushup", region: "chest" },
  { key: "chest", region: "chest" },
  { key: "pec", region: "chest" },
  { key: "fly", region: "chest" },

  // Shoulders
  { key: "dumbbellshoulderpress", region: "shoulders" },
  { key: "machineshoulderpress", region: "shoulders" },
  { key: "overheadpressohp", region: "shoulders" },
  { key: "cablelateralraise", region: "shoulders" },
  { key: "militarypress", region: "shoulders" },
  { key: "overheadpress", region: "shoulders" },
  { key: "lateralraise", region: "shoulders" },
  { key: "reardeltfly", region: "shoulders" },
  { key: "arnoldpress", region: "shoulders" },
  { key: "uprightrow", region: "shoulders" },
  { key: "shoulder", region: "shoulders" },
  { key: "shrugs", region: "shoulders" },
  { key: "shrug", region: "shoulders" },
  { key: "delt", region: "shoulders" },

  // Biceps
  { key: "inclinedumbbellcurl", region: "biceps" },
  { key: "concentrationcurl", region: "biceps" },
  { key: "dumbbellbicepcurl", region: "biceps" },
  { key: "cablebicepcurl", region: "biceps" },
  { key: "barbellcurl", region: "biceps" },
  { key: "preachercurl", region: "biceps" },
  { key: "hammercurl", region: "biceps" },
  { key: "bicepcurl", region: "biceps" },
  { key: "bicep", region: "biceps" },
  { key: "curl", region: "biceps" },

  // Triceps
  { key: "overheadtricepextension", region: "triceps" },
  { key: "closegripbenchpress", region: "triceps" },
  { key: "triceppushdown", region: "triceps" },
  { key: "skullcrushers", region: "triceps" },
  { key: "skullcrusher", region: "triceps" },
  { key: "tricepdips", region: "triceps" },
  { key: "closegrip", region: "triceps" },
  { key: "pushdown", region: "triceps" },
  { key: "tricep", region: "triceps" },

  // Back
  { key: "straightarmpulldown", region: "back" },
  { key: "chestsupportedrow", region: "back" },
  { key: "seatedcablerow", region: "back" },
  { key: "backextension", region: "back" },
  { key: "latpulldown", region: "back" },
  { key: "dumbbellrow", region: "back" },
  { key: "barbellrow", region: "back" },
  { key: "facepulls", region: "back" },
  { key: "facepull", region: "back" },
  { key: "deadlift", region: "back" },
  { key: "pulldown", region: "back" },
  { key: "pullups", region: "back" },
  { key: "pullup", region: "back" },
  { key: "chinups", region: "back" },
  { key: "chinup", region: "back" },
  { key: "tbarrow", region: "back" },
  { key: "row", region: "back" },

  // Core
  { key: "hanginglegraise", region: "core" },
  { key: "abwheelrollout", region: "core" },
  { key: "russiantwists", region: "core" },
  { key: "declinesitup", region: "core" },
  { key: "cablecrunch", region: "core" },
  { key: "legraise", region: "core" },
  { key: "abwheel", region: "core" },
  { key: "oblique", region: "core" },
  { key: "crunch", region: "core" },
  { key: "plank", region: "core" },
  { key: "situp", region: "core" },
  { key: "core", region: "core" },

  // Quads
  { key: "bulgariansplitsquat", region: "quads" },
  { key: "barbellbacksquat", region: "quads" },
  { key: "walkinglunges", region: "quads" },
  { key: "barbellsquat", region: "quads" },
  { key: "legextension", region: "quads" },
  { key: "gobletsquat", region: "quads" },
  { key: "frontsquat", region: "quads" },
  { key: "splitsquat", region: "quads" },
  { key: "hacksquat", region: "quads" },
  { key: "legpress", region: "quads" },
  { key: "squat", region: "quads" },
  { key: "lunge", region: "quads" },
  { key: "quad", region: "quads" },

  // Hamstrings
  { key: "romaniandeadlift", region: "hamstrings" },
  { key: "stifflegdeadlift", region: "hamstrings" },
  { key: "seatedlegcurl", region: "hamstrings" },
  { key: "lyinglegcurl", region: "hamstrings" },
  { key: "hamstring", region: "hamstrings" },
  { key: "legcurl", region: "hamstrings" },

  // Glutes
  { key: "glutebridge", region: "glutes" },
  { key: "hipthrust", region: "glutes" },
  { key: "kickback", region: "glutes" },
  { key: "glute", region: "glutes" },

  // Calves
  { key: "standingcalfraise", region: "calves" },
  { key: "seatedcalfraise", region: "calves" },
  { key: "calves", region: "calves" },
  { key: "calf", region: "calves" },
];

const STORED_GROUP_FALLBACK: Record<string, MuscleRegionId> = {
  Chest: "chest",
  Back: "back",
  Shoulders: "shoulders",
  Core: "core",
};

/**
 * Resolve an exercise name (and optional stored macro muscleGroup) into one of
 * the 10 anatomical regions for the body view, or null if ambiguous/unmapped.
 */
export function lookupMuscleRegion(
  exerciseName: string,
  storedMuscleGroup?: string | null,
): MuscleRegionId | null {
  const norm = exerciseName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (norm) {
    if (EXACT_REGION_ALIASES[norm]) {
      return EXACT_REGION_ALIASES[norm];
    }

    // Word-level short abbreviations in the raw name (e.g. "DB RDL", "Seated OHP")
    const words = exerciseName.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    for (const w of words) {
      if (EXACT_REGION_ALIASES[w]) {
        return EXACT_REGION_ALIASES[w];
      }
      if (w === "lat" || w === "lats") {
        return "back";
      }
    }

    let bestRegion: MuscleRegionId | null = null;
    let bestLen = 0;
    for (const entry of REGION_PATTERNS) {
      if (norm.includes(entry.key) && entry.key.length > bestLen) {
        bestRegion = entry.region;
        bestLen = entry.key.length;
      }
    }
    if (bestRegion) return bestRegion;
  }

  if (storedMuscleGroup && STORED_GROUP_FALLBACK[storedMuscleGroup]) {
    return STORED_GROUP_FALLBACK[storedMuscleGroup];
  }

  return null;
}
