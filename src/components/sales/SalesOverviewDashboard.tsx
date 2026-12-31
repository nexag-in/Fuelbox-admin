import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban,
  Box,
  CalendarDays,
  CalendarIcon,
  CheckCircle2,
  CircleCheck,
  Clock,
  Coffee,
  Download,
  IndianRupee,
  Moon,
  RotateCcw,
  Search,
  Sun,
  UserPlus,
  Users,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/ui";
import { exportClientsWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import {
  addDays,
  buildSubscriptionPlanDays,
  daySummary,
  ddmmyyyy,
  kitchenMealsForDay,
  todayISO,
  type PlanDay,
} from "@/lib/schedule";
import {
  adminResolveSkipRequest,
  adminRevertSkipRequest,
  getSkipDisplayStatus,
  getStickerPublishForDate,
  type SkipRequestRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { TodaysStickersUpdatePanel } from "@/components/shared/TodaysStickersUpdatePanel";
import { SalesPageHeader } from "./SalesShell";

type Mode = "day" | "month" | "range";

function isoMonthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

function isoMonthEnd(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m || 1, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`;
}

function formatMonthLabel(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function inRange(d: string, from: string, to: string): boolean {
  return d >= from && d <= to;
}

function computeSalesOverview(data: TfbData, from: string, to: string) {
  const inactiveIds = new Set(
    data.clients.filter((c) => c.status === "inactive").map((c) => c.id)
  );
  const meal = { Breakfast: 0, Lunch: 0, Dinner: 0 };
  const skippedSet = new Set<string>();
  const activeSet = new Set<string>();
  const periodDays: PlanDay[] = [];

  let scheduledBoxes = 0;
  let deliveredBoxes = 0;
  let pendingBoxes = 0;
  let skippedBoxes = 0;
  let rejectedBoxes = 0;

  for (const s of data.subscriptions) {
    if (inactiveIds.has(s.client_id)) continue;
    const logs = data.mealLogs.filter((l) => l.subscription_id === s.id);
    const allSubDays = buildSubscriptionPlanDays(s, logs);
    const days = allSubDays.filter((d) => inRange(d.date, from, to));
    periodDays.push(...days);

    for (const d of days) {
      const cookSet = new Set(kitchenMealsForDay(d));
      for (const m of d.meals) {
        if (m.plannedBoxes <= 0) continue;
        if (cookSet.has(m.meal)) meal[m.meal] += m.plannedBoxes;
        scheduledBoxes += m.plannedBoxes;
        if (m.status === "delivered") {
          deliveredBoxes += m.deliveredBoxes;
          const rem = m.plannedBoxes - m.deliveredBoxes;
          if (rem > 0) skippedBoxes += rem;
        } else if (m.status === "skipped") skippedBoxes += m.plannedBoxes;
        else if (m.status === "rejected") rejectedBoxes += m.plannedBoxes;
        else pendingBoxes += m.plannedBoxes;
      }
    }

    if (s.status === "active" && s.start_date <= to && s.end_date >= from) {
      activeSet.add(s.client_id);
    } else if (days.length > 0 && s.status !== "converted") {
      activeSet.add(s.client_id);
    }

    if (days.some((d) => d.meals.some((m) => m.status === "skipped"))) {
      skippedSet.add(s.client_id);
    }
  }

  const activePays = data.payments.filter((p) => p.status === "active");
  const payKindMap = new Map(activePays.map((p) => [p.id, p.kind]));

  const collected = data.paymentEntries
    .filter((e) => inRange(e.paid_on.slice(0, 10), from, to))
    .reduce((a, e) => a + e.amount, 0);
  const pending = activePays.reduce((a, p) => a + p.balance_amount, 0);
  const received = data.paymentEntries.reduce((a, e) => a + e.amount, 0);
  const trialReceived = data.paymentEntries
    .filter((e) => payKindMap.get(e.payment_id) === "trial")
    .reduce((a, e) => a + e.amount, 0);
  const pkgReceived = data.paymentEntries
    .filter((e) => payKindMap.get(e.payment_id) === "package")
    .reduce((a, e) => a + e.amount, 0);

  const newClientsInPeriod = data.clients.filter((c) =>
    inRange(c.created_at.slice(0, 10), from, to)
  ).length;
  const enquiriesInPeriod = data.enquiries.filter((e) =>
    inRange(e.created_at.slice(0, 10), from, to)
  ).length;

  return {
    total: data.clients.length,
    delivery: {
      total: scheduledBoxes,
      delivered: deliveredBoxes,
      pending: pendingBoxes,
      skipped: skippedBoxes,
      rejected: rejectedBoxes,
      newClients: newClientsInPeriod,
      enquiries: enquiriesInPeriod,
    },
    days: daySummary(periodDays),
    active: activeSet.size,
    inactive: Math.max(0, data.clients.length - activeSet.size),
    skippedClients: skippedSet.size,
    meal,
    boxes: meal.Breakfast + meal.Lunch + meal.Dinner,
    collected,
    pending,
    received,
    trialReceived,
    pkgReceived,
  };
}

/**
 * Exact visual clone of thefuelbox-clients/src/routes/index.tsx Dashboard,
 * wired read-only to Unified TfbData with zero logic changes.
 */
export function SalesOverviewDashboard({
  data,
  onSelectClient,
  onNewClient,
}: {
  data: TfbData;
  onSelectClient: (clientId: string) => void;
  onNewClient: () => void;
}) {
  const qc = useQueryClient();
  const [busySkip, setBusySkip] = useState(false);
  const today = todayISO();
  const [mode, setMode] = useState<Mode>("day");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [stickersModalOpen, setStickersModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const todayPub = useMemo(
    () => getStickerPublishForDate(data, today),
    [data, today]
  );
  const publishedCountToday = [
    todayPub.breakfast.published,
    todayPub.lunch.published,
    todayPub.dinner.published,
  ].filter(Boolean).length;

  const trackedSkips = (data.skipRequests ?? []).slice(0, 12);

  async function resolveClientSkip(requestId: string, approve: boolean) {
    setBusySkip(true);
    try {
      await adminResolveSkipRequest({ requestId, approve });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        approve
          ? "Skip confirmed (+1 working day)!"
          : "Skip request cancelled."
      );
    } catch (e: any) {
      toast.error(e.message || "Failed to update skip request");
    } finally {
      setBusySkip(false);
    }
  }

  async function revertSkip(req: SkipRequestRecord) {
    setBusySkip(true);
    try {
      await adminRevertSkipRequest({ data, request: req });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Skip Reverted / Cancelled — meal & End Date restored.");
    } catch (e: any) {
      toast.error(e.message || "Failed to revert skip");
    } finally {
      setBusySkip(false);
    }
  }

  const m = useMemo(
    () => computeSalesOverview(data, from, to),
    [data, from, to]
  );

  const pickMode = (v: Mode) => {
    setMode(v);
    if (v === "day") {
      setFrom(today);
      setTo(today);
    } else if (v === "month") {
      setFrom(isoMonthStart(today));
      setTo(isoMonthEnd(today));
    } else {
      setFrom(addDays(today, -6));
      setTo(today);
    }
  };

  const label =
    mode === "day"
      ? from === today
        ? "Today"
        : ddmmyyyy(from)
      : mode === "month"
        ? formatMonthLabel(from)
        : `${ddmmyyyy(from)} → ${ddmmyyyy(to)}`;

  const period =
    mode === "day"
      ? from === today
        ? "today"
        : "that day"
      : mode === "month"
        ? "this month"
        : "in range";

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...data.clients].sort((a, b) => {
      if (a.status !== b.status) return a.status === "active" ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [data.clients, search]);

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Operations"
        title="Dashboard"
        right={
          <div className="relative flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStickersModalOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <UtensilsCrossed className="size-3.5" />
              Today&apos;s Stickers Update
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                {publishedCountToday}/3 Shown
              </span>
            </button>
            <div className="flex rounded-full border border-border bg-card p-1">
              {(["day", "month", "range"] as Mode[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => pickMode(v)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                    mode === v
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {v === "day" ? "Day" : v === "month" ? "Month" : "From – To"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-medium shadow-sm hover:bg-accent hover:text-accent-foreground"
            >
              <CalendarIcon className="size-4" />
              {label}
            </button>

            {pickerOpen && (
              <div className="absolute top-12 right-0 z-20 w-72 rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg">
                {mode === "day" && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-muted-foreground">
                      Select date
                    </label>
                    <input
                      type="date"
                      value={from}
                      onChange={(e) => {
                        if (e.target.value) {
                          setFrom(e.target.value);
                          setTo(e.target.value);
                          setPickerOpen(false);
                        }
                      }}
                      className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
                    />
                  </div>
                )}
                {mode === "month" && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-muted-foreground">
                      Select month
                    </label>
                    <input
                      type="month"
                      value={from.slice(0, 7)}
                      onChange={(e) => {
                        if (e.target.value) {
                          const d = `${e.target.value}-01`;
                          setFrom(isoMonthStart(d));
                          setTo(isoMonthEnd(d));
                          setPickerOpen(false);
                        }
                      }}
                      className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
                    />
                  </div>
                )}
                {mode === "range" && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground">
                        From
                      </label>
                      <input
                        type="date"
                        value={from}
                        onChange={(e) => {
                          if (e.target.value) setFrom(e.target.value);
                        }}
                        className="mt-1 w-full rounded-md border border-input bg-card px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground">
                        To
                      </label>
                      <input
                        type="date"
                        value={to}
                        onChange={(e) => {
                          if (e.target.value) setTo(e.target.value);
                        }}
                        className="mt-1 w-full rounded-md border border-input bg-card px-3 py-1.5 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(false)}
                      className="w-full cursor-pointer rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        }
      />

      {/* Emerald Gradient Hero Banner matching thefuelbox-clients */}
      <div className="rounded-2xl bg-gradient-primary p-6 text-primary-foreground shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm opacity-85">
              Boxes to prepare {period} · {label}
            </p>
            <p className="font-serif text-6xl font-bold">{m.boxes}</p>
            <p className="text-xs opacity-75">After removing skipped clients</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <MealStat icon={Coffee} k="Breakfast" v={m.meal.Breakfast} />
            <MealStat icon={Sun} k="Lunch" v={m.meal.Lunch} />
            <MealStat icon={Moon} k="Dinner" v={m.meal.Dinner} />
          </div>
        </div>
      </div>

      {/* DaySummary matching thefuelbox-clients/src/components/DaySummary.tsx */}
      <dl
        aria-label="Delivery day summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {[
          {
            label: "Total days",
            value: m.days.total,
            icon: CalendarDays,
            color: "text-foreground",
          },
          {
            label: "Total delivered",
            value: m.days.delivered,
            icon: CircleCheck,
            color: "text-day-done",
          },
          {
            label: "Total skipped",
            value: m.days.skipped,
            icon: Ban,
            color: "text-foreground",
          },
          {
            label: "Remaining days",
            value: m.days.remaining,
            icon: Clock,
            color: "text-primary",
          },
        ].map(({ label: itemLabel, value, icon: Icon, color }) => (
          <div key={itemLabel} className="min-w-0 rounded-lg border bg-card p-4">
            <dt className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5 shrink-0" />
              {itemLabel}
            </dt>
            <dd className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Delivery Status Totals */}
      <div
        className="grid grid-cols-2 gap-4 md:grid-cols-4"
        aria-label="Delivery status totals"
      >
        <Kpi icon={Box} k={`Total scheduled boxes ${period}`} v={m.delivery.total} />
        <Kpi icon={Box} k={`Delivered boxes ${period}`} v={m.delivery.delivered} accent />
        <Kpi
          icon={Box}
          k={`Not delivered yet ${period}`}
          v={m.delivery.pending}
          warn={m.delivery.pending > 0}
        />
        <Kpi icon={Ban} k={`Skipped boxes ${period}`} v={m.delivery.skipped} />
        <Kpi icon={Ban} k={`Rejected boxes ${period}`} v={m.delivery.rejected} />
        <Kpi icon={Users} k={`New customers ${period}`} v={m.delivery.newClients} />
        <Kpi
          icon={CalendarIcon}
          k={`Enquiries ${period}`}
          v={m.delivery.enquiries}
        />
      </div>

      {/* Clients & Payment KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi icon={Users} k="Total clients" v={m.total} />
        <Kpi icon={Users} k={`Active ${period}`} v={m.active} accent />
        <Kpi icon={Users} k="Inactive / not scheduled" v={m.inactive} />
        <Kpi
          icon={Ban}
          k={`Skipped ${period}`}
          v={m.skippedClients}
          warn={m.skippedClients > 0}
        />
        <Kpi icon={Box} k={`Boxes ${period}`} v={m.boxes} />
        <Kpi icon={IndianRupee} k={`Collected ${period}`} v={rupee(m.collected)} accent />
        <Kpi
          icon={IndianRupee}
          k="Pending balance (all)"
          v={rupee(m.pending)}
          warn={m.pending > 0}
        />
        <Kpi
          icon={IndianRupee}
          k="Total received (lifetime)"
          v={rupee(m.received)}
          accent
        />
        <Kpi
          icon={IndianRupee}
          k="Trial received (lifetime)"
          v={rupee(m.trialReceived)}
        />
        <Kpi
          icon={IndianRupee}
          k="Package received (lifetime)"
          v={rupee(m.pkgReceived)}
        />
      </div>

      {/* Two-Way Skip Requests, 24h Auto-Approve & Admin Revert */}
      {trackedSkips.length > 0 && (
        <div className="rounded-2xl border border-warning/60 bg-warning/15 p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-foreground">
                Skip Confirmations &amp; 24h Auto-Approve Queue ({trackedSkips.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Client confirmations, 24-hour auto-approved skips, and admin Revert / Cancel controls.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {trackedSkips.map((sr) => {
              const client = data.clients.find((c) => c.id === sr.client_id);
              const display = getSkipDisplayStatus(sr);
              const canRevert = sr.status !== "reverted" && sr.status !== "rejected";
              return (
                <div
                  key={sr.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-foreground">
                      {client?.name ?? "Client"} ({client?.code ?? ""}) ·{" "}
                      {ddmmyyyy(sr.skip_date)}
                    </div>
                    <div className="text-muted-foreground">
                      {sr.initiated_by === "client" ? "Requested by Client" : "Initiated by Admin"} · Meals:{" "}
                      {sr.meals
                        .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
                        .join(", ")}
                      {sr.status === "pending_client" ? " · Auto-approves after 24h if unconfirmed" : ""}
                      {sr.reason ? ` · "${sr.reason}"` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        display.variant === "green"
                          ? "bg-emerald-100 text-emerald-900"
                          : display.variant === "blue"
                            ? "bg-sky-100 text-sky-900"
                            : display.variant === "red"
                              ? "bg-rose-100 text-rose-900"
                              : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {display.label}
                    </span>
                    {sr.status === "pending_admin" && (
                      <button
                        type="button"
                        disabled={busySkip}
                        onClick={() => resolveClientSkip(sr.id, true)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-3.5" /> Allow / Approve
                      </button>
                    )}
                    {canRevert && (
                      <button
                        type="button"
                        disabled={busySkip}
                        onClick={() => revertSkip(sr)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        <RotateCcw className="size-3.5" /> Revert / Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clients Quick Table matching thefuelbox-clients/src/components/ClientTable.tsx */}
      <div className="rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <h2 className="font-serif text-xl font-bold">Clients</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <input
                className="h-9 w-full rounded-md border border-input bg-card pr-3 pl-9 text-sm"
                placeholder="Search ID, name or mobile"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => exportClientsWorkbook(data)}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 text-xs font-medium shadow-sm hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="size-3.5" /> Clients Excel
            </button>
            <button
              type="button"
              onClick={onNewClient}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground shadow hover:bg-primary/90"
            >
              <UserPlus className="size-3.5" /> New Client
            </button>
          </div>
        </div>
        <div className="divide-y">
          {filteredClients.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              No clients yet.
            </p>
          )}
          {filteredClients.slice(0, 12).map((c) => {
            const sub = data.subscriptions.find(
              (s) => s.client_id === c.id && s.status !== "converted"
            ) ?? data.subscriptions.find((s) => s.client_id === c.id);
            const pays = data.payments.filter(
              (p) => p.client_id === c.id && p.status === "active"
            );
            const balance = pays.reduce((sum, p) => sum + p.balance_amount, 0);
            return (
              <div
                key={c.id}
                className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center ${
                  c.status === "inactive" ? "opacity-60" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectClient(c.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                >
                  <span className="rounded-lg bg-secondary px-2 py-1 font-mono text-xs font-semibold">
                    {c.code}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold hover:underline">
                      {c.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {c.phone}
                      {sub &&
                        ` · ${sub.type} · ${ddmmyyyy(sub.start_date)} → ${ddmmyyyy(sub.end_date)}`}
                    </div>
                  </div>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                      c.status === "active"
                        ? "bg-accent text-accent-foreground"
                        : "bg-muted text-muted-foreground line-through"
                    }`}
                  >
                    {c.status}
                  </span>
                  {balance > 0 && (
                    <span className="text-xs font-semibold text-destructive">
                      Due {rupee(balance)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectClient(c.id)}
                    className="inline-flex h-8 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-xs font-medium shadow-sm hover:bg-accent hover:text-accent-foreground"
                  >
                    View Profile
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Modal
        open={stickersModalOpen}
        onClose={() => setStickersModalOpen(false)}
        title="Today's Stickers Update · Live Client Portal Sync"
        subtitle="Select any day/date to edit menus, mark No Update, or publish with Show"
        maxWidth="max-w-5xl"
      >
        <TodaysStickersUpdatePanel data={data} />
      </Modal>
    </div>
  );
}

function MealStat({
  icon: Icon,
  k,
  v,
}: {
  icon: typeof Sun;
  k: string;
  v: number;
}) {
  return (
    <div className="rounded-xl bg-primary-foreground/15 px-4 py-3 text-center">
      <Icon className="mx-auto size-4 opacity-80" />
      <div className="text-2xl font-bold">{v}</div>
      <div className="text-xs opacity-80">{k}</div>
    </div>
  );
}

function Kpi({
  icon: Icon,
  k,
  v,
  accent,
  warn,
}: {
  icon: typeof Sun;
  k: string;
  v: string | number;
  accent?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {k}
      </div>
      <div
        className={`mt-1 text-2xl font-bold ${accent ? "text-primary" : ""} ${
          warn ? "text-destructive" : ""
        }`}
      >
        {v}
      </div>
    </div>
  );
}
