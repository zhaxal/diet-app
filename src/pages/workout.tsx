import type { GetServerSideProps } from "next";
import { fromNodeHeaders } from "better-auth/node";
import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSnackbar } from "notistack";
import { db } from "@/database";
import { auth } from "@/lib/auth";
import { MUSCLE_GROUPS } from "@/lib/default-exercises";
import {
  isValidCalendarDate,
  prettyDate,
  shiftDate,
  stripEnding,
  todayStr,
  weekEnding,
} from "@/lib/time";
import { fromKg, isWeightUnit, type WeightUnit } from "@/lib/units";
import {
  calculateSessionStats,
  formatWorkoutNote,
  parseWorkoutNote,
} from "@/lib/workout-parser";
import type {
  ExerciseSummaryStats,
  MacroWorkoutSummary,
  SerializedWorkout,
} from "@/lib/workout-stats";
import { WORKOUT_TEMPLATES } from "@/lib/workout-templates";
import BottomNav from "@/components/BottomNav";
import RestTimer from "@/components/RestTimer";
import WorkoutImportModal from "@/components/WorkoutImportModal";
import WorkoutNoteEditor from "@/components/WorkoutNoteEditor";
import WorkoutProgress from "@/components/WorkoutProgress";

interface WorkoutPageProps {
  userId: string;
  weightUnit: WeightUnit;
  timezone: string;
}

interface SessionDateSummary {
  id: string;
  date: string;
  title: string;
  setsCount: number;
  volume: number;
}

interface ExerciseSearchItem {
  id: string;
  name: string;
  normalized: string;
  muscleGroup: string;
  isCustom: boolean;
  summary: ExerciseSummaryStats | null;
}

export const getServerSideProps = (async (context) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(context.req.headers),
  });
  if (!session) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  const user = await db
    .selectFrom("user")
    .select(["id", "weight_unit", "timezone"])
    .where("id", "=", session.user.id)
    .executeTakeFirst();

  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return {
    props: {
      userId: user.id,
      weightUnit: isWeightUnit(user.weight_unit) ? user.weight_unit : "kg",
      timezone: user.timezone,
    },
  };
}) satisfies GetServerSideProps<WorkoutPageProps>;

