import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, CalendarDays, CircleCheck, Clock, Search } from "lucide-react";
import { defaultProfitPerBox, PAYMENT_METHODS, rupee } from "@/lib/finance";
import {
  MealWiseBalanceCollectSection,
  MealWisePaymentSection,
} from "@/components/shared/MealWisePaymentSection";
import { UpgradeOrRenewModal } from "@/components/sales/ClientProfileAndGrid";
import {
  calculateSlotPlanDefaults,
  distributePaidAcrossMeals,
  getActiveMealNames,
  resolveInitialMealPaymentPlan,
  sumMealPaymentMap,
  type MealPaidSplit,
  type MealSlotPayMap,
} from "@/lib/meal-payment";
import {
  buildPerMealPlanDays,
  buildSubscriptionPlanDays,
  computeEndDate,
  ddmmyyyy,
  MEAL_ORDER,
  todayISO,
} from "@/lib/schedule";
import {
  recordBalancePayment,
  upgradeOrRenewSubscription,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, cn } from "@/components/ui";
import { SalesPageHeader } from "./SalesShell";

/**
 * Exact visual clone of thefuelbox-clients/src/routes/tracking.tsx
 * read-only over Unified TfbData.
 */
export function SalesTrackingView({
  data,
  onSelectClient,
}: {
  data: TfbData;
  onSelectClient: (clientId: string) => void;
}) {
  const [q, setQ] = useState("");
  const today = todayISO();
  const ql = q.trim().toLowerCase();

  const rows = useMemo(() => {
    return data.clients
      .filter(
        (c) =>
          c.status === "active" &&
          (!ql ||
            [c.code, c.name, c.phone].some((x) =>
              x.toLowerCase().includes(ql)
            ))
      )
      .flatMap((c) =>
        data.subscriptions
          .filter((s) => s.client_id === c.id && s.status === "active")
          .map((s) => {
            const logs = data.mealLogs.filter((l) => l.subscription_id === s.id);
            const days = buildSubscriptionPlanDays(s, logs);
            const activeMealNames = MEAL_ORDER.filter((mn) =>
              s.meals.some((sl) => sl.meal === mn)
            );
            const mealTracks = activeMealNames.map((mealName) => ({
              mealName,
              boxes: buildPerMealPlanDays(days, logs, mealName),
            }));
            return { c, s, days, mealTracks };
          })
      );
  }, [data.clients, data.subscriptions, data.mealLogs, ql]);

  const allMealBoxes = rows.flatMap((r) =>
    r.mealTracks.flatMap((mt) => mt.boxes)
  );
  const counts = {
    total: allMealBoxes.length,
    delivered: allMealBoxes.filter((b) => b.meal.status === "delivered").length,
    skipped: allMealBoxes.filter((b) => b.meal.status === "skipped").length,
    remaining: allMealBoxes.filter((b) => b.meal.status === "upcoming").length,
  };

  return (
    <div className="space-y-5">
      <SalesPageHeader
        eyebrow="Deliveries"
        title="Tracking"
        subtitle="Separate meal-by-meal (Breakfast, Lunch, Dinner) day tracker for every running plan."
      />

      <div className="relative">
        <Search className="absolute top-3 left-3 size-4 text-muted-foreground" />
        <input
          placeholder="Search ID, name or mobile"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-card pr-3 pl-9 text-sm"
        />
      </div>

      <dl
        aria-label="Delivery day summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {[
          {
            label: "Total days",
            value: counts.total,
            icon: CalendarDays,
            color: "text-foreground",
          },
          {
            label: "Total delivered",
            value: counts.delivered,
            icon: CircleCheck,
            color: "text-day-done",
          },
          {
            label: "Total skipped",
            value: counts.skipped,
            icon: Ban,
            color: "text-foreground",
          },
          {
            label: "Remaining days",
            value: counts.remaining,
            icon: Clock,
            color: "text-primary",
          },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="min-w-0 rounded-lg border bg-card p-4">
            <dt className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5 shrink-0" />
              {label}
            </dt>
            <dd className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {rows.length === 0 && (
        <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">
          No running plans.
        </p>
      )}

      {rows.map(({ c, s, mealTracks }) => {
        const planBoxes = mealTracks.flatMap((mt) => mt.boxes);
        const planDelivered = planBoxes.filter(
          (b) => b.meal.status === "delivered"
        ).length;
        return (
          <div key={s.id} className="rounded-2xl border bg-card p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <button
                  type="button"
                  onClick={() => onSelectClient(c.id)}
                  className="cursor-pointer text-left font-semibold hover:underline"
                >
                  <span className="font-mono text-xs text-muted-foreground">
                    {c.code}
                  </span>{" "}
                  {c.name}
                </button>
                <p className="text-xs capitalize text-muted-foreground">
                  {s.type} · {s.duration_days}d ·{" "}
                  {s.meals.map((m) => m.meal).join(", ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium">
                  Delivered {planDelivered}/{planBoxes.length}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onSelectClient(c.id)}
                >
                  Manage Plan
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {mealTracks.map(({ mealName, boxes }) => {
                const delCnt = boxes.filter(
                  (b) => b.meal.status === "delivered"
                ).length;
                const skipCnt = boxes.filter(
                  (b) => b.meal.status === "skipped"
                ).length;
                const rejCnt = boxes.filter(
                  (b) => b.meal.status === "rejected"
                ).length;
                const remCnt = boxes.filter(
                  (b) => b.meal.status === "upcoming"
                ).length;
                const mealEndDate =
                  boxes[boxes.length - 1]?.date ?? s.end_date;

                return (
                  <div
                    key={`${s.id}-${mealName}`}
                    className="rounded-xl border border-border/80 bg-muted/15 p-3"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-primary">
                          {mealName}
                        </span>
                        <Badge variant="neutral">
                          1 to {boxes.length} Days
                        </Badge>
                        {skipCnt > 0 && (
                          <Badge variant="amber">
                            +{skipCnt} Carry Fwd
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className="text-emerald-700">✓ {delCnt}</span>
                        <span className="text-amber-700">Skip {skipCnt}</span>
                        <span className="text-rose-700">Rej {rejCnt}</span>
                        <span className="text-muted-foreground">Rem {remCnt}</span>
                        <span className="rounded bg-card px-2 py-0.5 text-primary ring-1 ring-border/70">
                          Ends {ddmmyyyy(mealEndDate)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {boxes.map((box) => {
                        const st = box.meal.status;
                        const cls =
                          st === "delivered"
                            ? "bg-day-done text-primary-foreground"
                            : st === "rejected"
                              ? "bg-day-reject text-primary-foreground"
                              : st === "skipped"
                                ? "bg-day-skip text-foreground"
                                : box.date === today
                                  ? "border-primary bg-day-upcoming text-foreground ring-1 ring-primary"
                                  : "bg-day-upcoming text-foreground";
                        return (
                          <div
                            key={`${mealName}-${box.date}`}
                            title={`${mealName} Day ${box.n} · ${ddmmyyyy(box.date)} (${st})`}
                            className={`flex h-10 w-10 flex-col items-center justify-center rounded-lg border text-[11px] font-semibold leading-none ${cls} ${
                              box.carry
                                ? "border-2 border-dashed border-foreground/50"
                                : ""
                            }`}
                          >
                            <span>{box.n}</span>
                            <span className="mt-0.5 text-[9px] font-normal opacity-80">
                              {box.date.slice(8)}/{box.date.slice(5, 7)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Exact 2-column visual clone of thefuelbox-clients/src/routes/finance.balance.tsx
 * wired to Unified's recordBalancePayment mutation.
 */
export function SalesBalancePaymentView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [selectedPayId, setSelectedPayId] = useState<string | null>(null);
  const [payNowByMeal, setPayNowByMeal] = useState<MealPaidSplit>({});
  const [paidOn, setPaidOn] = useState(todayISO());
  const [method, setMethod] = useState<string>("UPI");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.payments
      .filter((p) => p.status === "active" && p.balance_amount > 0)
      .map((p) => ({
        payment: p,
        client: data.clients.find((c) => c.id === p.client_id),
        sub: data.subscriptions.find((sb) => sb.id === p.subscription_id),
      }))
      .filter(
        (x) =>
          x.client &&
          (!s ||
            `${x.client.name} ${x.client.code} ${x.client.phone} ${x.payment.txn_id}`
              .toLowerCase()
              .includes(s))
      );
  }, [data.payments, data.clients, data.subscriptions, q]);

  const selected = list.find((x) => x.payment.id === selectedPayId) ?? list[0];

  const existingPlan = useMemo(() => {
    if (!selected?.sub) return {};
    return resolveInitialMealPaymentPlan({
      meals: selected.sub.meals,
      scaledMenu: selected.sub.scaled_menu,
      durationDays: selected.sub.duration_days,
      schedule: selected.sub.schedule,
      productRate: selected.sub.product_rate,
      deliveryRate: selected.sub.delivery_rate,
      kitchenRate: selected.sub.kitchen_rate ?? data.settings.kitchenPerBox ?? 5,
      profitRate: selected.sub.profit_rate,
      storedPlan: selected.sub.target_macros?.mealPaymentPlan,
      overallTotal: selected.payment.total_amount,
      overallPaid: selected.payment.paid_amount,
    });
  }, [selected, data.settings.kitchenPerBox]);

  useEffect(() => {
    if (!selected) return;
    const active = getActiveMealNames(selected.sub?.meals || []);
    const dues: MealPaidSplit = {};
    for (const mn of active) {
      const t = Number(existingPlan[mn]?.total ?? 0);
      const p = Number(existingPlan[mn]?.paid ?? 0);
      dues[mn] = Math.max(0, Math.round((t - p) * 100) / 100);
    }
    const dueSum = active.reduce((s, mn) => s + Number(dues[mn] ?? 0), 0);
    setPayNowByMeal(
      dueSum > 0
        ? dues
        : distributePaidAcrossMeals(
            active,
            selected.payment.balance_amount,
            Object.fromEntries(active.map((mn) => [mn, 1]))
          )
    );
  }, [selected?.payment.id]);

  const activeMeals = useMemo(
    () => getActiveMealNames(selected?.sub?.meals || []),
    [selected?.sub?.meals]
  );
  const amountNum =
    Math.round(
      activeMeals.reduce((s, mn) => s + Math.max(0, Number(payNowByMeal[mn] ?? 0)), 0) *
        100
    ) / 100;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected?.client || busy) return;
    if (!amountNum || amountNum <= 0) {
      toast.error("Enter a valid payment amount.");
      return;
    }
    setBusy(true);
    try {
      const priorAllocs = data.paymentAllocations.filter(
        (a) => a.payment_id === selected.payment.id && a.active
      );
      await recordBalancePayment({
        client: selected.client,
        payment: selected.payment,
        sub: selected.sub,
        priorAllocs,
        settings: data.settings,
        amount: amountNum,
        paidOn,
        method,
        dueDate: dueDate || selected.payment.balance_due_date,
        mealPaidNow: payNowByMeal,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Recorded balance payment of ${rupee(amountNum)} — open Finance → Convert to allocate.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to record balance payment");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Balance Payment"
        subtitle="Select a client with pending balance to collect payment. Recorded bills appear in Finance → Convert to allocate."
      />

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card className="rounded-2xl border bg-card p-4 shadow-sm">
          <input
            placeholder="Search client name, code or phone"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
          />
          <div className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto">
            {list.map((item) => (
              <button
                key={item.payment.id}
                type="button"
                onClick={() => setSelectedPayId(item.payment.id)}
                className={cn(
                  "w-full cursor-pointer rounded-xl border p-3 text-left text-sm transition-colors hover:bg-secondary",
                  selected?.payment.id === item.payment.id &&
                    "border-primary bg-accent"
                )}
              >
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{item.client!.name}</span>
                  <Badge variant="amber">
                    Due {rupee(item.payment.balance_amount)}
                  </Badge>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {item.client!.code} · {item.client!.phone} · {item.payment.txn_id}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Paid {rupee(item.payment.paid_amount)} /{" "}
                  {rupee(item.payment.total_amount)}
                </div>
              </button>
            ))}
            {list.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No pending balance payments.
              </p>
            )}
          </div>
        </Card>

        <div>
          {selected?.client ? (
            <Card className="rounded-2xl border bg-card p-6 shadow-sm">
              <h3 className="font-serif text-xl font-bold">
                Collect Balance · {selected.client.name} ({selected.client.code})
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Remaining Balance: <strong>{rupee(selected.payment.balance_amount)}</strong>
              </p>
              <form onSubmit={submit} className="mt-5 space-y-4">
                {selected.sub ? (
                  <MealWiseBalanceCollectSection
                    meals={selected.sub.meals}
                    existingPlan={existingPlan}
                    payNowByMeal={payNowByMeal}
                    onChangePayNow={setPayNowByMeal}
                    maxBalance={selected.payment.balance_amount}
                  />
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Payment Amount (₹) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={selected.payment.balance_amount}
                      step="0.01"
                      value={amountNum}
                      onChange={(e) =>
                        setPayNowByMeal({ Breakfast: Number(e.target.value) || 0 })
                      }
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-bold"
                    />
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Payment Method
                    </label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Paid On
                    </label>
                    <input
                      type="date"
                      value={paidOn}
                      onChange={(e) => setPaidOn(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Next Due Date (if partial)
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <Button type="submit" disabled={busy}>
                    Save Balance Payment
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground shadow-sm">
              Select a client on the left to record a balance payment.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Exact 2-column visual clone of thefuelbox-clients/src/routes/finance.conversion.tsx
 * wired to Unified's upgradeOrRenewSubscription mutation.
 */
export function SalesConversionView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [selSubId, setSelSubId] = useState<string | null>(null);
  const [durationDays, setDurationDays] = useState(26);
  const [schedule, setSchedule] = useState<"mon_to_fri" | "mon_to_sat">(
    "mon_to_sat"
  );
  const [startDate, setStartDate] = useState(todayISO());
  const [mealPaymentPlan, setMealPaymentPlan] = useState<MealSlotPayMap>({});
  const [method, setMethod] = useState<string>("UPI");
  const [busy, setBusy] = useState(false);
  const [openFullUpgradeModal, setOpenFullUpgradeModal] = useState(false);

  const trials = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.subscriptions
      .filter((sub) => sub.type === "trial" && sub.status === "active")
      .map((sub) => ({
        sub,
        client: data.clients.find((c) => c.id === sub.client_id),
      }))
      .filter(
        (x) =>
          x.client &&
          (!s ||
            `${x.client.name} ${x.client.code} ${x.client.phone}`
              .toLowerCase()
              .includes(s))
      );
  }, [data.subscriptions, data.clients, q]);

  const selected = trials.find((t) => t.sub.id === selSubId) ?? trials[0];

  const calcConversionDefaults = useMemo(() => {
    if (!selected?.sub) return {};
    return calculateSlotPlanDefaults({
      scaledMenu: selected.sub.scaled_menu,
      meals: selected.sub.meals,
      durationDays,
      schedule,
      productRate: data.settings.productPerBox,
      deliveryRate: data.settings.deliveryPerBox,
      kitchenRate:
        selected.sub.kitchen_rate ?? data.settings.kitchenPerBox ?? 5,
      profitRate: defaultProfitPerBox(
        selected.sub.meals.length,
        data.settings
      ),
    });
  }, [selected?.sub, durationDays, schedule, data.settings]);

  useEffect(() => {
    if (!selected?.sub) return;
    const active = getActiveMealNames(selected.sub.meals);
    const next: MealSlotPayMap = {};
    for (const mn of active) {
      const t = Number(calcConversionDefaults[mn] ?? 0);
      next[mn] = { total: t, paid: t };
    }
    setMealPaymentPlan(next);
  }, [selected?.sub.id, durationDays, schedule]);

  const convTotals = useMemo(
    () =>
      sumMealPaymentMap(
        getActiveMealNames(selected?.sub?.meals || []),
        mealPaymentPlan
      ),
    [selected?.sub?.meals, mealPaymentPlan]
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected?.client || busy) return;
    const total = convTotals.totalAmount;
    const paid = convTotals.paidAmount;
    if (!total || total <= 0) {
      toast.error("Enter a valid package total amount.");
      return;
    }
    setBusy(true);
    try {
      await upgradeOrRenewSubscription({
        client: selected.client,
        oldSub: selected.sub,
        mode: "convert",
        settings: data.settings,
        meals: selected.sub.meals,
        schedule,
        durationDays,
        startDate,
        totalAmount: total,
        paidAmount: paid,
        method,
        dueDate: null,
        mealPaymentPlan,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Converted ${selected.client.name} to Package — bill queued in Finance → Convert!`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to convert trial");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Trial / Package Conversion"
        subtitle="Active trial clients ready to convert to full packages."
      />

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card className="rounded-2xl border bg-card p-4 shadow-sm">
          <input
            placeholder="Search trial clients"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
          />
          <div className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto">
            {trials.map(({ sub, client }) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSelSubId(sub.id)}
                className={cn(
                  "w-full cursor-pointer rounded-xl border p-3 text-left text-sm transition-colors hover:bg-secondary",
                  selected?.sub.id === sub.id && "border-primary bg-accent"
                )}
              >
                <div className="font-semibold">{client!.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {client!.code} · {sub.duration_days}-day trial ·{" "}
                  {sub.meals.map((m) => m.meal).join(" + ")} ·{" "}
                  {ddmmyyyy(sub.start_date)}
                </div>
              </button>
            ))}
            {trials.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No active trial plans found.
              </p>
            )}
          </div>
        </Card>

        <div>
          {selected?.client ? (
            <Card className="rounded-2xl border bg-card p-6 shadow-sm">
              <h3 className="font-serif text-xl font-bold">
                Convert {selected.client.name} to Package
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Meals: {selected.sub.meals.map((m) => m.meal).join(" + ")} · Ends{" "}
                {ddmmyyyy(computeEndDate(startDate, durationDays, schedule))}
              </p>
              <form onSubmit={submit} className="mt-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Package Days
                    </label>
                    <select
                      value={durationDays}
                      onChange={(e) => {
                        const d = Number(e.target.value);
                        setDurationDays(d);
                        setSchedule(d === 22 ? "mon_to_fri" : "mon_to_sat");
                      }}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    >
                      <option value={22}>22 Days (Mon–Fri)</option>
                      <option value={26}>26 Days (Mon–Sat)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    />
                  </div>
                </div>

                <MealWisePaymentSection
                  meals={selected.sub.meals}
                  value={mealPaymentPlan}
                  defaultTotals={calcConversionDefaults}
                  onChange={setMealPaymentPlan}
                  onResetTotals={() =>
                    setMealPaymentPlan((prev) => {
                      const next: MealSlotPayMap = {};
                      for (const mn of getActiveMealNames(selected.sub.meals)) {
                        next[mn] = {
                          total: Number(calcConversionDefaults[mn] ?? 0),
                          paid: Number(prev[mn]?.paid ?? 0),
                        };
                      }
                      return next;
                    })
                  }
                  title="Package Total & Paid Now — Meal-Wise / Overall"
                />

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="w-48">
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Payment Method
                    </label>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setOpenFullUpgradeModal(true)}
                    >
                      Customize Menu, Days &amp; Recalculate
                    </Button>
                    <Button type="submit" disabled={busy}>
                      Convert to Package
                    </Button>
                  </div>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground shadow-sm">
              Select an active trial client to convert to a package.
            </Card>
          )}
        </div>
      </div>
      {openFullUpgradeModal && selected?.client && (
        <UpgradeOrRenewModal
          data={data}
          client={selected.client}
          sub={selected.sub}
          mode="convert"
          onClose={() => setOpenFullUpgradeModal(false)}
        />
      )}
    </div>
  );
}
