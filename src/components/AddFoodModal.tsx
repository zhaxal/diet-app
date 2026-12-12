import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useSnackbar } from "notistack";
import BarcodeScanner from "./BarcodeScanner";
import { scaleMacros, type Macros } from "@/lib/macros";
import { consumedAtFor } from "@/lib/time";
import {
  baseUnitFor,
  comparableUnits,
  formatQuantity,
  MEALS,
  QUANTITY_UNITS,
  scaleFactor,
  unitLabel,
  unitsFor,
  type Basis,
  type MealType,
  type QuantityUnit,
  type ServingUnit,
} from "@/lib/units";
import { restateAmount } from "@/lib/entry-portion";

export interface FavoriteItem extends Macros {
  id: string;
  name: string;
  mealType: string | null;
}

export interface RecentFoodItem extends Macros {
  name: string;
  count: number;
  lastAt: string;
  byMeal: Record<string, number>;
  mealType: string;
  productId: string | null;
  quantity: number | null;
  quantityUnit: QuantityUnit | null;
}

export interface ProductItem extends Macros {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  basis: Basis;
  servingSize: number | null;
  servingUnit: ServingUnit | null;
}

export interface CopiedTrayItem extends Macros {
  key: string;
  name: string;
  productId: string | null;
  quantity: number | null;
  quantityUnit: QuantityUnit | null;
}

const TRAY_KEY = "diet.copied.v1";

export function readTray(userId: string): CopiedTrayItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TRAY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { userId?: string; items?: CopiedTrayItem[] };
    if (parsed.userId !== userId || !Array.isArray(parsed.items)) return [];
    return parsed.items;
  } catch {
    return [];
  }
}

export function addToTray(userId: string, items: Omit<CopiedTrayItem, "key">[]) {
  if (typeof window === "undefined") return;
  const cur = readTray(userId);
  const next = [...cur];
  for (const it of items) {
    const key = `${it.name.toLowerCase()}::${it.calories}::${it.quantity ?? ""}::${it.quantityUnit ?? ""}`;
    const idx = next.findIndex((x) => x.key === key);
    if (idx !== -1) next.splice(idx, 1);
    next.unshift({ ...it, key });
  }
  try {
    localStorage.setItem(TRAY_KEY, JSON.stringify({ userId, items: next.slice(0, 12) }));
  } catch {}
}

export function clearTray() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(TRAY_KEY);
  } catch {}
}

interface AddFoodModalProps {
  userId: string;
  date: string;
  meal: MealType;
  favorites: FavoriteItem[];
  recent: RecentFoodItem[];
  initialQuery?: string;
  onLogged: () => void;
  onFavoriteSaved: () => void;
}

interface ComposerForm {
  name: string;
  mealType: MealType;
  amount: string;
  unit: QuantityUnit;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  sugar: string;
  sodium: string;
  brand: string;
  barcode: string;
  basis: Basis;
}

interface ReferenceSource {
  kind: "manual" | "product" | "portion";
  productId?: string | null;
  perAmount: number;
  perUnit: QuantityUnit;
  serving?: { size: number; unit: ServingUnit } | null;
  basis?: Basis;
  macros: Macros;
}