export default function WorkoutPage({ userId, weightUnit }: WorkoutPageProps) {
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();

  const [today] = useState(todayStr);
  const [date, setDate] = useState(todayStr);
  const [sessions, setSessions] = useState<SessionDateSummary[]>([]);
  const [summary30, setSummary30] = useState<MacroWorkoutSummary | null>(null);
  const [workout, setWorkout] = useState<SerializedWorkout | null>(null);
  const [exerciseStats, setExerciseStats] = useState<Record<string, ExerciseSummaryStats>>({});
  const [loading, setLoading] = useState(true);

  const [activeMode, setActiveMode] = useState(false);
  const [title, setTitle] = useState("Workout");
  const [rawNote, setRawNote] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "draft" | "saving" | "saved">("idle");
  const [refreshToken, setRefreshToken] = useState(0);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [exQuery, setExQuery] = useState("");
  const [exMuscle, setExMuscle] = useState<string>("All");
  const [exResults, setExResults] = useState<ExerciseSearchItem[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);

  const stripEnd = stripEnding(date, today);
  const weekDays = useMemo(() => weekEnding(stripEnd), [stripEnd]);
  const sessionDates = useMemo(() => new Set(sessions.map((s) => s.date)), [sessions]);

  useEffect(() => {
    const qd = typeof router.query.d === "string" ? router.query.d : "";
    if (qd && isValidCalendarDate(qd)) {
      setDate(qd > today ? today : qd);
    }
  }, [router.query.d, today]);

  const loadMeta = useCallback(async () => {
    try {
      const [dRes, sRes] = await Promise.all([
        fetch("/api/workouts/dates"),
        fetch("/api/workouts/summary?days=30"),
      ]);
      if (dRes.ok) {
        const dj = await dRes.json();
        setSessions(dj.sessions || []);
      }
      if (sRes.ok) {
        const sj = await sRes.json();
        setSummary30(sj.summary || null);
      }
    } catch {}
  }, []);

  const loadWorkout = useCallback(
    async (targetDate: string) => {
      setLoading(true);
      setConfirmDelete(false);
      try {
        const res = await fetch(`/api/workouts?date=${encodeURIComponent(targetDate)}`);
        if (!res.ok) throw new Error();
        const json = await res.json();
        const w = (json.workout || null) as SerializedWorkout | null;
        setWorkout(w);
        setExerciseStats(json.exerciseStats || {});

        const draftKey = `workout_draft_${userId}_${targetDate}`;
        let localDraft: { title?: string; rawNote?: string; updatedAt?: number } | null = null;
        try {
          const raw = localStorage.getItem(draftKey);
          if (raw) localDraft = JSON.parse(raw);
        } catch {}

        if (
          localDraft?.rawNote &&
          (!w || (localDraft.updatedAt ?? 0) > Date.parse(w.updatedAt))
        ) {
          setTitle(localDraft.title || "Workout");
          setRawNote(localDraft.rawNote);
          setActiveMode(true);
          setSaveState("draft");
        } else if (w) {
          setTitle(w.title || "Workout");
          setRawNote(w.rawNote);
          setActiveMode(true);
          setSaveState("saved");
        } else {
          setTitle("Workout");
          setRawNote("");
          setActiveMode(false);
          setSaveState("idle");
        }
      } catch {
        enqueueSnackbar("Could not load workout", { variant: "error" });
      } finally {
        setLoading(false);
      }
    },
    [userId, enqueueSnackbar],
  );

  useEffect(() => {
    loadMeta();
  }, [loadMeta, refreshToken]);

  useEffect(() => {
    loadWorkout(date);
  }, [date, loadWorkout]);

  const persistWorkout = useCallback(
    async (targetDate: string, nextTitle: string, nextNote: string) => {
      if (!nextNote.trim()) return;
      setSaveState("saving");
      try {
        const res = await fetch("/api/workouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: targetDate,
            title: nextTitle.trim() || "Workout",
            rawNote: nextNote,
            source: "ui",
          }),
        });
        if (!res.ok) throw new Error();
        const json = await res.json();
        setWorkout(json.workout || null);
        setExerciseStats(json.exerciseStats || {});
        setSaveState("saved");
        setRefreshToken((n) => n + 1);
        try {
          localStorage.removeItem(`workout_draft_${userId}_${targetDate}`);
        } catch {}
      } catch {
        setSaveState("draft");
        enqueueSnackbar("Failed to save workout", { variant: "error" });
      }
    },
    [userId, enqueueSnackbar],
  );

  const scheduleSave = useCallback(
    (nextTitle: string, nextNote: string) => {
      try {
        localStorage.setItem(
          `workout_draft_${userId}_${date}`,
          JSON.stringify({ title: nextTitle, rawNote: nextNote, updatedAt: Date.now() }),
        );
      } catch {}
      setSaveState("draft");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        persistWorkout(date, nextTitle, nextNote);
      }, 1200);
    },
    [date, userId, persistWorkout],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const selectDate = useCallback(
    (next: string) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (activeMode && rawNote.trim()) {
          persistWorkout(date, title, rawNote);
        }
      }
      const clamped = next > today ? today : next;
      setDate(clamped);
      router.replace(clamped === today ? "/workout" : `/workout?d=${clamped}`, undefined, {
        shallow: true,
      });
    },
    [today, date, activeMode, rawNote, title, persistWorkout, router],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        selectDate(shiftDate(date, -1));
      } else if (e.key === "ArrowRight" && date < today) {
        e.preventDefault();
        selectDate(shiftDate(date, 1));
      } else if (e.key.toLowerCase() === "t") {
        selectDate(today);
      } else if (e.key === "1") {
        router.push("/");
      } else if (e.key === "2") {
        router.push("/workout");
      } else if (e.key === "3") {
        router.push("/settings");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [date, today, selectDate, router]);

  useEffect(() => {
    if (!pickerOpen) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/exercises?q=${encodeURIComponent(exQuery)}&muscle=${encodeURIComponent(exMuscle)}`,
        );
        if (res.ok && active) {
          const json = await res.json();
          setExResults(json.exercises || []);
        }
      } catch {}
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [pickerOpen, exQuery, exMuscle]);

  const startWithNote = (nextTitle: string, nextNote: string) => {
    setTitle(nextTitle);
    setRawNote(nextNote);
    setActiveMode(true);
    scheduleSave(nextTitle, nextNote);
  };

  const handleRepeatLast = async () => {
    const last = sessions.find((s) => s.date !== date);
    if (!last) return;
    const res = await fetch(`/api/workouts?date=${encodeURIComponent(last.date)}`);
    if (!res.ok) return;
    const json = await res.json();
    const prev = json.workout as SerializedWorkout | null;
    if (!prev) return;
    startWithNote(prev.title, prev.rawNote);
  };

  const handleFormatNote = () => {
    const parsed = parseWorkoutNote(rawNote, weightUnit);
    const formatted = formatWorkoutNote({
      title: parsed.title !== "Workout" ? parsed.title : title,
      notes: parsed.notes,
      exercises: parsed.exercises,
    });
    setRawNote(formatted);
    scheduleSave(title, formatted);
  };

  const handleInsertExercise = (exName: string) => {
    const snippet = `\n${exName}\n- 0${weightUnit} x 8\n`;
    const next = (rawNote.trimEnd() + "\n" + snippet).trimStart();
    setRawNote(next);
    setPickerOpen(false);
    scheduleSave(title, next);
    requestAnimationFrame(() => noteRef.current?.focus());
  };

  const handleDeleteWorkout = async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    try {
      localStorage.removeItem(`workout_draft_${userId}_${date}`);
    } catch {}
    if (workout) {
      await fetch(`/api/workouts?id=${encodeURIComponent(workout.id)}`, { method: "DELETE" });
    }
    setWorkout(null);
    setRawNote("");
    setTitle("Workout");
    setActiveMode(false);
    setSaveState("idle");
    setConfirmDelete(false);
    setRefreshToken((n) => n + 1);
    enqueueSnackbar("Workout deleted", { variant: "info" });
  };

  const parsedLive = useMemo(() => parseWorkoutNote(rawNote, weightUnit), [rawNote, weightUnit]);
  const liveMetrics = useMemo(
    () => calculateSessionStats(parsedLive.exercises, weightUnit),
    [parsedLive, weightUnit],
  );
  const lastOtherSession = useMemo(() => sessions.find((s) => s.date !== date), [sessions, date]);

  return (
    <>
      <Head>
        <title>Workout — rationd</title>
      </Head>

      <main className="mx-auto max-w-2xl px-3 pb-32 pt-3 space-y-2.5">
        {/* 7-day strip */}
        <div className="panel p-1.5 grid grid-cols-7 gap-1">
          {weekDays.map((d) => {
            const isSelected = d === date;
            const trained = sessionDates.has(d);
            const weekday = new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
              weekday: "narrow",
            });
            return (
              <button
                key={d}
                type="button"
                onClick={() => selectDate(d)}
                className={`cell-btn flex flex-col items-center gap-1 rounded px-1 py-1.5 text-center transition-colors cursor-pointer ${
                  isSelected ? "bg-panel-2 border border-ink" : "hover:bg-panel-2"
                }`}
              >
                <span className="text-2xs text-ink-faint uppercase">{weekday}</span>
                <span className={`num text-xs ${isSelected ? "font-bold text-ink" : "text-ink-dim"}`}>
                  {d.slice(8)}
                </span>
                <div
                  className="w-full h-1 rounded-sm"
                  style={{ background: trained ? "var(--accent)" : "var(--line-soft)" }}
                />
              </button>
            );
          })}
        </div>

        {/* Date header */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold">{prettyDate(date)}</h1>
            {date !== today && (
              <button
                type="button"
                onClick={() => selectDate(today)}
                className="btn btn-ghost text-2xs px-2 py-0.5"
              >
                Today
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="btn btn-ghost text-2xs px-2 py-1"
            >
              Import
            </button>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && selectDate(e.target.value)}
              aria-label="Pick workout date"
              className="field num text-xs"
            />
          </div>
        </div>

        {/* Workout Card */}
        <section className="panel p-4 space-y-3">
          {loading ? (
            <div className="py-6 text-xs text-ink-faint">Loading workout…</div>
          ) : !activeMode ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
                  Start a workout
                </h2>
                <button
                  type="button"
                  onClick={() => startWithNote("Workout", "# Workout\n\n")}
                  className="btn btn-primary"
                >
                  Blank note
                </button>
              </div>

              {lastOtherSession && (
                <button
                  type="button"
                  onClick={handleRepeatLast}
                  className="panel bg-panel-2 w-full p-2.5 text-left hover:border-accent transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold">
                    Repeat last: {lastOtherSession.title}
                  </div>
                  <div className="num text-2xs text-ink-faint">
                    {lastOtherSession.date} · {lastOtherSession.setsCount} sets ·{" "}
                    {lastOtherSession.volume} {weightUnit}
                  </div>
                </button>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {WORKOUT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => startWithNote(tpl.name, tpl.rawNote(weightUnit))}
                    className="panel bg-panel-2 p-2.5 text-left hover:border-accent transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold">{tpl.name}</div>
                    <div className="text-2xs text-ink-faint">{tpl.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                  <input
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      scheduleSave(e.target.value, rawNote);
                    }}
                    className="field font-semibold text-sm flex-1"
                    placeholder="Workout title"
                  />
                  <span className="num text-2xs text-ink-faint shrink-0">
                    {saveState === "saving"
                      ? "saving…"
                      : saveState === "saved"
                        ? "saved"
                        : saveState === "draft"
                          ? "draft"
                          : ""}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDetailsOpen(true)}
                    className="btn btn-ghost text-2xs px-2 py-1"
                  >
                    Details ({liveMetrics.totalSets})
                  </button>
                  {confirmDelete ? (
                    <button
                      type="button"
                      onClick={handleDeleteWorkout}
                      onBlur={() => setConfirmDelete(false)}
                      className="btn btn-ghost text-2xs text-over px-2 py-1"
                    >
                      Sure?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="btn btn-ghost text-2xs px-2 py-1"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {rawNote.trim().length > 0 && parsedLive.exercises.length === 0 && (
                <div className="panel bg-panel-2 p-2 text-2xs text-warn">
                  No sets recognized yet. Write an exercise name on a line, then sets like{" "}
                  <code className="num">- 80{weightUnit} x 8</code>.
                </div>
              )}

              <WorkoutNoteEditor
                value={rawNote}
                onChange={(next) => {
                  setRawNote(next);
                  scheduleSave(title, next);
                }}
                weightUnit={weightUnit}
                textareaRef={noteRef}
                placeholder={`# Push Day\n\nBench Press\n- 80${weightUnit} x 8`}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="btn btn-ghost"
                  >
                    + Add exercise
                  </button>
                  <button
                    type="button"
                    onClick={handleFormatNote}
                    className="btn btn-ghost"
                  >
                    Format note
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => persistWorkout(date, title, rawNote)}
                  className="btn btn-primary"
                >
                  Save now
                </button>
              </div>

              <RestTimer />
            </>
          )}
        </section>

        <WorkoutProgress refreshToken={refreshToken} />

        {summary30 && summary30.totalWorkouts > 0 && (
          <section className="panel p-3.5 space-y-2">
            <div className="text-2xs uppercase tracking-wider text-ink-faint">
              Last 30 days
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Sessions</div>
                <div className="num text-sm font-semibold">{summary30.totalWorkouts}</div>
              </div>
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Volume</div>
                <div className="num text-sm font-semibold">
                  {summary30.totalVolume.toLocaleString()} {weightUnit}
                </div>
              </div>
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Sets</div>
                <div className="num text-sm font-semibold">{summary30.totalSets}</div>
              </div>
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Reps</div>
                <div className="num text-sm font-semibold">{summary30.totalReps}</div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Add Exercise Modal */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Exercise"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-3"
        >
          <div className="panel w-full max-w-lg p-4 space-y-3 max-h-[85dvh] flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">Add Exercise</h2>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="btn btn-ghost px-2 py-1"
              >
                Close
              </button>
            </div>

            <input
              type="search"
              value={exQuery}
              onChange={(e) => setExQuery(e.target.value)}
              placeholder="Search exercises..."
              className="field w-full"
            />

            <div className="flex gap-1 overflow-x-auto no-scrollbar pb-1">
              {MUSCLE_GROUPS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setExMuscle(m)}
                  className={`btn text-2xs px-2 py-1 shrink-0 ${
                    exMuscle === m ? "btn-primary" : "btn-ghost"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="divide-y divide-line-soft border border-line rounded bg-panel-2 overflow-y-auto flex-1">
              {exResults.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => handleInsertExercise(ex.name)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-panel cursor-pointer"
                >
                  <div>
                    <div className="font-medium">{ex.name}</div>
                    <div className="text-2xs text-ink-faint">
                      {ex.muscleGroup}
                      {ex.summary?.lastPerformance ? ` · last: ${ex.summary.lastPerformance}` : ""}
                    </div>
                  </div>
                  <span className="text-accent text-xs">+</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Session Details Modal */}
      {detailsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Session Details"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-3"
        >
          <div className="panel w-full max-w-lg p-4 space-y-3 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">Session Details</h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="btn btn-ghost px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Volume</div>
                <div className="num text-sm font-semibold">
                  {liveMetrics.totalVolume} {weightUnit}
                </div>
              </div>
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Sets</div>
                <div className="num text-sm font-semibold">{liveMetrics.totalSets}</div>
              </div>
              <div className="panel bg-panel-2 p-2">
                <div className="text-2xs text-ink-faint uppercase">Reps</div>
                <div className="num text-sm font-semibold">{liveMetrics.totalReps}</div>
              </div>
            </div>

            <div className="space-y-2">
              {parsedLive.exercises.map((ex, i) => {
                const stats = exerciseStats[ex.normalized];
                return (
                  <div key={`${ex.normalized}-${i}`} className="panel bg-panel-2 p-2.5 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold">{ex.name}</span>
                      <span className="num text-2xs text-ink-dim">{ex.sets.length} sets</span>
                    </div>
                    {stats?.lastPerformance && (
                      <div className="text-2xs text-ink-faint num">
                        Prev ({stats.lastDate}): {stats.lastPerformance} · Best:{" "}
                        {fromKg(stats.bestWeightKg, weightUnit)} {weightUnit}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <WorkoutImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setRefreshToken((n) => n + 1);
          loadWorkout(date);
        }}
      />

      <BottomNav active="workout" />
    </>
  );
}
