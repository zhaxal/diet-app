import type { GetServerSideProps } from "next";
import { fromNodeHeaders } from "better-auth/node";
import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useSnackbar } from "notistack";
import { db } from "@/database";
import { auth } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";
import { isWeightUnit, type Basis, type ServingUnit, type WeightUnit } from "@/lib/units";
import type { ProductItem } from "@/components/AddFoodModal";
import BottomNav from "@/components/BottomNav";
import TdeeCalculator from "@/components/TdeeCalculator";

interface SettingsProps {
  email: string;
  apiKey: string;
  initialGoals: {
    dailyCalories: number | null;
    dailyProtein: number | null;
    dailyCarbs: number | null;
    dailyFat: number | null;
    dailyFiber: number | null;
    dailySugar: number | null;
    dailySodium: number | null;
    weightUnit: WeightUnit;
    timezone: string;
    sex: string | null;
    birthYear: number | null;
    heightCm: number | null;
  };
}

interface GoalsForm {
  dailyCalories: string;
  dailyProtein: string;
  dailyCarbs: string;
  dailyFat: string;
  dailyFiber: string;
  dailySugar: string;
  dailySodium: string;
  weightUnit: WeightUnit;
}

interface PasswordForm {
  currentPassword: string;
  newPassword: string;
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
    .selectAll()
    .where("id", "=", session.user.id)
    .executeTakeFirst();

  if (!user) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return {
    props: {
      email: user.email,
      apiKey: user.api_key,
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
        sex: user.sex,
        birthYear: user.birth_year,
        heightCm: user.height_cm,
      },
    },
  };
}) satisfies GetServerSideProps<SettingsProps>;

