import React, { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Lock,
  RotateCcw,
  Share2,
  TrendingUp,
} from "lucide-react";
import { computeEodSummary } from "@/lib/eod-report";
import { rupee } from "@/lib/finance";
import type { MealType } from "@/lib/master-menu";
import { ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  markMealStatus,
  saveDailyChecklist,
  unmarkMealStatus,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card } from "../ui";

/**
 * Dedicated Daily Status tab: filter & update Delivered / Skipped / Rejected for all active deliveries.
 */
export function DailyStatusView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");

  const [date, setDate] = useState(todayISO());
  const [mealFilter, setMealFilter] = useState<"all" | MealType>("all");
  const [busy, setBusy] = useState(false);
  const [deliveredQtyByRow, setDeliveredQtyByRow] = useState<
    Record<string, number>
  >({});

  const summary = useMemo(() => computeEodSummary(data, date), [data, date]);

  const filteredDeliveries = useMemo(
    () =>
      summary.activeDeliveries.filter(
        (r) => mealFilter === "all" || r.mealType === mealFilter
      ),
    [summary.activeDeliveries, mealFilter]
  );

  async function handleMeal(
    row: (typeof summary.activeDeliveries)[number],
    action: "delivered" | "skipped" | "rejected" | "undo",
    deliveredBoxes?: number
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
          deliveredBoxes,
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
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="neutral">
              Scheduled: {filteredDeliveries.reduce((s, r) => s + r.plannedBoxes, 0)}
            </Badge>
            <Badge variant="green">
              Delivered:{" "}
              {filteredDeliveries.reduce((s, r) => s + r.deliveredBoxes, 0)}
            </Badge>
            <Badge variant="amber">
              Skipped:{" "}
              {filteredDeliveries.filter((r) => r.status === "skipped").length}
            </Badge>
            <Badge variant="red">
              Rejected:{" "}
              {filteredDeliveries.filter((r) => r.status === "rejected").length}
            </Badge>
          </div>
        </div>
      </Card>

      <Card
        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
          summary.allMealsUpdated
            ? "border-emerald-300 bg-emerald-50/70"
            : "border-amber-300 bg-amber-50/70"
        }`}
      >
        <div className="flex items-center gap-2">
          <ClipboardCheck
            className={`h-4 w-4 ${
              summary.allMealsUpdated ? "text-emerald-700" : "text-amber-700"
            }`}
          />
          <span>
            {summary.allMealsUpdated
              ? `All meal delivery statuses updated for ${ddmmyyyy(date)}.`
              : `${summary.pendingMealsCount} meal(s) still pending status update on ${ddmmyyyy(date)}.`}
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate(isAdmin ? "/admin/eod" : "/sales/eod")}
        >
          Go to EOD Report <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b bg-muted/50 px-4 py-3 text-sm font-bold">
          Active Client Deliveries · {ddmmyyyy(date)}
        </div>
        <div className="divide-y">
          {filteredDeliveries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No active meals scheduled for {ddmmyyyy(date)}.
            </div>
          ) : (
            filteredDeliveries.map((row) => {
              const rowKey = `${date}|${row.sub.id}|${row.mealType}`;
              const qtyVal = Math.max(
                1,
                Math.min(
                  row.plannedBoxes,
                  deliveredQtyByRow[rowKey] ?? row.plannedBoxes
                )
              );
              return (
              <div
                key={rowKey}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{row.client.name}</span>
                    <Badge variant="neutral">{row.client.code}</Badge>
                    <Badge variant="blue">{row.meal}</Badge>
                    {row.plannedBoxes > 1 && (
                      <Badge variant="amber">
                        Planned: {row.plannedBoxes} boxes
                      </Badge>
                    )}
                    {row.carry && <Badge variant="amber">Carried Forward</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {row.time} · {row.sub.type.toUpperCase()} · {row.client.phone}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {row.status === "upcoming" ? (
                    <>
                      {row.plannedBoxes > 1 && (
                        <div className="flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs">
                          <span className="text-[11px] text-muted-foreground">
                            Qty:
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={row.plannedBoxes}
                            value={qtyVal}
                            onChange={(e) =>
                              setDeliveredQtyByRow((prev) => ({
                                ...prev,
                                [rowKey]: Math.max(
                                  1,
                                  Math.min(
                                    row.plannedBoxes,
                                    Number(e.target.value) || 1
                                  )
                                ),
                              }))
                            }
                            className="w-12 text-center font-bold text-primary focus:outline-none"
                          />
                        </div>
                      )}
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          handleMeal(
                            row,
                            "delivered",
                            row.plannedBoxes > 1 ? qtyVal : undefined
                          )
                        }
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
                        {row.status === "delivered" && row.plannedBoxes > 1
                          ? `DELIVERED (${row.deliveredBoxes}/${row.plannedBoxes})`
                          : row.status.toUpperCase()}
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
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}

/**
 * Dedicated EOD tab: stays locked until Delivery Status AND Food/Kitchen Expense are both completed.
 */
export function EodReportView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");

  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  const summary = useMemo(() => computeEodSummary(data, date), [data, date]);

  async function handleSaveSnapshot() {
    if (!summary.eodUnlocked) return;
    setBusy(true);
    try {
      await saveDailyChecklist({
        date,
        mealsUpdated: summary.allMealsUpdated,
        foodExpenseChecked: summary.foodExpenseToday > 0,
        foodNoExpense: summary.foodNoExpenseMarked,
        productExpenseChecked: summary.packagingExpenseToday > 0,
        productNoExpense: false,
        reportSnapshot: {
          date,
          scheduledTotal: summary.activeDeliveries.length,
          deliveredBreakfast: summary.deliveredBreakfast,
          deliveredLunch: summary.deliveredLunch,
          deliveredDinner: summary.deliveredDinner,
          deliveredTotal: summary.deliveredTotal,
          foodExpense: summary.foodExpenseToday,
          productExpense: summary.packagingExpenseToday,
          paymentsCollected: summary.paymentsReceivedToday,
          newEnquiries: summary.newEnquiriesToday,
          trialConversions: summary.trialConversionsToday,
          packageConversions: summary.packageConversionsToday,
        },
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Saved EOD Report snapshot for ${ddmmyyyy(date)}`);
    } catch (e: any) {
      toast.error(e.message || "Failed to save EOD snapshot");
    } finally {
      setBusy(false);
    }
  }

  function copyWhatsApp() {
    navigator.clipboard?.writeText(summary.whatsappText);
    toast.success("WhatsApp EOD Report copied to clipboard!");
  }

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">End-of-Day (EOD) Report</h2>
            <p className="text-xs text-muted-foreground">
              Unlocks automatically after Delivery Status &amp; Kitchen Food Expense are completed for the selected date.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="rounded-xl border bg-card px-3 py-1.5 text-sm font-semibold"
            />
            <Badge variant={summary.eodUnlocked ? "green" : "amber"}>
              {summary.eodUnlocked ? "Unlocked ✓" : "Locked"}
            </Badge>
          </div>
        </div>
      </Card>

      {!summary.eodUnlocked ? (
        <Card className="border-amber-300 bg-amber-50/50 p-6 shadow-card">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <Lock className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-lg font-bold text-foreground">
              Complete this task to view today&apos;s EOD report
            </h3>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Both steps below must be marked complete for{" "}
              <strong>{ddmmyyyy(date)}</strong> before today&apos;s EOD figures
              and WhatsApp summary become visible.
            </p>
          </div>

          <div className="mt-5 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5">
              <div>
                <div className="font-semibold">
                  1. Delivery Status Updated
                </div>
                <div className="text-xs text-muted-foreground">
                  {summary.allMealsUpdated
                    ? `All ${summary.activeDeliveries.length} scheduled box(es) updated.`
                    : `${summary.pendingMealsCount} pending meal(s) still need Delivered / Skipped / Rejected status.`}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={summary.allMealsUpdated ? "green" : "amber"}>
                  {summary.allMealsUpdated ? "Completed ✓" : "Pending"}
                </Badge>
                {!summary.allMealsUpdated && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      navigate(isAdmin ? "/admin/daily" : "/sales/daily")
                    }
                  >
                    Open Daily Status
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5">
              <div>
                <div className="font-semibold">
                  2. Food / Kitchen Expense Updated
                </div>
                <div className="text-xs text-muted-foreground">
                  {summary.foodExpenseToday > 0
                    ? `Food expense logged (${rupee(summary.foodExpenseToday)}).`
                    : summary.foodNoExpenseMarked
                      ? "Marked as No Expense Today / Nothing Bought."
                      : "Pending: Log Food purchases or click \"No Expense Today / Nothing Bought\" in Food / Kitchen Dashboard."}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={summary.foodExpenseDone ? "green" : "amber"}>
                  {summary.foodExpenseDone ? "Completed ✓" : "Pending"}
                </Badge>
                {!summary.foodExpenseDone && isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate("/admin/food")}
                  >
                    Open Food Expense
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Top Metrics & Profit Milestones */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="text-xs text-muted-foreground">
                Total Delivered Boxes
              </div>
              <div className="mt-1 text-2xl font-bold text-primary">
                {summary.deliveredTotal}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                B: {summary.deliveredBreakfast} · L: {summary.deliveredLunch} · D:{" "}
                {summary.deliveredDinner}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-muted-foreground">
                Payments Received Today
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">
                {rupee(summary.paymentsReceivedToday)}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                Food: {rupee(summary.paymentFoodBreakdown)} · Profit:{" "}
                {rupee(summary.paymentProfitBreakdown)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-muted-foreground">
                Today&apos;s Conversions
              </div>
              <div className="mt-1 text-2xl font-bold">
                {summary.trialConversionsToday + summary.packageConversionsToday}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                Enquiries: {summary.newEnquiriesToday} · Trials:{" "}
                {summary.trialConversionsToday} · Pkg:{" "}
                {summary.packageConversionsToday}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-muted-foreground">
                Cumulative Profit
              </div>
              <div className="mt-1 text-2xl font-bold text-primary">
                {rupee(summary.cumulativeProfit)}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                Food Bal (Open): {rupee(summary.foodRemainingOpen)}
              </div>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Profit Milestones Card */}
            <Card className="p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-bold">
                    Profit Milestone Progress
                  </h3>
                </div>
                <Badge variant="green">
                  Total: {rupee(summary.cumulativeProfit)}
                </Badge>
              </div>
              <div className="space-y-2.5 text-xs">
                {summary.milestones.map((m) => (
                  <div
                    key={m.stage}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                      m.status === "completed"
                        ? "border-emerald-200 bg-emerald-50/70"
                        : m.status === "processing"
                          ? "border-primary/40 bg-accent/40"
                          : "bg-muted/30"
                    }`}
                  >
                    <div>
                      <span className="font-bold">
                        Stage {m.stage}: {rupee(m.target)}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        ({m.incrementNote})
                      </span>
                    </div>
                    {m.status === "completed" ? (
                      <Badge variant="green">
                        <CheckCircle2 className="h-3 w-3" /> Completed
                      </Badge>
                    ) : m.status === "processing" ? (
                      <Badge variant="amber">
                        Processing · {rupee(m.remaining)} left
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Upcoming</Badge>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            {/* WhatsApp Copy-Ready EOD Card */}
            <Card className="p-5 shadow-card">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Share2 className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-bold">
                    WhatsApp Copy-Ready EOD Report
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={handleSaveSnapshot}
                  >
                    Save Snapshot
                  </Button>
                  <Button size="sm" onClick={copyWhatsApp}>
                    <Copy className="h-3.5 w-3.5" /> Copy EOD
                  </Button>
                </div>
              </div>

              <pre className="whitespace-pre-wrap rounded-2xl border bg-accent/40 p-4 font-sans text-xs leading-relaxed text-foreground">
                {summary.whatsappText}
              </pre>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

/** Backwards-compatible wrapper rendering DailyStatusView by default */
export function DailyChecklistAndReport({ data }: { data: TfbData }) {
  return <DailyStatusView data={data} />;
}
