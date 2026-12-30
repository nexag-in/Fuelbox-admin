import React, { useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  MapPin,
  RotateCcw,
  Truck,
  X,
} from "lucide-react";
import { ClientsShell, type ClientsNavItem } from "@/components/shells/ClientsShell";
import { AccountExpensePanel } from "@/components/shared/AccountExpensePanel";
import { rupee } from "@/lib/finance";
import type { MealType } from "@/lib/master-menu";
import {
  addDays,
  buildSubscriptionPlanDays,
  ddmmyyyy,
  todayISO,
  type DayMealStatus,
  type MealName,
} from "@/lib/schedule";
import {
  markMealStatus,
  unmarkMealStatus,
  type ClientRecord,
  type StaffSession,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Button, StatCard } from "@/components/ui";

const LABEL: Record<DayMealStatus, string> = {
  delivered: "Delivered",
  upcoming: "Pending",
  skipped: "Skipped",
  rejected: "Rejected",
};
const COLOR: Record<DayMealStatus, string> = {
  delivered: "bg-day-done text-primary-foreground",
  upcoming: "bg-day-upcoming text-foreground",
  skipped: "bg-day-skip text-foreground",
  rejected: "bg-day-reject text-primary-foreground",
};

export function DeliveryDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const nav: ClientsNavItem[] = [
    { to: "/delivery", label: "Daily Status", icon: ClipboardCheck },
    { to: "/delivery/payouts", label: "Delivery Payouts", icon: Truck },
  ];

  return (
    <ClientsShell
      nav={nav}
      roleLabel={session.roleLabel}
      userName={session.displayName}
    >
      <Routes>
        <Route index element={<DeliveryStatusView data={data} />} />
        <Route path="payouts" element={<DeliveryPayoutsView data={data} />} />
        <Route path="*" element={<Navigate to="/delivery" replace />} />
      </Routes>
    </ClientsShell>
  );
}

/**
 * Exact clone of thefuelbox-clients/src/routes/status.tsx
 */
