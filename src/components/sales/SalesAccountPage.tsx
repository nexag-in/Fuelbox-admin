import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Download,
  Landmark,
  Loader2,
  LockOpen,
  Pencil,
  ReceiptText,
  RotateCcw,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { exportAccountWorkbook } from "@/lib/excel-export";
import {
  DELIVERY_CATEGORIES,
  FOOD_CATEGORIES,
  isProfitLinkedExpenseFor,
  KITCHEN_CATEGORIES,
  PRODUCT_CATEGORIES,
  PROFIT_CATEGORIES,
  rupee,
  type FinAccount,
} from "@/lib/finance";
import { addDays, ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  addExpense,
  removeExpense,
  requestReserveUnlock,
  saveAllocationSettingsAndBalances,
  setFoodNoExpenseForDate,
  updateExpense,
  type ExpenseRecord,
  type PaymentAllocationRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Button, Card, Modal } from "@/components/ui";
import { SalesPageHeader } from "./SalesShell";

const ACCOUNT_LABEL: Record<FinAccount, string> = {
  product: "Product Material",
  profit: "Profit",
  food: "Food Material",
  kitchen: "Kitchen",
  delivery: "Delivery",
};

type FilterMode = "all" | "today" | "day" | "month" | "range";
type AccountTab = "dash" | "history" | "add" | "excel";

function inBounds(
  d: string,
  from: string | null | undefined,
  to: string | null | undefined
) {
  const s = d.slice(0, 10);
  return (!from || s >= from) && (!to || s <= to);
}

