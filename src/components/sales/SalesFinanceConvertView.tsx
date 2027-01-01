import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  Utensils,
} from "lucide-react";
import {
  calculateProRataPaymentSplit,
  defaultProfitPerBox,
  rupee,
  type CustomAllocationOverride,
} from "@/lib/finance";
import { dailyPlannedBoxes, ddmmyyyy } from "@/lib/schedule";
import {
  computeMealSlotBillBreakdown,
  convertPaymentEntryToFinance,
  getFinanceConvertBills,
  type PendingFinanceEntryItem,
  type TfbData,
} from "@/lib/supabase-data";
import { extractMealPayFromNotes } from "@/lib/meal-payment";
import { EditableAllocationPreview } from "@/components/shared/EditableAllocationPreview";
import { Badge, Button, Card, StatCard, cn } from "@/components/ui";

type FilterMode = "pending" | "converted" | "all";

export function SalesFinanceConvertView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [filterMode, setFilterMode] = useState<FilterMode>("pending");
  const [query, setQuery] = useState("");
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  const allBills = useMemo(() => getFinanceConvertBills(data), [data]);

  const pendingBills = useMemo(
    () => allBills.filter((b) => !b.converted),
    [allBills]
  );
  const convertedBills = useMemo(
    () => allBills.filter((b) => b.converted),
    [allBills]
  );

  const pendingTotal = useMemo(
    () => pendingBills.reduce((s, b) => s + Number(b.entry.amount || 0), 0),
    [pendingBills]
  );
  const convertedTotal = useMemo(
    () => convertedBills.reduce((s, b) => s + Number(b.entry.amount || 0), 0),
    [convertedBills]
  );

  const visibleBills = useMemo(() => {
    const base =
      filterMode === "pending"
        ? pendingBills
        : filterMode === "converted"
          ? convertedBills
          : allBills;
    const ql = query.trim().toLowerCase();
    if (!ql) return base;
    return base.filter((b) =>
      [
        b.client?.name || "",
        b.client?.code || "",
        b.client?.phone || "",
        b.entry.txn_id || b.payment.txn_id || "",
        b.entry.notes || "",
        b.entry.method || "",
      ].some((txt) => txt.toLowerCase().includes(ql))
    );
  }, [allBills, convertedBills, filterMode, pendingBills, query]);

  const selectedItem = useMemo(
    () =>
      selectedEntryId
        ? allBills.find((b) => b.entry.id === selectedEntryId) ?? null
        : null,
    [allBills, selectedEntryId]
  );

  if (selectedItem) {
    return (
      <ConvertBillDetailPage
        data={data}
        item={selectedItem}
        onBack={() => setSelectedEntryId(null)}
        onConverted={async (wasPending) => {
          await qc.invalidateQueries({ queryKey: ["tfb-data"] });
          if (wasPending) {
            setSelectedEntryId(null);
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Convert Customer Bills into Finance
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Customer payments stay here until you review their Breakfast, Lunch & Dinner breakdown and click Convert into Finance.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Pending Convert Bills"
          value={rupee(pendingTotal)}
          sub={`${pendingBills.length} bill${pendingBills.length === 1 ? "" : "s"} waiting for allocation`}
          tone={pendingBills.length > 0 ? "amber" : "green"}
        />
        <StatCard
          label="Converted into Finance"
          value={rupee(convertedTotal)}
          sub={`${convertedBills.length} bill${convertedBills.length === 1 ? "" : "s"} already allocated`}
          tone="green"
        />
        <StatCard
          label="Total Recorded Customer Bills"
          value={rupee(pendingTotal + convertedTotal)}
          sub={`${allBills.length} payment bill${allBills.length === 1 ? "" : "s"} total`}
          tone="default"
        />
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: "pending", label: `Pending Convert (${pendingBills.length})` },
                { id: "converted", label: `Converted (${convertedBills.length})` },
                { id: "all", label: `All Bills (${allBills.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={cn(
                  "rounded-lg px-3.5 py-1.5 text-xs font-bold transition",
                  filterMode === tab.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search client, code, phone, TXN..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {visibleBills.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">
              {filterMode === "pending"
                ? "All customer paid bills have been converted into Finance."
                : "No matching bills found."}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              New client conversions, direct saves, upgrades, or balance payments will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Paid Date</th>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">Plan & Meals</th>
                  <th className="py-2.5 px-3">Payment / Bill Note</th>
                  <th className="py-2.5 px-3 text-right">Amount Paid</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleBills.map((item) => {
                  const { entry, payment, client, sub, converted } = item;
                  const mealsText =
                    sub?.meals?.map((m) => m.meal).join(" · ") || "—";
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedEntryId(entry.id)}
                      className="cursor-pointer transition hover:bg-emerald-50/50"
                    >
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {ddmmyyyy(entry.paid_on)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {entry.txn_id || payment.txn_id}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">
                          {client?.name || "Unknown Client"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {client?.code || "—"}
                          {client?.phone ? ` · ${client.phone}` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={sub?.type === "package" ? "green" : "neutral"}>
                            {sub?.type === "package" ? "Package" : sub?.type === "trial" ? "Trial" : payment.kind}
                          </Badge>
                          <span className="text-xs font-medium text-slate-700">
                            {mealsText}
                          </span>
                        </div>
                        {sub && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {sub.duration_days}d · Plan {rupee(payment.total_amount)}
                            {payment.balance_amount > 0
                              ? ` · Bal ${rupee(payment.balance_amount)}`
                              : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        <div className="font-medium text-slate-700">
                          {extractMealPayFromNotes(entry.notes || "").cleanNotes || "Customer payment"}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Via {entry.method}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <span className="text-base font-extrabold text-emerald-700">
                          {rupee(entry.amount)}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {converted ? (
                          <Badge variant="green">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Converted
                            </span>
                          </Badge>
                        ) : (
                          <Badge variant="amber">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Pending Convert
                            </span>
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <Button
                          size="sm"
                          variant={converted ? "secondary" : "primary"}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEntryId(entry.id);
                          }}
                        >
                          {converted ? "View / Edit" : "Open Bill"}
                          <ArrowRight className="w-3.5 h-3.5 ml-1" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ConvertBillDetailPage({
  data,
  item,
  onBack,
  onConverted,
}: {
  data: TfbData;
  item: PendingFinanceEntryItem;
  onBack: () => void;
  onConverted: (wasPending: boolean) => Promise<void>;
}) {
  const { entry, payment, client, sub, converted, allocation } = item;

  const totalPlanDays = useMemo(
    () => (sub ? Math.max(1, sub.duration_days) : 1),
    [sub]
  );

  const initialBoxes = useMemo(() => {
    const stored = Number(sub?.target_macros?.totalBoxes);
    if (Number.isFinite(stored) && stored > 0) return Math.round(stored);
    if (sub) {
      return Math.max(1, sub.duration_days) * Math.max(1, dailyPlannedBoxes(sub.meals));
    }
    if (allocation?.boxes && allocation.boxes > 0) return allocation.boxes;
    return 1;
  }, [allocation, sub]);

  const [productRate, setProductRate] = useState<number>(
    sub?.product_rate ?? data.settings.productPerBox
  );
  const [deliveryRate, setDeliveryRate] = useState<number>(
    sub?.delivery_rate ?? data.settings.deliveryPerBox
  );
  const [kitchenRate, setKitchenRate] = useState<number>(
    sub?.kitchen_rate ?? data.settings.kitchenPerBox ?? 5
  );
  const [profitRate, setProfitRate] = useState<number>(
    sub?.profit_rate ??
      defaultProfitPerBox(sub?.meals.length || 1, data.settings)
  );

  const [customAlloc, setCustomAlloc] = useState<CustomAllocationOverride | null>(
    () =>
      allocation
        ? {
            productAmount: Number(allocation.product_amount || 0),
            deliveryAmount: Number(allocation.delivery_amount || 0),
            kitchenAmount: Number(allocation.kitchen_amount ?? 0),
            profitAmount: Number(allocation.profit_amount || 0),
            foodOpenAmount: Number(allocation.food_open_amount || 0),
            foodReserveAmount: Number(allocation.food_reserve_amount || 0),
          }
        : null
  );
  const [saving, setSaving] = useState(false);
  const [paidOnDate, setPaidOnDate] = useState<string>(
    entry.paid_on || sub?.start_date || ""
  );

  const mealBreakdown = useMemo(
    () =>
      computeMealSlotBillBreakdown({
        sub,
        amountPaid: Number(entry.amount || 0),
        paymentTotalAmount: Number(payment.total_amount || 0),
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        entryNotes: entry.notes,
      }),
    [deliveryRate, entry.amount, entry.notes, kitchenRate, payment.total_amount, productRate, profitRate, sub]
  );

  // Prior allocations for THIS payment from OTHER entries (e.g. an earlier ₹5,000 bill already converted)
  const otherPriorAllocs = useMemo(
    () =>
      data.paymentAllocations.filter(
        (a) =>
          a.active &&
          a.payment_id === payment.id &&
          a.payment_entry_id !== entry.id
      ),
    [data.paymentAllocations, entry.id, payment.id]
  );

  const priorProductAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.product_amount || 0),
    0
  );
  const priorDeliveryAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.delivery_amount || 0),
    0
  );
  const priorKitchenAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.kitchen_amount ?? 0),
    0
  );
  const priorProfitAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.profit_amount || 0),
    0
  );
  const priorFoodOpenAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.food_open_amount || 0),
    0
  );
  const priorFoodReserveAllocated = otherPriorAllocs.reduce(
    (s, a) => s + Number(a.food_reserve_amount || 0),
    0
  );

  const fullBillAmount = Number(payment.total_amount || entry.amount || 0);
  const remainingPendingBalance = Math.max(
    0,
    Math.round((fullBillAmount - Number(payment.paid_amount || 0)) * 100) / 100
  );

  const autoSplit = useMemo(
    () =>
      calculateProRataPaymentSplit({
        amountPaid: Number(entry.amount || 0),
        fullBillAmount,
        totalPlanDays,
        totalBoxes: initialBoxes,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        foodOpenPct: data.settings.foodOpenPct,
        foodReservePct: data.settings.foodReservePct,
        priorProductAllocated,
        priorDeliveryAllocated,
        priorKitchenAllocated,
        priorProfitAllocated,
        priorFoodOpenAllocated,
        priorFoodReserveAllocated,
      }),
    [
      data.settings.foodOpenPct,
      data.settings.foodReservePct,
      deliveryRate,
      entry.amount,
      fullBillAmount,
      initialBoxes,
      kitchenRate,
      priorDeliveryAllocated,
      priorFoodOpenAllocated,
      priorFoodReserveAllocated,
      priorKitchenAllocated,
      priorProductAllocated,
      priorProfitAllocated,
      productRate,
      profitRate,
      totalPlanDays,
    ]
  );

  async function handleConvert() {
    setSaving(true);
    try {
      await convertPaymentEntryToFinance({
        client,
        entry,
        payment,
        priorAllocs: data.paymentAllocations,
        settings: data.settings,
        boxes: initialBoxes,
        totalPlanDays,
        paidOnOverride: paidOnDate,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        customAllocation: customAlloc,
      });
      toast.success(
        `${rupee(entry.amount)} from ${client?.name || "Client"} converted into Finance accounts!`
      );
      await onConverted(!converted);
    } catch (err: any) {
      toast.error(err?.message || "Failed to convert bill into Finance");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Paid Bills
          </Button>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {client?.name || "Client"} ({client?.code || "—"}) — Paid Bill Review
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                TXN {entry.txn_id || payment.txn_id} via {entry.method} · Paid Date:
              </span>
              <input
                type="date"
                value={paidOnDate}
                onChange={(e) => setPaidOnDate(e.target.value)}
                aria-label="Paid Date"
                className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800"
              />
              {sub?.start_date && paidOnDate !== sub.start_date && (
                <button
                  type="button"
                  onClick={() => setPaidOnDate(sub.start_date)}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Use Plan Start ({ddmmyyyy(sub.start_date)})
                </button>
              )}
            </div>
          </div>
        </div>
        {converted ? (
          <Badge variant="green">Already Converted into Finance</Badge>
        ) : (
          <Badge variant="amber">Pending Finance Conversion</Badge>
        )}
      </div>

      {/* Bill Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="This Bill Paid Amount"
          value={rupee(entry.amount)}
          sub={extractMealPayFromNotes(entry.notes || "").cleanNotes || "Customer payment"}
          tone="green"
        />
        <StatCard
          label="Total Package Value"
          value={rupee(payment.total_amount)}
          sub={`Paid so far: ${rupee(payment.paid_amount)} · Bal: ${rupee(payment.balance_amount)}`}
          tone="default"
        />
        <StatCard
          label="Plan & Boxes"
          value={`${initialBoxes} boxes`}
          sub={
            sub
              ? `${sub.type === "package" ? "Package" : "Trial"} · ${sub.duration_days}d · ${ddmmyyyy(sub.start_date)} → ${ddmmyyyy(sub.end_date)}`
              : payment.kind
          }
          tone="default"
        />
        <StatCard
          label="Active Meal Slots"
          value={sub?.meals.map((m) => m.meal).join(" · ") || "—"}
          sub={sub?.schedule === "mon_to_fri" ? "Mon–Fri" : "Mon–Sat"}
          tone="default"
        />
      </div>

      {/* Breakfast / Lunch / Dinner Meal Breakdown */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Utensils className="w-4 h-4 text-emerald-700" />
            <h3 className="text-base font-bold text-slate-900">
              Meal Slot Breakdown — Breakfast / Lunch / Dinner
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Total Paid in This Bill: {rupee(entry.amount)}
          </span>
        </div>

        {mealBreakdown.slots.length === 0 ? (
          <p className="text-sm text-slate-500">
            No meal slot breakdown attached to this payment record. Total paid amount is{" "}
            <span className="font-bold text-slate-900">{rupee(entry.amount)}</span>.
          </p>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-3">
              {(["Breakfast", "Lunch", "Dinner"] as const).map((slotName) => {
                const slot = mealBreakdown.slots.find((s) => s.meal === slotName);
                return (
                  <div
                    key={slotName}
                    className={cn(
                      "rounded-2xl border p-4 space-y-2",
                      slot
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-slate-200 bg-slate-50/60 opacity-65"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-extrabold text-slate-900">
                        {slotName}
                      </span>
                      {slot ? (
                        <Badge variant="green">{slot.boxes} boxes</Badge>
                      ) : (
                        <Badge variant="neutral">Not in plan</Badge>
                      )}
                    </div>
                    {slot ? (
                      <>
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="text-xs text-slate-500">
                            This Bill Amount
                          </span>
                          <span className="text-lg font-extrabold text-emerald-700">
                            {rupee(slot.paidShare)}
                          </span>
                        </div>
                        <div className="border-t border-emerald-200/70 pt-2 text-[11px] text-slate-600 space-y-1">
                          <div className="flex justify-between">
                            <span>Full Plan ({slot.meal})</span>
                            <span className="font-semibold">
                              {rupee(slot.slotPlanAmount)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Avg Rate / Box</span>
                            <span className="font-semibold">
                              {rupee(slot.unitRatePerBox)}/box
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Avg Food Cost / Box</span>
                            <span className="font-semibold">
                              {rupee(slot.foodPerBox)}/box
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-400 py-3">
                        ₹0.00 (Not subscribed)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Dashboard Allocation Preview */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-700" />
            <h3 className="text-base font-bold text-slate-900">
              Dashboard Allocation Preview
            </h3>
            {autoSplit.isPartialPayment && (
              <Badge variant="amber">
                Pro-Rata Partial ({Math.round(autoSplit.paidRatio * 100)}%)
              </Badge>
            )}
          </div>
          {otherPriorAllocs.length > 0 && (
            <Badge variant="neutral">
              Includes {otherPriorAllocs.length} prior converted bill(s)
            </Badge>
          )}
        </div>

        <div className="grid gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Full Bill &amp; Plan Days
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">
              {rupee(fullBillAmount)} · {totalPlanDays} days
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Amount Paid Now
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-emerald-700">
              {rupee(entry.amount)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Remaining Balance (Pending)
            </div>
            <div
              className={cn(
                "mt-0.5 text-sm font-extrabold",
                remainingPendingBalance > 0 ? "text-amber-700" : "text-emerald-700"
              )}
            >
              {rupee(remainingPendingBalance)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Days Covered by This Payment
            </div>
            <div className="mt-0.5 text-sm font-extrabold text-primary">
              ~{autoSplit.paidDaysCovered} / {totalPlanDays} days
              <span className="ml-1 text-[11px] font-semibold text-slate-500">
                (~{autoSplit.paidBoxesCovered} / {initialBoxes} boxes)
              </span>
            </div>
          </div>
        </div>

        <EditableAllocationPreview
          boxes={autoSplit.isPartialPayment ? autoSplit.paidBoxesCovered : initialBoxes}
          targetAmount={Number(entry.amount || 0)}
          autoSplit={autoSplit}
          foodOpenPct={data.settings.foodOpenPct}
          foodReservePct={data.settings.foodReservePct}
          productRate={productRate}
          deliveryRate={deliveryRate}
          kitchenRate={kitchenRate}
          profitRate={profitRate}
          onRatesChange={(next) => {
            setProductRate(next.productRate);
            setDeliveryRate(next.deliveryRate);
            setKitchenRate(next.kitchenRate);
            setProfitRate(next.profitRate);
          }}
          value={customAlloc}
          onChange={setCustomAlloc}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Clicking <span className="font-bold text-slate-700">Convert into Finance</span> sends these exact split amounts to Food 70/30, Kitchen, Product, Delivery & Profit dashboards.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onBack} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleConvert} disabled={saving}>
              {saving
                ? "Converting..."
                : converted
                  ? "Update Finance Allocation"
                  : "Convert into Finance"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
