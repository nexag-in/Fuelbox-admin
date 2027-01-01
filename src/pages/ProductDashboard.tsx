import React, { useMemo, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Box,
  Download,
  History,
  LayoutDashboard,
  PlusCircle,
  ReceiptText,
  Sticker,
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
import { downloadCustomerStickersPdf } from "@/lib/pdf-export";
import {
  buildSubscriptionPlanDays,
  ddmmyyyy,
  kitchenMealsForDay,
  todayISO,
  type MealSlot,
  type Schedule,
} from "@/lib/schedule";
import type { StaffSession, TfbData } from "@/lib/supabase-data";
import { Badge, Button, Card, StatCard } from "@/components/ui";

export function ProductDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const nav: FinanceNavItem[] = [
    { to: "/product", label: "Dashboard", icon: LayoutDashboard },
    { to: "/product/boxes", label: "Boxes & Stickers", icon: Sticker },
    { to: "/product/expenses", label: "Add / History", icon: PlusCircle },
    { to: "/product/excel", label: "Excel Download", icon: History },
  ];

  return (
    <FinanceShell
      nav={nav}
      name={session.displayName}
      roleLabel={session.roleLabel}
    >
      <Routes>
        <Route index element={<ProductOverview data={data} />} />
        <Route path="boxes" element={<ProductBoxesAndStickers data={data} />} />
        <Route
          path="expenses"
          element={
            <AccountExpensePanel
              data={data}
              account="product"
              title="Product Material"
            />
          }
        />
        <Route
          path="excel"
          element={
            <Card className="max-w-xl p-6 shadow-card">
              <h2 className="text-lg font-bold">Product Material Excel Report</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Downloads Product allocations and packaging purchase history.
              </p>
              <Button
                className="mt-4"
                onClick={() => exportAccountWorkbook(data, "product")}
              >
                <Download className="h-4 w-4" /> Download Product Excel
              </Button>
            </Card>
          }
        />
        <Route path="*" element={<Navigate to="/product" replace />} />
      </Routes>
    </FinanceShell>
  );
}

function ProductOverview({ data }: { data: TfbData }) {
  const s = data.accountSummaries.product;
  const prodExps = data.expenses.filter(
    (e) => e.account === "product" && e.status === "active"
  );

  const monthly = useMemo(() => {
    const m: Record<string, { month: string; received: number; expenses: number }> =
      {};
    data.paymentAllocations
      .filter((a) => a.active)
      .forEach((a) => {
        const k = a.allocation_date.slice(0, 7);
        m[k] ??= { month: k, received: 0, expenses: 0 };
        m[k].received += a.product_amount;
      });
    prodExps.forEach((e) => {
      const k = e.expense_date.slice(0, 7);
      m[k] ??= { month: k, received: 0, expenses: 0 };
      m[k].expenses += e.amount;
    });
    return Object.values(m).sort((a, b) => a.month.localeCompare(b.month));
  }, [data.paymentAllocations, prodExps]);

  return (
    <div className="space-y-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold md:text-3xl">
          Product Material Dashboard
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Live balance – updates automatically when payments or packaging expenses are recorded.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          tone="green"
          label="Available Balance"
          value={rupee(s.balance)}
          sub="Opening + Received − Expenses"
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Total Amount Received"
          value={rupee(s.allocated)}
          icon={<ArrowDownRight className="h-4 w-4" />}
        />
        <StatCard
          label="Total Expenses"
          value={rupee(s.expenses)}
          icon={<ArrowUpRight className="h-4 w-4" />}
        />
        <StatCard
          label="Total Purchases"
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
              <Bar dataKey="received" name="Received" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

function ProductBoxesAndStickers({ data }: { data: TfbData }) {
  const [date, setDate] = useState(todayISO());

  const activeClientsToday = useMemo(() => {
    const out: {
      clientName: string;
      clientCode: string;
      phone: string;
      goal: string;
      meals: string[];
      mealsSlots: MealSlot[];
      scaledMenu: any[];
      schedule: Schedule;
    }[] = [];
    let b = 0;
    let l = 0;
    let d = 0;

    for (const c of data.clients) {
      if (c.status !== "active") continue;
      for (const s of data.subscriptions.filter(
        (sub) => sub.client_id === c.id && sub.status === "active"
      )) {
        const logs = data.mealLogs.filter((lg) => lg.subscription_id === s.id);
        const days = buildSubscriptionPlanDays(s, logs);
        const day = days.find((dy) => dy.date === date);
        if (!day) continue;
        const meals = kitchenMealsForDay(day);
        if (meals.length === 0) continue;
        const mealLabels: string[] = [];
        for (const m of day.meals) {
          if (!meals.includes(m.meal) || m.plannedBoxes <= 0) continue;
          const boxCount = m.plannedBoxes;
          if (m.meal === "Breakfast") b += boxCount;
          if (m.meal === "Lunch") l += boxCount;
          if (m.meal === "Dinner") d += boxCount;
          mealLabels.push(boxCount > 1 ? `${m.meal} x${boxCount}` : m.meal);
        }
        if (mealLabels.length === 0) continue;
        out.push({
          clientName: c.name,
          clientCode: c.code,
          phone: c.phone,
          goal: s.goal,
          meals: mealLabels,
          mealsSlots: day.meals
            .filter((m) => m.plannedBoxes > 0)
            .map((m) => ({
              meal: m.meal,
              time:
                s.meals.find((sl) => sl.meal === m.meal)?.time || "07:30 AM",
              boxes: m.plannedBoxes,
            })),
          scaledMenu: s.scaled_menu,
          schedule: s.schedule,
        });
      }
    }
    return { list: out, b, l, d, total: b + l + d };
  }, [data.clients, data.subscriptions, data.mealLogs, date]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">
            Daily Box Counts & Sticker Queue ({ddmmyyyy(date)})
          </h2>
          <p className="text-xs text-muted-foreground">
            Active client boxes needed after skips
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-xl border bg-card px-3 py-1.5 text-sm font-semibold"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard
          label="Total Boxes Needed"
          value={activeClientsToday.total}
          icon={<Box className="h-4 w-4" />}
        />
        <StatCard label="Breakfast" value={activeClientsToday.b} />
        <StatCard label="Lunch" value={activeClientsToday.l} />
        <StatCard label="Dinner" value={activeClientsToday.d} />
      </div>

      <Card className="overflow-hidden shadow-card">
        <div className="border-b bg-muted/50 px-4 py-3 text-sm font-bold">
          Customer Sticker Printing Queue
        </div>
        <div className="divide-y">
          {activeClientsToday.list.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No boxes scheduled for {ddmmyyyy(date)}.
            </div>
          ) : (
            activeClientsToday.list.map((row) => (
              <div
                key={row.clientCode}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div>
                  <div className="font-bold">
                    {row.clientName} <Badge variant="wine">{row.clientCode}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Boxes: {row.meals.join(", ")} · {row.phone}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!row.scaledMenu?.length}
                  onClick={() =>
                    downloadCustomerStickersPdf({
                      customerName: row.clientName,
                      phone: row.phone,
                      goal: row.goal,
                      meals: row.mealsSlots,
                      scaledMenu: row.scaledMenu,
                      schedule: row.schedule,
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Print{" "}
                  {row.schedule === "mon_to_fri" ? "5-Day" : "6-Day"} Stickers PDF
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
