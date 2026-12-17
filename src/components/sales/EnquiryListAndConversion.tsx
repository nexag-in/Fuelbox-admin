import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRightCircle, Calendar, Filter, Search } from "lucide-react";
import {
  calculatePaymentSplit,
  defaultProfitPerBox,
  PAYMENT_METHODS,
  rupee,
  type CustomAllocationOverride,
} from "@/lib/finance";
import {
  EditableAllocationPreview,
  sumAllocation,
} from "@/components/shared/EditableAllocationPreview";
import { forecastKeyRawMaterials } from "@/lib/scaling";
import {
  addDays,
  computeEndDate,
  ddmmyyyy,
  todayISO,
  type MealSlot,
  type Schedule,
} from "@/lib/schedule";
import {
  convertEnquiryToClient,
  type EnquiryRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "../ui";

type DatePreset = "all" | "today" | "yesterday" | "week" | "month" | "custom";

export function EnquiryListAndConversion({
  data,
  onConverted,
}: {
  data: TfbData;
  onConverted?: (clientId: string) => void;
}) {
  const [preset, setPreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState(addDays(todayISO(), -7));
  const [customTo, setCustomTo] = useState(todayISO());
  const [search, setSearch] = useState("");
  const [selectedEnquiry, setSelectedEnquiry] = useState<EnquiryRecord | null>(
    null
  );

  const today = todayISO();
  const currentMonthPrefix = today.slice(0, 7);

  const filtered = useMemo(() => {
    const yesterday = addDays(today, -1);
    const weekStart = addDays(today, -6);
    return data.enquiries.filter((e) => {
      const d = e.created_at.slice(0, 10);
      if (preset === "today" && d !== today) return false;
      if (preset === "yesterday" && d !== yesterday) return false;
      if (preset === "week" && (d < weekStart || d > today)) return false;
      if (preset === "month" && !d.startsWith(currentMonthPrefix)) return false;
      if (preset === "custom" && (d < customFrom || d > customTo)) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !e.name.toLowerCase().includes(q) &&
          !e.phone.toLowerCase().includes(q) &&
          !e.lead_source.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [data.enquiries, preset, customFrom, customTo, search, today, currentMonthPrefix]);

  const totalCount = data.enquiries.length;
  const monthCount = data.enquiries.filter((e) =>
    e.created_at.slice(0, 7) === currentMonthPrefix
  ).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            Overall Enquiries
          </div>
          <div className="mt-1 text-2xl font-bold">{totalCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            Current Month Enquiries
          </div>
          <div className="mt-1 text-2xl font-bold text-primary">{monthCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            Pending Conversion
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700">
            {data.enquiries.filter((e) => e.status !== "converted").length}
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="mr-1 h-4 w-4 text-muted-foreground" />
            {(
              [
                ["all", "All"],
                ["today", "Today"],
                ["yesterday", "Yesterday"],
                ["week", "This Week"],
                ["month", "This Month"],
                ["custom", "Custom Range"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPreset(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  preset === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, source..."
              className="w-full rounded-xl border bg-card py-1.5 pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        {preset === "custom" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
            <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
            <span>From:</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-lg border px-2 py-1"
            />
            <span>To:</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-lg border px-2 py-1"
            />
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/60 text-xs uppercase text-muted-foreground">
                <th className="p-3">Date</th>
                <th className="p-3">Lead & Source</th>
                <th className="p-3">Goal & Target</th>
                <th className="p-3">Quoted Plan</th>
                <th className="p-3">Quoted Price</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-sm text-muted-foreground"
                  >
                    No enquiries yet. Create a quotation from New Lead to log one here.
                  </td>
                </tr>
              ) : (
                filtered.map((enq) => (
                  <tr key={enq.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3 text-xs text-muted-foreground">
                      {ddmmyyyy(enq.created_at.slice(0, 10))}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold">{enq.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {enq.phone} · {enq.lead_source}
                        {enq.lead_source_detail ? ` (${enq.lead_source_detail})` : ""}
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-medium">{enq.goal}</div>
                      <div className="text-muted-foreground">
                        {enq.target_protein}g P · {enq.target_calories} kcal
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-semibold capitalize">
                        {enq.plan_type} ({enq.duration_days}d)
                      </div>
                      <div className="text-muted-foreground">
                        {enq.meals.map((m) => m.meal).join(", ")}
                      </div>
                    </td>
                    <td className="p-3 font-bold text-primary">
                      {rupee(enq.final_total_price)}
                    </td>
                    <td className="p-3">
                      {enq.status === "converted" ? (
                        <Badge variant="green">Converted</Badge>
                      ) : (
                        <Badge variant="amber">Quoted</Badge>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {enq.status !== "converted" ? (
                        <Button
                          size="sm"
                          onClick={() => setSelectedEnquiry(enq)}
                        >
                          <ArrowRightCircle className="h-3.5 w-3.5" /> Convert / Upgrade
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Active Client
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedEnquiry && (
        <ConvertEnquiryModal
          enquiry={selectedEnquiry}
          data={data}
          onClose={() => setSelectedEnquiry(null)}
          onConverted={(cid) => {
            setSelectedEnquiry(null);
            onConverted?.(cid);
          }}
        />
      )}
    </div>
  );
}

function ConvertEnquiryModal({
  enquiry,
  data,
  onClose,
  onConverted,
}: {
  enquiry: EnquiryRecord;
  data: TfbData;
  onClose: () => void;
  onConverted: (clientId: string) => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [planType, setPlanType] = useState<"trial" | "package">(
    enquiry.plan_type
  );
  const [confirmedMeals, setConfirmedMeals] = useState<MealSlot[]>(
    enquiry.meals
  );
  const [schedule, setSchedule] = useState<Schedule>(enquiry.schedule);
  const [durationDays, setDurationDays] = useState<number>(
    enquiry.duration_days
  );
  const [startDate, setStartDate] = useState(todayISO());
  const [address, setAddress] = useState(enquiry.address || "");

  const suggestedTotal = useMemo(() => {
    const ratio =
      (confirmedMeals.length * durationDays) /
      Math.max(1, enquiry.meals.length * enquiry.duration_days);
    return Math.round(enquiry.final_total_price * ratio);
  }, [confirmedMeals.length, durationDays, enquiry]);

  const [totalAmount, setTotalAmount] = useState<number>(suggestedTotal);
  const [paidAmount, setPaidAmount] = useState<number>(suggestedTotal);
  const [method, setMethod] = useState<string>("UPI");
  const [dueDate, setDueDate] = useState<string>(addDays(todayISO(), 5));
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(
      enquiry.custom_meal_targets?.customAllocation ?? null
    );

  const endDate = computeEndDate(startDate, durationDays, schedule);
  const balanceAmount = Math.max(0, totalAmount - paidAmount);
  const boxes = durationDays * Math.max(1, confirmedMeals.length);
  const profitRate = defaultProfitPerBox(confirmedMeals.length, data.settings);

  const splitPreview = calculatePaymentSplit({
    amountPaid: paidAmount,
    totalBoxes: boxes,
    productRate: enquiry.product_cost_per_box || data.settings.productPerBox,
    deliveryRate: enquiry.delivery_cost_per_box || data.settings.deliveryPerBox,
    profitRate,
    foodOpenPct: data.settings.foodOpenPct,
    foodReservePct: data.settings.foodReservePct,
  });

  const rawForecast = forecastKeyRawMaterials({
    scaledMenu: enquiry.scaled_menu,
    selectedMeals: confirmedMeals.map(
      (m) => m.meal.toLowerCase() as "breakfast" | "lunch" | "dinner"
    ),
    durationDays,
    schedule,
  });

  function toggleConfirmedMeal(slot: MealSlot) {
    setCustomAllocation(null);
    setConfirmedMeals((prev) => {
      const exists = prev.some((m) => m.meal === slot.meal);
      if (exists) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m.meal !== slot.meal);
      }
      return [...prev, slot];
    });
  }

  async function handleConfirm() {
    if (!address.trim()) {
      toast.error("Please enter delivery address before activating client.");
      return;
    }
    if (
      paidAmount > 0 &&
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - paidAmount) > 1
    ) {
      toast.error(
        `Allocated total (${rupee(sumAllocation(customAllocation))}) must match Paid Now (${rupee(paidAmount)}). Click "Split Remaining to Food" or adjust.`
      );
      return;
    }
    setBusy(true);
    try {
      const client = await convertEnquiryToClient({
        enquiry,
        settings: data.settings,
        planType,
        meals: confirmedMeals,
        schedule,
        durationDays,
        startDate,
        address: address.trim(),
        totalAmount,
        paidAmount,
        method,
        dueDate: balanceAmount > 0 ? dueDate : null,
        productRate: enquiry.product_cost_per_box || data.settings.productPerBox,
        deliveryRate: enquiry.delivery_cost_per_box || data.settings.deliveryPerBox,
        profitRate,
        customAllocation,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Converted ${enquiry.name} (${client.code}) & split funds in Supabase!`
      );
      onConverted(client.id);
    } catch (e: any) {
      toast.error(e.message || "Conversion failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Convert / Upgrade: ${enquiry.name}`}
      subtitle="Select confirmed meals & enter payment to trigger automatic 70/30 + waterfall split"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Convert To
            </label>
            <select
              value={planType}
              onChange={(e) => {
                const t = e.target.value as "trial" | "package";
                setPlanType(t);
                if (t === "trial") {
                  setDurationDays(5);
                  setSchedule("mon_to_fri");
                } else {
                  setDurationDays(26);
                  setSchedule("mon_to_sat");
                }
                setCustomAllocation(null);
              }}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm font-semibold"
            >
              <option value="trial">Trial Plan</option>
              <option value="package">Package</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Duration (Days)
            </label>
            <input
              type="number"
              min={1}
              max={26}
              value={durationDays}
              onChange={(e) => {
                setDurationDays(Number(e.target.value) || 1);
                setCustomAllocation(null);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Start Date → End Date
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border px-2.5 py-1.5 text-xs"
              />
              <span className="shrink-0 text-xs font-semibold text-primary">
                → {ddmmyyyy(endDate)}
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-muted-foreground">
            Confirmed Meals Client Paid For
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {(["Breakfast", "Lunch", "Dinner"] as const).map((mealName) => {
              const slot = enquiry.meals.find((m) => m.meal === mealName) ?? {
                meal: mealName,
                time:
                  mealName === "Breakfast"
                    ? "07:30 AM"
                    : mealName === "Lunch"
                      ? "12:30 PM"
                      : "07:30 PM",
              };
              const active = confirmedMeals.some((m) => m.meal === mealName);
              return (
                <button
                  key={mealName}
                  type="button"
                  onClick={() => toggleConfirmedMeal(slot)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground"
                  }`}
                >
                  {mealName} ({slot.time})
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-muted-foreground">
            Delivery Address *
          </label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Full delivery address"
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Total Amount (₹)
            </label>
            <input
              type="number"
              value={totalAmount}
              onChange={(e) => setTotalAmount(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Paid Now (₹)
            </label>
            <input
              type="number"
              value={paidAmount}
              onChange={(e) => {
                setPaidAmount(Number(e.target.value) || 0);
                setCustomAllocation(null);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 font-semibold text-emerald-700"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Balance (₹)
            </label>
            <div className="mt-1 rounded-xl border bg-muted/50 px-3 py-2 font-bold text-amber-700">
              {rupee(balanceAmount)}
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Method
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>

        {balanceAmount > 0 && (
          <div className="w-48">
            <label className="text-xs font-semibold text-muted-foreground">
              Balance Due Date
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5 text-xs"
            />
          </div>
        )}

        <EditableAllocationPreview
          boxes={boxes}
          targetAmount={paidAmount}
          autoSplit={splitPreview}
          foodOpenPct={data.settings.foodOpenPct}
          foodReservePct={data.settings.foodReservePct}
          value={customAllocation}
          onChange={setCustomAllocation}
        >
          <div className="flex flex-wrap gap-4">
            <span>
              Plan Raw Material Forecast: <strong>Chicken {rawForecast.chickenKg} kg</strong>
            </span>
            <span>
              <strong>Paneer {rawForecast.paneerKg} kg</strong>
            </span>
            <span>
              <strong>Soya {rawForecast.soyaKg} kg</strong>
            </span>
            <span>
              <strong>Eggs {rawForecast.eggsPcs} pcs</strong>
            </span>
          </div>
        </EditableAllocationPreview>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={busy}>
            Activate Client & Split Funds
          </Button>
        </div>
      </div>
    </Modal>
  );
}
