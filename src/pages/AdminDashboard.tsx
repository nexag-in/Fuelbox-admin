import React, { useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  ChefHat,
  ClipboardCheck,
  Download,
  Edit3,
  FilePlus2,
  History,
  LayoutDashboard,
  ListChecks,
  LockOpen,
  Package,
  PiggyBank,
  Plus,
  RotateCcw,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBasket,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import { FinanceShell, type FinanceNavItem } from "@/components/shells/FinanceShell";
import { ClientListAndProfile } from "@/components/sales/ClientProfileAndGrid";
import {
  DailyStatusView,
  EodReportView,
} from "@/components/sales/DailyChecklistAndReport";
import { EnquiryListAndConversion } from "@/components/sales/EnquiryListAndConversion";
import { QuotationGenerator } from "@/components/sales/QuotationGenerator";
import { SalesFinanceConvertView } from "@/components/sales/SalesFinanceConvertView";
import { FinanceVerticalSummaryStack } from "@/components/sales/SalesFinanceViews";
import { AccountExpensePanel } from "@/components/shared/AccountExpensePanel";
import { ItemsIngredientsManager } from "@/components/shared/ItemsIngredientsManager";
import { TodaysStickersUpdatePanel } from "@/components/shared/TodaysStickersUpdatePanel";
import { exportAccountWorkbook, exportClientsWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import {
  getDisplayIngredients,
  MASTER_MENU,
  type IngredientUnit,
  type MacroRole,
  type MasterMeal,
  type MenuIngredient,
} from "@/lib/master-menu";
import { ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  adminResolveSkipRequest,
  adminRevertSkipRequest,
  getPendingFinanceEntries,
  getSkipDisplayStatus,
  getStickerPublishForDate,
  resetMasterMenuMealOverride,
  reviewReserveUnlock,
  saveAllocationSettingsAndBalances,
  saveMasterMenuMealOverride,
  type SkipRequestRecord,
  type StaffSession,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal, StatCard } from "@/components/ui";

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
  const pendingConvertCount = getPendingFinanceEntries(data).length;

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
    { to: "/admin/daily", label: "Daily Status", icon: ClipboardCheck },
    { to: "/admin/eod", label: "EOD Report", icon: Share2 },
    {
      to: "/admin/finance-convert",
      label: "Convert Bills",
      icon: ArrowLeftRight,
      badge: pendingConvertCount,
    },
    {
      to: "/admin/approvals",
      label: "30% Approvals",
      icon: LockOpen,
      badge: pendingUnlocks.length,
    },
    { to: "/admin/food", label: "Food 70/30", icon: ChefHat },
    { to: "/admin/kitchen-finance", label: "Kitchen", icon: ChefHat },
    { to: "/admin/product", label: "Product", icon: Package },
    { to: "/admin/delivery", label: "Delivery", icon: Truck },
    { to: "/admin/profit", label: "Profit", icon: TrendingUp },
    { to: "/admin/menu", label: "Master Menu", icon: UtensilsCrossed },
    { to: "/admin/items", label: "Items & Ingredients", icon: ListChecks },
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
              onDirectSaved={(cid) => {
                setSelectedClientId(cid);
                navigate("/admin/clients");
              }}
            />
          }
        />
        <Route
          path="enquiries"
          element={
            <EnquiryListAndConversion
              data={data}
              onEditEnquiry={(enq) =>
                navigate(`/admin/new-client?editEnquiry=${enq.id}`)
              }
              onConverted={(cid) => {
                setSelectedClientId(cid);
                navigate("/admin/clients");
              }}
            />
          }
        />
        <Route path="daily" element={<DailyStatusView data={data} />} />
        <Route path="eod" element={<EodReportView data={data} />} />
        <Route
          path="finance-convert"
          element={<SalesFinanceConvertView data={data} />}
        />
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
          path="kitchen-finance"
          element={
            <AccountExpensePanel data={data} account="kitchen" title="Kitchen" />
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
        <Route path="menu" element={<AdminMasterMenu data={data} />} />
        <Route path="items" element={<ItemsIngredientsManager data={data} />} />
        <Route path="excel" element={<AdminExcelCenter data={data} />} />
        <Route path="settings" element={<AdminSettings data={data} />} />
        <Route path="audit" element={<AdminAuditLog data={data} />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </FinanceShell>
  );
}

function AdminOverview({ data }: { data: TfbData }) {
  const [stickersModalOpen, setStickersModalOpen] = useState(false);
  const todayPub = getStickerPublishForDate(data, todayISO());
  const publishedCountToday = [
    todayPub.breakfast.published,
    todayPub.lunch.published,
    todayPub.dinner.published,
  ].filter(Boolean).length;
  const { foodOpen, foodReserve, kitchen, product, delivery, profit } =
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
  const combinedBalance =
    profit.balance +
    foodOpen.balance +
    foodReserve.lockedBalance +
    product.balance +
    delivery.balance +
    kitchen.balance;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">
            Admin Master Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-time overview across Overall Payment, Profit, Food Material, Product Material, Delivery &amp; Cooking
          </p>
        </div>
        <Button onClick={() => setStickersModalOpen(true)}>
          <UtensilsCrossed className="h-4 w-4" />
          Today&apos;s Stickers Update
          <span className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold">
            {publishedCountToday}/3 Shown
          </span>
        </Button>
      </div>

      <FinanceVerticalSummaryStack
        cards={[
          {
            key: "overall",
            title: "Overall Payment",
            subtitle: `Trial: ${rupee(trialPaid)} · Package: ${rupee(pkgPaid)} · Outstanding: ${rupee(totalBalance)} · Active Clients: ${data.clients.filter((c) => c.status === "active").length} · Boxes: ${totalBoxes}`,
            received: totalReceived,
            spent: totalExpenses,
            balance: combinedBalance,
            icon: Banknote,
            highlight: true,
          },
          {
            key: "profit",
            title: "Profit",
            subtitle: `Allocated: ${rupee(profit.allocated)} · Manual Income: ${rupee(profit.manualIncome)}`,
            received: profit.opening + profit.allocated + profit.manualIncome,
            spent: profit.expenses,
            balance: profit.balance,
            icon: PiggyBank,
          },
          {
            key: "food",
            title: "Food Material",
            subtitle: `${data.settings.foodOpenPct}% Open Balance: ${rupee(foodOpen.balance)} · ${data.settings.foodReservePct}% Reserve Balance: ${rupee(foodReserve.lockedBalance)}`,
            received:
              foodOpen.opening +
              foodOpen.allocated +
              foodReserve.opening +
              foodReserve.allocated,
            spent: foodOpen.expenses + foodReserve.reserveExpenses,
            balance: foodOpen.balance + foodReserve.lockedBalance,
            icon: ShoppingBasket,
          },
          {
            key: "product",
            title: "Product Material",
            subtitle: "Meal boxes, stickers, labels & packaging materials",
            received: product.opening + product.allocated,
            spent: product.expenses,
            balance: product.balance,
            icon: Package,
          },
          {
            key: "delivery",
            title: "Delivery",
            subtitle: "Petrol & delivery service expenses",
            received: delivery.opening + delivery.allocated,
            spent: delivery.expenses,
            balance: delivery.balance,
            icon: Truck,
          },
          {
            key: "cooking",
            title: "Cooking (Kitchen)",
            subtitle: "Gas, utensils, electricity & kitchen operations",
            received: kitchen.opening + kitchen.allocated,
            spent: kitchen.expenses,
            balance: kitchen.balance,
            icon: ChefHat,
          },
        ]}
      />

      <AdminClientSkipRequests data={data} />

      <AdminApprovals data={data} />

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

function AdminClientSkipRequests({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const skipList = (data.skipRequests ?? []).slice(0, 15);
  const pendingCount = skipList.filter(
    (r) => r.status === "pending_admin" || r.status === "pending_client"
  ).length;

  async function resolve(requestId: string, approve: boolean) {
    setBusy(true);
    try {
      await adminResolveSkipRequest({ requestId, approve });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        approve
          ? "Skip confirmed (+1 working day extended)!"
          : "Client skip request cancelled."
      );
    } catch (e: any) {
      toast.error(e.message || "Failed to update skip request");
    } finally {
      setBusy(false);
    }
  }

  async function revertSkip(req: SkipRequestRecord) {
    setBusy(true);
    try {
      await adminRevertSkipRequest({ data, request: req });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Skip Reverted / Cancelled — meal & End Date restored.");
    } catch (e: any) {
      toast.error(e.message || "Failed to revert skip");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="overflow-hidden shadow-card">
      <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-3">
        <h3 className="text-sm font-bold">
          Skip Requests, 24h Auto-Approve &amp; Revert Queue ({skipList.length})
        </h3>
        {pendingCount > 0 && <Badge variant="amber">{pendingCount} Pending</Badge>}
      </div>
      <div className="divide-y">
        {skipList.length === 0 ? (
          <div className="p-5 text-center text-sm text-muted-foreground">
            No skip requests yet.
          </div>
        ) : (
          skipList.map((sr) => {
            const client = data.clients.find((c) => c.id === sr.client_id);
            const display = getSkipDisplayStatus(sr);
            const canRevert = sr.status !== "reverted" && sr.status !== "rejected";
            return (
              <div
                key={sr.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div>
                  <div className="font-bold">
                    {client?.name ?? "Client"}{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      ({client?.code ?? ""})
                    </span>{" "}
                    · {ddmmyyyy(sr.skip_date)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {sr.initiated_by === "client" ? "Client Request" : "Admin Initiated"} · Meals:{" "}
                    {sr.meals
                      .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
                      .join(", ")}
                    {sr.status === "pending_client"
                      ? " · Auto-approves after 24h if not confirmed"
                      : ""}
                    {sr.reason ? ` · "${sr.reason}"` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={display.variant}>{display.label}</Badge>
                  {sr.status === "pending_admin" && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => resolve(sr.id, true)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Allow / Approve
                    </Button>
                  )}
                  {canRevert && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => revertSkip(sr)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Revert / Cancel
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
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
  const qc = useQueryClient();
  const [editingMeal, setEditingMeal] = useState<MasterMeal | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function isCustomized(meal: MasterMeal) {
    const def = MASTER_MENU.find(
      (d) => d.day === meal.day && d.meal === meal.meal
    );
    if (!def) return false;
    return (
      def.title !== meal.title ||
      def.baseCost !== meal.baseCost ||
      JSON.stringify(def.macros) !== JSON.stringify(meal.macros) ||
      JSON.stringify(def.ingredients) !== JSON.stringify(meal.ingredients)
    );
  }

  async function handleReset(meal: MasterMeal) {
    const key = `${meal.day}-${meal.meal}`;
    setBusyKey(key);
    try {
      await resetMasterMenuMealOverride(meal.day, meal.meal);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Reset ${meal.day} ${meal.mealLabel} to baseline default.`);
    } catch (e: any) {
      toast.error(e.message || "Reset failed");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <>
      <Card className="overflow-hidden shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold">
              Master 6-Day Baseline Menu, Unit Costs &amp; Nutrition (Monday – Saturday)
            </h3>
            <p className="text-xs text-muted-foreground">
              Edit dish titles, baseline macros, ingredients, or unit costs. Changes immediately apply to new quotations &amp; scaling.
            </p>
          </div>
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
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.masterMenu.map((m) => {
                const custom = isCustomized(m);
                const key = `${m.day}-${m.meal}`;
                return (
                  <tr key={key} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="p-3 font-bold">
                      <div>
                        {m.day} · {m.mealLabel}
                      </div>
                      {custom && (
                        <Badge variant="amber" className="mt-1 px-1.5 py-0 text-[10px]">
                          Custom
                        </Badge>
                      )}
                    </td>
                    <td className="p-3 font-semibold text-primary">{m.title}</td>
                    <td className="p-3 font-bold">{rupee(m.baseCost)}</td>
                    <td className="p-3">
                      {m.macros.protein}g / {m.macros.carbs}g / {m.macros.fiber}g /{" "}
                      {m.macros.fat}g / <strong>{m.macros.calories}</strong>
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {getDisplayIngredients(m.ingredients)
                        .map(
                          (i) =>
                            `${i.name} ${i.qty}${i.unit === "pcs" ? " pcs" : i.unit} (${i.costLabel} = ₹${i.cost})`
                        )
                        .join(", ")}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingMeal(m)}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </Button>
                        {custom && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyKey === key}
                            onClick={() => handleReset(m)}
                            title="Reset to default baseline"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {editingMeal && (
        <EditMasterMenuModal
          meal={editingMeal}
          onClose={() => setEditingMeal(null)}
        />
      )}
    </>
  );
}

function EditMasterMenuModal({
  meal,
  onClose,
}: {
  meal: MasterMeal;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState(meal.title);
  const [protein, setProtein] = useState(meal.macros.protein);
  const [carbs, setCarbs] = useState(meal.macros.carbs);
  const [fiber, setFiber] = useState(meal.macros.fiber);
  const [fat, setFat] = useState(meal.macros.fat);
  const [calories, setCalories] = useState(meal.macros.calories);
  const [ingredients, setIngredients] = useState<MenuIngredient[]>(() =>
    meal.ingredients.map((i) => ({ ...i }))
  );
  const [baseCost, setBaseCost] = useState<number>(meal.baseCost);

  function sumIngredientsCost(list: MenuIngredient[]) {
    return (
      Math.round(list.reduce((s, i) => s + (Number(i.baseCost) || 0), 0) * 100) /
      100
    );
  }

  function updateIngredient(
    idx: number,
    patch: Partial<MenuIngredient>,
    syncFrom: "qty_or_rate" | "base_cost" | "other" = "other"
  ) {
    setIngredients((prev) => {
      const next = prev.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (syncFrom === "qty_or_rate") {
          const effectiveQty = merged.unit === "included" ? 1 : merged.qty;
          merged.baseCost =
            Math.round(effectiveQty * merged.unitCost * 100) / 100;
          if (merged.unit === "g") {
            merged.costLabel = `₹${Math.round(merged.unitCost * 100 * 100) / 100}/100g`;
          } else if (merged.unit === "pcs") {
            merged.costLabel = `₹${merged.unitCost}/pc`;
          } else {
            merged.costLabel = "Included";
          }
        } else if (syncFrom === "base_cost") {
          const effectiveQty =
            merged.unit === "included" ? 1 : Math.max(0.01, merged.qty);
          merged.unitCost =
            Math.round((merged.baseCost / effectiveQty) * 10000) / 10000;
        }
        return merged;
      });
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  function addIngredientRow() {
    const newRow: MenuIngredient = {
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal}-custom-${Date.now()}`,
      name: "New Item",
      qty: 50,
      unit: "g",
      unitCost: 0.4,
      costLabel: "₹40/100g",
      baseCost: 20,
      macroRole: "fixed",
      proteinPerUnit: 0,
      carbsPerUnit: 0,
      fiberPerUnit: 0,
      fatPerUnit: 0,
      caloriesPerUnit: 0,
    };
    setIngredients((prev) => {
      const next = [...prev, newRow];
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  function removeIngredientRow(idx: number) {
    setIngredients((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== idx);
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  async function handleSave() {
    if (!title.trim()) {
      toast.error("Dish Title is required.");
      return;
    }
    setBusy(true);
    try {
      await saveMasterMenuMealOverride({
        ...meal,
        title: title.trim(),
        baseCost,
        macros: { protein, carbs, fiber, fat, calories },
        ingredients,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Saved ${meal.day} ${meal.mealLabel} to Supabase!`);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to save menu baseline");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Baseline Meal: ${meal.day} · ${meal.mealLabel}`}
      subtitle="Update dish name, baseline nutrition, ingredients, and unit costs"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground">
              Dish Title *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Base Total (₹)
            </label>
            <input
              type="number"
              step="0.01"
              value={baseCost}
              onChange={(e) => setBaseCost(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5 font-bold text-primary"
            />
          </div>
        </div>

        <div className="rounded-xl border bg-muted/25 p-3">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Baseline Nutrition (Per Meal)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Protein (g)", protein, setProtein],
              ["Carbs (g)", carbs, setCarbs],
              ["Fibre (g)", fiber, setFiber],
              ["Fat (g)", fat, setFat],
              ["Calories (kcal)", calories, setCalories],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="text-[11px] text-muted-foreground">
                  {lbl as string}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={val as number}
                  onChange={(e) =>
                    (setter as React.Dispatch<React.SetStateAction<number>>)(
                      Number(e.target.value) || 0
                    )
                  }
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-bold"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-muted-foreground">
              Baseline Ingredients &amp; Unit Costs
            </span>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={addIngredientRow}
            >
              <Plus className="h-3.5 w-3.5" /> Add Ingredient
            </Button>
          </div>

          <div className="max-h-72 space-y-2 overflow-auto pr-1">
            {ingredients.map((ing, idx) => (
              <div
                key={ing.id}
                className="grid items-end gap-2 rounded-xl border bg-card p-2.5 text-xs sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="text-[10px] text-muted-foreground">Name</label>
                  <input
                    value={ing.name}
                    onChange={(e) =>
                      updateIngredient(idx, { name: e.target.value })
                    }
                    className="mt-0.5 w-full rounded-lg border px-2 py-1 font-medium"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] text-muted-foreground">Qty</label>
                  <input
                    type="number"
                    step="1"
                    disabled={ing.unit === "included"}
                    value={ing.qty}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { qty: Number(e.target.value) || 0 },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border px-1.5 py-1 disabled:opacity-40"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Unit</label>
                  <select
                    value={ing.unit}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { unit: e.target.value as IngredientUnit },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1"
                  >
                    <option value="g">g</option>
                    <option value="pcs">pcs</option>
                    <option value="included">included</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">
                    Unit ₹ (per 1{ing.unit === "included" ? " flat" : ing.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={ing.unitCost}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { unitCost: Number(e.target.value) || 0 },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border px-2 py-1"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] text-muted-foreground">Cost ₹</label>
                  <input
                    type="number"
                    step="0.5"
                    value={ing.baseCost}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { baseCost: Number(e.target.value) || 0 },
                        "base_cost"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border px-1.5 py-1 font-bold text-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Role</label>
                  <select
                    value={ing.macroRole}
                    onChange={(e) =>
                      updateIngredient(idx, {
                        macroRole: e.target.value as MacroRole,
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1"
                  >
                    <option value="protein">protein</option>
                    <option value="carb">carb</option>
                    <option value="fixed">fixed</option>
                  </select>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    disabled={ingredients.length <= 1}
                    onClick={() => removeIngredientRow(idx)}
                    className="rounded-lg border p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    title="Remove ingredient"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={busy}>
            Save Baseline Meal
          </Button>
        </div>
      </div>
    </Modal>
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
          onClick={() => exportAccountWorkbook(data, "kitchen")}
        >
          <Download className="h-4 w-4" /> Kitchen Expenses (.xlsx)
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
  const [kitchenPerBox, setKitchenPerBox] = useState(
    data.settings.kitchenPerBox ?? 5
  );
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
          kitchenPerBox,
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
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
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
              Kitchen / Box (₹)
            </label>
            <input
              type="number"
              value={kitchenPerBox}
              onChange={(e) => setKitchenPerBox(Number(e.target.value) || 0)}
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
          <div className="grid gap-3 sm:grid-cols-6">
            {[
              ["food_open", "Food Open"],
              ["food_reserve", "Food Reserve"],
              ["kitchen", "Kitchen"],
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