export default function SettingsPage({ email, apiKey: initialApiKey, initialGoals }: SettingsProps) {
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();

  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const [apiKey, setApiKey] = useState(initialApiKey);
  const [showKey, setShowKey] = useState(false);
  const [origin, setOrigin] = useState("");
  const [showMicroGoals, setShowMicroGoals] = useState(
    Boolean(initialGoals.dailyFiber || initialGoals.dailySugar || initialGoals.dailySodium),
  );
  const [showTdee, setShowTdee] = useState(false);
  const [latestWeight, setLatestWeight] = useState<number | null>(null);
  const [profileBody, setProfileBody] = useState<{
    sex: string | null;
    birthYear: number | null;
    heightCm: number | null;
  }>({
    sex: initialGoals.sex,
    birthYear: initialGoals.birthYear,
    heightCm: initialGoals.heightCm,
  });

  const [productsOpen, setProductsOpen] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);

  const goalsForm = useForm<GoalsForm>({
    defaultValues: {
      dailyCalories: initialGoals.dailyCalories != null ? String(initialGoals.dailyCalories) : "",
      dailyProtein: initialGoals.dailyProtein != null ? String(initialGoals.dailyProtein) : "",
      dailyCarbs: initialGoals.dailyCarbs != null ? String(initialGoals.dailyCarbs) : "",
      dailyFat: initialGoals.dailyFat != null ? String(initialGoals.dailyFat) : "",
      dailyFiber: initialGoals.dailyFiber != null ? String(initialGoals.dailyFiber) : "",
      dailySugar: initialGoals.dailySugar != null ? String(initialGoals.dailySugar) : "",
      dailySodium: initialGoals.dailySodium != null ? String(initialGoals.dailySodium) : "",
      weightUnit: initialGoals.weightUnit,
    },
  });

  const pwForm = useForm<PasswordForm>();

  useEffect(() => {
    setOrigin(window.location.origin);
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    fetch("/api/weight")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const logs = json?.logs as Array<{ weight: number }> | undefined;
        if (logs && logs.length > 0) setLatestWeight(logs[logs.length - 1].weight);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!productsOpen) return;
    let active = true;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/products?q=${encodeURIComponent(productQuery.trim())}`);
      if (res.ok && active) {
        const json = await res.json();
        setProducts(json.products || []);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [productsOpen, productQuery]);

  const applyTheme = (next: "light" | "dark") => {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "dark" ? "#090c11" : "#eceef1");
  };

  const onSaveGoals = async (data: GoalsForm) => {
    const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
    const res = await fetch("/api/goals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dailyCalories: numOrNull(data.dailyCalories),
        dailyProtein: numOrNull(data.dailyProtein),
        dailyCarbs: numOrNull(data.dailyCarbs),
        dailyFat: numOrNull(data.dailyFat),
        dailyFiber: numOrNull(data.dailyFiber),
        dailySugar: numOrNull(data.dailySugar),
        dailySodium: numOrNull(data.dailySodium),
        weightUnit: data.weightUnit,
        ...profileBody,
      }),
    });
    if (res.ok) {
      enqueueSnackbar("Goals saved", { variant: "success" });
    } else {
      const json = await res.json();
      enqueueSnackbar(json.error || "Failed to save goals", { variant: "error" });
    }
  };

  const handleRegenerateKey = async () => {
    const res = await fetch("/api/auth/apikey", { method: "POST" });
    if (res.ok) {
      const json = await res.json();
      setApiKey(json.apiKey);
      enqueueSnackbar("MCP API key rotated", { variant: "success" });
    }
  };

  const onChangePassword = async (data: PasswordForm) => {
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok) {
      enqueueSnackbar(json.error || "Failed to change password", { variant: "error" });
      return;
    }
    pwForm.reset();
    enqueueSnackbar("Password updated", { variant: "success" });
  };

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const res = await fetch(`/api/products/${editingProduct.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editingProduct.name,
        brand: editingProduct.brand,
        basis: editingProduct.basis,
        calories: Number(editingProduct.calories),
        protein: Number(editingProduct.protein),
        carbs: Number(editingProduct.carbs),
        fat: Number(editingProduct.fat),
        fiber: Number(editingProduct.fiber),
        sugar: Number(editingProduct.sugar),
        sodium: Number(editingProduct.sodium),
        servingSize: editingProduct.servingSize,
        servingUnit: editingProduct.servingUnit,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setProducts((prev) => prev.map((p) => (p.id === json.product.id ? json.product : p)));
      setEditingProduct(null);
      enqueueSnackbar("Product updated", { variant: "success" });
    } else {
      enqueueSnackbar("Could not update product", { variant: "error" });
    }
  };

  const handleDeleteProduct = async (id: string) => {
    const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
    if (res.ok) {
      setProducts((prev) => prev.filter((p) => p.id !== id));
      enqueueSnackbar("Product deleted", { variant: "info" });
    }
  };

  const downloadExport = async (url: string, fallbackName: string) => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      enqueueSnackbar("Export failed", { variant: "error" });
    }
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem("diet.offline.v1");
      localStorage.removeItem("diet.copied.v1");
    } catch {}
    await authClient.signOut();
    router.push("/login");
  };

  const mcpUrl = `${origin}/api/mcp?key=${apiKey}`;
  const maskedUrl = `${origin}/api/mcp?key=••••••••••••••••`;

  return (
    <>
      <Head>
        <title>Settings — rationd</title>
      </Head>

      <main className="mx-auto max-w-2xl px-3 pb-32 pt-3 space-y-2.5">
        <header className="panel p-3.5 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-sm font-semibold">Settings</h1>
            <p className="text-xs text-ink-faint">{email}</p>
          </div>
          <div className="inline-flex rounded border border-line bg-panel-2 p-0.5">
            {(["light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => applyTheme(mode)}
                className={`cell-btn px-2.5 py-1 text-2xs uppercase tracking-wider rounded-sm cursor-pointer ${
                  theme === mode ? "bg-panel text-ink font-semibold" : "text-ink-dim"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </header>

        {/* Daily Goals */}
        <section className="panel p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
              Daily goals & units
            </h2>
            <button
              type="button"
              onClick={() => setShowTdee((v) => !v)}
              className="btn btn-ghost text-2xs px-2 py-1"
            >
              {showTdee ? "Hide TDEE" : "TDEE calculator"}
            </button>
          </div>

          {showTdee && (
            <TdeeCalculator
              weightUnit={goalsForm.watch("weightUnit")}
              initialWeight={latestWeight}
              initialSex={profileBody.sex}
              initialBirthYear={profileBody.birthYear}
              initialHeightCm={profileBody.heightCm}
              onApply={(t) => {
                goalsForm.setValue("dailyCalories", String(t.dailyCalories));
                goalsForm.setValue("dailyProtein", String(t.dailyProtein));
                goalsForm.setValue("dailyCarbs", String(t.dailyCarbs));
                goalsForm.setValue("dailyFat", String(t.dailyFat));
                setProfileBody({
                  sex: t.sex,
                  birthYear: t.birthYear,
                  heightCm: t.heightCm,
                });
                setShowTdee(false);
                enqueueSnackbar("Applied TDEE targets — click Save goals", { variant: "info" });
              }}
            />
          )}

          <form onSubmit={goalsForm.handleSubmit(onSaveGoals)} className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Calories
                </label>
                <input type="number" {...goalsForm.register("dailyCalories")} className="field num w-full" />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Protein (g)
                </label>
                <input type="number" step="0.1" {...goalsForm.register("dailyProtein")} className="field num w-full" />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Carbs (g)
                </label>
                <input type="number" step="0.1" {...goalsForm.register("dailyCarbs")} className="field num w-full" />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Fat (g)
                </label>
                <input type="number" step="0.1" {...goalsForm.register("dailyFat")} className="field num w-full" />
              </div>
              <div>
                <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                  Weight unit
                </label>
                <select {...goalsForm.register("weightUnit")} className="field w-full">
                  <option value="kg">kg</option>
                  <option value="lb">lb</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMicroGoals((v) => !v)}
              className="text-2xs text-ink-dim hover:text-ink underline cursor-pointer"
            >
              {showMicroGoals ? "Hide fiber / sugar / sodium" : "+ Fiber, sugar, sodium targets"}
            </button>

            {showMicroGoals && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                    Fiber (g)
                  </label>
                  <input type="number" step="0.1" {...goalsForm.register("dailyFiber")} className="field num w-full" />
                </div>
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                    Sugar (g)
                  </label>
                  <input type="number" step="0.1" {...goalsForm.register("dailySugar")} className="field num w-full" />
                </div>
                <div>
                  <label className="block text-2xs uppercase tracking-wider text-ink-faint mb-1">
                    Sodium (mg)
                  </label>
                  <input type="number" step="1" {...goalsForm.register("dailySodium")} className="field num w-full" />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-2xs text-ink-faint">Timezone: {initialGoals.timezone}</span>
              <button type="submit" className="btn btn-primary">
                Save goals
              </button>
            </div>
          </form>
        </section>

        {/* AI Assistant / MCP */}
        <section className="panel p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
              AI Assistant (MCP)
            </h2>
            <button
              type="button"
              onClick={() => router.push("/api-docs")}
              className="text-2xs text-accent underline cursor-pointer"
            >
              API Docs
            </button>
          </div>

          <div className="panel bg-panel-2 p-2 text-xs num break-all">
            {showKey ? mcpUrl : maskedUrl}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowKey((v) => !v)} className="btn btn-ghost">
              {showKey ? "Hide" : "Reveal"}
            </button>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard?.writeText(mcpUrl);
                enqueueSnackbar("Copied MCP connector URL", { variant: "success" });
              }}
              className="btn btn-primary"
            >
              Copy URL
            </button>
            <button type="button" onClick={handleRegenerateKey} className="btn btn-ghost">
              Rotate key
            </button>
          </div>
        </section>

        {/* Product catalog */}
        <section className="panel">
          <button
            type="button"
            onClick={() => setProductsOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            <span>Product catalog</span>
            <span className="num text-accent">{productsOpen ? "−" : "+"}</span>
          </button>

          {productsOpen && (
            <div className="p-3.5 pt-2 border-t border-line-soft space-y-2.5">
              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Filter saved products..."
                className="field w-full text-xs"
              />
              {products.length === 0 ? (
                <p className="text-xs text-ink-faint">No saved products.</p>
              ) : (
                <div className="divide-y divide-line-soft border border-line rounded bg-panel-2 max-h-60 overflow-y-auto">
                  {products.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(p)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="font-medium truncate">
                          {p.name} {p.brand && <span className="text-ink-faint">({p.brand})</span>}
                        </div>
                        <div className="num text-2xs text-ink-faint">
                          {p.calories} kcal / {p.basis} · P {p.protein} C {p.carbs} F {p.fat}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p.id)}
                        className="text-2xs text-ink-faint hover:text-over px-1.5 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Export */}
        <section className="panel p-3.5 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
            Data export
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadExport("/api/export?format=json", "diet-export.json")}
              className="btn btn-ghost"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => downloadExport("/api/export?format=csv", "diet-entries.csv")}
              className="btn btn-ghost"
            >
              Food CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadExport("/api/workouts/export?format=markdown", "workouts-export.md")
              }
              className="btn btn-ghost"
            >
              Workouts Markdown
            </button>
          </div>
        </section>

        {/* Change password */}
        <section className="panel p-3.5 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
            Change password
          </h2>
          <form onSubmit={pwForm.handleSubmit(onChangePassword)} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Current password"
              {...pwForm.register("currentPassword", { required: true })}
              className="field"
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="New password (8+ chars)"
              {...pwForm.register("newPassword", { required: true, minLength: 8 })}
              className="field"
            />
            <button type="submit" className="btn btn-primary">
              Update password
            </button>
          </form>
        </section>

        <button type="button" onClick={handleLogout} className="btn btn-ghost w-full py-2 text-over">
          Sign out
        </button>
      </main>

      {editingProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Product"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-3"
        >
          <form onSubmit={handleSaveProductEdit} className="panel w-full max-w-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider">Edit Product</h2>
              <button type="button" onClick={() => setEditingProduct(null)} className="btn btn-ghost px-2 py-1">
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={editingProduct.name}
                onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                className="field col-span-2"
                placeholder="Name"
              />
              <input
                value={editingProduct.brand || ""}
                onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value || null })}
                className="field"
                placeholder="Brand"
              />
              <select
                value={editingProduct.basis}
                onChange={(e) => setEditingProduct({ ...editingProduct, basis: e.target.value as Basis })}
                className="field"
              >
                <option value="100g">per 100g</option>
                <option value="100ml">per 100ml</option>
              </select>
              <input
                type="number"
                value={editingProduct.calories}
                onChange={(e) => setEditingProduct({ ...editingProduct, calories: Number(e.target.value) })}
                className="field num"
                placeholder="Calories"
              />
              <input
                type="number"
                step="0.1"
                value={editingProduct.protein}
                onChange={(e) => setEditingProduct({ ...editingProduct, protein: Number(e.target.value) })}
                className="field num"
                placeholder="Protein"
              />
              <input
                type="number"
                step="0.1"
                value={editingProduct.carbs}
                onChange={(e) => setEditingProduct({ ...editingProduct, carbs: Number(e.target.value) })}
                className="field num"
                placeholder="Carbs"
              />
              <input
                type="number"
                step="0.1"
                value={editingProduct.fat}
                onChange={(e) => setEditingProduct({ ...editingProduct, fat: Number(e.target.value) })}
                className="field num"
                placeholder="Fat"
              />
              <input
                type="number"
                step="0.1"
                value={editingProduct.servingSize ?? ""}
                onChange={(e) =>
                  setEditingProduct({
                    ...editingProduct,
                    servingSize: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="field num"
                placeholder="Serving size"
              />
              <select
                value={editingProduct.servingUnit ?? ""}
                onChange={(e) =>
                  setEditingProduct({
                    ...editingProduct,
                    servingUnit: (e.target.value || null) as ServingUnit | null,
                  })
                }
                className="field"
              >
                <option value="">No unit</option>
                <option value="g">g</option>
                <option value="oz">oz</option>
                <option value="ml">ml</option>
                <option value="floz">fl oz</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-line-soft">
              <button type="button" onClick={() => setEditingProduct(null)} className="btn btn-ghost">
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      <BottomNav active="settings" />
    </>
  );
}