export default function AddFoodModal({
  userId,
  date,
  meal,
  favorites,
  recent,
  initialQuery = "",
  onLogged,
  onFavoriteSaved,
}: AddFoodModalProps) {
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const [query, setQuery] = useState(initialQuery);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [offResults, setOffResults] = useState<Array<Macros & { name: string }>>([]);
  const [offUnavailable, setOffUnavailable] = useState(false);
  const [searchingOff, setSearchingOff] = useState(false);
  const [tray, setTray] = useState<CopiedTrayItem[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [manualPer100, setManualPer100] = useState(false);
  const [refSource, setRefSource] = useState<ReferenceSource | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<ComposerForm>({
    defaultValues: {
      name: "",
      mealType: meal,
      amount: "100",
      unit: "g",
      calories: "",
      protein: "0",
      carbs: "0",
      fat: "0",
      fiber: "0",
      sugar: "0",
      sodium: "0",
      brand: "",
      barcode: "",
      basis: "100g",
    },
  });

  useEffect(() => {
    setTray(readTray(userId));
  }, [userId]);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products?q=${encodeURIComponent(query.trim())}`);
        if (res.ok && active) {
          const json = await res.json();
          setProducts(json.products || []);
        }
      } catch {}
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setOffResults([]);
      setOffUnavailable(false);
      setSearchingOff(false);
      return;
    }
    let active = true;
    setSearchingOff(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(q)}`);
        if (res.ok && active) {
          const json = await res.json();
          setOffResults(json.results || []);
          setOffUnavailable(Boolean(json.unavailable));
        }
      } catch {
        if (active) setOffUnavailable(true);
      } finally {
        if (active) setSearchingOff(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);

  const qLower = query.trim().toLowerCase();
  const filteredTray = useMemo(
    () => tray.filter((t) => !qLower || t.name.toLowerCase().includes(qLower)),
    [tray, qLower],
  );
  const filteredEaten = useMemo(() => {
    const all = [
      ...favorites.map((f) => ({
        kind: "fav" as const,
        name: f.name,
        macros: f as Macros,
        productId: null as string | null,
        quantity: null as number | null,
        quantityUnit: null as QuantityUnit | null,
      })),
      ...recent.map((r) => ({
        kind: "recent" as const,
        name: r.name,
        macros: r as Macros,
        productId: r.productId,
        quantity: r.quantity,
        quantityUnit: r.quantityUnit,
      })),
    ];
    return all.filter((item) => !qLower || item.name.toLowerCase().includes(qLower)).slice(0, 12);
  }, [favorites, recent, qLower]);

  const openManual = () => {
    setRefSource(null);
    setManualPer100(false);
    setShowTrace(false);
    reset({
      name: query.trim(),
      mealType: meal,
      amount: "100",
      unit: "g",
      calories: "",
      protein: "0",
      carbs: "0",
      fat: "0",
      fiber: "0",
      sugar: "0",
      sodium: "0",
      brand: "",
      barcode: "",
      basis: "100g",
    });
    setComposerOpen(true);
  };

  const openFromProduct = (p: ProductItem) => {
    const serving = p.servingSize && p.servingUnit ? { size: p.servingSize, unit: p.servingUnit } : null;
    const defUnit: QuantityUnit = serving ? "serving" : baseUnitFor(p.basis);
    const defAmt = serving ? "1" : "100";
    const baseMacros: Macros = {
      calories: p.calories,
      protein: p.protein,
      carbs: p.carbs,
      fat: p.fat,
      fiber: p.fiber,
      sugar: p.sugar,
      sodium: p.sodium,
    };
    setRefSource({
      kind: "product",
      productId: p.id,
      perAmount: 100,
      perUnit: baseUnitFor(p.basis),
      serving,
      basis: p.basis,
      macros: baseMacros,
    });
    setShowTrace(p.fiber > 0 || p.sugar > 0 || p.sodium > 0);
    reset({
      name: p.brand ? `${p.name} (${p.brand})` : p.name,
      mealType: meal,
      amount: defAmt,
      unit: defUnit,
      calories: String(p.calories),
      protein: String(p.protein),
      carbs: String(p.carbs),
      fat: String(p.fat),
      fiber: String(p.fiber),
      sugar: String(p.sugar),
      sodium: String(p.sodium),
      brand: p.brand || "",
      barcode: p.barcode || "",
      basis: p.basis,
    });
    setComposerOpen(true);
  };

  const openFromPortion = (
    name: string,
    macros: Macros,
    productId: string | null,
    quantity: number | null,
    quantityUnit: QuantityUnit | null,
  ) => {
    if (quantity && quantityUnit) {
      setRefSource({
        kind: "portion",
        productId,
        perAmount: quantity,
        perUnit: quantityUnit,
        macros,
      });
    } else {
      setRefSource({
        kind: "portion",
        productId,
        perAmount: 1,
        perUnit: "serving",
        macros,
      });
    }
    setShowTrace(macros.fiber > 0 || macros.sugar > 0 || macros.sodium > 0);
    reset({
      name,
      mealType: meal,
      amount: quantity ? String(quantity) : "1",
      unit: quantityUnit ?? "serving",
      calories: String(macros.calories),
      protein: String(macros.protein),
      carbs: String(macros.carbs),
      fat: String(macros.fat),
      fiber: String(macros.fiber),
      sugar: String(macros.sugar),
      sodium: String(macros.sodium),
      brand: "",
      barcode: "",
      basis: "100g",
    });
    setComposerOpen(true);
  };

  const openFromOff = (item: Macros & { name: string }) => {
    setRefSource({
      kind: "product",
      productId: null,
      perAmount: 100,
      perUnit: "g",
      basis: "100g",
      macros: item,
    });
    setShowTrace(item.fiber > 0 || item.sugar > 0 || item.sodium > 0);
    reset({
      name: item.name,
      mealType: meal,
      amount: "100",
      unit: "g",
      calories: String(item.calories),
      protein: String(item.protein),
      carbs: String(item.carbs),
      fat: String(item.fat),
      fiber: String(item.fiber),
      sugar: String(item.sugar),
      sodium: String(item.sodium),
      brand: "",
      barcode: "",
      basis: "100g",
    });
    setComposerOpen(true);
  };

  const handleBarcodeDetected = async (code: string) => {
    try {
      const res = await fetch(`/api/products/barcode/${encodeURIComponent(code)}`);
      const json = await res.json();
      if (json.source === "saved" && json.product) {
        openFromProduct(json.product as ProductItem);
        return;
      }
      if (json.source === "openfoodfacts" && json.product) {
        const off = json.product as ProductItem;
        // Save to user catalog so it carries a real productId
        const saveRes = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(off),
        });
        if (saveRes.ok) {
          const saved = await saveRes.json();
          openFromProduct(saved.product as ProductItem);
          return;
        }
        openFromOff(off);
        return;
      }
      enqueueSnackbar(`Barcode ${code} not found — enter manually`, { variant: "info" });
      setRefSource(null);
      reset({
        name: "",
        mealType: meal,
        amount: "100",
        unit: "g",
        calories: "",
        protein: "0",
        carbs: "0",
        fat: "0",
        fiber: "0",
        sugar: "0",
        sodium: "0",
        brand: "",
        barcode: code,
        basis: "100g",
      });
      setComposerOpen(true);
    } catch {
      enqueueSnackbar("Barcode lookup failed", { variant: "error" });
    }
  };

  const watched = watch();
  const amountNum = parseFloat(watched.amount);
  const currentUnit = watched.unit;

  const previewMacros: Macros = useMemo(() => {
    if (refSource) {
      const factor = scaleFactor(
        { amount: amountNum, unit: currentUnit },
        { amount: refSource.perAmount, unit: refSource.perUnit },
        refSource.serving,
      );
      if (factor !== null) return scaleMacros(refSource.macros, factor);
    }
    const base: Macros = {
      calories: parseFloat(watched.calories) || 0,
      protein: parseFloat(watched.protein) || 0,
      carbs: parseFloat(watched.carbs) || 0,
      fat: parseFloat(watched.fat) || 0,
      fiber: parseFloat(watched.fiber) || 0,
      sugar: parseFloat(watched.sugar) || 0,
      sodium: parseFloat(watched.sodium) || 0,
    };
    if (!refSource && manualPer100) {
      const factor = scaleFactor(
        { amount: amountNum, unit: currentUnit },
        { amount: 100, unit: baseUnitFor(watched.basis) },
      );
      return factor !== null ? scaleMacros(base, factor) : base;
    }
    return scaleMacros(base, 1);
  }, [refSource, amountNum, currentUnit, watched, manualPer100]);

  const availableUnits: QuantityUnit[] = useMemo(() => {
    if (refSource?.kind === "product" && refSource.basis) {
      return unitsFor(refSource.basis, Boolean(refSource.serving));
    }
    if (refSource?.kind === "portion") {
      return comparableUnits(refSource.perUnit);
    }
    if (!refSource && manualPer100) {
      return unitsFor(watched.basis, false);
    }
    return [...QUANTITY_UNITS];
  }, [refSource, manualPer100, watched.basis]);

  const onSubmit = async (form: ComposerForm) => {
    const qty = parseFloat(form.amount);
    const hasQty = (refSource || manualPer100) && Number.isFinite(qty) && qty > 0;
    const payload = {
      name: form.name.trim(),
      mealType: form.mealType,
      calories: previewMacros.calories,
      protein: previewMacros.protein,
      carbs: previewMacros.carbs,
      fat: previewMacros.fat,
      fiber: previewMacros.fiber,
      sugar: previewMacros.sugar,
      sodium: previewMacros.sodium,
      ...(refSource?.productId ? { productId: refSource.productId } : {}),
      ...(hasQty ? { quantity: qty, quantityUnit: form.unit } : {}),
      consumedAt: consumedAtFor(date),
    };

    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      enqueueSnackbar(json.error || "Failed to log food", { variant: "error" });
      return;
    }

    const entryId = json.entry?.id as string | undefined;
    setComposerOpen(false);
    onLogged();
    enqueueSnackbar(`Logged ${payload.name} (${payload.calories} kcal)`, {
      variant: "success",
      action: entryId
        ? (key) => (
            <button
              type="button"
              onClick={async () => {
                closeSnackbar(key);
                await fetch(`/api/entries/${entryId}`, { method: "DELETE" });
                onLogged();
              }}
              className="text-xs font-semibold uppercase underline ml-2 cursor-pointer"
            >
              Undo
            </button>
          )
        : undefined,
    });
  };

  const handleSaveFavorite = async () => {
    const name = watched.name.trim();
    if (!name) return;
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        mealType: watched.mealType,
        ...previewMacros,
      }),
    });
    if (res.ok) {
      enqueueSnackbar(`Saved "${name}" to favorites`, { variant: "success" });
      onFavoriteSaved();
    } else {
      enqueueSnackbar("Could not save favorite", { variant: "error" });
    }
  };

  const handleSaveLabel = async () => {
    const name = watched.name.trim();
    if (!name) return;
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        brand: watched.brand.trim() || null,
        barcode: watched.barcode.trim() || null,
        basis: watched.basis,
        calories: parseFloat(watched.calories) || 0,
        protein: parseFloat(watched.protein) || 0,
        carbs: parseFloat(watched.carbs) || 0,
        fat: parseFloat(watched.fat) || 0,
        fiber: parseFloat(watched.fiber) || 0,
        sugar: parseFloat(watched.sugar) || 0,
        sodium: parseFloat(watched.sodium) || 0,
      }),
    });
    if (res.ok) {
      enqueueSnackbar(`Saved "${name}" to product catalog`, { variant: "success" });
    } else {
      enqueueSnackbar("Could not save product label", { variant: "error" });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search saved products, history, Open Food Facts..."
          className="field flex-1 min-w-[180px]"
        />
        <button type="button" onClick={() => setScannerOpen(true)} className="btn btn-ghost">
          Scan barcode
        </button>
        <button type="button" onClick={openManual} className="btn btn-primary">
          Manual
        </button>
      </div>

      {filteredTray.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-2xs uppercase tracking-wider text-ink-faint">Copied tray</span>
            <button
              type="button"
              onClick={() => {
                clearTray();
                setTray([]);
              }}
              className="text-2xs text-ink-faint hover:text-ink cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="divide-y divide-line-soft border border-line rounded bg-panel-2">
            {filteredTray.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => openFromPortion(t.name, t, t.productId, t.quantity, t.quantityUnit)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-panel cursor-pointer"
              >
                <span className="truncate">
                  {t.name}
                  {t.quantity && t.quantityUnit && (
                    <span className="text-ink-faint ml-1.5">
                      ({formatQuantity(t.quantity, t.quantityUnit)})
                    </span>
                  )}
                </span>
                <span className="num text-ink-dim shrink-0">{t.calories} kcal</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {products.length > 0 && (
        <div className="space-y-1">
          <div className="text-2xs uppercase tracking-wider text-ink-faint">Saved labels</div>
          <div className="divide-y divide-line-soft border border-line rounded bg-panel-2 max-h-48 overflow-y-auto">
            {products.slice(0, 12).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openFromProduct(p)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-panel cursor-pointer"
              >
                <span className="truncate">
                  {p.name}
                  {p.brand && <span className="text-ink-faint ml-1">({p.brand})</span>}
                </span>
                <span className="num text-ink-dim shrink-0">
                  {p.calories} kcal / {p.basis}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {filteredEaten.length > 0 && (
        <div className="space-y-1">
          <div className="text-2xs uppercase tracking-wider text-ink-faint">Eaten before</div>
          <div className="divide-y divide-line-soft border border-line rounded bg-panel-2 max-h-48 overflow-y-auto">
            {filteredEaten.map((item, idx) => (
              <button
                key={`${item.name}-${idx}`}
                type="button"
                onClick={() =>
                  openFromPortion(
                    item.name,
                    item.macros,
                    item.productId,
                    item.quantity,
                    item.quantityUnit,
                  )
                }
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-panel cursor-pointer"
              >
                <span className="truncate">
                  {item.kind === "fav" && <span className="text-accent mr-1">★</span>}
                  {item.name}
                </span>
                <span className="num text-ink-dim shrink-0">{item.macros.calories} kcal</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {query.trim().length >= 2 && (
        <div className="space-y-1">
          <div className="text-2xs uppercase tracking-wider text-ink-faint">
            Open Food Facts {searchingOff && "· searching…"}
          </div>
          {offUnavailable ? (
            <div className="text-xs text-ink-faint">Open Food Facts could not be reached.</div>
          ) : offResults.length === 0 && !searchingOff ? (
            <div className="text-xs text-ink-faint">No matches found.</div>
          ) : (
            <div className="divide-y divide-line-soft border border-line rounded bg-panel-2 max-h-48 overflow-y-auto">
              {offResults.map((r, i) => (
                <button
                  key={`${r.name}-${i}`}
                  type="button"
                  onClick={() => openFromOff(r)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-panel cursor-pointer"
                >
                  <span className="truncate">{r.name}</span>
                  <span className="num text-ink-dim shrink-0">{r.calories} kcal / 100g</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <BarcodeScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {composerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Food Entry Composer"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-3"
        >
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="panel w-full max-w-lg p-4 space-y-3 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">
                {refSource ? "Confirm & Scale" : "Manual Food Entry"}
              </h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="btn btn-ghost px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Name</label>
                <input
                  {...register("name", { required: true })}
                  className="field w-full"
                  placeholder="e.g. Greek yoghurt"
                />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Meal</label>
                <select {...register("mealType")} className="field w-full">
                  {MEALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!refSource && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setManualPer100(false)}
                  className={`btn ${!manualPer100 ? "btn-primary" : "btn-ghost"}`}
                >
                  As eaten
                </button>
                <button
                  type="button"
                  onClick={() => setManualPer100(true)}
                  className={`btn ${manualPer100 ? "btn-primary" : "btn-ghost"}`}
                >
                  Per 100 g/ml
                </button>
                {manualPer100 && (
                  <select
                    {...register("basis")}
                    onChange={(e) => {
                      const nextBasis = e.target.value as Basis;
                      setValue("basis", nextBasis);
                      setValue("unit", baseUnitFor(nextBasis));
                    }}
                    className="field"
                  >
                    <option value="100g">per 100g</option>
                    <option value="100ml">per 100ml</option>
                  </select>
                )}
              </div>
            )}

            {(refSource || manualPer100) && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Amount</label>
                  <input
                    type="number"
                    step="any"
                    {...register("amount")}
                    className="field num w-full"
                  />
                </div>
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Unit</label>
                  <select
                    {...register("unit")}
                    onChange={(e) => {
                      const nextU = e.target.value as QuantityUnit;
                      const prevU = watched.unit;
                      if (nextU !== prevU && watched.amount) {
                        setValue("amount", restateAmount(watched.amount, prevU, nextU));
                      }
                      setValue("unit", nextU);
                    }}
                    className="field w-full"
                  >
                    {availableUnits.map((u) => (
                      <option key={u} value={u}>
                        {unitLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {!refSource && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Calories</label>
                    <input type="number" step="1" {...register("calories", { required: true })} className="field num w-full" />
                  </div>
                  <div>
                    <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Protein (g)</label>
                    <input type="number" step="0.1" {...register("protein")} className="field num w-full" />
                  </div>
                  <div>
                    <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Carbs (g)</label>
                    <input type="number" step="0.1" {...register("carbs")} className="field num w-full" />
                  </div>
                  <div>
                    <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Fat (g)</label>
                    <input type="number" step="0.1" {...register("fat")} className="field num w-full" />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowTrace((v) => !v)}
                  className="text-2xs text-ink-dim hover:text-ink underline cursor-pointer"
                >
                  {showTrace ? "Hide fiber / sugar / sodium" : "+ Fiber, sugar, sodium"}
                </button>

                {showTrace && (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Fiber (g)</label>
                      <input type="number" step="0.1" {...register("fiber")} className="field num w-full" />
                    </div>
                    <div>
                      <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Sugar (g)</label>
                      <input type="number" step="0.1" {...register("sugar")} className="field num w-full" />
                    </div>
                    <div>
                      <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">Sodium (mg)</label>
                      <input type="number" step="1" {...register("sodium")} className="field num w-full" />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="panel bg-panel-2 p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="num text-xs">
                <span className="text-accent font-bold">{previewMacros.calories} kcal</span>
                <span className="text-ink-dim ml-2">
                  P {previewMacros.protein}g · C {previewMacros.carbs}g · F {previewMacros.fat}g
                </span>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={handleSaveFavorite} className="btn btn-ghost text-2xs px-2 py-1">
                  ★ Favorite
                </button>
                {!refSource?.productId && (
                  <button type="button" onClick={handleSaveLabel} className="btn btn-ghost text-2xs px-2 py-1">
                    Save label
                  </button>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line-soft">
              <button type="button" onClick={() => setComposerOpen(false)} className="btn btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className="btn btn-primary">
                {isSubmitting ? "Logging…" : "Log food"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
