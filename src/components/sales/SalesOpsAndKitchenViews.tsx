import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarDays,
  Package,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { rupee } from "@/lib/finance";
import {
  getDisplayIngredients,
  getMasterMeal,
  MEAL_LABEL_MAP,
  MEAL_TYPES,
  type MealType,
} from "@/lib/master-menu";
import {
  formatIngredientQty,
  type ScaledIngredient,
} from "@/lib/scaling";
import {
  addDays,
  buildSubscriptionPlanDays,
  dayOfWeekForDate,
  ddmmyyyy,
  kitchenMealsForDay,
  parseUTCDate,
  todayISO,
  type MealName,
} from "@/lib/schedule";
import {
  markMealStatus,
  setFoodNoExpenseForDate,
  unmarkMealStatus,
  type ClientRecord,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Card, cn } from "@/components/ui";
import { SalesPageHeader } from "./SalesShell";

const fmtDay = (d: string) =>
  parseUTCDate(d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function isSubscriptionVegForDate(
  sub: SubscriptionRecord,
  data: TfbData,
  dayName: ReturnType<typeof dayOfWeekForDate>
): boolean {
  const hasNonVeg = sub.meals.some((slot) => {
    const mealType = slot.meal.toLowerCase() as MealType;
    const scaled = sub.scaled_menu.find(
      (sm) => sm.day === dayName && sm.meal === mealType
    );
    const items = scaled
      ? scaled.ingredients.map((i: ScaledIngredient) => i.name)
      : (
          data.masterMenu.find(
            (m) => m.day === dayName && m.meal === mealType
          ) ?? getMasterMeal(dayName, mealType)
        ).ingredients.map((i) => i.name);
    return items.some((n) => /chicken|egg|mutton|fish/i.test(n));
  });
  return !hasNonVeg;
}

/**
 * Exact clone of thefuelbox-clients/src/routes/boxes.tsx wired read-only to TfbData.
 */
export function SalesBoxesView({
  data,
  onSelectClient,
}: {
  data: TfbData;
  onSelectClient: (clientId: string) => void;
}) {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<MealName | "all">("all");
  const dayName = dayOfWeekForDate(date);

  const summary = useMemo(() => {
    const allCounts = { total: 0, veg: 0, nonVeg: 0 };
    const byMeal: Record<
      MealName,
      { total: number; veg: number; nonVeg: number }
    > = {
      Breakfast: { total: 0, veg: 0, nonVeg: 0 },
      Lunch: { total: 0, veg: 0, nonVeg: 0 },
      Dinner: { total: 0, veg: 0, nonVeg: 0 },
    };
    const rows: {
      client: ClientRecord;
      meals: { meal: MealName; boxes: number }[];
      totalBoxes: number;
      dietGroup: "veg" | "nonVeg";
    }[] = [];

    for (const client of data.clients) {
      if (client.status !== "active") continue;
      const clientMealBoxes = new Map<MealName, number>();
      let veg = true;

      for (const sub of data.subscriptions.filter(
        (s) => s.client_id === client.id && s.status === "active"
      )) {
        const logs = data.mealLogs.filter((l) => l.subscription_id === sub.id);
        const days = buildSubscriptionPlanDays(sub, logs);
        const day = days.find((d) => d.date === date);
        if (!day) continue;

        const cookMeals = new Set(kitchenMealsForDay(day));
        const activeMealsForDay = day.meals.filter(
          (dm) => cookMeals.has(dm.meal) && dm.plannedBoxes > 0
        );
        if (activeMealsForDay.length === 0) continue;

        if (!isSubscriptionVegForDate(sub, data, dayName)) veg = false;

        for (const dm of activeMealsForDay) {
          const m = dm.meal;
          const boxCount = dm.plannedBoxes;
          allCounts.total += boxCount;
          byMeal[m].total += boxCount;
          if (veg) {
            allCounts.veg += boxCount;
            byMeal[m].veg += boxCount;
          } else {
            allCounts.nonVeg += boxCount;
            byMeal[m].nonVeg += boxCount;
          }
          if (filter === "all" || filter === m) {
            clientMealBoxes.set(m, (clientMealBoxes.get(m) ?? 0) + boxCount);
          }
        }
      }

      if (clientMealBoxes.size > 0) {
        const rowMeals = (["Breakfast", "Lunch", "Dinner"] as MealName[])
          .filter((m) => clientMealBoxes.has(m))
          .map((m) => ({ meal: m, boxes: clientMealBoxes.get(m) ?? 1 }));
        rows.push({
          client,
          meals: rowMeals,
          totalBoxes: rowMeals.reduce((s, r) => s + r.boxes, 0),
          dietGroup: veg ? "veg" : "nonVeg",
        });
      }
    }

    const filteredCounts = filter === "all" ? allCounts : byMeal[filter];
    return {
      all: allCounts,
      byMeal,
      filteredCounts,
      clientRows: rows.sort((a, b) =>
        a.client.name.localeCompare(b.client.name)
      ),
    };
  }, [data, date, dayName, filter]);

  return (
    <div className="space-y-4">
      <SalesPageHeader eyebrow="Daily Distribution" title="Boxes" />

      <div className="flex flex-wrap items-center gap-2 pb-1">
        {[today, tomorrow].map((d, i) => (
          <button
            key={d}
            type="button"
            onClick={() => setDate(d)}
            className={cn(
              "h-11 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors",
              date === d
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-foreground hover:bg-secondary"
            )}
          >
            {i === 0 ? "Today" : "Tomorrow"}
          </button>
        ))}
        <label
          className={cn(
            "flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold",
            date !== today && date !== tomorrow && "border-primary"
          )}
        >
          <CalendarDays className="h-4 w-4 text-primary" />
          <input
            type="date"
            aria-label="Boxes date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="bg-transparent outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-muted p-1">
        {(["all", "Breakfast", "Lunch", "Dinner"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setFilter(m)}
            className={cn(
              "h-10 cursor-pointer rounded-lg text-sm font-semibold capitalize transition-colors",
              filter === m
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {m === "all" ? "All" : m}
          </button>
        ))}
      </div>

      <section className="rounded-2xl bg-gradient-primary p-5 text-primary-foreground shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest opacity-80">
              Daily Box Count · {fmtDay(date)}
            </p>
            <h2 className="mt-1 font-serif text-3xl font-bold">
              {summary.filteredCounts.total} Box
              {summary.filteredCounts.total === 1 ? "" : "es"}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-primary-foreground/20 px-2.5 py-0.5 text-xs font-semibold">
                {summary.filteredCounts.veg} Veg
              </span>
              <span className="rounded-full bg-primary-foreground/20 px-2.5 py-0.5 text-xs font-semibold">
                {summary.filteredCounts.nonVeg} Non-Veg
              </span>
            </div>
          </div>
          <Package className="h-8 w-8 shrink-0 opacity-75" />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { label: "All Boxes", counts: summary.all },
              { label: "Breakfast", counts: summary.byMeal.Breakfast },
              { label: "Lunch", counts: summary.byMeal.Lunch },
              { label: "Dinner", counts: summary.byMeal.Dinner },
            ] as const
          ).map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-primary-foreground/15 px-3 py-2.5"
            >
              <div className="text-xs opacity-80">{item.label}</div>
              <div className="mt-0.5 text-xl font-bold tabular-nums">
                {item.counts.total}
              </div>
              <div className="mt-0.5 text-[11px] opacity-85">
                {item.counts.veg} Veg · {item.counts.nonVeg} Non-Veg
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex items-center justify-between pt-1">
        <h3 className="text-lg font-semibold">
          Active Clients ({summary.clientRows.length})
        </h3>
        <span className="text-xs text-muted-foreground">
          {filter === "all" ? "All meal slots" : `${filter} only`}
        </span>
      </div>

      {summary.clientRows.length === 0 ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
          No active boxes scheduled for this selection.
        </p>
      ) : (
        <div className="divide-y rounded-2xl border bg-card shadow-sm">
          {summary.clientRows.map((row) => (
            <div
              key={row.client.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectClient(row.client.id)}
                  className="block cursor-pointer truncate text-left font-serif text-base font-semibold hover:underline"
                >
                  {row.client.name}
                  {row.totalBoxes > row.meals.length
                    ? ` — ${row.totalBoxes} boxes`
                    : ""}
                </button>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {row.meals.map((item) => (
                    <span
                      key={item.meal}
                      className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground"
                    >
                      {item.meal}
                      {item.boxes > 1 ? ` x${item.boxes}` : ""}
                    </span>
                  ))}
                </div>
              </div>

              <span
                className={cn(
                  "inline-flex shrink-0 rounded-full border px-3 py-1 text-xs font-semibold",
                  row.dietGroup === "veg"
                    ? "border-primary/25 bg-accent text-accent-foreground"
                    : "border-wine/20 bg-wine/10 text-wine"
                )}
              >
                {row.dietGroup === "veg" ? "Veg" : "Non-Veg"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Kitchen Dashboard inside Sales Dashboard styled with thefuelbox-clients (.theme-sales)
 * while reusing Unified's exact Kitchen prep aggregation & meal log mutations.
 */
export function SalesKitchenView({ data }: { data: TfbData }) {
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
          const fallback =
            data.masterMenu.find(
              (mm) => mm.day === dayName && mm.meal === m.mealType
            ) ?? getMasterMeal(dayName, m.mealType);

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
  }, [data.clients, data.subscriptions, data.mealLogs, data.masterMenu, date, dayName, filter]);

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
      <SalesPageHeader
        eyebrow="Operations"
        title="Kitchen Dashboard"
        subtitle="Active client meal boxes, ingredient totals, and daily kitchen food status."
      />

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs",
          kitchenExpenseDone
            ? "border-primary/30 bg-accent text-accent-foreground"
            : "border-warning/60 bg-warning/15 text-foreground"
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
                : "Pending: Log purchases in Food Material or mark No Expense Today"}
          </div>
        </div>
        {foodExpsOnDate.length === 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={markNoFoodExpense}
            className="cursor-pointer rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm hover:bg-secondary disabled:opacity-50"
          >
            {foodNoExpenseOnDate
              ? "Undo No Expense"
              : "No Expense Today / Nothing Bought"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pb-1">
        {[today, addDays(today, 1)].map((d, i) => (
          <button
            key={d}
            type="button"
            onClick={() => setDate(d)}
            className={cn(
              "h-11 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors",
              date === d
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-foreground hover:bg-secondary"
            )}
          >
            {i === 0 ? "Today" : "Tomorrow"}
          </button>
        ))}
        <label
          className={cn(
            "flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold",
            date !== today && date !== addDays(today, 1) && "border-primary"
          )}
        >
          <CalendarDays className="h-4 w-4 text-primary" />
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
              "h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors",
              filter === m
                ? "bg-card text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {m === "all" ? "All" : MEAL_LABEL_MAP[m]}
          </button>
        ))}
      </div>

      <section className="rounded-2xl bg-gradient-primary p-5 text-primary-foreground shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wider opacity-75">
              Cooking &amp; prep · {fmtDay(date)}
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-bold">
              {active.reduce((s, e) => s + e.boxCount, 0)} boxes to pack
            </h2>
          </div>
          <Package className="h-8 w-8 opacity-70" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {meals.map((m) => (
            <span
              key={m}
              className="rounded-full bg-primary-foreground/15 px-3 py-1 text-xs font-semibold"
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
          <ul className="mt-4 grid grid-cols-1 gap-x-6 divide-y divide-primary-foreground/15 sm:grid-cols-2">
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
        <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
          No clients scheduled.
        </p>
      )}
      <div className="space-y-3">
        {entries.map((e) => (
          <article
            key={e.client.id + e.meal}
            className={cn(
              "rounded-2xl border bg-card p-4 shadow-sm",
              e.skipped && "opacity-60"
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-serif text-lg font-semibold">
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
                    className="flex items-center justify-between gap-3 rounded-xl bg-secondary/60 px-3 py-2 text-sm"
                  >
                    <span className="font-medium">{d.name}</span>
                    <span className="shrink-0 font-bold tabular-nums text-primary">
                      {formatIngredientQty(d.qty, d.unit)}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => toggleSkip(e)}
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
              >
                {e.skipped ? (
                  <>
                    <RotateCcw className="h-4 w-4" /> Undo skip
                  </>
                ) : (
                  <>
                    <SkipForward className="h-4 w-4" /> Skip today (+1 day)
                  </>
                )}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function SalesAuditLogView({ data }: { data: TfbData }) {
  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Operations"
        title="Audit Log"
        subtitle="Chronological activity history across clients, menus, and finance."
      />
      <Card className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="border-b bg-secondary/50 px-4 py-3 text-sm font-bold">
          Audit Log ({data.auditLogs.length})
        </div>
        <div className="max-h-[580px] divide-y overflow-auto text-xs">
          {data.auditLogs.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              No audit events recorded yet.
            </div>
          ) : (
            data.auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
              >
                <div>
                  <Badge variant="neutral" className="mr-2">
                    {log.actor}
                  </Badge>
                  <span className="font-bold">{log.action}</span> ·{" "}
                  <span className="text-muted-foreground">{log.details}</span>
                </div>
                <span className="text-muted-foreground">
                  {ddmmyyyy(log.created_at.slice(0, 10))}{" "}
                  {log.created_at.slice(11, 16)}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
