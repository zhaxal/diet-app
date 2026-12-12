import type { GetServerSideProps } from "next";
import { fromNodeHeaders } from "better-auth/node";
import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSnackbar } from "notistack";
import { db } from "@/database";
import { auth } from "@/lib/auth";
import { resizePortion, restateAmount } from "@/lib/entry-portion";
import { type Macros } from "@/lib/macros";
import {
  consumedAtFor,
  formatTime,
  isValidCalendarDate,
  localDateInTz,
  prettyDate,
  shiftDate,
  stripEnding,
  todayStr,
  weekEnding,
} from "@/lib/time";
import {
  comparableUnits,
  formatQuantity,
  isWeightUnit,
  MEALS,
  mealForNow,
  QUANTITY_UNITS,
  unitLabel,
  type MealType,
  type QuantityUnit,
  type WeightUnit,
} from "@/lib/units";
import AddFoodModal, {
  addToTray,
  type FavoriteItem,
  type RecentFoodItem,
} from "@/components/AddFoodModal";
import BottomNav from "@/components/BottomNav";
import Meter, { MeterFill } from "@/components/Meter";
import { LineChart } from "@/components/MiniChart";
import TrendsCard from "@/components/TrendsCard";

interface GoalsProps {
  dailyCalories: number | null;
  dailyProtein: number | null;
  dailyCarbs: number | null;
  dailyFat: number | null;
  dailyFiber: number | null;
  dailySugar: number | null;
  dailySodium: number | null;
  weightUnit: WeightUnit;
  timezone: string;
}

interface HomeProps {
  userId: string;
  email: string;
  initialGoals: GoalsProps;
  initialOpenTrends: boolean;
}

interface EntryItem extends Macros {
  id: string;
  name: string;
  mealType: MealType;
  productId: string | null;
  quantity: number | null;
  quantityUnit: QuantityUnit | null;
  source: string;
  consumedAt: string;
}

interface WeightItem {
  id: string;
  weight: number;
  weightKg: number;
  enteredUnit: WeightUnit;
  loggedAt: string;
}

const OFFLINE_KEY = "diet.offline.v1";

export const getServerSideProps = (async (context) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(context.req.headers),
  });
  if (!session) {
    return {
      redirect: {
        destination: "/login",
        permanent: false,
      },
    };
  }

  const tab = context.query.tab;
  if (tab === "workout") {
    return { redirect: { destination: "/workout", permanent: false } };
  }
  if (tab === "settings") {
    return { redirect: { destination: "/settings", permanent: false } };
  }

  const user = await db
    .selectFrom("user")
    .selectAll()
    .where("id", "=", session.user.id)
    .executeTakeFirst();

  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return {
    props: {
      userId: user.id,
      email: user.email,
      initialGoals: {
        dailyCalories: user.daily_calories,
        dailyProtein: user.daily_protein,
        dailyCarbs: user.daily_carbs,
        dailyFat: user.daily_fat,
        dailyFiber: user.daily_fiber,
        dailySugar: user.daily_sugar,
        dailySodium: user.daily_sodium,
        weightUnit: isWeightUnit(user.weight_unit) ? user.weight_unit : "kg",
        timezone: user.timezone,
      },
      initialOpenTrends: tab === "trends",
    },
  };
}) satisfies GetServerSideProps<HomeProps>;