function allocAmount(a: PaymentAllocationRecord, account: FinAccount): number {
  if (account === "product") return Number(a.product_amount ?? 0);
  if (account === "profit") return Number(a.profit_amount ?? 0);
  if (account === "kitchen") return Number(a.kitchen_amount ?? 0);
  if (account === "delivery") return Number(a.delivery_amount ?? 0);
  return Number(a.food_total_amount ?? 0);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeFilteredAccountStats(
  data: TfbData,
  account: FinAccount,
  from: string | null,
  to: string | null
) {
  const baseOpening =
    account === "food"
      ? Number(data.openingBalances.food_open ?? 0)
      : Number(data.openingBalances[account] ?? 0);

  const activeAllocs = data.paymentAllocations.filter((a) => a.active);
  const activeExps = data.expenses.filter(
    (e) => e.status === "active" && e.account === account
  );
  const activeDisplayExps = data.expenses.filter(
    (e) =>
      e.status === "active" &&
      (e.account === account ||
        ((account === "food" || account === "product") &&
          isProfitLinkedExpenseFor(e, account)))
  );
  const activeManualRec =
    account === "profit"
      ? data.manualIncome.filter(
          (m) => m.status === "active" && m.kind === "received"
        )
      : [];

  const periodAllocs = activeAllocs.filter((a) =>
    inBounds(a.allocation_date, from, to)
  );
  const periodExps = activeExps.filter((e) =>
    inBounds(e.expense_date, from, to)
  );
  const displayPeriodExps = activeDisplayExps.filter((e) =>
    inBounds(e.expense_date, from, to)
  );
  const periodManual = activeManualRec.filter((m) =>
    inBounds(m.entry_date, from, to)
  );

  const priorNet = (dateCheck: (d: string) => boolean) => {
    if (!from) return 0;
    const prevAlloc = activeAllocs
      .filter((a) => a.allocation_date.slice(0, 10) < from)
      .reduce((s, a) => s + allocAmount(a, account), 0);
    const prevManual = activeManualRec
      .filter((m) => m.entry_date.slice(0, 10) < from)
      .reduce((s, m) => s + m.received_amount, 0);
    const prevExp = activeExps
      .filter((e) => dateCheck(e.expense_date.slice(0, 10)))
      .reduce((s, e) => s + e.amount, 0);
    return prevAlloc + prevManual - prevExp;
  };

  const opening = round2(
    baseOpening + (from ? priorNet((d) => d < from) : 0)
  );
  const allocated = round2(
    periodAllocs.reduce((s, a) => s + allocAmount(a, account), 0) +
      periodManual.reduce((s, m) => s + m.received_amount, 0)
  );
  const expenses = round2(
    periodExps.reduce((s, e) => s + Number(e.amount), 0)
  );

  if (account === "food") {
    const openBase = Number(data.openingBalances.food_open ?? 0);
    const resBase = Number(data.openingBalances.food_reserve ?? 0);
    const priorOpenAlloc = from
      ? activeAllocs
          .filter((a) => a.allocation_date.slice(0, 10) < from)
          .reduce((s, a) => s + a.food_open_amount, 0)
      : 0;
    const priorOpenExp = from
      ? activeExps
          .filter((e) => !e.uses_reserve && e.expense_date.slice(0, 10) < from)
          .reduce((s, e) => s + e.amount, 0)
      : 0;
    const foodOpenAllocated = round2(
      periodAllocs.reduce((s, a) => s + a.food_open_amount, 0)
    );
    const foodOpenExpenses = round2(
      periodExps
        .filter((e) => !e.uses_reserve)
        .reduce((s, e) => s + e.amount, 0)
    );
    const foodOpenBalance = round2(
      openBase + priorOpenAlloc - priorOpenExp + foodOpenAllocated - foodOpenExpenses
    );

    const unlockedApproved = data.unlockRequests
      .filter(
        (u) =>
          u.status === "approved" &&
          inBounds((u.reviewed_at ?? u.created_at).slice(0, 10), from, to)
      )
      .reduce((s, u) => s + u.amount, 0);
    const foodReserveAllocated = round2(
      periodAllocs.reduce((s, a) => s + a.food_reserve_amount, 0)
    );
    const foodReserveExpenses = round2(
      periodExps
        .filter((e) => e.uses_reserve)
        .reduce((s, e) => s + e.amount, 0)
    );
    const foodReserveLocked =
      !from && !to
        ? data.accountSummaries.foodReserve.lockedBalance
        : round2(resBase + foodReserveAllocated - unlockedApproved);

    return {
      opening: round2(openBase + priorOpenAlloc - priorOpenExp),
      allocated: foodOpenAllocated,
      expenses: foodOpenExpenses,
      balance: foodOpenBalance,
      purchases: periodExps.length,
      foodOpenAllocated,
      foodOpenExpenses,
      foodOpenBalance,
      foodReserveAllocated,
      foodReserveExpenses,
      foodReserveLocked,
      periodAllocs,
      periodExps,
      displayPeriodExps,
    };
  }

  return {
    opening,
    allocated,
    expenses,
    balance: round2(opening + allocated - expenses),
    purchases: periodExps.length,
    foodOpenAllocated: 0,
    foodOpenExpenses: 0,
    foodOpenBalance: 0,
    foodReserveAllocated: 0,
    foodReserveExpenses: 0,
    foodReserveLocked: 0,
    periodAllocs,
    periodExps,
    displayPeriodExps,
  };
}

function PeriodFilterBar({
  mode,
  setMode,
  from,
  setFrom,
  to,
  setTo,
}: {
  mode: FilterMode;
  setMode: (m: FilterMode) => void;
  from: string;
  setFrom: (v: string) => void;
  to: string;
  setTo: (v: string) => void;
}) {
  const today = todayISO();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-full border border-border bg-card p-1">
        {(
          [
            ["all", "All"],
            ["today", "Today"],
            ["day", "Day"],
            ["month", "Month"],
            ["range", "From – To"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setMode(k);
              if (k === "day" && !from) {
                setFrom(today);
                setTo(today);
              }
              if (k === "range" && (!from || !to)) {
                setFrom(addDays(today, -6));
                setTo(today);
              }
            }}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              mode === k
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>
      {mode === "day" && (
        <input
          type="date"
          value={from || today}
          onChange={(e) => {
            setFrom(e.target.value);
            setTo(e.target.value);
          }}
          className="h-8 rounded-full border border-border bg-card px-3 text-xs font-medium"
        />
      )}
      {mode === "range" && (
        <div className="flex items-center gap-1.5 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2"
          />
          <span className="text-muted-foreground">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2"
          />
        </div>
      )}
    </div>
  );
}

function resolveBounds(
  mode: FilterMode,
  from: string,
  to: string
): [string | null, string | null] {
  const today = todayISO();
  if (mode === "today") return [today, today];
  if (mode === "day") return [from || today, to || from || today];
  if (mode === "month") return [`${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-31`];
  if (mode === "range") return [from || null, to || null];
  return [null, null];
}

/**
 * Complete 4-tab AdminAccountPage UI from thefuelbox-clients (Dashboard, Transactions, Add Expense, Excel)
 * powered 100% by Unified Platform's TfbData & supabase-data.ts logic.
 */
export function SalesAccountPage({
  data,
  account,
  title,
}: {
  data: TfbData;
  account: FinAccount;
  title?: string;
}) {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const initialTab: AccountTab =
    requestedTab === "add" ||
    requestedTab === "history" ||
    requestedTab === "excel"
      ? requestedTab
      : "dash";
  const [tab, setTab] = useState<AccountTab>(initialTab);

  useEffect(() => {
    if (
      requestedTab === "add" ||
      requestedTab === "history" ||
      requestedTab === "excel" ||
      requestedTab === "dash"
    ) {
      setTab(requestedTab);
    }
  }, [requestedTab]);
  const [mode, setMode] = useState<FilterMode>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ob, setOb] = useState("");
  const [busy, setBusy] = useState(false);

  const bounds = resolveBounds(mode, from, to);
  const s = useMemo(
    () => computeFilteredAccountStats(data, account, bounds[0], bounds[1]),
    [data, account, bounds[0], bounds[1]]
  );

  const balanceKey = account === "food" ? "food_open" : account;
  const baseOpening = Number(data.openingBalances[balanceKey] ?? 0);

  async function saveOpening() {
    if (busy) return;
    setBusy(true);
    try {
      await saveAllocationSettingsAndBalances({
        settings: data.settings,
        openingBalances: {
          ...data.openingBalances,
          [balanceKey]: Number(ob) || 0,
        },
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Opening balance updated");
      setOb("");
    } catch (err: any) {
      toast.error(err.message || "Failed to save opening balance");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SalesPageHeader
        eyebrow="Finance"
        title={title ?? ACCOUNT_LABEL[account]}
      />

      {account === "food" && <SalesFoodDailyBanner data={data} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted p-1">
          {(
            [
              ["dash", "Dashboard"],
              ["history", "Transactions"],
              ["add", "Add Expense"],
              ["excel", "Excel"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                tab === k
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <PeriodFilterBar
          mode={mode}
          setMode={setMode}
          from={from}
          setFrom={setFrom}
          to={to}
          setTo={setTo}
        />
      </div>

      {tab === "dash" && (
        <div className="space-y-6">
          <SalesAccountDashboardSection
            data={data}
            account={account}
            stats={s}
            filteredLabel={
              bounds[0] || bounds[1]
                ? `Filtered: ${bounds[0] ? ddmmyyyy(bounds[0]) : "Start"} → ${bounds[1] ? ddmmyyyy(bounds[1]) : "Today"}`
                : "Live balance – updates automatically when payments or expenses are recorded."
            }
          />

          <Card className="max-w-md rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="font-serif text-base font-semibold">
              Opening balance
            </h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Base: {rupee(baseOpening)}
              {(bounds[0] || bounds[1]) && ` · Period Opening: ${rupee(s.opening)}`}
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                placeholder="New opening balance"
                value={ob}
                onChange={(e) => setOb(e.target.value)}
                className="h-9 flex-1 rounded-md border border-input bg-card px-3 text-sm"
              />
              <Button onClick={saveOpening} disabled={busy}>
                Save
              </Button>
            </div>
          </Card>
        </div>
      )}

      {tab === "history" && (
        <SalesExpenseHistory
          data={data}
          account={account}
          bounds={bounds}
        />
      )}

      {tab === "add" && (
        <SalesExpenseForm
          data={data}
          account={account}
          availableBalance={s.balance}
        />
      )}

      {tab === "excel" && (
        <Card className="max-w-lg rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="font-serif text-xl font-bold">
            {ACCOUNT_LABEL[account]} – Excel Reports
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">
            Download {ACCOUNT_LABEL[account]} workbook including Expenses and Incoming Allocations.
          </p>
          <Button onClick={() => exportAccountWorkbook(data, account)}>
            <Download className="h-4 w-4" /> Download {ACCOUNT_LABEL[account]} Excel
          </Button>
        </Card>
      )}
    </div>
  );
}

function SalesFoodDailyBanner({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const today = todayISO();
  const [busy, setBusy] = useState(false);

  const foodExpsToday = data.expenses.filter(
    (e) =>
      e.status === "active" &&
      (e.account === "food" || isProfitLinkedExpenseFor(e, "food")) &&
      e.expense_date === today
  );
  const checklistToday = data.dailyChecklists.find((c) => c.date === today);
  const foodNoExpenseFlag = Boolean(checklistToday?.food_no_expense);
  const done = foodExpsToday.length > 0 || foodNoExpenseFlag;

  async function toggleNoExpense(nextVal: boolean) {
    setBusy(true);
    try {
      await setFoodNoExpenseForDate({
        date: today,
        foodNoExpense: nextVal,
        existingChecklist: checklistToday,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        nextVal
          ? `Marked "No Expense Today / Nothing Bought" for ${ddmmyyyy(today)}`
          : `Cleared "No Expense Today" for ${ddmmyyyy(today)}`
      );
    } catch (err: any) {
      toast.error(err.message || "Update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      className={`rounded-2xl border p-4 shadow-sm ${
        done
          ? "border-primary/30 bg-accent/60"
          : "border-warning/60 bg-warning/15"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-sm">
          {done ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-foreground" />
          )}
          <div>
            <div className="font-bold text-foreground">
              Daily Kitchen Expense Check · {ddmmyyyy(today)} (Unlocks EOD)
            </div>
            <div className="text-xs text-muted-foreground">
              {foodExpsToday.length > 0
                ? `${foodExpsToday.length} purchase(s) logged (${rupee(foodExpsToday.reduce((s, e) => s + e.amount, 0))}).`
                : foodNoExpenseFlag
                  ? "Marked as No Expense Today / Nothing Bought."
                  : "Required daily: Log Food purchase in Add Expense OR click No Expense Today / Nothing Bought."}
            </div>
          </div>
        </div>
        {foodExpsToday.length === 0 && (
          <Button
            size="sm"
            variant={foodNoExpenseFlag ? "outline" : "secondary"}
            disabled={busy}
            onClick={() => toggleNoExpense(!foodNoExpenseFlag)}
          >
            {foodNoExpenseFlag ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" /> Undo No Expense
              </>
            ) : (
              <>
                <Ban className="h-3.5 w-3.5" /> No Expense Today / Nothing Bought
              </>
            )}
          </Button>
        )}
      </div>
    </Card>
  );
}

export function SalesAccountDashboardSection({
  data,
  account,
  stats,
  filteredLabel,
}: {
  data: TfbData;
  account: FinAccount;
  stats: ReturnType<typeof computeFilteredAccountStats>;
  filteredLabel: string;
}) {
  const qc = useQueryClient();
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockAmount, setUnlockAmount] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [busy, setBusy] = useState(false);

  const isProfit = account === "profit";

  const paymentClientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.payments) {
      const c = data.clients.find((cl) => cl.id === p.client_id);
      if (c) map.set(p.id, c.name);
    }
    return map;
  }, [data.payments, data.clients]);

  const monthly = useMemo(() => {
    const m: Record<
      string,
      { month: string; received: number; expenses: number }
    > = {};
    const add = (d: string, k: "received" | "expenses", v: number) => {
      const key = d.slice(0, 7);
      m[key] ??= { month: key, received: 0, expenses: 0 };
      m[key][k] += v;
    };
    stats.periodAllocs.forEach((a) =>
      add(a.allocation_date, "received", allocAmount(a, account))
    );
    stats.periodExps.forEach((e) =>
      add(e.expense_date, "expenses", Number(e.amount))
    );
    return Object.values(m)
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12);
  }, [stats.periodAllocs, stats.periodExps, account]);

  async function handleRequestUnlock(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(unlockAmount);
    if (!amt || amt <= 0 || !unlockReason.trim()) {
      toast.error("Enter valid unlock amount and reason.");
      return;
    }
    setBusy(true);
    try {
      await requestReserveUnlock({
        requestedBy: "Food Material / Sales",
        amount: amt,
        category: "Food Reserve",
        reason: unlockReason.trim(),
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("30% Reserve unlock request sent to Admin!");
      setUnlockModalOpen(false);
      setUnlockAmount("");
      setUnlockReason("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{filteredLabel}</p>

      {/* Clean Vertical Summary Stack inside Account Tab */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-accent/55 px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-primary">
                {isProfit ? "Current Profit Balance" : "Current Available Balance"}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Opening ({rupee(stats.opening)}) + Received − Expenses
              </div>
            </div>
          </div>
          <div className="font-serif text-2xl font-bold tabular-nums text-primary">
            {rupee(stats.balance)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700">
              <ArrowDownRight className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {isProfit ? "Total Profit Allocated" : "Total Received / Allocated"}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Opening Balance: {rupee(stats.opening)}
              </div>
            </div>
          </div>
          <div className="font-serif text-2xl font-bold tabular-nums text-foreground">
            {rupee(stats.allocated)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <ArrowUpRight className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {isProfit
                  ? "Total Profit Spent (Expenses)"
                  : account === "food"
                    ? "Total Food Spent (Expenses)"
                    : "Total Spent (Expenses)"}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {stats.purchases} recorded transaction{stats.purchases === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="font-serif text-2xl font-bold tabular-nums text-destructive">
            {rupee(stats.expenses)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Landmark className="h-4 w-4" />
            </div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Opening Balance
            </div>
          </div>
          <div className="text-lg font-bold tabular-nums text-foreground">
            {rupee(stats.opening)}
          </div>
        </div>
      </div>

      {account === "food" && (
        <div className="space-y-3.5">
          <AccountStatCard
            label="Food 70% Open Balance"
            value={rupee(stats.foodOpenBalance)}
            hint={`Allocated ${rupee(stats.foodOpenAllocated)} − Open Expenses ${rupee(stats.foodOpenExpenses)}`}
          />
          <div className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-muted-foreground">
                  Food 30% Reserve Balance
                </div>
                <div className="mt-1 text-2xl font-bold">
                  {rupee(stats.foodReserveLocked)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Allocated {rupee(stats.foodReserveAllocated)} · Reserve Expenses{" "}
                  {rupee(stats.foodReserveExpenses)}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setUnlockModalOpen(true)}
              >
                <LockOpen className="h-3.5 w-3.5" /> Request Unlock
              </Button>
            </div>
          </div>
        </div>
      )}

      <Card className="rounded-2xl border bg-card p-5 shadow-sm">
        <h3 className="mb-4 font-serif text-lg font-semibold">
          Monthly received vs expenses
        </h3>
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={monthly}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis
                fontSize={12}
                tickFormatter={(v) => `₹${Number(v) / 1000}k`}
              />
              <Tooltip formatter={(v) => rupee(v as number)} />
              <Bar
                dataKey="received"
                name="Received"
                fill="var(--chart-1)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="expenses"
                name="Expenses"
                fill="var(--chart-3)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="mb-3 font-serif text-lg font-semibold">
            Recent incoming allocations
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Client</th>
                  <th className="py-2 pr-3">Txn</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {stats.periodAllocs
                  .filter((a) => allocAmount(a, account) > 0)
                  .slice(0, 8)
                  .map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3">{ddmmyyyy(a.allocation_date)}</td>
                      <td className="py-2 pr-3 font-medium">
                        {paymentClientMap.get(a.payment_id) || "—"}
                      </td>
                      <td className="py-2 pr-3 font-mono">{a.txn_id}</td>
                      <td className="py-2 text-right font-medium">
                        {rupee(allocAmount(a, account))}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!stats.periodAllocs.some((a) => allocAmount(a, account) > 0) && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No allocations yet.
              </p>
            )}
          </div>
        </Card>

        <Card className="rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="mb-3 font-serif text-lg font-semibold">
            Recent expenses
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Details</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {stats.displayPeriodExps.slice(0, 8).map((e) => {
                  const paidFromProfit =
                    (account === "food" || account === "product") &&
                    isProfitLinkedExpenseFor(e, account);
                  return (
                    <tr key={e.id}>
                      <td className="py-2 pr-3">{ddmmyyyy(e.expense_date)}</td>
                      <td className="py-2 pr-3">
                        <span>{e.category}</span>
                        {paidFromProfit && (
                          <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Paid from Profit
                          </span>
                        )}
                      </td>
                      <td className="max-w-40 truncate py-2 pr-3">
                        {[e.party, e.item_name, e.description]
                          .filter(Boolean)
                          .join(" · ") ||
                          (e.quantity != null ? `${e.quantity} ${e.unit}` : "—")}
                      </td>
                      <td className="py-2 text-right font-medium">
                        {rupee(e.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {stats.displayPeriodExps.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No expenses yet.
              </p>
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={unlockModalOpen}
        onClose={() => setUnlockModalOpen(false)}
        title="Request 30% Food Reserve Unlock"
        subtitle="Creates an unlock request for Admin approval."
      >
        <form onSubmit={handleRequestUnlock} className="space-y-3 text-sm">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Amount Needed (₹) *
            </label>
            <input
              type="number"
              min="1"
              value={unlockAmount}
              onChange={(e) => setUnlockAmount(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2 font-bold"
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Reason *
            </label>
            <textarea
              rows={2}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnlockModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Submit Unlock Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function SalesExpenseHistory({
  data,
  account,
  bounds,
}: {
  data: TfbData;
  account: FinAccount;
  bounds: [string | null, string | null];
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [removing, setRemoving] = useState<ExpenseRecord | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const paymentClientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.payments) {
      const c = data.clients.find((cl) => cl.id === p.client_id);
      if (c) map.set(p.id, `${c.name} (${c.code})`);
    }
    return map;
  }, [data.payments, data.clients]);

  const rows = useMemo(
    () =>
      data.expenses.filter(
        (e) =>
          (e.account === account ||
            ((account === "food" || account === "product") &&
              isProfitLinkedExpenseFor(e, account))) &&
          inBounds(e.expense_date, bounds[0], bounds[1]) &&
          [e.category, e.party, e.item_name, e.description, e.notes, e.txn_id]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase())
      ),
    [data.expenses, account, bounds[0], bounds[1], q]
  );

  const allocRows = useMemo(
    () =>
      data.paymentAllocations
        .filter((a) => a.active && allocAmount(a, account) > 0)
        .filter((a) => inBounds(a.allocation_date, bounds[0], bounds[1]))
        .filter((a) => {
          const clientLabel = paymentClientMap.get(a.payment_id) ?? "";
          return `${a.txn_id} ${clientLabel}`
            .toLowerCase()
            .includes(q.toLowerCase());
        }),
    [data.paymentAllocations, account, bounds[0], bounds[1], paymentClientMap, q]
  );

  const allocTotal = allocRows.reduce((sum, a) => sum + allocAmount(a, account), 0);

  const total = rows
    .filter((e) => e.status === "active" && e.account === account)
    .reduce((sum, e) => sum + Number(e.amount), 0);

  async function confirmRemove() {
    if (!removing || !reason.trim() || busy) return;
    setBusy(true);
    try {
      await removeExpense(removing.id, reason.trim());
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Expense removed and balance restored");
      setRemoving(null);
      setReason("");
    } catch (err: any) {
      toast.error(err.message || "Failed to remove expense");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-xl font-bold">
          {ACCOUNT_LABEL[account]} – Transactions
        </h2>
        <p className="text-sm text-muted-foreground">
          {allocRows.length} allocation{allocRows.length === 1 ? "" : "s"} (
          {rupee(allocTotal)}) · {rows.length} expense entr
          {rows.length === 1 ? "y" : "ies"} ({rupee(total)})
        </p>
      </div>

      <Card className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap gap-2">
          <input
            placeholder="Search category, supplier, item, reason, client, TXN…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-full max-w-sm rounded-md border border-input bg-card px-3 text-sm"
          />
        </div>

        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Expense &amp; Settlement Transactions ({rows.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3">Txn ID</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">
                  {account === "profit" ? "Paid To" : "Supplier"}
                </th>
                <th className="py-2 pr-3">Item / Reason</th>
                {account === "food" && <th className="py-2 pr-3">Budget</th>}
                <th className="py-2 pr-3">Qty</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((e) => {
                const detailReason = [e.description, e.notes]
                  .filter(Boolean)
                  .join(" · ");
                return (
                <tr
                  key={e.id}
                  className={e.status !== "active" ? "opacity-50" : ""}
                >
                  <td className="py-2.5 pr-3 font-mono whitespace-nowrap">{e.txn_id}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{ddmmyyyy(e.expense_date)}</td>
                  <td className="py-2.5 pr-3">
                    <span>{e.category}</span>
                    {account !== "profit" &&
                      (account === "food" || account === "product") &&
                      isProfitLinkedExpenseFor(e, account) && (
                        <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Paid from Profit
                        </span>
                      )}
                  </td>
                  <td className="py-2.5 pr-3">{e.party || "—"}</td>
                  <td className="min-w-[200px] max-w-sm py-2.5 pr-3">
                    <div className="font-medium text-foreground">
                      {e.item_name || "—"}
                    </div>
                    {detailReason && detailReason !== e.item_name && (
                      <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                        {detailReason}
                      </div>
                    )}
                  </td>
                  {account === "food" && (
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {e.uses_reserve ? "30% Reserve" : "70% Open"}
                    </td>
                  )}
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {e.quantity != null ? `${e.quantity} ${e.unit}` : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-medium whitespace-nowrap text-destructive">
                    {rupee(e.amount)}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    {e.status === "active" ? (
                      <div className="inline-flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing(e)}
                          title="Edit expense"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => setRemoving(e)}
                          title="Remove expense"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span
                        title={e.removed_reason ?? ""}
                        className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold"
                      >
                        Removed
                      </span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No expenses found.
            </p>
          )}
        </div>
      </Card>

      <Card className="rounded-2xl border bg-card p-4 shadow-sm">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Incoming Client Allocations ({allocRows.length}) · Total {rupee(allocTotal)}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Client</th>
                <th className="py-2 pr-3">Txn ID</th>
                <th className="py-2 pr-3 text-right">Boxes</th>
                {account === "food" && (
                  <>
                    <th className="py-2 pr-3 text-right">70% Open</th>
                    <th className="py-2 pr-3 text-right">30% Reserve</th>
                  </>
                )}
                <th className="py-2 text-right">Allocated Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {allocRows.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {ddmmyyyy(a.allocation_date)}
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {paymentClientMap.get(a.payment_id) ?? "—"}
                  </td>
                  <td className="py-2 pr-3 font-mono whitespace-nowrap">
                    {a.txn_id}
                  </td>
                  <td className="py-2 pr-3 text-right">{a.boxes}</td>
                  {account === "food" && (
                    <>
                      <td className="py-2 pr-3 text-right">
                        {rupee(a.food_open_amount)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {rupee(a.food_reserve_amount)}
                      </td>
                    </>
                  )}
                  <td className="py-2 text-right font-semibold text-primary">
                    +{rupee(allocAmount(a, account))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {allocRows.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No incoming allocations found for this filter.
            </p>
          )}
        </div>
      </Card>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit expense ${editing?.txn_id ?? ""}`}
      >
        {editing && (
          <SalesExpenseForm
            key={editing.id}
            data={data}
            account={editing.account}
            availableBalance={
              editing.account === "food"
                ? data.accountSummaries.foodOpen.balance
                : data.accountSummaries[editing.account].balance
            }
            expense={editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Modal>

      <Modal
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.txn_id ?? ""}?`}
        subtitle="The balance will be restored and this entry will remain marked as removed."
      >
        <div className="space-y-3 text-sm">
          <textarea
            rows={2}
            placeholder="Reason for removal (required)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border bg-card px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!reason.trim() || busy}
              onClick={confirmRemove}
            >
              Confirm Remove
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SalesExpenseForm({
  data,
  account,
  availableBalance,
  expense,
  onDone,
}: {
  data: TfbData;
  account: FinAccount;
  availableBalance: number;
  expense?: ExpenseRecord;
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const categories =
    account === "food"
      ? FOOD_CATEGORIES
      : account === "kitchen"
        ? KITCHEN_CATEGORIES
        : account === "product"
          ? PRODUCT_CATEGORIES
          : account === "delivery"
            ? DELIVERY_CATEGORIES
            : PROFIT_CATEGORIES;

  const [category, setCategory] = useState<string>(
    expense?.category ?? categories[0]
  );
  const [materialSubCategory, setMaterialSubCategory] = useState<string>(
    FOOD_CATEGORIES[0]
  );
  const [party, setParty] = useState(expense?.party ?? "");
  const [itemName, setItemName] = useState(expense?.item_name ?? "");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [quantity, setQuantity] = useState(
    expense?.quantity == null ? "" : String(expense.quantity)
  );
  const [unit, setUnit] = useState(
    expense?.unit ?? (account === "food" ? "kg" : "Nos")
  );
  const [amount, setAmount] = useState(
    expense ? String(expense.amount) : ""
  );
  const [expenseDate, setExpenseDate] = useState(
    expense?.expense_date ?? todayISO()
  );
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [usesReserve, setUsesReserve] = useState(
    Boolean(expense?.uses_reserve)
  );
  const [busy, setBusy] = useState(false);

  const isProfitFood = account === "profit" && category === "Food Material";
  const isProfitProduct =
    account === "profit" && category === "Product Material";

  const liveAvailable =
    account === "food"
      ? usesReserve
        ? Math.max(0, data.accountSummaries.foodReserve.unlockedAvailable)
        : Math.max(0, data.accountSummaries.foodOpen.balance)
      : account === "kitchen"
        ? Math.max(0, data.accountSummaries.kitchen.balance)
        : account === "product"
          ? Math.max(0, data.accountSummaries.product.balance)
          : account === "profit"
            ? Math.max(0, data.accountSummaries.profit.balance)
            : Math.max(0, availableBalance);

  function handleCategoryChange(nextCat: string) {
    setCategory(nextCat);
    if (account === "profit" && nextCat === "Food Material") {
      setMaterialSubCategory(FOOD_CATEGORIES[0]);
      if (!expense) setUnit("kg");
    } else if (account === "profit" && nextCat === "Product Material") {
      setMaterialSubCategory(PRODUCT_CATEGORIES[0]);
      if (!expense) setUnit("Nos");
    }
  }

  function clearFormFields() {
    setParty("");
    setItemName("");
    setDescription("");
    setQuantity("");
    setAmount("");
    setNotes("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    if (busy) return;

    const resolvedItemName =
      itemName.trim() ||
      (isProfitFood || isProfitProduct ? materialSubCategory : category);
    const resolvedDescription =
      description.trim() ||
      (isProfitFood || isProfitProduct ? materialSubCategory : "");

    if (!expense) {
      if (account === "product") {
        if (numAmt > Math.max(0, data.accountSummaries.product.balance) + 0.01) {
          toast.error("Insufficient balance. Cannot add this expense.");
          return;
        }
      } else if (account === "kitchen") {
        if (numAmt > Math.max(0, data.accountSummaries.kitchen.balance) + 0.01) {
          toast.error("Insufficient balance. Cannot add this expense.");
          return;
        }
      } else if (account === "profit") {
        if (numAmt > Math.max(0, data.accountSummaries.profit.balance) + 0.01) {
          toast.error("Insufficient balance. Cannot add this expense.");
          return;
        }
      } else if (account === "food") {
        const availableFood = usesReserve
          ? Math.max(0, data.accountSummaries.foodReserve.unlockedAvailable)
          : Math.max(0, data.accountSummaries.foodOpen.balance);
        if (numAmt > availableFood + 0.01) {
          toast.error("You don't have the balance.");
          return;
        }
      }
    }

    setBusy(true);
    try {
      if (expense) {
        await updateExpense({
          data,
          expense,
          category,
          party: party.trim(),
          itemName: resolvedItemName,
          quantity: quantity ? Number(quantity) : null,
          unit: quantity ? unit.trim() : "",
          amount: numAmt,
          expenseDate,
          notes: notes.trim(),
          usesReserve: account === "food" ? usesReserve : false,
        });
        toast.success("Expense updated");
      } else {
        await addExpense({
          data,
          account,
          category,
          party: party.trim(),
          itemName: resolvedItemName,
          description: resolvedDescription,
          quantity: quantity ? Number(quantity) : null,
          unit: quantity ? unit.trim() : "",
          amount: numAmt,
          expenseDate,
          notes: notes.trim(),
          usesReserve: account === "food" ? usesReserve : false,
        });
        toast.success(`Logged ${ACCOUNT_LABEL[account]} expense of ${rupee(numAmt)}.`);
        clearFormFields();
      }
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      onDone?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to save expense");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!expense && (
        <div>
          <h2 className="font-serif text-xl font-bold">
            Add {ACCOUNT_LABEL[account]} Expense
          </h2>
          <p className="text-sm text-muted-foreground">
            Available balance: {rupee(liveAvailable)}
          </p>
        </div>
      )}

      <div
        className={
          expense
            ? ""
            : "max-w-3xl rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
        }
      >
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {(isProfitFood || isProfitProduct) && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                {isProfitFood ? "Food Material Category" : "Product Material Category"}
              </label>
              <select
                value={materialSubCategory}
                onChange={(e) => setMaterialSubCategory(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
              >
                {(isProfitFood ? FOOD_CATEGORIES : PRODUCT_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              {isProfitFood || isProfitProduct
                ? "Supplier / Partner"
                : account === "profit"
                  ? "Paid To / Recipient"
                  : "Supplier / Partner"}
            </label>
            <input
              value={party}
              onChange={(e) => setParty(e.target.value)}
              placeholder={
                isProfitFood || isProfitProduct
                  ? "Supplier / Staff"
                  : account === "profit"
                    ? "Recipient name"
                    : "Supplier / Staff"
              }
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Item / Reason
            </label>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Item or reason"
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Description
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                Quantity
              </label>
              <input
                type="number"
                step="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                Unit
              </label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Amount (₹) *
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-bold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Date *
            </label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
            />
          </div>

          {account === "food" && (
            <div className="flex items-end md:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={usesReserve}
                  onChange={(e) => setUsesReserve(e.target.checked)}
                />
                Deduct from Food 30% Reserve budget (leave unchecked for 70% Open budget)
              </label>
            </div>
          )}

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
            />
          </div>

          <div className="md:col-span-2">
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {expense ? "Save Changes" : "Save Expense"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Exact clone of thefuelbox-clients/src/routes/finance.reports.tsx
 */
export function SalesFinancialReportsView({ data }: { data: TfbData }) {
  const [account, setAccount] = useState<FinAccount>("product");
  const [mode, setMode] = useState<FilterMode>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const bounds = resolveBounds(mode, from, to);
  const stats = useMemo(
    () => computeFilteredAccountStats(data, account, bounds[0], bounds[1]),
    [data, account, bounds[0], bounds[1]]
  );

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Financial Reports"
        right={
          <PeriodFilterBar
            mode={mode}
            setMode={setMode}
            from={from}
            setFrom={setFrom}
            to={to}
            setTo={setTo}
          />
        }
      />

      <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted p-1">
        {(
          [
            ["product", "Product Material"],
            ["profit", "Profit"],
            ["food", "Food Material"],
            ["kitchen", "Kitchen"],
            ["delivery", "Delivery"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setAccount(k)}
            className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
              account === k
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <SalesAccountDashboardSection
        data={data}
        account={account}
        stats={stats}
        filteredLabel={`${ACCOUNT_LABEL[account]} Dashboard${
          bounds[0] || bounds[1]
            ? ` · ${bounds[0] ? ddmmyyyy(bounds[0]) : "Start"} → ${bounds[1] ? ddmmyyyy(bounds[1]) : "Today"}`
            : ""
        }`}
      />
    </div>
  );
}

function AccountStatCard({
  label,
  value,
  hint,
  tone = "default",
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "primary";
  icon?: typeof Wallet;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${
        tone === "primary"
          ? "border-primary/25 bg-accent/60"
          : "bg-card text-card-foreground"
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" />}
      </div>
      <div className="mt-1.5 text-2xl font-bold">{value}</div>
      {hint && (
        <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>
      )}
    </div>
  );
}
