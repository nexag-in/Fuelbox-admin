import React, { useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2,
  ChefHat,
  ClipboardCheck,
  Download,
  FilePlus2,
  History,
  LayoutDashboard,
  ListChecks,
  LockOpen,
  Package,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  Users,
  UtensilsCrossed,
  Warehouse,
  XCircle,
} from "lucide-react";
import { FinanceShell, type FinanceNavItem } from "@/components/shells/FinanceShell";
import { ClientListAndProfile } from "@/components/sales/ClientProfileAndGrid";
import { DailyChecklistAndReport } from "@/components/sales/DailyChecklistAndReport";
import { EnquiryListAndConversion } from "@/components/sales/EnquiryListAndConversion";
import { QuotationGenerator } from "@/components/sales/QuotationGenerator";
import { AccountExpensePanel } from "@/components/shared/AccountExpensePanel";
import { InventoryPanel } from "@/components/shared/InventoryPanel";
import { exportAccountWorkbook, exportClientsWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import { ddmmyyyy } from "@/lib/schedule";
import {
  reviewReserveUnlock,
  saveAllocationSettingsAndBalances,
  type StaffSession,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, StatCard } from "@/components/ui";

export function AdminDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const navigate = useNavigate();
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const pendingUnlocks = data.unlockRequests.filter((u) => u.status === "pending");
  const pendingEnqCount = data.enquiries.filter(
    (e) => e.status !== "converted"
  ).length;

  const nav: FinanceNavItem[] = [
    { to: "/admin", label: "Dashboard", icon: LayoutDashboard },
    { to: "/admin/new-client", label: "New Client / Quote", icon: FilePlus2 },
    {
      to: "/admin/enquiries",
      label: "Enquiries",
      icon: ListChecks,
      badge: pendingEnqCount,
    },
    { to: "/admin/clients", label: "Clients & 26-Box", icon: Users },
    { to: "/admin/daily", label: "Daily Status & EOD", icon: ClipboardCheck },
    {
      to: "/admin/approvals",
      label: "30% Approvals",
      icon: LockOpen,
      badge: pendingUnlocks.length,
    },
    { to: "/admin/food", label: "Food 70/30", icon: ChefHat },
    { to: "/admin/product", label: "Product", icon: Package },
    { to: "/admin/delivery", label: "Delivery", icon: Truck },
    { to: "/admin/profit", label: "Profit", icon: TrendingUp },
    { to: "/admin/inventory", label: "Inventory", icon: Warehouse },
    { to: "/admin/menu", label: "Master Menu", icon: UtensilsCrossed },
    { to: "/admin/excel", label: "Excel Reports", icon: Download },
    { to: "/admin/settings", label: "Settings", icon: Settings },
    { to: "/admin/audit", label: "Audit Log", icon: History },
  ];

  return (
    <FinanceShell
      nav={nav}
      name={session.displayName}
      roleLabel={session.roleLabel}
    >
      <Routes>
        <Route index element={<AdminOverview data={data} />} />
        <Route
          path="new-client"
          element={
            <QuotationGenerator
              data={data}
              onSaved={() => navigate("/admin/enquiries")}
            />
          }
        />
        <Route
          path="enquiries"
          element={
            <EnquiryListAndConversion
              data={data}
              onConverted={(cid) => {
                setSelectedClientId(cid);
                navigate("/admin/clients");
              }}
            />
          }
        />
        <Route path="daily" element={<DailyChecklistAndReport data={data} />} />
        <Route path="approvals" element={<AdminApprovals data={data} />} />
        <Route
          path="clients"
          element={
            <ClientListAndProfile
              data={data}
              selectedClientId={selectedClientId}
              onSelectClient={setSelectedClientId}
            />
          }
        />
        <Route
          path="food"
          element={
            <AccountExpensePanel data={data} account="food" title="Food Material" />
          }
        />
        <Route
          path="product"
          element={
            <AccountExpensePanel data={data} account="product" title="Product" />
          }
        />
        <Route
          path="delivery"
          element={
            <AccountExpensePanel data={data} account="delivery" title="Delivery" />
          }
        />
        <Route
          path="profit"
          element={
            <AccountExpensePanel data={data} account="profit" title="Profit" />
          }
        />
        <Route path="inventory" element={<InventoryPanel data={data} />} />
        <Route path="menu" element={<AdminMasterMenu data={data} />} />
        <Route path="excel" element={<AdminExcelCenter data={data} />} />
        <Route path="settings" element={<AdminSettings data={data} />} />
        <Route path="audit" element={<AdminAuditLog data={data} />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </FinanceShell>
  );
}

function AdminOverview({ data }: { data: TfbData }) {
  const { foodOpen, foodReserve, product, delivery, profit } =
    data.accountSummaries;
  const activePays = data.payments.filter((p) => p.status === "active");
  const totalReceived = activePays.reduce((s, p) => s + p.paid_amount, 0);
  const totalBalance = activePays.reduce((s, p) => s + p.balance_amount, 0);
  const trialPaid = activePays
    .filter((p) => p.kind === "trial")
    .reduce((s, p) => s + p.paid_amount, 0);
  const pkgPaid = activePays
    .filter((p) => p.kind === "package")
    .reduce((s, p) => s + p.paid_amount, 0);
  const totalBoxes = data.subscriptions
    .filter((s) => s.status === "active")
    .reduce((s, sub) => s + sub.duration_days * sub.meals.length, 0);
  const totalExpenses = data.expenses
    .filter((e) => e.status === "active")
    .reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold md:text-3xl">
          Admin Master Dashboard
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Real-time overview across Sales, Kitchen 70/30, Product, Delivery, Profit &amp; Inventory
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          tone="green"
          label="Client Payments Received"
          value={rupee(totalReceived)}
        />
        <StatCard label="Product Balance" value={rupee(product.balance)} />
        <StatCard label="Delivery Balance" value={rupee(delivery.balance)} />
        <StatCard
          tone="green"
          label="Profit Balance"
          value={rupee(profit.balance)}
        />
        <StatCard
          label={`Food ${data.settings.foodOpenPct}% Open / ${data.settings.foodReservePct}% Reserve`}
          value={`${rupee(foodOpen.balance)} / ${rupee(foodReserve.lockedBalance)}`}
        />
        <StatCard label="Business Expenses" value={rupee(totalExpenses)} />
        <StatCard
          tone="amber"
          label="Client Outstanding"
          value={rupee(totalBalance)}
        />
        <StatCard label="Trial Payments" value={rupee(trialPaid)} />
        <StatCard label="Package Payments" value={rupee(pkgPaid)} />
        <StatCard
          label="Active Clients / Boxes"
          value={`${data.clients.filter((c) => c.status === "active").length} / ${totalBoxes}`}
        />
      </div>

      <AdminApprovals data={data} />
    </div>
  );
}