export default function FoodPage({
  userId,
  initialGoals,
  initialOpenTrends,
}: HomeProps) {
  const router = useRouter();
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();

  const [today, setToday] = useState(todayStr);
  const [date, setDate] = useState(todayStr);
  const [goals, setGoals] = useState<GoalsProps>(initialGoals);
  const [entries, setEntries] = useState<EntryItem[]>([]);
  const [dayCalories, setDayCalories] = useState<Record<string, number>>({});
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [recent, setRecent] = useState<RecentFoodItem[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightItem[]>([]);
  const [loadingDay, setLoadingDay] = useState(true);
  const [staleAt, setStaleAt] = useState<number | null>(null);

  const [meal, setMeal] = useState<MealType>(() => mealForNow());
  const [showAdd, setShowAdd] = useState(false);
  const [quickFilter, setQuickFilter] = useState("");
  const [pendingQuick, setPendingQuick] = useState<{
    name: string;
    macros: Macros;
    productId?: string | null;
    quantity?: number | null;
    quantityUnit?: QuantityUnit | null;
  } | null>(null);
  const [showMicro, setShowMicro] = useState(
    Boolean(initialGoals.dailyFiber || initialGoals.dailySugar || initialGoals.dailySodium),
  );
  const [trendsOpen, setTrendsOpen] = useState(initialOpenTrends);
  const [weightTrendOpen, setWeightTrendOpen] = useState(false);
  const [weightInput, setWeightInput] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);

  const [editingEntry, setEditingEntry] = useState<EntryItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editMeal, setEditMeal] = useState<MealType>("snack");
  const [editQty, setEditQty] = useState("");
  const [editUnit, setEditUnit] = useState<QuantityUnit>("g");
  const [editCal, setEditCal] = useState("");
  const [editPro, setEditPro] = useState("");
  const [editCarb, setEditCarb] = useState("");
  const [editFat, setEditFat] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stripEnd = stripEnding(date, today);
  const weekDays = useMemo(() => weekEnding(stripEnd), [stripEnd]);
  const reqSeq = useRef(0);

  // Sync URL ?d= parameter
  useEffect(() => {
    const qd = typeof router.query.d === "string" ? router.query.d : "";
    if (qd && isValidCalendarDate(qd)) {
      setDate(qd > today ? today : qd);
    }
  }, [router.query.d, today]);

  // Sync browser timezone automatically
  useEffect(() => {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (browserTz && browserTz !== goals.timezone) {
      fetch("/api/goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: browserTz }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json?.goals) setGoals(json.goals);
        })
        .catch(() => {});
    }
  }, [goals.timezone]);

  const loadAccountData = useCallback(async () => {
    try {
      const [gRes, fRes, wRes] = await Promise.all([
        fetch("/api/goals"),
        fetch("/api/favorites"),
        fetch("/api/weight"),
      ]);
      if (gRes.ok) {
        const gj = await gRes.json();
        if (gj.goals) setGoals(gj.goals);
      }
      if (fRes.ok) {
        const fj = await fRes.json();
        setFavorites(fj.favorites || []);
        setRecent(fj.recent || []);
      }
      if (wRes.ok) {
        const wj = await wRes.json();
        setWeightLogs(wj.logs || []);
      }
    } catch {}
  }, []);

  const loadDay = useCallback(
    async (targetDate: string) => {
      const seq = ++reqSeq.current;
      setLoadingDay(true);
      try {
        const res = await fetch(`/api/entries?date=${encodeURIComponent(targetDate)}`);
        if (!res.ok) throw new Error("Failed to load entries");
        const json = await res.json();
        if (seq !== reqSeq.current) return;
        const list = (json.entries || []) as EntryItem[];
        setEntries(list);
        setStaleAt(null);
        const sumCal = list.reduce((s, e) => s + e.calories, 0);
        setDayCalories((prev) => ({ ...prev, [targetDate]: sumCal }));

        if (targetDate === today) {
          try {
            localStorage.setItem(
              OFFLINE_KEY,
              JSON.stringify({ userId, date: targetDate, at: Date.now(), entries: list }),
            );
          } catch {}
        }
      } catch {
        if (seq !== reqSeq.current) return;
        try {
          const raw = localStorage.getItem(OFFLINE_KEY);
          if (raw) {
            const snap = JSON.parse(raw) as {
              userId?: string;
              date?: string;
              at?: number;
              entries?: EntryItem[];
            };
            if (snap.userId === userId && snap.date === targetDate && Array.isArray(snap.entries)) {
              setEntries(snap.entries);
              setStaleAt(snap.at ?? Date.now());
            }
          }
        } catch {}
      } finally {
        if (seq === reqSeq.current) setLoadingDay(false);
      }
    },
    [today, userId],
  );

  const loadStripTotals = useCallback(async (days: string[]) => {
    try {
      const from = days[0];
      const to = days[days.length - 1];
      const res = await fetch(`/api/trends?from=${from}&to=${to}`);
      if (!res.ok) return;
      const json = await res.json();
      const map: Record<string, number> = {};
      for (const n of json.nutrition || []) {
        map[n.date] = n.calories;
      }
      setDayCalories((prev) => ({ ...prev, ...map }));
    } catch {}
  }, []);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    loadDay(date);
  }, [date, loadDay]);

  useEffect(() => {
    loadStripTotals(weekDays);
  }, [weekDays, loadStripTotals]);

  useEffect(() => {
    const onFocus = () => {
      const nowToday = todayStr();
      if (nowToday !== today) setToday(nowToday);
      loadDay(date);
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [date, today, loadDay]);

  const selectDate = useCallback(
    (next: string) => {
      const clamped = next > today ? today : next;
      setDate(clamped);
      router.replace(clamped === today ? "/" : `/?d=${clamped}`, undefined, { shallow: true });
    },
    [today, router],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        selectDate(shiftDate(date, -1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (date < today) selectDate(shiftDate(date, 1));
      } else if (e.key.toLowerCase() === "t") {
        selectDate(today);
      } else if (e.key.toLowerCase() === "n" || e.key === "/") {
        e.preventDefault();
        setShowAdd((v) => !v);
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

  const totals = useMemo(() => {
    return entries.reduce(
      (acc, e) => ({
        calories: acc.calories + e.calories,
        protein: Math.round((acc.protein + e.protein) * 10) / 10,
        carbs: Math.round((acc.carbs + e.carbs) * 10) / 10,
        fat: Math.round((acc.fat + e.fat) * 10) / 10,
        fiber: Math.round((acc.fiber + e.fiber) * 10) / 10,
        sugar: Math.round((acc.sugar + e.sugar) * 10) / 10,
        sodium: Math.round(acc.sodium + e.sodium),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 },
    );
  }, [entries]);

  const byMeal = useMemo(() => {
    const map: Record<MealType, EntryItem[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    };
    const sorted = [...entries].sort(
      (a, b) => Date.parse(a.consumedAt) - Date.parse(b.consumedAt),
    );
    for (const e of sorted) {
      (map[e.mealType] || map.snack).push(e);
    }
    return map;
  }, [entries]);

  const logQuickFood = async (
    item: {
      name: string;
      macros: Macros;
      productId?: string | null;
      quantity?: number | null;
      quantityUnit?: QuantityUnit | null;
    },
    targetMeal: MealType,
  ) => {
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: item.name,
        mealType: targetMeal,
        ...item.macros,
        ...(item.productId ? { productId: item.productId } : {}),
        ...(item.quantity ? { quantity: item.quantity, quantityUnit: item.quantityUnit ?? "g" } : {}),
        consumedAt: consumedAtFor(date),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      enqueueSnackbar(json.error || "Failed to log item", { variant: "error" });
      return;
    }
    const id = json.entry?.id as string | undefined;
    setPendingQuick(null);
    loadDay(date);
    loadAccountData();
    enqueueSnackbar(`Logged ${item.name} (${item.macros.calories} kcal)`, {
      variant: "success",
      action: id
        ? (key) => (
            <button
              type="button"
              onClick={async () => {
                closeSnackbar(key);
                await fetch(`/api/entries/${id}`, { method: "DELETE" });
                loadDay(date);
              }}
              className="text-xs font-semibold uppercase underline ml-2 cursor-pointer"
            >
              Undo
            </button>
          )
        : undefined,
    });
  };

  const handleQuickTap = (item: {
    name: string;
    macros: Macros;
    productId?: string | null;
    quantity?: number | null;
    quantityUnit?: QuantityUnit | null;
  }) => {
    if (date === today) {
      logQuickFood(item, meal);
    } else {
      setPendingQuick(item);
    }
  };

  const handleDeleteEntry = async (entry: EntryItem) => {
    const res = await fetch(`/api/entries/${entry.id}`, { method: "DELETE" });
    if (!res.ok) {
      enqueueSnackbar("Failed to delete entry", { variant: "error" });
      return;
    }
    setConfirmDeleteId(null);
    loadDay(date);
    enqueueSnackbar(`Deleted "${entry.name}"`, {
      variant: "info",
      action: (key) => (
        <button
          type="button"
          onClick={async () => {
            closeSnackbar(key);
            await fetch("/api/entries", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: entry.name,
                calories: entry.calories,
                protein: entry.protein,
                carbs: entry.carbs,
                fat: entry.fat,
                fiber: entry.fiber,
                sugar: entry.sugar,
                sodium: entry.sodium,
                mealType: entry.mealType,
                productId: entry.productId,
                quantity: entry.quantity,
                quantityUnit: entry.quantityUnit,
                source: entry.source === "mcp" ? "mcp" : "ui",
                consumedAt: entry.consumedAt,
              }),
            });
            loadDay(date);
          }}
          className="text-xs font-semibold uppercase underline ml-2 cursor-pointer"
        >
          Undo
        </button>
      ),
    });
  };

  const openEditModal = (entry: EntryItem) => {
    setEditingEntry(entry);
    setEditName(entry.name);
    setEditMeal(entry.mealType);
    setEditQty(entry.quantity != null ? String(entry.quantity) : "");
    setEditUnit(entry.quantityUnit ?? "g");
    setEditCal(String(entry.calories));
    setEditPro(String(entry.protein));
    setEditCarb(String(entry.carbs));
    setEditFat(String(entry.fat));
  };

  const handleQtyChange = (val: string) => {
    setEditQty(val);
    if (!editingEntry || editingEntry.quantity == null) return;
    const q = parseFloat(val);
    if (!Number.isFinite(q) || q <= 0) return;
    const scaled = resizePortion(editingEntry, q, editUnit);
    if (scaled) {
      setEditCal(String(scaled.calories));
      setEditPro(String(scaled.protein));
      setEditCarb(String(scaled.carbs));
      setEditFat(String(scaled.fat));
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const q = parseFloat(editQty);
    const body: Record<string, unknown> = {
      name: editName.trim(),
      mealType: editMeal,
      calories: Math.max(0, Math.round(Number(editCal) || 0)),
      protein: Math.max(0, Number(editPro) || 0),
      carbs: Math.max(0, Number(editCarb) || 0),
      fat: Math.max(0, Number(editFat) || 0),
    };
    if (editingEntry.quantity != null && Number.isFinite(q) && q > 0) {
      body.quantity = q;
      body.quantityUnit = editUnit;
    }

    const res = await fetch(`/api/entries/${editingEntry.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      enqueueSnackbar("Failed to update entry", { variant: "error" });
      return;
    }
    setEditingEntry(null);
    loadDay(date);
    enqueueSnackbar("Entry updated", { variant: "success" });
  };

  const handleCopyYesterday = async () => {
    const yesterday = shiftDate(date, -1);
    const res = await fetch("/api/entries/copy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: yesterday, to: date }),
    });
    const json = await res.json();
    if (res.ok) {
      enqueueSnackbar(`Copied ${json.copied} entries from ${yesterday}`, { variant: "success" });
      loadDay(date);
    } else {
      enqueueSnackbar(json.error || "Could not copy entries", { variant: "error" });
    }
  };

  const dayWeight = useMemo(
    () =>
      [...weightLogs]
        .reverse()
        .find((w) => localDateInTz(w.loggedAt, goals.timezone) === date),
    [weightLogs, date, goals.timezone],
  );

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(weightInput);
    if (!Number.isFinite(val) || val <= 0) {
      enqueueSnackbar("Enter a valid weight", { variant: "warning" });
      return;
    }
    setSavingWeight(true);
    try {
      const res = await fetch("/api/weight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight: val,
          unit: goals.weightUnit,
          loggedAt: consumedAtFor(date),
        }),
      });
      if (!res.ok) throw new Error();
      setWeightInput("");
      loadAccountData();
      enqueueSnackbar(`Logged ${val} ${goals.weightUnit}`, { variant: "success" });
    } catch {
      enqueueSnackbar("Failed to log weight", { variant: "error" });
    } finally {
      setSavingWeight(false);
    }
  };

  const handleDeleteWeight = async (id: string) => {
    const res = await fetch(`/api/weight/${id}`, { method: "DELETE" });
    if (res.ok) {
      loadAccountData();
      enqueueSnackbar("Removed weight entry", { variant: "info" });
    }
  };

  const calGoal = goals.dailyCalories;
  const calDiff = calGoal != null ? calGoal - totals.calories : null;
  const qLower = quickFilter.trim().toLowerCase();
  const filteredFavs = favorites.filter((f) => !qLower || f.name.toLowerCase().includes(qLower));
  const filteredRec = recent
    .filter((r) => !qLower || r.name.toLowerCase().includes(qLower))
    .slice(0, 12);

  return (
    <>
      <Head>
        <title>rationd</title>
      </Head>

      <main className="mx-auto max-w-2xl px-3 pb-32 pt-3 space-y-2.5">
        {/* 7-day strip */}
        <div className="panel p-1.5 grid grid-cols-7 gap-1">
          {weekDays.map((d) => {
            const isSelected = d === date;
            const cals = dayCalories[d] ?? 0;
            const frac = calGoal && calGoal > 0 ? Math.min(1, cals / calGoal) : cals > 0 ? 1 : 0;
            const over = Boolean(calGoal && calGoal > 0 && cals > calGoal);
            const dayNum = d.slice(8);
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
                  {dayNum}
                </span>
                <div className="w-full h-1 rounded-sm overflow-hidden" style={{ background: "var(--line-soft)" }}>
                  <MeterFill fraction={frac} over={over} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Date header bar */}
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
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && selectDate(e.target.value)}
            aria-label="Pick date"
            className="field num text-xs"
          />
        </div>

        {staleAt !== null && (
          <div className="panel bg-panel-2 p-2.5 flex items-center justify-between text-xs text-warn">
            <span>Offline — showing cached data from {formatTime(staleAt)}</span>
            <button type="button" onClick={() => loadDay(date)} className="btn btn-ghost text-2xs">
              Retry
            </button>
          </div>
        )}

        {/* Log food panel */}
        <section className="panel">
          <div className="flex items-center justify-between px-3 py-2 border-b border-line-soft">
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider cursor-pointer"
            >
              <span className="num text-accent">{showAdd ? "−" : "+"}</span>
              <span>Log food</span>
            </button>
            <select
              value={meal}
              onChange={(e) => setMeal(e.target.value as MealType)}
              aria-label="Active meal"
              className="field text-xs py-1"
            >
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3">
            {showAdd ? (
              <AddFoodModal
                userId={userId}
                date={date}
                meal={meal}
                favorites={favorites}
                recent={recent}
                initialQuery={quickFilter}
                onLogged={() => {
                  loadDay(date);
                  loadAccountData();
                }}
                onFavoriteSaved={loadAccountData}
              />
            ) : (
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={quickFilter}
                    onChange={(e) => setQuickFilter(e.target.value)}
                    placeholder="Quick filter or search..."
                    className="field flex-1 text-xs"
                  />
                  {quickFilter.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowAdd(true)}
                      className="btn btn-primary"
                    >
                      Search all
                    </button>
                  )}
                </div>

                {pendingQuick && (
                  <div className="panel bg-panel-2 p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs">
                      Log <strong>{pendingQuick.name}</strong> to:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {MEALS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => logQuickFood(pendingQuick, m)}
                          className="btn btn-ghost text-2xs px-2 py-1"
                        >
                          {m}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPendingQuick(null)}
                        className="btn btn-ghost text-2xs px-2 py-1"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}

                {filteredFavs.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar scroll-fade-x pb-0.5">
                    {filteredFavs.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => handleQuickTap({ name: f.name, macros: f })}
                        className="panel bg-panel-2 px-2.5 py-1.5 text-left shrink-0 hover:border-accent transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-medium truncate max-w-[140px]">
                          <span className="text-accent mr-1">★</span>
                          {f.name}
                        </div>
                        <div className="num text-2xs text-ink-faint">{f.calories} kcal</div>
                      </button>
                    ))}
                  </div>
                )}

                {filteredRec.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar scroll-fade-x pb-0.5">
                    {filteredRec.map((r) => (
                      <button
                        key={r.name}
                        type="button"
                        onClick={() =>
                          handleQuickTap({
                            name: r.name,
                            macros: r,
                            productId: r.productId,
                            quantity: r.quantity,
                            quantityUnit: r.quantityUnit,
                          })
                        }
                        className="panel bg-panel-2 px-2.5 py-1.5 text-left shrink-0 hover:border-accent transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-medium truncate max-w-[140px]">{r.name}</div>
                        <div className="num text-2xs text-ink-faint">{r.calories} kcal</div>
                      </button>
                    ))}
                  </div>
                )}

                {filteredFavs.length === 0 && filteredRec.length === 0 && (
                  <p className="text-xs text-ink-faint">
                    Tap <strong className="text-ink">+ Log food</strong> to search, scan a barcode, or enter manually.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Telemetry panel */}
        <section className="panel overflow-hidden">
          <div className="gridlines p-3.5 border-b border-line-soft">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-2xs uppercase tracking-wider text-ink-faint">Calories</div>
                <div className="num text-2xl font-bold leading-tight">
                  {totals.calories}
                  {calGoal != null && (
                    <span className="text-sm font-normal text-ink-faint"> / {calGoal} kcal</span>
                  )}
                </div>
              </div>
              {calDiff !== null && (
                <div
                  className={`num text-xs font-semibold ${
                    calDiff < 0 ? "text-over" : "text-ok"
                  }`}
                >
                  {calDiff < 0 ? `${Math.abs(calDiff)} over` : `${calDiff} left`}
                </div>
              )}
            </div>
            {calGoal != null && calGoal > 0 && (
              <div className="mt-2.5 h-2 w-full rounded-sm overflow-hidden" style={{ background: "var(--line-soft)" }}>
                <MeterFill
                  fraction={Math.min(1, totals.calories / calGoal)}
                  over={totals.calories > calGoal}
                />
              </div>
            )}
          </div>

          <div className="p-3.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Meter label="Protein" value={totals.protein} goal={goals.dailyProtein} unit="g" bound="min" />
              <Meter label="Carbs" value={totals.carbs} goal={goals.dailyCarbs} unit="g" />
              <Meter label="Fat" value={totals.fat} goal={goals.dailyFat} unit="g" />
            </div>

            <button
              type="button"
              onClick={() => setShowMicro((v) => !v)}
              className="text-2xs text-ink-dim hover:text-ink underline cursor-pointer"
            >
              {showMicro ? "Hide fiber / sugar / sodium" : "+ 3 more nutrients"}
            </button>

            {showMicro && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <Meter label="Fiber" value={totals.fiber} goal={goals.dailyFiber} unit="g" bound="min" />
                <Meter label="Sugar" value={totals.sugar} goal={goals.dailySugar} unit="g" bound="max" />
                <Meter label="Sodium" value={totals.sodium} goal={goals.dailySodium} unit="mg" bound="max" />
              </div>
            )}
          </div>
        </section>

        {/* Meals list */}
        {loadingDay && entries.length === 0 ? (
          <div className="panel p-4 text-xs text-ink-faint">Loading entries…</div>
        ) : entries.length === 0 ? (
          <section className="panel p-4 space-y-2">
            <p className="text-xs text-ink-dim">Nothing logged for {prettyDate(date).toLowerCase()} yet.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowAdd(true)} className="btn btn-primary">
                Add food
              </button>
              <button type="button" onClick={handleCopyYesterday} className="btn btn-ghost">
                Copy previous day
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-2">
            {MEALS.map((m) => {
              const items = byMeal[m];
              if (items.length === 0) {
                return (
                  <div key={m} className="flex items-center justify-between px-1 py-0.5">
                    <span className="text-2xs uppercase tracking-wider text-ink-faint">{m}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMeal(m);
                        setShowAdd(true);
                      }}
                      className="text-2xs text-ink-dim hover:text-accent cursor-pointer"
                    >
                      + {m}
                    </button>
                  </div>
                );
              }
              const mealCal = items.reduce((s, e) => s + e.calories, 0);
              return (
                <section key={m} className="panel overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2 bg-panel-2 border-b border-line-soft">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider">{m}</span>
                      <span className="num text-xs text-ink-dim">{mealCal} kcal</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          addToTray(userId, items);
                          enqueueSnackbar(`Copied ${m} (${items.length}) to tray`, { variant: "info" });
                        }}
                        className="text-2xs text-ink-dim hover:text-ink cursor-pointer"
                      >
                        Copy meal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMeal(m);
                          setShowAdd(true);
                        }}
                        className="text-2xs text-accent hover:underline cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>

                  <ul className="divide-y divide-line-soft">
                    {items.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(e)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium truncate">{e.name}</span>
                            {e.source === "mcp" && (
                              <span className="text-2xs px-1 rounded border border-line text-ink-faint">
                                assistant
                              </span>
                            )}
                          </div>
                          <div className="text-2xs text-ink-faint num">
                            {e.quantity != null && e.quantityUnit
                              ? `${formatQuantity(e.quantity, e.quantityUnit)} · `
                              : ""}
                            P {e.protein}g · C {e.carbs}g · F {e.fat}g · {formatTime(e.consumedAt)}
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="num text-xs font-semibold">{e.calories}</span>
                          <button
                            type="button"
                            onClick={() => {
                              addToTray(userId, [e]);
                              enqueueSnackbar(`Copied "${e.name}" to tray`, { variant: "info" });
                            }}
                            title="Copy to tray"
                            className="text-2xs text-ink-faint hover:text-ink px-1.5 py-1 cursor-pointer"
                          >
                            ⧉
                          </button>
                          {confirmDeleteId === e.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(e)}
                              onBlur={() => setConfirmDeleteId(null)}
                              className="text-2xs text-over font-semibold px-1.5 py-1 cursor-pointer"
                            >
                              sure?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(e.id)}
                              aria-label={`Delete ${e.name}`}
                              className="text-2xs text-ink-faint hover:text-over px-1.5 py-1 cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        {/* Weight Card */}
        <section className="panel p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-2xs uppercase tracking-wider text-ink-faint">Body weight</div>
              {dayWeight ? (
                <div className="num text-sm font-semibold">
                  {dayWeight.weight} {goals.weightUnit}
                </div>
              ) : (
                <div className="text-xs text-ink-faint">No reading on {prettyDate(date).toLowerCase()}</div>
              )}
            </div>
            {weightLogs.length > 1 && (
              <button
                type="button"
                onClick={() => setWeightTrendOpen((v) => !v)}
                className="btn btn-ghost text-2xs px-2 py-1"
              >
                {weightTrendOpen ? "Hide trend" : `Trend (${weightLogs.length})`}
              </button>
            )}
          </div>

          <form onSubmit={handleSaveWeight} className="flex gap-2">
            <input
              type="number"
              step="0.05"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder={
                dayWeight
                  ? `Update (${dayWeight.weight} ${goals.weightUnit})`
                  : `Log weight (${goals.weightUnit})`
              }
              className="field num flex-1"
            />
            <button type="submit" disabled={savingWeight} className="btn btn-primary">
              {savingWeight ? "Saving…" : "Log"}
            </button>
          </form>

          {weightTrendOpen && weightLogs.length > 0 && (
            <div className="pt-2 border-t border-line-soft space-y-2">
              <LineChart
                data={weightLogs.map((w) => ({
                  label: localDateInTz(w.loggedAt, goals.timezone),
                  value: w.weight,
                }))}
                height={72}
              />
              <ul className="max-h-32 overflow-y-auto divide-y divide-line-soft text-xs">
                {[...weightLogs].reverse().slice(0, 15).map((w) => (
                  <li key={w.id} className="flex items-center justify-between py-1">
                    <span className="num text-ink-dim">
                      {localDateInTz(w.loggedAt, goals.timezone)} ·{" "}
                      <strong className="text-ink">
                        {w.weight} {goals.weightUnit}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteWeight(w.id)}
                      className="text-2xs text-ink-faint hover:text-over px-1.5 cursor-pointer"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Trends Accordion */}
        <section className="panel">
          <button
            type="button"
            onClick={() => setTrendsOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            <span>Trends & Analysis</span>
            <span className="num text-accent">{trendsOpen ? "−" : "+"}</span>
          </button>
          {trendsOpen && (
            <div className="p-3.5 pt-2 border-t border-line-soft">
              <TrendsCard weightUnit={goals.weightUnit} goals={goals} />
            </div>
          )}
        </section>
      </main>

      {/* Edit Entry Dialog */}
      {editingEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit food entry"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-3"
        >
          <form onSubmit={handleSaveEdit} className="panel w-full max-w-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">Edit entry</h2>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="btn btn-ghost px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Name</label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="field w-full"
                  required
                />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Meal</label>
                <select
                  value={editMeal}
                  onChange={(e) => setEditMeal(e.target.value as MealType)}
                  className="field w-full"
                >
                  {MEALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editingEntry.quantity != null && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Amount</label>
                  <input
                    type="number"
                    step="any"
                    value={editQty}
                    onChange={(e) => handleQtyChange(e.target.value)}
                    className="field num w-full"
                  />
                </div>
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Unit</label>
                  <select
                    value={editUnit}
                    onChange={(e) => {
                      const nextU = e.target.value as QuantityUnit;
                      setEditQty((prev) => restateAmount(prev, editUnit, nextU));
                      setEditUnit(nextU);
                    }}
                    className="field w-full"
                  >
                    {(editingEntry.quantityUnit
                      ? comparableUnits(editingEntry.quantityUnit)
                      : QUANTITY_UNITS
                    ).map((u) => (
                      <option key={u} value={u}>
                        {unitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Kcal</label>
                <input
                  type="number"
                  value={editCal}
                  onChange={(e) => setEditCal(e.target.value)}
                  className="field num w-full"
                />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">P (g)</label>
                <input
                  type="number"
                  step="0.1"
                  value={editPro}
                  onChange={(e) => setEditPro(e.target.value)}
                  className="field num w-full"
                />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">C (g)</label>
                <input
                  type="number"
                  step="0.1"
                  value={editCarb}
                  onChange={(e) => setEditCarb(e.target.value)}
                  className="field num w-full"
                />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">F (g)</label>
                <input
                  type="number"
                  step="0.1"
                  value={editFat}
                  onChange={(e) => setEditFat(e.target.value)}
                  className="field num w-full"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line-soft">
              <button type="button" onClick={() => setEditingEntry(null)} className="btn btn-ghost">
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      <BottomNav active="food" />
    </>
  );
}
