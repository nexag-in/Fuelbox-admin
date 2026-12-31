import React, { useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Apple,
  CalendarDays,
  ChefHat,
  Package,
  RotateCcw,
  SkipForward,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { KitchenShell, type KitchenNavItem } from "@/components/shells/KitchenShell";
import { AccountExpensePanel } from "@/components/shared/AccountExpensePanel";
import { rupee } from "@/lib/finance";
import {
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getMasterMeal,
  MEAL_LABEL_MAP,
  MEAL_TYPES,
  type MealType,
} from "@/lib/master-menu";
import {
  forecastKeyRawMaterials,
  formatIngredientQty,
  type ScaledIngredient,
} from "@/lib/scaling";
import {
  addDays,
  buildSubscriptionPlanDays,
  dayOfWeekForDate,
  kitchenMealsForDay,
  mealNameToType,
  parseUTCDate,
  todayISO,
} from "@/lib/schedule";
import {
  markMealStatus,
  setFoodNoExpenseForDate,
  unmarkMealStatus,
  type ClientRecord,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { cn } from "@/components/ui";

const fmtDay = (d: string) =>
  parseUTCDate(d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export function KitchenDashboard({ data }: { data: TfbData }) {
  const nav: KitchenNavItem[] = [
    { to: "/kitchen", label: "Kitchen", icon: ChefHat },
    { to: "/kitchen/budget", label: "70% & Stock", icon: Wallet },
    { to: "/kitchen/menu", label: "Menu", icon: UtensilsCrossed },
    { to: "/kitchen/items", label: "Items", icon: Apple },
  ];

  return (
    <KitchenShell nav={nav}>
      <Routes>
        <Route index element={<KitchenPrepView data={data} />} />
        <Route path="budget" element={<KitchenBudgetAndForecast data={data} />} />
        <Route path="menu" element={<KitchenMenuView data={data} />} />
        <Route path="items" element={<KitchenFoodItemsView data={data} />} />
        <Route path="*" element={<Navigate to="/kitchen" replace />} />
      </Routes>
    </KitchenShell>
  );
}

/**
 * Exact visual & functional clone of daily-meal-minder/src/routes/_authenticated/kitchen.tsx
 */
function KitchenPrepView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<MealType | "all">("all");
  const [busy, setBusy] = useState(false);

  const dayName = dayOfWeekForDate(date);
  const meals = filter === "all" ? [...MEAL_TYPES] : [filter];

  const entries = useMemo(() => {
    const out: {
      client: ClientRecord;
      sub: SubscriptionRecord;
      meal: MealType;
      dayNumber: number;
      menuDay: string;
      skipped: boolean;
      boxCount: number;
      title: string;
      dishes: { name: string; qty: number; unit: "g" | "pcs" | "included" }[];
    }[] = [];

    for (const client of data.clients) {
      if (client.status !== "active") continue;
      for (const sub of data.subscriptions.filter(
        (s) => s.client_id === client.id && s.status === "active"
      )) {
        const logs = data.mealLogs.filter((l) => l.subscription_id === sub.id);
        const days = buildSubscriptionPlanDays(sub, logs);
        const day = days.find((d) => d.date === date);
        if (!day) continue;

        const cookMeals = new Set(kitchenMealsForDay(day));

        for (const m of day.meals) {
          if (!meals.includes(m.mealType)) continue;
          if (m.plannedBoxes <= 0) continue;
          const skipped = !cookMeals.has(m.meal);
          const boxCount = m.plannedBoxes;
          const scaled = sub.scaled_menu.find(
            (sm) => sm.day === dayName && sm.meal === m.mealType
          );
          const fallback = getMasterMeal(dayName, m.mealType);

          const dishes = scaled
            ? getDisplayIngredients(scaled.ingredients).map((i) => ({
                name: i.note
                  ? `${i.kitchenName || i.name} (${i.note})`
                  : i.kitchenName || i.name,
                qty: i.qty * boxCount,
                unit: i.unit,
              }))
            : getDisplayIngredients(fallback.ingredients).map((i) => ({
                name: i.note
                  ? `${i.kitchenName || i.name} (${i.note})`
                  : i.kitchenName || i.name,
                qty: i.qty * boxCount,
                unit: i.unit,
              }));

          out.push({
            client,
            sub,
            meal: m.mealType,
            dayNumber: day.n,
            menuDay: dayName,
            skipped,
            boxCount,
            title: scaled?.title ?? fallback.title,
            dishes,
          });
        }
      }
    }
    return out;
  }, [data.clients, data.subscriptions, data.mealLogs, date, dayName, filter]);

  const active = entries.filter((e) => !e.skipped);

  const totals = useMemo(() => {
    const map = new Map<
      string,
      { name: string; qty: number; unit: "g" | "pcs" | "included" }
    >();
    for (const e of active) {
      for (const d of e.dishes) {
        if (d.unit === "included") continue;
        const key = `${d.name.toLowerCase()}|${d.unit}`;
        const prev = map.get(key);
        if (prev) prev.qty += d.qty;
        else map.set(key, { ...d });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [active]);

  async function toggleSkip(entry: (typeof entries)[number]) {
    setBusy(true);
    try {
      const logs = data.mealLogs.filter((l) => l.subscription_id === entry.sub.id);
      if (entry.skipped) {
        await unmarkMealStatus({
          client: entry.client,
          sub: entry.sub,
          logs,
          logDate: date,
          mealType: entry.meal,
        });
        toast.success("Skip undone");
      } else {
        await markMealStatus({
          client: entry.client,
          sub: entry.sub,
          logs,
          logDate: date,
          mealType: entry.meal,
          status: "skipped",
        });
        toast.success("Skipped · carried forward +1 working day");
      }
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  const foodExpsOnDate = data.expenses.filter(
    (e) => e.status === "active" && e.account === "food" && e.expense_date === date
  );
  const checklistOnDate = data.dailyChecklists.find((c) => c.date === date);
  const foodNoExpenseOnDate = Boolean(checklistOnDate?.food_no_expense);
  const kitchenExpenseDone = foodExpsOnDate.length > 0 || foodNoExpenseOnDate;

  async function markNoFoodExpense() {
    setBusy(true);
    try {
      await setFoodNoExpenseForDate({
        date,
        foodNoExpense: !foodNoExpenseOnDate,
        existingChecklist: checklistOnDate,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        !foodNoExpenseOnDate
          ? "Marked No Expense Today / Nothing Bought!"
          : "Cleared No Expense Today flag"
      );
    } catch (e: any) {
      toast.error(e.message || "Update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs",
          kitchenExpenseDone
            ? "border-emerald-300 bg-emerald-50/70 text-emerald-950"
            : "border-amber-300 bg-amber-50/80 text-amber-950"
        )}
      >
        <div>
          <div className="font-bold">
            Daily Food Expense Status · {fmtDay(date)}
          </div>
          <div className="opacity-85">
            {foodExpsOnDate.length > 0
              ? `Logged ${foodExpsOnDate.length} purchase(s) (${rupee(foodExpsOnDate.reduce((s, e) => s + e.amount, 0))})`
              : foodNoExpenseOnDate
                ? "Marked as No Expense Today / Nothing Bought"
                : "Pending: Log purchases in 70% & Stock or mark No Expense Today"}
          </div>
        </div>
        {foodExpsOnDate.length === 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={markNoFoodExpense}
            className="rounded-xl border border-current/25 bg-white px-3 py-1.5 text-xs font-bold shadow-xs hover:bg-muted disabled:opacity-50"
          >
            {foodNoExpenseOnDate
              ? "Undo No Expense"
              : "No Expense Today / Nothing Bought"}
          </button>
        )}
      </div>

      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
        {[today, addDays(today, 1)].map((d, i) => (
          <button
            key={d}
            type="button"
            onClick={() => setDate(d)}
            className={cn(
              "h-11 shrink-0 rounded-full border px-4 text-sm font-semibold",
              date === d
                ? "border-forest bg-forest text-forest-foreground"
                : "bg-card"
            )}
          >
            {i === 0 ? "Today" : "Tomorrow"}
          </button>
        ))}
        <label
          className={cn(
            "flex h-11 shrink-0 items-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold",
            date !== today && date !== addDays(today, 1) && "border-forest"
          )}
        >
          <CalendarDays className="h-4 w-4" />
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="bg-transparent outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-muted p-1">
        {(["all", ...MEAL_TYPES] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setFilter(m)}
            className={cn(
              "h-10 rounded-lg text-sm font-semibold",
              filter === m
                ? "bg-card text-primary shadow-card"
                : "text-muted-foreground"
            )}
          >
            {m === "all" ? "All" : MEAL_LABEL_MAP[m]}
          </button>
        ))}
      </div>

      {/* Exact bg-forest-gradient Cooking & Prep card */}
      <section className="rounded-2xl bg-forest-gradient p-4 text-forest-foreground shadow-card">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wider opacity-75">
              Cooking &amp; prep · {fmtDay(date)}
            </p>
            <h2 className="mt-0.5 text-2xl font-bold">
              {active.reduce((s, e) => s + e.boxCount, 0)} boxes to pack
            </h2>
          </div>
          <Package className="h-8 w-8 opacity-70" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {meals.map((m) => (
            <span
              key={m}
              className="rounded-full bg-forest-foreground/15 px-3 py-1 text-xs font-semibold"
            >
              {MEAL_LABEL_MAP[m]}:{" "}
              {active
                .filter((e) => e.meal === m)
                .reduce((s, e) => s + e.boxCount, 0)}
            </span>
          ))}
        </div>
        {totals.length === 0 ? (
          <p className="mt-4 text-sm opacity-80">
            Nothing to cook for this selection.
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-x-6 divide-y divide-forest-foreground/15 sm:grid-cols-2">
            {totals.map((t) => (
              <li
                key={t.name + t.unit}
                className="flex justify-between py-2 text-[15px]"
              >
                <span>{t.name}</span>
                <span className="font-bold tabular-nums">
                  {formatIngredientQty(t.qty, t.unit)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h3 className="pt-2 text-lg font-semibold">Packing list</h3>
      {entries.length === 0 && (
        <p className="text-sm text-muted-foreground">No clients scheduled.</p>
      )}
      <div className="space-y-3">
        {entries.map((e) => (
          <article
            key={e.client.id + e.meal}
            className={cn(
              "rounded-2xl border bg-card p-4 shadow-card",
              e.skipped && "opacity-60"
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold">
                  {e.client.name}
                  {e.boxCount > 1 ? ` — ${e.boxCount} boxes` : ""}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {MEAL_LABEL_MAP[e.meal]} · Day {e.dayNumber} · {e.menuDay} ({e.title})
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">
                {e.client.code}
              </span>
            </div>

            {e.skipped ? (
              <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm font-semibold">
                Skipped — carried forward +1 day
              </p>
            ) : (
              <ol className="mt-3 space-y-1.5">
                {e.dishes.map((d, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-[15px]"
                  >
                    <span>
                      <span className="mr-2 text-xs font-bold text-primary">
                        Dish {i + 1}
                      </span>
                      {d.name}
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatIngredientQty(d.qty, d.unit)}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => toggleSkip(e)}
              className={cn(
                "mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition",
                e.skipped
                  ? "border bg-card text-foreground hover:bg-muted"
                  : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
              )}
            >
              {e.skipped ? (
                <>
                  <RotateCcw className="h-4 w-4" /> Undo skip
                </>
              ) : (
                <>
                  <SkipForward className="h-4 w-4" /> Skip{" "}
                  {date === today ? "Today" : "this day"}
                </>
              )}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

function KitchenBudgetAndForecast({ data }: { data: TfbData }) {
  const { foodOpen } = data.accountSummaries;

  const clientForecasts = useMemo(() => {
    return data.clients
      .filter((c) => c.status === "active")
      .flatMap((c) =>
        data.subscriptions
          .filter((s) => s.client_id === c.id && s.status === "active")
          .map((s) => ({
            client: c,
            sub: s,
            ...forecastKeyRawMaterials({
              scaledMenu: s.scaled_menu,
              selectedMeals: s.meals.map((m) => mealNameToType(m.meal)),
              durationDays: s.duration_days,
              schedule: s.schedule,
            }),
          }))
      );
  }, [data.clients, data.subscriptions]);

  const totals = clientForecasts.reduce(
    (a, f) => ({
      chickenKg: Math.round((a.chickenKg + f.chickenKg) * 100) / 100,
      paneerKg: Math.round((a.paneerKg + f.paneerKg) * 100) / 100,
      soyaKg: Math.round((a.soyaKg + f.soyaKg) * 100) / 100,
    }),
    { chickenKg: 0, paneerKg: 0, soyaKg: 0 }
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-forest-gradient p-4 text-forest-foreground shadow-card">
        <p className="text-xs uppercase tracking-wider opacity-75">
          Kitchen {data.settings.foodOpenPct}% Open Budget
        </p>
        <h2 className="mt-1 text-2xl font-bold">{rupee(foodOpen.balance)}</h2>
        <p className="mt-1 text-xs opacity-80">
          Allocated: {rupee(foodOpen.allocated)} · Spent: {rupee(foodOpen.expenses)}
        </p>
      </section>

      <div className="rounded-2xl border bg-card p-4 shadow-card">
        <h3 className="mb-2 text-sm font-bold">
          Bulk Raw Material Forecast (Active Plans)
        </h3>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-muted p-3">
            <div className="text-muted-foreground">Chicken</div>
            <div className="mt-1 text-base font-bold text-primary">
              {totals.chickenKg} kg
            </div>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <div className="text-muted-foreground">Paneer</div>
            <div className="mt-1 text-base font-bold text-primary">
              {totals.paneerKg} kg
            </div>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <div className="text-muted-foreground">Soya</div>
            <div className="mt-1 text-base font-bold text-primary">
              {totals.soyaKg} kg
            </div>
          </div>
        </div>
      </div>

      <AccountExpensePanel data={data} account="food" title="Food Material" />
    </div>
  );
}

function KitchenMenuView({ data }: { data: TfbData }) {
  const [selectedDay, setSelectedDay] = useState(DAYS_OF_WEEK[0]);
  const meals = data.masterMenu.filter((m) => m.day === selectedDay);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {DAYS_OF_WEEK.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setSelectedDay(d)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold",
              selectedDay === d
                ? "border-forest bg-forest text-forest-foreground"
                : "bg-card"
            )}
          >
            {d}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {meals.map((m) => (
          <div
            key={`${m.day}-${m.meal}`}
            className="rounded-2xl border bg-card p-4 shadow-card"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold">
                {m.mealLabel} · {m.title}
              </h3>
              <span className="text-xs font-bold text-primary">
                Base {rupee(m.baseCost)}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              P: {m.macros.protein}g · C: {m.macros.carbs}g · Fib:{" "}
              {m.macros.fiber}g · F: {m.macros.fat}g · {m.macros.calories} kcal
            </p>
            <ul className="mt-3 space-y-1 text-xs">
              {getDisplayIngredients(m.ingredients).map((i) => (
                <li
                  key={i.raw.id}
                  className="flex justify-between rounded-lg bg-muted px-3 py-1.5"
                >
                  <span>{i.name}</span>
                  <span className="font-semibold">
                    {formatIngredientQty(i.qty, i.unit)} ({i.costLabel})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function KitchenFoodItemsView({ data }: { data: TfbData }) {
  const [q, setQ] = useState("");
  const items = data.foodItems.filter((i) =>
    i.name.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search food items..."
        className="w-full rounded-xl border bg-card px-3 py-2 text-sm"
      />
      <div className="divide-y rounded-2xl border bg-card shadow-card">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between px-4 py-3 text-sm"
          >
            <div>
              <div className="font-semibold">{item.name}</div>
              <div className="text-xs text-muted-foreground">
                Role: {item.macro_role} · Unit: {item.unit}
              </div>
            </div>
            <span className="text-xs font-bold text-primary">
              {item.cost_label || rupee(item.cost_per_unit)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