function AdminApprovals({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function decide(
    req: TfbData["unlockRequests"][number],
    decision: "approved" | "rejected"
  ) {
    setBusy(true);
    try {
      await reviewReserveUnlock({
        req,
        decision,
        reviewedBy: "Admin",
        lockedBalance: data.accountSummaries.foodReserve.lockedBalance,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        decision === "approved"
          ? `Unlocked ${rupee(req.amount)} from 30% Reserve!`
          : "Unlock request rejected."
      );
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden shadow-card">
      <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-3">
        <h3 className="text-sm font-bold">
          30% Locked Food Reserve Unlock Requests ({data.unlockRequests.length})
        </h3>
        <Badge variant="amber">
          Locked Balance: {rupee(data.accountSummaries.foodReserve.lockedBalance)}
        </Badge>
      </div>
      <div className="divide-y">
        {data.unlockRequests.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            No reserve unlock requests yet.
          </div>
        ) : (
          data.unlockRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div>
                <div className="font-bold">
                  {rupee(req.amount)} · {req.category}
                </div>
                <div className="text-xs text-muted-foreground">
                  {req.reason} · By {req.requested_by}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    req.status === "approved"
                      ? "green"
                      : req.status === "rejected"
                        ? "red"
                        : "amber"
                  }
                >
                  {req.status.toUpperCase()}
                </Badge>
                {req.status === "pending" && (
                  <>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => decide(req, "approved")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => decide(req, "rejected")}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

function AdminMasterMenu({ data }: { data: TfbData }) {
  return (
    <Card className="overflow-hidden shadow-card">
      <div className="border-b bg-muted/50 px-4 py-3">
        <h3 className="text-sm font-bold">
          Master 6-Day Baseline Menu, Unit Costs &amp; Nutrition (Monday – Saturday)
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b bg-muted/40 text-muted-foreground">
              <th className="p-3">Day &amp; Meal</th>
              <th className="p-3">Dish Title</th>
              <th className="p-3">Base Total</th>
              <th className="p-3">P / C / Fib / F / Cal</th>
              <th className="p-3">Baseline Ingredients &amp; Unit Costs</th>
            </tr>
          </thead>
          <tbody>
            {data.masterMenu.map((m) => (
              <tr key={`${m.day}-${m.meal}`} className="border-b">
                <td className="p-3 font-bold">
                  {m.day} · {m.mealLabel}
                </td>
                <td className="p-3 font-semibold text-primary">{m.title}</td>
                <td className="p-3 font-bold">{rupee(m.baseCost)}</td>
                <td className="p-3">
                  {m.macros.protein}g / {m.macros.carbs}g / {m.macros.fiber}g /{" "}
                  {m.macros.fat}g / <strong>{m.macros.calories}</strong>
                </td>
                <td className="p-3 text-muted-foreground">
                  {m.ingredients
                    .map(
                      (i) =>
                        `${i.name} ${i.unit === "included" ? "" : `${i.qty}${i.unit} `}(${i.costLabel} = ₹${i.baseCost})`
                    )
                    .join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function AdminExcelCenter({ data }: { data: TfbData }) {
  return (
    <Card className="max-w-xl p-6 shadow-card">
      <h2 className="mb-4 text-lg font-bold">Excel Report Exports (.xlsx)</h2>
      <div className="grid gap-2.5">
        <Button variant="outline" onClick={() => exportClientsWorkbook(data)}>
          <Download className="h-4 w-4" /> Clients &amp; Payments (.xlsx)
        </Button>
        <Button
          variant="outline"
          onClick={() => exportAccountWorkbook(data, "food")}
        >
          <Download className="h-4 w-4" /> Food Material 70/30 (.xlsx)
        </Button>
        <Button
          variant="outline"
          onClick={() => exportAccountWorkbook(data, "product")}
        >
          <Download className="h-4 w-4" /> Product Material (.xlsx)
        </Button>
        <Button
          variant="outline"
          onClick={() => exportAccountWorkbook(data, "delivery")}
        >
          <Download className="h-4 w-4" /> Delivery Payouts (.xlsx)
        </Button>
        <Button
          variant="outline"
          onClick={() => exportAccountWorkbook(data, "profit")}
        >
          <Download className="h-4 w-4" /> Profit &amp; Expenses (.xlsx)
        </Button>
      </div>
    </Card>
  );
}

function AdminSettings({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [productPerBox, setProductPerBox] = useState(data.settings.productPerBox);
  const [deliveryPerBox, setDeliveryPerBox] = useState(data.settings.deliveryPerBox);
  const [profit1, setProfit1] = useState(data.settings.profitPerBox1Meal);
  const [profit2, setProfit2] = useState(data.settings.profitPerBox2Meals);
  const [profit3, setProfit3] = useState(data.settings.profitPerBox3Meals);
  const [openPct, setOpenPct] = useState(data.settings.foodOpenPct);
  const [reservePct, setReservePct] = useState(data.settings.foodReservePct);
  const [expireHours, setExpireHours] = useState(data.settings.autoExpireHours);
  const [openingBalances, setOpeningBalances] = useState<Record<string, number>>(
    data.openingBalances
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (Math.abs(openPct + reservePct - 100) > 0.01) {
      toast.error("Food Open % + Food Reserve % must equal 100%.");
      return;
    }
    setBusy(true);
    try {
      await saveAllocationSettingsAndBalances({
        settings: {
          productPerBox,
          deliveryPerBox,
          profitPerBox1Meal: profit1,
          profitPerBox2Meals: profit2,
          profitPerBox3Meals: profit3,
          foodOpenPct: openPct,
          foodReservePct: reservePct,
          autoExpireHours: expireHours,
        },
        openingBalances,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Settings saved to Supabase.");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6 shadow-card">
      <h2 className="mb-4 text-lg font-bold">
        Allocation Rates, 70/30 Ratio, Auto-Inactive &amp; Opening Balances
      </h2>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Product / Box (₹)
            </label>
            <input
              type="number"
              value={productPerBox}
              onChange={(e) => setProductPerBox(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Delivery / Box (₹)
            </label>
            <input
              type="number"
              value={deliveryPerBox}
              onChange={(e) => setDeliveryPerBox(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Profit (1 Meal)
            </label>
            <input
              type="number"
              value={profit1}
              onChange={(e) => setProfit1(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Profit (2 Meals)
            </label>
            <input
              type="number"
              value={profit2}
              onChange={(e) => setProfit2(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Profit (3 Meals)
            </label>
            <input
              type="number"
              value={profit3}
              onChange={(e) => setProfit3(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Auto-Inactive (Hrs)
            </label>
            <input
              type="number"
              min={1}
              max={72}
              value={expireHours}
              onChange={(e) => setExpireHours(Number(e.target.value) || 24)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Food Open Kitchen Budget (%)
            </label>
            <input
              type="number"
              value={openPct}
              onChange={(e) => {
                const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                setOpenPct(v);
                setReservePct(100 - v);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Food Locked Reserve (%)
            </label>
            <input
              type="number"
              value={reservePct}
              onChange={(e) => {
                const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                setReservePct(v);
                setOpenPct(100 - v);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
        </div>

        <div className="border-t pt-4">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Opening Balances (₹)
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            {[
              ["food_open", "Food Open"],
              ["food_reserve", "Food Reserve"],
              ["product", "Product"],
              ["delivery", "Delivery"],
              ["profit", "Profit"],
            ].map(([k, label]) => (
              <div key={k}>
                <label className="text-xs text-muted-foreground">{label}</label>
                <input
                  type="number"
                  value={openingBalances[k] ?? 0}
                  onChange={(e) =>
                    setOpeningBalances((prev) => ({
                      ...prev,
                      [k]: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border px-3 py-1.5 text-sm font-semibold"
                />
              </div>
            ))}
          </div>
        </div>

        <Button type="submit" disabled={busy}>
          <ShieldCheck className="h-4 w-4" /> Save Settings
        </Button>
      </form>
    </Card>
  );
}

function AdminAuditLog({ data }: { data: TfbData }) {
  return (
    <Card className="overflow-hidden shadow-card">
      <div className="border-b bg-muted/50 px-4 py-3 text-sm font-bold">
        Audit Log ({data.auditLogs.length})
      </div>
      <div className="max-h-[540px] divide-y overflow-auto text-xs">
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
                {ddmmyyyy(log.created_at.slice(0, 10))} {log.created_at.slice(11, 16)}
              </span>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
