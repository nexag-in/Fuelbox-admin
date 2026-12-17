import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  CheckSquare,
  Copy,
  RotateCcw,
  Share2,
} from "lucide-react";
import { rupee } from "@/lib/finance";
import type { MealType } from "@/lib/master-menu";
import { buildPlanDays, ddmmyyyy, todayISO, type MealName } from "@/lib/schedule";
import {
  markMealStatus,
  saveDailyChecklist,
  unmarkMealStatus,
  type ClientRecord,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card } from "../ui";

export function DailyChecklistAndReport({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [mealFilter, setMealFilter] = useState<"all" | MealType>("all");
  const [busy, setBusy] = useState(false);

  const activeDeliveries = useMemo(() => {
    const rows: {
      client: ClientRecord;
      sub: SubscriptionRecord;
      meal: MealName;
      mealType: MealType;
      time: string;
      status: "delivered" | "upcoming" | "skipped" | "rejected";
      carry: boolean;
    }[] = [];

    for (const client of data.clients) {
      if (client.status !== "active") continue;
      const subs = data.subscriptions.filter(
        (s) => s.client_id === client.id && s.status === "active"
      );
      for (const sub of subs) {
        const subLogs = data.mealLogs.filter((l) => l.subscription_id === sub.id);
        const mealNames = sub.meals.map((m) => m.meal);
        const days = buildPlanDays(
          sub.start_date,
          sub.duration_days,
          sub.schedule,
          mealNames,
          subLogs
        );
        const day = days.find((d) => d.date === date);
        if (!day) continue;

        for (const m of day.meals) {
          if (mealFilter !== "all" && m.mealType !== mealFilter) continue;
          const slot = sub.meals.find((s) => s.meal === m.meal);
          rows.push({
            client,
            sub,
            meal: m.meal,
            mealType: m.mealType,
            time: slot?.time || "—",
            status: m.status,
            carry: day.carry,
          });
        }
      }
    }
    return rows;
  }, [data.clients, data.subscriptions, data.mealLogs, date, mealFilter]);

  const allMealsUpdated =
    activeDeliveries.length === 0 ||
    activeDeliveries.every((r) => r.status !== "upcoming");

  const foodExpensesToday = data.expenses.filter(
    (e) => e.status === "active" && e.account === "food" && e.expense_date === date
  );
  const productExpensesToday = data.expenses.filter(
    (e) => e.status === "active" && e.account === "product" && e.expense_date === date
  );

  const existingChecklist = data.dailyChecklists.find((c) => c.date === date);
  const [foodNoExpense, setFoodNoExpense] = useState(
    existingChecklist?.food_no_expense ?? false
  );
  const [productNoExpense, setProductNoExpense] = useState(
    existingChecklist?.product_no_expense ?? false
  );

  const foodGateOk = foodExpensesToday.length > 0 || foodNoExpense;
  const productGateOk = productExpensesToday.length > 0 || productNoExpense;
  const checklistComplete = allMealsUpdated && foodGateOk && productGateOk;

  const deliveredB = activeDeliveries.filter(
    (r) => r.mealType === "breakfast" && r.status === "delivered"
  ).length;
  const deliveredL = activeDeliveries.filter(
    (r) => r.mealType === "lunch" && r.status === "delivered"
  ).length;
  const deliveredD = activeDeliveries.filter(
    (r) => r.mealType === "dinner" && r.status === "delivered"
  ).length;
  const totalFoodExp = foodExpensesToday.reduce((s, e) => s + e.amount, 0);
  const totalProdExp = productExpensesToday.reduce((s, e) => s + e.amount, 0);
  const paymentsCollected = data.paymentEntries
    .filter((pe) => pe.paid_on === date)
    .reduce((s, pe) => s + pe.amount, 0);
  const newEnquiries = data.enquiries.filter(
    (e) => e.created_at.slice(0, 10) === date
  ).length;
  const trialConvs = data.subscriptions.filter(
    (s) => s.type === "trial" && s.created_at.slice(0, 10) === date
  ).length;
  const pkgConvs = data.subscriptions.filter(
    (s) => s.type === "package" && s.created_at.slice(0, 10) === date
  ).length;

  const whatsappText = `*THE FUEL BOX - DAILY EOD REPORT*
Date: ${ddmmyyyy(date)}

*Boxes Delivered:* ${deliveredB + deliveredL + deliveredD}
• Breakfast: ${deliveredB}
• Lunch: ${deliveredL}
• Dinner: ${deliveredD}

*Expenses & Collections:*
• Food Material Expense: ${rupee(totalFoodExp)}
• Product/Packaging Expense: ${rupee(totalProdExp)}
• Payments Collected: ${rupee(paymentsCollected)}

*Sales & Conversions:*
• New Enquiries Today: ${newEnquiries}
• Trial Conversions: ${trialConvs}
• Package Conversions: ${pkgConvs}`;

  async function handleMeal(
    row: (typeof activeDeliveries)[number],
    action: "delivered" | "skipped" | "rejected" | "undo"
  ) {
    setBusy(true);
    try {
      const logs = data.mealLogs.filter((l) => l.subscription_id === row.sub.id);
      if (action === "undo") {
        await unmarkMealStatus({
          client: row.client,
          sub: row.sub,
          logs,
          logDate: date,
          mealType: row.mealType,
        });
      } else {
        await markMealStatus({
          client: row.client,
          sub: row.sub,
          logs,
          logDate: date,
          mealType: row.mealType,
          status: action,
        });
      }
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(action === "undo" ? "Status undone" : `Marked ${action}`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseDay() {
    setBusy(true);
    try {
      await saveDailyChecklist({
        date,
        mealsUpdated: allMealsUpdated,
        foodExpenseChecked: foodExpensesToday.length > 0,
        foodNoExpense,
        productExpenseChecked: productExpensesToday.length > 0,
        productNoExpense,
        reportSnapshot: {
          date,
          scheduledTotal: activeDeliveries.length,
          deliveredBreakfast: deliveredB,
          deliveredLunch: deliveredL,
          deliveredDinner: deliveredD,
          deliveredTotal: deliveredB + deliveredL + deliveredD,
          foodExpense: totalFoodExp,
          productExpense: totalProdExp,
          paymentsCollected,
          newEnquiries,
          trialConversions: trialConvs,
          packageConversions: pkgConvs,
        },
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Daily checklist saved to Supabase & EOD report generated!");
    } catch (e: any) {
      toast.error(e.message || "Failed to save checklist");
    } finally {
      setBusy(false);
    }
  }

  function copyWhatsApp() {
    navigator.clipboard?.writeText(whatsappText);
    toast.success("WhatsApp Daily Report copied to clipboard!");
  }

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border bg-card px-3 py-1.5 text-sm font-semibold"
            />
            {(["all", "breakfast", "lunch", "dinner"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMealFilter(m)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize ${
                  mealFilter === m
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="neutral">Scheduled: {activeDeliveries.length}</Badge>
            <Badge variant="green">
              Delivered: {activeDeliveries.filter((r) => r.status === "delivered").length}
            </Badge>
            <Badge variant="amber">
              Skipped: {activeDeliveries.filter((r) => r.status === "skipped").length}
            </Badge>
            <Badge variant="red">
              Rejected: {activeDeliveries.filter((r) => r.status === "rejected").length}
            </Badge>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b bg-muted/50 px-4 py-3 text-sm font-bold">
          Active Client Deliveries · {ddmmyyyy(date)}
        </div>
        <div className="divide-y">
          {activeDeliveries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No active meals scheduled for {ddmmyyyy(date)}.
            </div>
          ) : (
            activeDeliveries.map((row) => (
              <div
                key={`${row.sub.id}-${row.mealType}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{row.client.name}</span>
                    <Badge variant="neutral">{row.client.code}</Badge>
                    <Badge variant="blue">{row.meal}</Badge>
                    {row.carry && <Badge variant="amber">Carried Forward</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {row.time} · {row.sub.type.toUpperCase()} · {row.client.phone}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {row.status === "upcoming" ? (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => handleMeal(row, "delivered")}
                      >
                        <Check className="h-3.5 w-3.5" /> Delivered
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => handleMeal(row, "skipped")}
                      >
                        Skip (+1d)
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => handleMeal(row, "rejected")}
                      >
                        Reject
                      </Button>
                    </>
                  ) : (
                    <>
                      <Badge
                        variant={
                          row.status === "delivered"
                            ? "green"
                            : row.status === "skipped"
                              ? "amber"
                              : "red"
                        }
                      >
                        {row.status.toUpperCase()}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => handleMeal(row, "undo")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Undo
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-primary" />
              <h3 className="text-base font-bold">
                Mandatory End-of-Day Checklist
              </h3>
            </div>
            <Badge variant={checklistComplete ? "green" : "amber"}>
              {checklistComplete ? "Ready to Close" : "Pending Items"}
            </Badge>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="font-semibold">
                  1. All meal delivery statuses updated
                </div>
                <div className="text-xs text-muted-foreground">
                  {activeDeliveries.filter((r) => r.status === "upcoming").length}{" "}
                  pending meals remaining on {ddmmyyyy(date)}
                </div>
              </div>
              <Badge variant={allMealsUpdated ? "green" : "amber"}>
                {allMealsUpdated ? "Done" : "Pending"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="font-semibold">
                  2. Food Material expenses entered
                </div>
                <div className="text-xs text-muted-foreground">
                  {foodExpensesToday.length > 0
                    ? `${foodExpensesToday.length} entry (${rupee(totalFoodExp)})`
                    : "No food expenses logged for this date"}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={foodNoExpense}
                  disabled={foodExpensesToday.length > 0}
                  onChange={(e) => setFoodNoExpense(e.target.checked)}
                />
                No Expense Today
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="font-semibold">
                  3. Product / Packaging expenses entered
                </div>
                <div className="text-xs text-muted-foreground">
                  {productExpensesToday.length > 0
                    ? `${productExpensesToday.length} entry (${rupee(totalProdExp)})`
                    : "No product expenses logged for this date"}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={productNoExpense}
                  disabled={productExpensesToday.length > 0}
                  onChange={(e) => setProductNoExpense(e.target.checked)}
                />
                No Expense Today
              </label>
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={!checklistComplete || busy}
              onClick={handleCloseDay}
            >
              Complete Checklist & Finalize Daily Report
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Share2 className="h-4 w-4 text-primary" />
              <h3 className="text-base font-bold">
                Auto-Generated Daily Report (WhatsApp Ready)
              </h3>
            </div>
            <Button size="sm" variant="outline" onClick={copyWhatsApp}>
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>

          <pre className="whitespace-pre-wrap rounded-2xl border bg-accent/40 p-4 font-sans text-xs leading-relaxed text-foreground">
            {whatsappText}
          </pre>
        </Card>
      </div>
    </div>
  );
}