function DeliveryStatusView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [deliveredQtyByRow, setDeliveredQtyByRow] = useState<
    Record<string, number>
  >({});

  const rows = useMemo(() => {
    const out: {
      client: ClientRecord;
      sub: SubscriptionRecord;
      meal: MealName;
      mealType: MealType;
      time: string;
      status: DayMealStatus;
      carry: boolean;
      plannedBoxes: number;
      deliveredBoxes: number;
    }[] = [];

    for (const c of data.clients) {
      if (c.status !== "active") continue;
      for (const s of data.subscriptions.filter(
        (sub) => sub.client_id === c.id && sub.status === "active"
      )) {
        const logs = data.mealLogs.filter((l) => l.subscription_id === s.id);
        const days = buildSubscriptionPlanDays(s, logs);
        const day = days.find((d) => d.date === date);
        if (!day) continue;
        for (const m of day.meals) {
          if (m.plannedBoxes <= 0) continue;
          const slot = s.meals.find((sl) => sl.meal === m.meal);
          out.push({
            client: c,
            sub: s,
            meal: m.meal,
            mealType: m.mealType,
            time: slot?.time || "—",
            status: m.status,
            carry: day.carry,
            plannedBoxes: m.plannedBoxes,
            deliveredBoxes: m.deliveredBoxes,
          });
        }
      }
    }
    return out;
  }, [data.clients, data.subscriptions, data.mealLogs, date]);

  const summary = {
    total: rows.reduce((s, r) => s + r.plannedBoxes, 0),
    delivered: rows.reduce((s, r) => s + r.deliveredBoxes, 0),
    pending: rows
      .filter((r) => r.status === "upcoming")
      .reduce((s, r) => s + r.plannedBoxes, 0),
    skipped: rows
      .filter((r) => r.status === "skipped")
      .reduce((s, r) => s + r.plannedBoxes, 0),
    rejected: rows
      .filter((r) => r.status === "rejected")
      .reduce((s, r) => s + r.plannedBoxes, 0),
  };

  const clients = data.clients.filter(
    (c) =>
      rows.some((r) => r.client.id === c.id) &&
      [c.name, c.code, c.phone].some((s) =>
        s.toLowerCase().includes(q.toLowerCase())
      )
  );

  async function update(
    row: (typeof rows)[number],
    action: "deliver" | "skip" | "reject" | "undo",
    deliveredBoxes?: number
  ) {
    if (busy) return;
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
          deliveredBoxes,
          status:
            action === "deliver"
              ? "delivered"
              : action === "skip"
                ? "skipped"
                : "rejected",
        });
      }
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        action === "undo"
          ? "Status reset to pending"
          : action === "deliver"
            ? "Marked delivered"
            : action === "skip"
              ? "Skipped and carried forward"
              : "Marked rejected"
      );
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Deliveries
          </p>
          <h1 className="text-3xl font-bold md:text-4xl">Status</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label="Previous day"
            disabled={busy}
            onClick={() => setDate(addDays(date, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <input
            type="date"
            aria-label="Delivery date"
            className="h-8 rounded-lg border bg-card px-2.5 text-sm"
            value={date}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            aria-label="Next day"
            disabled={busy}
            onClick={() => setDate(addDays(date, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <h2 className="text-lg font-semibold">{ddmmyyyy(date)}</h2>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Daily box totals">
        {[
          ["Total boxes", summary.total],
          ["Delivered", summary.delivered],
          ["Pending", summary.pending],
          ["Skipped", summary.skipped],
          ["Rejected", summary.rejected],
        ].map(([label, value]) => (
          <div key={String(label)} className="border-b py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <input
        aria-label="Search clients"
        placeholder="Search ID, name or mobile"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="w-full rounded-xl border bg-card px-3 py-2 text-sm"
      />

      {clients.length === 0 && (
        <p className="py-6 text-muted-foreground">
          No client orders for this date.
        </p>
      )}

      {clients.map((c) => (
        <section
          key={c.id}
          className="rounded-lg border bg-card p-4 shadow-sm"
          aria-label={`${c.code} ${c.name} orders`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold">{c.name} </span>
              <span className="font-mono text-xs text-muted-foreground">
                {c.code}
              </span>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" />
                {c.address || "Address not set"} · {c.phone}
              </div>
            </div>
            <span className="text-xs font-semibold text-primary">Active</span>
          </div>

          <div className="divide-y">
            {rows
              .filter((r) => r.client.id === c.id)
              .map((row) => {
                const rowKey = `${date}|${row.sub.id}|${row.mealType}`;
                const qtyVal = Math.max(
                  1,
                  Math.min(
                    row.plannedBoxes,
                    deliveredQtyByRow[rowKey] ?? row.plannedBoxes
                  )
                );
                return (
                  <div key={rowKey} className="space-y-3 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {row.meal}
                          {row.plannedBoxes > 1
                            ? ` (${row.plannedBoxes} boxes)`
                            : row.carry
                              ? " (1 box)"
                              : ""}
                        </p>
                        <p className="text-xs capitalize text-muted-foreground">
                          {row.sub.type} · {row.time}
                          {row.carry ? " · Carried forward" : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${COLOR[row.status]}`}
                      >
                        {row.status === "delivered" &&
                        row.deliveredBoxes < row.plannedBoxes
                          ? `${LABEL[row.status]} (${row.deliveredBoxes}/${row.plannedBoxes})`
                          : row.status === "delivered" && row.plannedBoxes > 1
                            ? `${LABEL[row.status]} (${row.deliveredBoxes}/${row.plannedBoxes})`
                            : LABEL[row.status]}
                      </span>
                    </div>

                    {row.status === "upcoming" ? (
                      <div className="space-y-2">
                        {row.plannedBoxes > 1 && (
                          <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-1.5 text-xs">
                            <span className="font-semibold text-muted-foreground">
                              Delivered Boxes (of {row.plannedBoxes})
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
                              className="w-16 rounded border bg-card px-2 py-0.5 text-center font-bold text-primary"
                            />
                          </div>
                        )}
                        <div className="grid grid-cols-3 gap-2">
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              update(
                                row,
                                "deliver",
                                row.plannedBoxes > 1 ? qtyVal : undefined
                              )
                            }
                          >
                            <Check className="h-3.5 w-3.5" /> Delivered
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => update(row, "skip")}
                          >
                            <Ban className="h-3.5 w-3.5" /> Skip
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => update(row, "reject")}
                          >
                            <X className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => update(row, "undo")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Undo{" "}
                        {LABEL[row.status].toLowerCase()}
                      </Button>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}

function DeliveryPayoutsView({ data }: { data: TfbData }) {
  const s = data.accountSummaries.delivery;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          tone="green"
          label="Delivery Payout Balance"
          value={rupee(s.balance)}
          sub={`₹${data.settings.deliveryPerBox} per box`}
        />
        <StatCard label="Total Allocated" value={rupee(s.allocated)} />
        <StatCard label="Total Payouts" value={rupee(s.expenses)} />
      </div>
      <AccountExpensePanel
        data={data}
        account="delivery"
        title="Delivery Payout"
      />
    </div>
  );
}
