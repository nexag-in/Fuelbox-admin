import React, { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { rupee } from "@/lib/finance";
import {
  distributePaidAcrossMeals,
  distributeTotalAcrossMeals,
  getActiveMealNames,
  sumMealPaymentMap,
  type MealPaidSplit,
  type MealSlotPayMap,
} from "@/lib/meal-payment";
import type { MealName, MealSlot } from "@/lib/schedule";
import { cn } from "@/components/ui";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function MealWisePaymentSection({
  meals,
  value,
  onChange,
  defaultTotals,
  onResetTotals,
  compact = false,
  title = "Plan Amount & Payment Breakdown",
}: {
  meals: MealSlot[];
  value: MealSlotPayMap;
  onChange: (next: MealSlotPayMap) => void;
  defaultTotals?: MealPaidSplit;
  onResetTotals?: () => void;
  compact?: boolean;
  title?: string;
}) {
  const [tab, setTab] = useState<"meal" | "overall">("meal");
  const activeMeals = useMemo(() => getActiveMealNames(meals), [meals]);

  const totals = useMemo(
    () => sumMealPaymentMap(activeMeals, value),
    [activeMeals, value]
  );

  const defaultSum = useMemo(
    () =>
      defaultTotals
        ? round2(
            activeMeals.reduce(
              (s, mn) => s + Math.max(0, Number(defaultTotals[mn] ?? 0)),
              0
            )
          )
        : 0,
    [activeMeals, defaultTotals]
  );

  function updateMealField(
    mealName: MealName,
    field: "total" | "paid",
    raw: string
  ) {
    const num = Math.max(0, Number(raw) || 0);
    const next: MealSlotPayMap = {};
    for (const mn of activeMeals) {
      const prev = value[mn] ?? { total: 0, paid: 0 };
      next[mn] =
        mn === mealName
          ? {
              total: field === "total" ? num : prev.total,
              paid: field === "paid" ? num : prev.paid,
            }
          : { ...prev };
    }
    onChange(next);
  }

  function handleOverallTotalChange(raw: string) {
    const nextOverallTotal = Math.max(0, Number(raw) || 0);
    const currentWeights = Object.fromEntries(
      activeMeals.map((mn) => [
        mn,
        Number(value[mn]?.total ?? defaultTotals?.[mn] ?? 0),
      ])
    ) as MealPaidSplit;
    const distributedTotals = distributeTotalAcrossMeals(
      activeMeals,
      nextOverallTotal,
      currentWeights
    );
    const next: MealSlotPayMap = {};
    for (const mn of activeMeals) {
      next[mn] = {
        total: Number(distributedTotals[mn] ?? 0),
        // Preserve already-entered Paid Now amounts!
        paid: Number(value[mn]?.paid ?? 0),
      };
    }
    onChange(next);
  }

  function handleOverallPaidChange(raw: string) {
    const nextOverallPaid = Math.max(0, Number(raw) || 0);
    const currentTotals = Object.fromEntries(
      activeMeals.map((mn) => [mn, Number(value[mn]?.total ?? 0)])
    ) as MealPaidSplit;
    const distributedPaid = distributePaidAcrossMeals(
      activeMeals,
      nextOverallPaid,
      currentTotals
    );
    const next: MealSlotPayMap = {};
    for (const mn of activeMeals) {
      next[mn] = {
        total: Number(value[mn]?.total ?? 0),
        paid: Number(distributedPaid[mn] ?? 0),
      };
    }
    onChange(next);
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-foreground">{title}</div>
          {defaultTotals && defaultSum > 0 && (
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Calculated:{" "}
              {activeMeals
                .map((mn) => `${mn} ${rupee(Number(defaultTotals[mn] ?? 0))}`)
                .join(" · ")}{" "}
              (Total {rupee(defaultSum)})
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onResetTotals && defaultTotals && Math.abs(totals.totalAmount - defaultSum) > 1 && (
            <button
              type="button"
              onClick={onResetTotals}
              className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
              title="Reset slot totals to calculated amounts (keeps Paid Now)"
            >
              <RotateCcw className="h-3 w-3" /> Sync Calc Total
            </button>
          )}
          <div className="inline-flex rounded-xl border border-border bg-muted p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setTab("meal")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition",
                tab === "meal"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Meal-Wise
            </button>
            <button
              type="button"
              onClick={() => setTab("overall")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition",
                tab === "overall"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Overall
            </button>
          </div>
        </div>
      </div>

      {tab === "meal" ? (
        <div className="space-y-2">
          <div
            className={cn(
              "grid gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-1",
              compact ? "grid-cols-[1fr_90px_90px_80px]" : "grid-cols-[1.1fr_1fr_1fr_1fr]"
            )}
          >
            <span>Meal Slot</span>
            <span>Total (₹)</span>
            <span>Paid Now (₹)</span>
            <span className="text-right">Balance</span>
          </div>

          {activeMeals.map((mn) => {
            const slotTotal = Number(value[mn]?.total ?? 0);
            const slotPaid = Number(value[mn]?.paid ?? 0);
            const slotBal = Math.max(0, round2(slotTotal - slotPaid));
            return (
              <div
                key={mn}
                className={cn(
                  "grid items-center gap-2 rounded-xl border border-border/80 bg-muted/30 p-2",
                  compact ? "grid-cols-[1fr_90px_90px_80px]" : "grid-cols-[1.1fr_1fr_1fr_1fr]"
                )}
              >
                <span className="text-xs font-bold text-foreground">{mn}</span>
                <input
                  type="number"
                  min={0}
                  value={slotTotal}
                  onChange={(e) => updateMealField(mn, "total", e.target.value)}
                  className="w-full rounded-lg border border-input bg-card px-2 py-1 text-xs font-semibold text-foreground"
                />
                <input
                  type="number"
                  min={0}
                  value={slotPaid}
                  onChange={(e) => updateMealField(mn, "paid", e.target.value)}
                  className="w-full rounded-lg border border-input bg-card px-2 py-1 text-xs font-bold text-emerald-700"
                />
                <div
                  className={cn(
                    "text-right text-xs font-bold",
                    slotBal > 0 ? "text-amber-700" : "text-emerald-700"
                  )}
                >
                  {rupee(slotBal)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Overall Total Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                value={totals.totalAmount}
                onChange={(e) => handleOverallTotalChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-bold text-foreground"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Overall Paid Now (₹)
              </label>
              <input
                type="number"
                min={0}
                value={totals.paidAmount}
                onChange={(e) => handleOverallPaidChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-bold text-emerald-700"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Overall Balance (₹)
              </label>
              <div className="mt-1 rounded-xl border bg-muted/50 px-3 py-2 text-sm font-bold text-amber-700">
                {rupee(totals.balanceAmount)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            {activeMeals.map((mn) => {
              const t = Number(value[mn]?.total ?? 0);
              const p = Number(value[mn]?.paid ?? 0);
              const b = Math.max(0, round2(t - p));
              return (
                <span
                  key={mn}
                  className="rounded-lg border border-border bg-muted/40 px-2.5 py-1"
                >
                  <strong className="text-foreground">{mn}:</strong> Total {rupee(t)} · Paid{" "}
                  <span className="text-emerald-700 font-semibold">{rupee(p)}</span> · Bal{" "}
                  <span className="text-amber-700 font-semibold">{rupee(b)}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Totals footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-xs">
        <span className="text-muted-foreground">
          Total: <strong className="text-foreground">{rupee(totals.totalAmount)}</strong>
        </span>
        <span className="text-muted-foreground">
          Paid Now: <strong className="text-emerald-700">{rupee(totals.paidAmount)}</strong>
        </span>
        <span className="text-muted-foreground">
          Balance:{" "}
          <strong className={totals.balanceAmount > 0 ? "text-amber-700" : "text-emerald-700"}>
            {rupee(totals.balanceAmount)}
          </strong>
        </span>
      </div>
    </div>
  );
}

export function MealWiseBalanceCollectSection({
  meals,
  existingPlan,
  payNowByMeal,
  onChangePayNow,
  maxBalance,
}: {
  meals: MealSlot[];
  existingPlan: MealSlotPayMap;
  payNowByMeal: MealPaidSplit;
  onChangePayNow: (next: MealPaidSplit) => void;
  maxBalance: number;
}) {
  const [tab, setTab] = useState<"meal" | "overall">("meal");
  const activeMeals = useMemo(() => getActiveMealNames(meals), [meals]);

  const duesByMeal = useMemo(() => {
    const out: MealPaidSplit = {};
    for (const mn of activeMeals) {
      const t = Number(existingPlan[mn]?.total ?? 0);
      const p = Number(existingPlan[mn]?.paid ?? 0);
      out[mn] = Math.max(0, round2(t - p));
    }
    return out;
  }, [activeMeals, existingPlan]);

  const totalPayingNow = round2(
    activeMeals.reduce((s, mn) => s + Math.max(0, Number(payNowByMeal[mn] ?? 0)), 0)
  );
  const newBalance = Math.max(0, round2(maxBalance - totalPayingNow));

  function updateMealPayNow(mn: MealName, raw: string) {
    const val = Math.max(0, Number(raw) || 0);
    onChangePayNow({
      ...payNowByMeal,
      [mn]: val,
    });
  }

  function handleOverallPayChange(raw: string) {
    const val = Math.max(0, Number(raw) || 0);
    onChangePayNow(distributePaidAcrossMeals(activeMeals, val, duesByMeal));
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-foreground">
          Balance Collection — Meal-Wise / Overall
        </div>
        <div className="inline-flex rounded-xl border border-border bg-muted p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab("meal")}
            className={cn(
              "rounded-lg px-2.5 py-1 transition",
              tab === "meal"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Meal-Wise
          </button>
          <button
            type="button"
            onClick={() => setTab("overall")}
            className={cn(
              "rounded-lg px-2.5 py-1 transition",
              tab === "overall"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Overall
          </button>
        </div>
      </div>

      {tab === "meal" ? (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_80px_80px_95px_85px] gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Meal</span>
            <span className="text-right">Total</span>
            <span className="text-right">Due Now</span>
            <span>Pay Now (₹)</span>
            <span className="text-right">After Bal</span>
          </div>
          {activeMeals.map((mn) => {
            const slotTotal = Number(existingPlan[mn]?.total ?? 0);
            const dueNow = Number(duesByMeal[mn] ?? 0);
            const paying = Number(payNowByMeal[mn] ?? 0);
            const afterBal = Math.max(0, round2(dueNow - paying));
            return (
              <div
                key={mn}
                className="grid grid-cols-[1fr_80px_80px_95px_85px] items-center gap-2 rounded-xl border border-border/80 bg-muted/30 p-2 text-xs"
              >
                <span className="font-bold text-foreground">{mn}</span>
                <span className="text-right text-muted-foreground">{rupee(slotTotal)}</span>
                <span className="text-right font-semibold text-amber-700">
                  {rupee(dueNow)}
                </span>
                <input
                  type="number"
                  min={0}
                  value={paying}
                  onChange={(e) => updateMealPayNow(mn, e.target.value)}
                  className="w-full rounded-lg border border-input bg-card px-2 py-1 text-xs font-bold text-emerald-700"
                />
                <span
                  className={cn(
                    "text-right font-bold",
                    afterBal > 0 ? "text-amber-700" : "text-emerald-700"
                  )}
                >
                  {rupee(afterBal)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Pay Now Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                max={maxBalance}
                value={totalPayingNow}
                onChange={(e) => handleOverallPayChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm font-bold text-emerald-700"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Remaining Balance After Payment
              </label>
              <div className="mt-1 rounded-xl border bg-muted/50 px-3 py-2 text-sm font-bold text-amber-700">
                {rupee(newBalance)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            {activeMeals.map((mn) => {
              const due = Number(duesByMeal[mn] ?? 0);
              const paying = Number(payNowByMeal[mn] ?? 0);
              const after = Math.max(0, round2(due - paying));
              return (
                <span
                  key={mn}
                  className="rounded-lg border border-border bg-muted/40 px-2.5 py-1"
                >
                  <strong className="text-foreground">{mn}:</strong> Pay{" "}
                  <span className="font-semibold text-emerald-700">{rupee(paying)}</span> · After Bal{" "}
                  <span className="font-semibold text-amber-700">{rupee(after)}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-xs">
        <span className="text-muted-foreground">
          Outstanding Before: <strong className="text-foreground">{rupee(maxBalance)}</strong>
        </span>
        <span className="text-muted-foreground">
          Paying Now: <strong className="text-emerald-700">{rupee(totalPayingNow)}</strong>
        </span>
        <span className="text-muted-foreground">
          Remaining Due:{" "}
          <strong className={newBalance > 0 ? "text-amber-700" : "text-emerald-700"}>
            {rupee(newBalance)}
          </strong>
        </span>
      </div>
    </div>
  );
}
