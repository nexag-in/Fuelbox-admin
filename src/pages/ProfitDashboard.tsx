import React, { useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  History,
  LayoutDashboard,
  PieChart,
  Plus,
  PlusCircle,
  ReceiptText,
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
import { FinanceShell, type FinanceNavItem } from "@/components/shells/FinanceShell";
import { AccountExpensePanel } from "@/components/shared/AccountExpensePanel";
import { exportAccountWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import { ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  addManualIncome,
  markManualIncomeReceived,
  type StaffSession,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, StatCard } from "@/components/ui";

export function ProfitDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const nav: FinanceNavItem[] = [
    { to: "/profit", label: "Dashboard", icon: LayoutDashboard },
    { to: "/profit/split", label: "70/30 Split & Income", icon: PieChart },
    { to: "/profit/expenses", label: "Add / History", icon: PlusCircle },
    { to: "/profit/excel", label: "Excel Download", icon: History },
  ];

  return (
    <FinanceShell
      nav={nav}
      name={session.displayName}
      roleLabel={session.roleLabel}
    >
      <Routes>
        <Route index element={<ProfitOverview data={data} />} />
        <Route path="split" element={<SplitAndManualIncome data={data} />} />
        <Route
          path="expenses"
          element={
            <AccountExpensePanel data={data} account="profit" title="Profit" />
          }
        />
        <Route
          path="excel"
          element={
            <Card className="max-w-xl p-6 shadow-card">
              <h2 className="text-lg font-bold">Profit Workbook Download</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Downloads Profit Summary, Incoming Allocations, Salary, Rent &amp; EMI, and Expense sheets.
              </p>
              <Button
                className="mt-4"
                onClick={() => exportAccountWorkbook(data, "profit")}
              >
                <Download className="h-4 w-4" /> Download Profit Excel
              </Button>
            </Card>
          }
        />
        <Route path="*" element={<Navigate to="/profit" replace />} />
      </Routes>
    </FinanceShell>
  );
}

function ProfitOverview({ data }: { data: TfbData }) {
  const s = data.accountSummaries.profit;
  const profExps = data.expenses.filter(
    (e) => e.account === "profit" && e.status === "active"
  );

  const monthly = useMemo(() => {
    const m: Record<string, { month: string; received: number; expenses: number }> =
      {};
    data.paymentAllocations
      .filter((a) => a.active)
      .forEach((a) => {
        const k = a.allocation_date.slice(0, 7);
        m[k] ??= { month: k, received: 0, expenses: 0 };
        m[k].received += a.profit_amount;
      });
    profExps.forEach((e) => {
      const k = e.expense_date.slice(0, 7);
      m[k] ??= { month: k, received: 0, expenses: 0 };
      m[k].expenses += e.amount;
    });
    return Object.values(m).sort((a, b) => a.month.localeCompare(b.month));
  }, [data.paymentAllocations, profExps]);

  return (
    <div className="space-y-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold md:text-3xl">Profit Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Live balance – updates automatically when payments or expenses are recorded.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          tone="green"
          label="Available Profit Balance"
          value={rupee(s.balance)}
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Total Profit Allocated"
          value={rupee(s.allocated)}
          icon={<ArrowDownRight className="h-4 w-4" />}
        />
        <StatCard
          label="Total Profit Expenses"
          value={rupee(s.expenses)}
          icon={<ArrowUpRight className="h-4 w-4" />}
        />
        <StatCard
          label="Total Expenses (entries)"
          value={s.purchases}
          icon={<ReceiptText className="h-4 w-4" />}
        />
      </div>

      <Card className="p-5 shadow-card">
        <h3 className="mb-4 font-semibold">Monthly received vs expenses</h3>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthly}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip formatter={(v) => rupee(v as number)} />
              <Bar dataKey="received" name="Allocated" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

function SplitAndManualIncome({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [incKind, setIncKind] = useState<"received" | "receivable">("received");
  const [incParty, setIncParty] = useState("");
  const [incDesc, setIncDesc] = useState("");
  const [incAmt, setIncAmt] = useState("");
  const [incDate, setIncDate] = useState(todayISO());

  const { foodOpen, foodReserve, product, delivery, profit } =
    data.accountSummaries;

  async function handleAddIncome(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(incAmt);
    if (!incParty.trim() || !amt || amt <= 0) {
      toast.error("Enter party name and positive amount.");
      return;
    }
    setBusy(true);
    try {
      await addManualIncome({
        kind: incKind,
        party: incParty.trim(),
        description: incDesc.trim(),
        expectedAmount: amt,
        receivedAmount: incKind === "received" ? amt : 0,
        entryDate: incDate,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Manual income saved to Supabase.");
      setIncParty("");
      setIncDesc("");
      setIncAmt("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label={`Food ${data.settings.foodOpenPct}% Open`}
          value={rupee(foodOpen.balance)}
          sub={`Allocated ${rupee(foodOpen.allocated)}`}
        />
        <StatCard
          tone="amber"
          label={`Food ${data.settings.foodReservePct}% Reserve`}
          value={rupee(foodReserve.lockedBalance)}
          sub={`Unlocked ${rupee(foodReserve.unlockedTotal)}`}
        />
        <StatCard label="Product Balance" value={rupee(product.balance)} />
        <StatCard label="Delivery Balance" value={rupee(delivery.balance)} />
        <StatCard
          tone="green"
          label="Net Profit Balance"
          value={rupee(profit.balance)}
        />
      </div>

      <Card className="p-5 shadow-card">
        <h3 className="mb-3 text-base font-bold">
          Manual Income &amp; Receivables (Separate from Plan Splits)
        </h3>
        <form onSubmit={handleAddIncome} className="grid gap-3 text-sm sm:grid-cols-5">
          <select
            value={incKind}
            onChange={(e) =>
              setIncKind(e.target.value as "received" | "receivable")
            }
            className="rounded-xl border bg-card px-2.5 py-2 font-semibold"
          >
            <option value="received">Received</option>
            <option value="receivable">Receivable</option>
          </select>
          <input
            type="date"
            value={incDate}
            onChange={(e) => setIncDate(e.target.value)}
            className="rounded-xl border bg-card px-2.5 py-2"
          />
          <input
            value={incParty}
            onChange={(e) => setIncParty(e.target.value)}
            placeholder="Party / Event *"
            className="rounded-xl border bg-card px-3 py-2"
          />
          <input
            type="number"
            value={incAmt}
            onChange={(e) => setIncAmt(e.target.value)}
            placeholder="Amount (₹) *"
            className="rounded-xl border bg-card px-3 py-2 font-bold"
          />
          <Button type="submit" disabled={busy}>
            <Plus className="h-4 w-4" /> Log Income
          </Button>
        </form>

        <div className="mt-4 space-y-2">
          {data.manualIncome
            .filter((m) => m.status === "active")
            .map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold">{m.party}</span> ·{" "}
                  <span className="text-muted-foreground">
                    {ddmmyyyy(m.entry_date)} {m.description && `· ${m.description}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">
                    {rupee(
                      m.kind === "received"
                        ? m.received_amount
                        : m.expected_amount
                    )}
                  </span>
                  {m.kind === "receivable" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await markManualIncomeReceived(m);
                        await qc.invalidateQueries({ queryKey: ["tfb-data"] });
                      }}
                    >
                      Mark Received
                    </Button>
                  ) : (
                    <Badge variant="green">Received</Badge>
                  )}
                </div>
              </div>
            ))}
        </div>
      </Card>
    </div>
  );
}
