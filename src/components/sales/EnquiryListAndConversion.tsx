import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRightCircle,
  Calendar,
  Download,
  Edit3,
  Filter,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { MealWisePaymentSection } from "@/components/shared/MealWisePaymentSection";
import {
  calculateSlotPlanDefaults,
  getActiveMealNames,
  sumMealPaymentMap,
  type MealSlotPayMap,
} from "@/lib/meal-payment";
import { DAYS_OF_WEEK, MEAL_LABEL_MAP, type MealType } from "@/lib/master-menu";
import {
  downloadClientQuotationPdf,
  downloadCustomerStickersPdf,
} from "@/lib/pdf-export";
import {
  ACTIVITY_OPTIONS,
  adaptMenuForDiet,
  buildScaledSixDayMenu,
  calculateScaledPricing,
  calculateThreeTierPlanMatrix,
  forecastKeyRawMaterials,
  scaleMealToTarget,
  type ActivityLevel,
  type DietPreference,
  type Goal,
  type ScaledMeal,
} from "@/lib/scaling";
import {
  addDays,
  computeEndDate,
  dailyPlannedBoxes,
  ddmmyyyy,
  DEFAULT_MEAL_SLOTS,
  todayISO,
  type MealSlot,
  type Schedule,
} from "@/lib/schedule";
import {
  convertEnquiryToClient,
  deleteEnquiry,
  updateEnquiry,
  type EnquiryRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "../ui";

type DatePreset = "all" | "today" | "yesterday" | "week" | "month" | "custom";

function resolveEnquiryScaledMenu(
  enq: EnquiryRecord,
  data: TfbData
): ScaledMeal[] {
  const selectedMeals = (enq.meals || []).map(
    (m) => m.meal.toLowerCase() as MealType
  );
  if (enq.scaled_menu && enq.scaled_menu.length > 0) {
    return enq.scaled_menu;
  }
  const dietPref =
    (enq.custom_meal_targets?.dietPreference as DietPreference) || "Non-Veg";
  return buildScaledSixDayMenu(
    {
      selectedMeals:
        selectedMeals.length > 0 ? selectedMeals : ["breakfast", "lunch", "dinner"],
      dailyTarget: {
        protein: enq.target_protein || 0,
        carbs: enq.target_carbs || 0,
        fat: enq.target_fat || 0,
        fiber: enq.target_fiber || 0,
        calories: enq.target_calories || 0,
      },
      customize: enq.split_mode === "custom",
      goal: (enq.goal as Goal) || "Weight Loss",
      dietPreference: dietPref,
      customTargets: enq.custom_meal_targets || {},
    },
    data.masterMenu
  );
}

function resolveEnquiryMealBoxCounts(
  enq: EnquiryRecord
): Partial<Record<MealType, number>> | undefined {
  if (enq.custom_meal_targets?.customerType !== "box") return undefined;
  const counts: Partial<Record<MealType, number>> = {};
  for (const sl of enq.meals || []) {
    const k = sl.meal.toLowerCase() as MealType;
    counts[k] = Math.max(1, Math.round(sl.boxes || 1));
  }
  return counts;
}

export function EnquiryListAndConversion({
  data,
  onConverted,
  onEditEnquiry,
}: {
  data: TfbData;
  onConverted?: (clientId: string) => void;
  onEditEnquiry?: (enquiry: EnquiryRecord) => void;
}) {
  const qc = useQueryClient();
  const [preset, setPreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState(addDays(todayISO(), -7));
  const [customTo, setCustomTo] = useState(todayISO());
  const [search, setSearch] = useState("");
  const [selectedEnquiry, setSelectedEnquiry] = useState<EnquiryRecord | null>(
    null
  );
  const [editingEnquiry, setEditingEnquiry] = useState<EnquiryRecord | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<EnquiryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDownloadEnquiryQuotation(enq: EnquiryRecord) {
    try {
      const selectedMeals = (enq.meals || []).map(
        (m) => m.meal.toLowerCase() as MealType
      );
      const dietPref =
        (enq.custom_meal_targets?.dietPreference as DietPreference) || "Non-Veg";
      const menuForPdf = resolveEnquiryScaledMenu(enq, data);
      const matrix = calculateThreeTierPlanMatrix({
        scaledMenu: menuForPdf,
        selectedMeals:
          selectedMeals.length > 0 ? selectedMeals : ["breakfast", "lunch", "dinner"],
        trialDays: enq.plan_type === "trial" ? enq.duration_days || 6 : 6,
        productPerBox: enq.product_cost_per_box || data.settings.productPerBox,
        profitPerBox: enq.profit_per_box || 100,
        deliveryPerBox: enq.delivery_cost_per_box || data.settings.deliveryPerBox,
        discountType: enq.discount_type || "none",
        discountValue: enq.discount_value || 0,
      });
      await downloadClientQuotationPdf({
        customerName: enq.name,
        age: 25,
        heightCm: enq.height_cm ?? 0,
        weightKg: enq.weight_kg ?? 0,
        phone: enq.phone,
        address: enq.address,
        location: String(enq.custom_meal_targets?.location || ""),
        goal: (enq.goal as Goal) || "Weight Loss",
        dietPreference: dietPref,
        selectedMeals:
          selectedMeals.length > 0 ? selectedMeals : ["breakfast", "lunch", "dinner"],
        planMatrix: matrix,
      });
      toast.success(`Downloaded quotation PDF for ${enq.name}.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to generate quotation PDF");
    }
  }

  async function handleDownloadEnquiryStickers(enq: EnquiryRecord) {
    try {
      const menuForStickers = resolveEnquiryScaledMenu(enq, data);
      const mealBoxCounts = resolveEnquiryMealBoxCounts(enq);
      await downloadCustomerStickersPdf({
        customerName: enq.name,
        phone: enq.phone,
        goal: enq.goal,
        scaledMenu: menuForStickers,
        meals: enq.meals,
        mealBoxCounts,
        schedule: enq.schedule,
      });
      toast.success(`Downloaded stickers PDF for ${enq.name}.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to generate stickers PDF");
    }
  }

  async function confirmDeleteEnquiry() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteEnquiry(deleteTarget);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Deleted enquiry for ${deleteTarget.name}.`);
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e.message || "Failed to delete enquiry");
    } finally {
      setDeleting(false);
    }
  }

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
                    <td className="p-4 text-xs text-muted-foreground">
                      {ddmmyyyy(enq.created_at.slice(0, 10))}
                    </td>
                    <td className="p-4">
                      <div className="font-semibold">{enq.name}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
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
                        {enq.plan_type} ({enq.duration_days}d ·{" "}
                        {enq.schedule === "mon_to_fri" ? "Mon–Fri" : "Mon–Sat"})
                      </div>
                      <div className="text-muted-foreground">
                        {enq.meals.map((m) => m.meal).join(", ")}
                      </div>
                      {(() => {
                        const enqStart =
                          (enq.custom_meal_targets?.preferredStartDate as string) ||
                          enq.created_at.slice(0, 10);
                        const enqEnd = computeEndDate(
                          enqStart,
                          enq.duration_days,
                          enq.schedule
                        );
                        return (
                          <div className="mt-0.5 text-[11px] font-medium text-primary">
                            {ddmmyyyy(enqStart)} → {ddmmyyyy(enqEnd)}
                          </div>
                        );
                      })()}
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
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadEnquiryQuotation(enq)}
                          title="Download Quotation PDF"
                        >
                          <Download className="h-3.5 w-3.5" /> Quotation
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadEnquiryStickers(enq)}
                          title="Download Stickers PDF"
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Stickers
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (onEditEnquiry) {
                              onEditEnquiry(enq);
                            } else {
                              setEditingEnquiry(enq);
                            }
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setDeleteTarget(enq)}
                          title="Delete Enquiry"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        {enq.status !== "converted" ? (
                          <Button
                            size="sm"
                            onClick={() => setSelectedEnquiry(enq)}
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5" /> Convert / Upgrade
                          </Button>
                        ) : (
                          <span className="px-1 text-xs text-muted-foreground">
                            Active Client
                          </span>
                        )}
                      </div>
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
          onEditEnquiry={onEditEnquiry}
          onDownloadQuotation={() =>
            handleDownloadEnquiryQuotation(selectedEnquiry)
          }
          onDownloadStickers={() =>
            handleDownloadEnquiryStickers(selectedEnquiry)
          }
          onConverted={(cid) => {
            setSelectedEnquiry(null);
            onConverted?.(cid);
          }}
        />
      )}

      {editingEnquiry && (
        <EditEnquiryModal
          enquiry={editingEnquiry}
          data={data}
          onClose={() => setEditingEnquiry(null)}
        />
      )}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete Enquiry: ${deleteTarget?.name ?? ""}`}
        subtitle="Permanent removal from Enquiries list"
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-950">
            <p className="font-semibold">
              Are you sure you want to permanently delete the enquiry for{" "}
              {deleteTarget?.name}?
            </p>
            {deleteTarget?.status === "converted" && (
              <p className="mt-1 text-xs text-rose-800">
                Note: The converted client profile will stay intact; only this enquiry entry is deleted.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={confirmDeleteEnquiry}
              disabled={deleting}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Enquiry
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ConvertEnquiryModal({
  enquiry,
  data,
  onClose,
  onConverted,
  onEditEnquiry,
  onDownloadQuotation,
  onDownloadStickers,
}: {
  enquiry: EnquiryRecord;
  data: TfbData;
  onClose: () => void;
  onConverted: (clientId: string) => void;
  onEditEnquiry?: (enquiry: EnquiryRecord) => void;
  onDownloadQuotation?: () => void;
  onDownloadStickers?: () => void;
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
  const [startDate, setStartDate] = useState(
    (enquiry.custom_meal_targets?.preferredStartDate as string) || todayISO()
  );
  const [address, setAddress] = useState(enquiry.address || "");

  const [productRate, setProductRate] = useState<number>(
    enquiry.product_cost_per_box || data.settings.productPerBox
  );
  const [kitchenRate, setKitchenRate] = useState<number>(
    enquiry.kitchen_cost_per_box ??
      Number(enquiry.custom_meal_targets?.kitchenPerBox ?? data.settings.kitchenPerBox ?? 5)
  );
  const [deliveryRate, setDeliveryRate] = useState<number>(
    enquiry.delivery_cost_per_box || data.settings.deliveryPerBox
  );
  const [profitRate, setProfitRate] = useState<number>(
    enquiry.profit_per_box ||
      defaultProfitPerBox(enquiry.meals.length, data.settings)
  );

  // Merge stored scaled_menu with adapted masterMenu fallback in case user toggles on an unquoted meal slot
  const effectiveMenuForCalc = useMemo<ScaledMeal[]>(() => {
    const adapted = adaptMenuForDiet(
      data.masterMenu,
      (enquiry.custom_meal_targets?.dietPreference as DietPreference) || "Non-Veg"
    );
    const allMeals: MealType[] = ["breakfast", "lunch", "dinner"];
    return DAYS_OF_WEEK.flatMap((day) =>
      allMeals.map((mealKey) => {
        const saved = (enquiry.scaled_menu || []).find(
          (m) => m.day === day && m.meal === mealKey
        );
        if (saved) return saved;
        const fallbackBase = adapted.find(
          (m) => m.day === day && m.meal === mealKey
        );
        if (!fallbackBase) return null;
        return scaleMealToTarget(
          fallbackBase,
          {
            protein: Math.round((enquiry.target_protein / 3) * 10) / 10,
            calories: Math.round(enquiry.target_calories / 3),
          },
          enquiry.goal as Goal,
          enquiry.split_mode === "custom"
        );
      })
    ).filter((x): x is ScaledMeal => Boolean(x));
  }, [data.masterMenu, enquiry]);

  const isBoxType = enquiry.custom_meal_targets?.customerType === "box";
  const boxCountsMap = useMemo(() => {
    if (!isBoxType) return undefined;
    const map: Partial<Record<MealType, number>> = {};
    for (const sl of confirmedMeals) {
      map[sl.meal.toLowerCase() as MealType] = Math.max(1, sl.boxes || 1);
    }
    return map;
  }, [isBoxType, confirmedMeals]);
  const storedTotalBoxes = isBoxType
    ? Number(enquiry.custom_meal_targets?.totalBoxes) || undefined
    : undefined;

  function computePricingTotal(
    mealsList: MealSlot[],
    daysVal: number,
    schedVal: Schedule,
    prodVal: number,
    delVal: number,
    profVal: number,
    kitVal: number = kitchenRate
  ) {
    const counts: Partial<Record<MealType, number>> | undefined = isBoxType
      ? Object.fromEntries(
          mealsList.map((sl) => [
            sl.meal.toLowerCase() as MealType,
            Math.max(1, sl.boxes || 1),
          ])
        )
      : undefined;
    return calculateScaledPricing({
      scaledMenu: effectiveMenuForCalc,
      selectedMeals: mealsList.map(
        (m) => m.meal.toLowerCase() as MealType
      ),
      durationDays: Math.max(1, daysVal),
      schedule: schedVal,
      productPerBox: prodVal,
      kitchenPerBox: kitVal,
      profitPerBox: profVal,
      deliveryPerBox: delVal,
      discountType: enquiry.discount_type || "none",
      discountValue: enquiry.discount_value || 0,
      mealBoxCounts: counts,
      totalBoxesOverride:
        storedTotalBoxes &&
        daysVal === enquiry.duration_days &&
        mealsList.length === enquiry.meals.length
          ? storedTotalBoxes
          : undefined,
    });
  }

  const livePricing = useMemo(
    () =>
      computePricingTotal(
        confirmedMeals,
        durationDays,
        schedule,
        productRate,
        deliveryRate,
        profitRate,
        kitchenRate
      ),
    [
      confirmedMeals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      profitRate,
      kitchenRate,
      effectiveMenuForCalc,
    ]
  );

  const calculatedMealDefaults = useMemo(
    () =>
      calculateSlotPlanDefaults({
        scaledMenu: effectiveMenuForCalc,
        meals: confirmedMeals,
        durationDays,
        schedule,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        discountType: enquiry.discount_type || "none",
        discountValue: enquiry.discount_value || 0,
        totalBoxesOverride:
          storedTotalBoxes &&
          durationDays === enquiry.duration_days &&
          confirmedMeals.length === enquiry.meals.length
            ? storedTotalBoxes
            : undefined,
      }),
    [
      effectiveMenuForCalc,
      confirmedMeals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      enquiry.discount_type,
      enquiry.discount_value,
      enquiry.duration_days,
      enquiry.meals.length,
      storedTotalBoxes,
    ]
  );

  const [mealPaymentPlan, setMealPaymentPlan] = useState<MealSlotPayMap>(() => {
    const active = getActiveMealNames(enquiry.meals);
    const storedPlan = enquiry.custom_meal_targets?.mealPaymentPlan as
      | MealSlotPayMap
      | undefined;
    const initialDefaults = calculateSlotPlanDefaults({
      scaledMenu: effectiveMenuForCalc,
      meals: enquiry.meals,
      durationDays: enquiry.duration_days,
      schedule: enquiry.schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      discountType: enquiry.discount_type || "none",
      discountValue: enquiry.discount_value || 0,
      totalBoxesOverride: storedTotalBoxes,
    });
    const out: MealSlotPayMap = {};
    for (const mn of active) {
      const slotTotal = Number(
        storedPlan?.[mn]?.total ?? initialDefaults[mn] ?? 0
      );
      out[mn] = {
        total: slotTotal,
        paid: Number(storedPlan?.[mn]?.paid ?? slotTotal),
      };
    }
    return out;
  });
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [method, setMethod] = useState<string>("UPI");
  const [dueDate, setDueDate] = useState<string>(addDays(todayISO(), 5));
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(
      enquiry.custom_meal_targets?.customAllocation ?? null
    );

  const activeMealNames = useMemo(
    () => getActiveMealNames(confirmedMeals),
    [confirmedMeals]
  );
  const {
    totalAmount,
    paidAmount,
    balanceAmount,
  } = useMemo(
    () => sumMealPaymentMap(activeMealNames, mealPaymentPlan),
    [activeMealNames, mealPaymentPlan]
  );

  function syncPriceFromParams(
    nextMeals: MealSlot[],
    nextDuration: number,
    nextSched: Schedule,
    nextProd: number,
    nextDel: number,
    nextProf: number,
    nextKit: number = kitchenRate
  ) {
    const nextMealTotals = calculateSlotPlanDefaults({
      scaledMenu: effectiveMenuForCalc,
      meals: nextMeals,
      durationDays: nextDuration,
      schedule: nextSched,
      productRate: nextProd,
      deliveryRate: nextDel,
      kitchenRate: nextKit,
      profitRate: nextProf,
      discountType: enquiry.discount_type || "none",
      discountValue: enquiry.discount_value || 0,
      totalBoxesOverride:
        storedTotalBoxes &&
        nextDuration === enquiry.duration_days &&
        nextMeals.length === enquiry.meals.length
          ? storedTotalBoxes
          : undefined,
    });
    setMealPaymentPlan((prev) => {
      const next: MealSlotPayMap = {};
      for (const mn of getActiveMealNames(nextMeals)) {
        const t = Number(nextMealTotals[mn] ?? 0);
        next[mn] = {
          total: t,
          paid: paidManuallyEdited ? Number(prev[mn]?.paid ?? 0) : t,
        };
      }
      return next;
    });
    setCustomAllocation(null);
  }

  const endDate = computeEndDate(startDate, durationDays, schedule);
  const boxes =
    storedTotalBoxes &&
    durationDays === enquiry.duration_days &&
    confirmedMeals.length === enquiry.meals.length
      ? storedTotalBoxes
      : durationDays * Math.max(1, dailyPlannedBoxes(confirmedMeals));

  const splitPreview = calculatePaymentSplit({
    amountPaid: paidAmount,
    totalBoxes: boxes,
    productRate,
    deliveryRate,
    kitchenRate,
    profitRate,
    foodOpenPct: data.settings.foodOpenPct,
    foodReservePct: data.settings.foodReservePct,
  });

  const rawForecast = forecastKeyRawMaterials({
    scaledMenu: effectiveMenuForCalc,
    selectedMeals: confirmedMeals.map(
      (m) => m.meal.toLowerCase() as "breakfast" | "lunch" | "dinner"
    ),
    durationDays,
    schedule,
  });

  function toggleConfirmedMeal(slot: MealSlot) {
    const exists = confirmedMeals.some((m) => m.meal === slot.meal);
    if (exists && confirmedMeals.length === 1) return;
    const nextMeals = exists
      ? confirmedMeals.filter((m) => m.meal !== slot.meal)
      : [...confirmedMeals, slot];
    setConfirmedMeals(nextMeals);
    syncPriceFromParams(
      nextMeals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      profitRate
    );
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
        totalBoxesOverride:
          storedTotalBoxes &&
          durationDays === enquiry.duration_days &&
          confirmedMeals.length === enquiry.meals.length
            ? storedTotalBoxes
            : undefined,
        address: address.trim(),
        totalAmount,
        paidAmount,
        method,
        dueDate: balanceAmount > 0 ? dueDate : null,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        customAllocation,
        mealPaymentPlan,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Converted ${enquiry.name} (${client.code}) — payment queued in Finance → Convert!`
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {enquiry.phone} · {enquiry.goal}
            {isBoxType ? " · Box Type Customer" : ""}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {onDownloadQuotation && (
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={onDownloadQuotation}
              >
                <Download className="h-3.5 w-3.5" /> Quotation
              </Button>
            )}
            {onDownloadStickers && (
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={onDownloadStickers}
              >
                <Sparkles className="h-3.5 w-3.5" /> Stickers
              </Button>
            )}
            {onEditEnquiry && (
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  onClose();
                  onEditEnquiry(enquiry);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit
              </Button>
            )}
          </div>
        </div>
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
                const nextDays = t === "trial" ? 6 : 26;
                const nextSched: Schedule = nextDays <= 5 ? "mon_to_fri" : "mon_to_sat";
                setDurationDays(nextDays);
                setSchedule(nextSched);
                syncPriceFromParams(
                  confirmedMeals,
                  nextDays,
                  nextSched,
                  productRate,
                  deliveryRate,
                  profitRate
                );
              }}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm font-semibold"
            >
              <option value="trial">Trial Plan</option>
              <option value="package">Package</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Duration (Days) · Schedule
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                type="number"
                min={1}
                max={26}
                value={durationDays}
                onChange={(e) => {
                  const nextDays = Math.max(1, Math.min(26, Number(e.target.value) || 1));
                  const nextSched: Schedule = nextDays <= 22 ? "mon_to_fri" : "mon_to_sat";
                  setDurationDays(nextDays);
                  setSchedule(nextSched);
                  syncPriceFromParams(
                    confirmedMeals,
                    nextDays,
                    nextSched,
                    productRate,
                    deliveryRate,
                    profitRate
                  );
                }}
                className="w-20 rounded-xl border px-3 py-2 text-sm font-semibold"
              />
              <select
                value={schedule}
                onChange={(e) => {
                  const nextSched = e.target.value as Schedule;
                  setSchedule(nextSched);
                  syncPriceFromParams(
                    confirmedMeals,
                    durationDays,
                    nextSched,
                    productRate,
                    deliveryRate,
                    profitRate
                  );
                }}
                className="flex-1 rounded-xl border bg-card px-2 py-2 text-xs font-semibold"
              >
                <option value="mon_to_fri">Mon–Fri</option>
                <option value="mon_to_sat">Mon–Sat</option>
              </select>
            </div>
            <div className="mt-1 flex gap-1 text-[10px]">
              {[6, 22, 26].map((presetDays) => (
                <button
                  key={presetDays}
                  type="button"
                  onClick={() => {
                    const nextSched: Schedule =
                      presetDays === 22 ? "mon_to_fri" : "mon_to_sat";
                    setDurationDays(presetDays);
                    setSchedule(nextSched);
                    setPlanType(presetDays <= 6 ? "trial" : "package");
                    syncPriceFromParams(
                      confirmedMeals,
                      presetDays,
                      nextSched,
                      productRate,
                      deliveryRate,
                      profitRate
                    );
                  }}
                  className={`rounded border px-1.5 py-0.5 font-semibold ${
                    durationDays === presetDays
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {presetDays}d
                </button>
              ))}
            </div>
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

        <div className="rounded-xl border border-primary/20 bg-accent/30 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Live Plan Price ({boxes} boxes:{" "}
              {confirmedMeals.map((m) => m.meal).join(" + ")} · {durationDays}d):{" "}
              <strong className="text-primary">{rupee(livePricing.finalTotal)}</strong>
              {livePricing.discountAmount > 0 && (
                <span className="ml-1 text-amber-700">
                  (-{rupee(livePricing.discountAmount)} discount)
                </span>
              )}
            </span>
            {totalAmount !== livePricing.finalTotal && (
              <button
                type="button"
                onClick={() =>
                  syncPriceFromParams(
                    confirmedMeals,
                    durationDays,
                    schedule,
                    productRate,
                    deliveryRate,
                    profitRate
                  )
                }
                className="rounded border border-primary/40 bg-card px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10"
              >
                Reset to {rupee(livePricing.finalTotal)}
              </button>
            )}
          </div>
        </div>

        <MealWisePaymentSection
          meals={confirmedMeals}
          value={mealPaymentPlan}
          defaultTotals={calculatedMealDefaults}
          onChange={(next) => {
            const nextPaidSum = sumMealPaymentMap(activeMealNames, next).paidAmount;
            if (Math.abs(nextPaidSum - paidAmount) > 0.01) {
              setPaidManuallyEdited(true);
            }
            setMealPaymentPlan(next);
            setCustomAllocation(null);
          }}
          onResetTotals={() => {
            setMealPaymentPlan((prev) => {
              const next: MealSlotPayMap = {};
              for (const mn of activeMealNames) {
                next[mn] = {
                  total: Number(calculatedMealDefaults[mn] ?? 0),
                  paid: Number(prev[mn]?.paid ?? 0),
                };
              }
              return next;
            });
          }}
          title="Total & Paid Now — Breakfast / Lunch / Dinner (or Overall)"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Payment Method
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
          {balanceAmount > 0 && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Balance Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs space-y-2">
          <div className="font-semibold text-amber-900">
            Payment ({rupee(paidAmount)}) will be saved to Pending Bills — open{" "}
            <span className="font-bold">Finance → Convert</span> to review Breakfast / Lunch / Dinner amounts and click <span className="font-bold">Convert into Finance</span>.
          </div>
          <div className="flex flex-wrap gap-4 text-slate-700">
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
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={busy}>
            Activate Client
          </Button>
        </div>
      </div>
    </Modal>
  );
}


const ENQ_LEAD_SOURCES = [
  "Direct TFB Website",
  "Google",
  "Social Media",
  "Direct Shop Visit",
  "Gym",
  "Others",
] as const;

function normalizeEnqLeadSource(
  src?: string,
  detail?: string
): { leadSource: string; leadSourceDetail: string } {
  const s = (src || "").trim();
  const d = (detail || "").trim();
  if ((ENQ_LEAD_SOURCES as readonly string[]).includes(s)) {
    return { leadSource: s, leadSourceDetail: d };
  }
  if (/instagram|facebook|youtube|social/i.test(s)) {
    return { leadSource: "Social Media", leadSourceDetail: d || s };
  }
  if (s) {
    return { leadSource: "Others", leadSourceDetail: d ? `${s} (${d})` : s };
  }
  return { leadSource: "Direct TFB Website", leadSourceDetail: d };
}

function isEnqDetailRequired(src: string): boolean {
  return src === "Social Media" || src === "Gym" || src === "Others";
}

function EditEnquiryModal({
  enquiry,
  data,
  onClose,
}: {
  enquiry: EnquiryRecord;
  data: TfbData;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState(enquiry.name);
  const [phone, setPhone] = useState(enquiry.phone);
  const [address, setAddress] = useState(enquiry.address || "");
  const [heightCm, setHeightCm] = useState<number>(enquiry.height_cm ?? 170);
  const [weightKg, setWeightKg] = useState<number>(enquiry.weight_kg ?? 70);
  const [goal, setGoal] = useState<Goal>((enquiry.goal as Goal) || "Weight Loss");
  const [activity, setActivity] = useState<ActivityLevel>(
    (enquiry.activity as ActivityLevel) || ACTIVITY_OPTIONS[2].value
  );
  const initialLead = normalizeEnqLeadSource(
    enquiry.lead_source,
    enquiry.lead_source_detail
  );
  const [leadSource, setLeadSource] = useState<string>(initialLead.leadSource);
  const [leadSourceDetail, setLeadSourceDetail] = useState<string>(
    initialLead.leadSourceDetail
  );
  const [dietPreference, setDietPreference] = useState<DietPreference>(
    (enquiry.custom_meal_targets?.dietPreference as DietPreference) || "Non-Veg"
  );

  const [protein, setProtein] = useState<number>(enquiry.target_protein);
  const [carbs, setCarbs] = useState<number>(enquiry.target_carbs);
  const [fat, setFat] = useState<number>(enquiry.target_fat);
  const [fiber, setFiber] = useState<number>(enquiry.target_fiber);
  const [calories, setCalories] = useState<number>(enquiry.target_calories);
  const [splitMode, setSplitMode] = useState<string>(enquiry.split_mode || "equal_33");

  const [planType, setPlanType] = useState<"trial" | "package">(enquiry.plan_type);
  const [durationDays, setDurationDays] = useState<number>(enquiry.duration_days);
  const [schedule, setSchedule] = useState<Schedule>(enquiry.schedule);
  const [startDate, setStartDate] = useState<string>(
    (enquiry.custom_meal_targets?.preferredStartDate as string) ||
      enquiry.created_at.slice(0, 10) ||
      todayISO()
  );
  const calculatedEndDate = computeEndDate(startDate, durationDays, schedule);
  const [selectedMeals, setSelectedMeals] = useState<MealType[]>(
    enquiry.meals.length > 0
      ? enquiry.meals.map((m) => m.meal.toLowerCase() as MealType)
      : ["breakfast", "lunch", "dinner"]
  );
  const [mealTimes, setMealTimes] = useState<Record<MealType, string>>({
    breakfast:
      enquiry.meals.find((m) => m.meal === "Breakfast")?.time ||
      DEFAULT_MEAL_SLOTS.Breakfast,
    lunch:
      enquiry.meals.find((m) => m.meal === "Lunch")?.time ||
      DEFAULT_MEAL_SLOTS.Lunch,
    dinner:
      enquiry.meals.find((m) => m.meal === "Dinner")?.time ||
      DEFAULT_MEAL_SLOTS.Dinner,
  });

  const [avgFoodPerBox, setAvgFoodPerBox] = useState<number>(enquiry.avg_food_per_box);
  const [productPerBox, setProductPerBox] = useState<number>(
    enquiry.product_cost_per_box
  );
  const [kitchenPerBox, setKitchenPerBox] = useState<number>(
    enquiry.kitchen_cost_per_box ??
      Number(enquiry.custom_meal_targets?.kitchenPerBox ?? data.settings.kitchenPerBox ?? 5)
  );
  const [profitPerBox, setProfitPerBox] = useState<number>(enquiry.profit_per_box);
  const [deliveryPerBox, setDeliveryPerBox] = useState<number>(
    enquiry.delivery_cost_per_box
  );
  const [discountType, setDiscountType] = useState<"none" | "percent" | "flat">(
    enquiry.discount_type
  );
  const [discountValue, setDiscountValue] = useState<number>(enquiry.discount_value);
  const [finalTotalPrice, setFinalTotalPrice] = useState<number>(
    enquiry.final_total_price
  );
  const [scaledMenu, setScaledMenu] = useState(enquiry.scaled_menu);
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(
      enquiry.custom_meal_targets?.customAllocation ?? null
    );

  const boxes = Math.max(1, durationDays) * Math.max(1, selectedMeals.length);

  const autoSplit = useMemo(
    () =>
      calculatePaymentSplit({
        amountPaid: finalTotalPrice,
        totalBoxes: boxes,
        productRate: productPerBox,
        deliveryRate: deliveryPerBox,
        kitchenRate: kitchenPerBox,
        profitRate: profitPerBox,
        foodOpenPct: data.settings.foodOpenPct,
        foodReservePct: data.settings.foodReservePct,
      }),
    [
      finalTotalPrice,
      boxes,
      productPerBox,
      deliveryPerBox,
      kitchenPerBox,
      profitPerBox,
      data.settings.foodOpenPct,
      data.settings.foodReservePct,
    ]
  );

  function toggleMeal(meal: MealType) {
    setSelectedMeals((prev) => {
      if (prev.includes(meal)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== meal);
      }
      return (["breakfast", "lunch", "dinner"] as MealType[]).filter(
        (m) => m === meal || prev.includes(m)
      );
    });
  }

  function handleRecalculateMenuAndPrice() {
    const nextMenu = buildScaledSixDayMenu(
      {
        selectedMeals,
        dailyTarget: { protein, carbs, fat, fiber, calories },
        customize: splitMode === "custom",
        goal,
        dietPreference,
        customTargets: enquiry.custom_meal_targets,
      },
      data.masterMenu
    );
    const nextPricing = calculateScaledPricing({
      scaledMenu: nextMenu,
      selectedMeals,
      durationDays,
      schedule,
      productPerBox,
      kitchenPerBox,
      profitPerBox,
      deliveryPerBox,
      discountType,
      discountValue,
    });
    setScaledMenu(nextMenu);
    setAvgFoodPerBox(nextPricing.avgFoodPerBox);
    setFinalTotalPrice(nextPricing.finalTotal);
    setCustomAllocation(null);
    toast.success("Re-scaled 6-day menu & recalculated quotation total.");
  }

  async function handleSave() {
    if (!name.trim() || !phone.trim()) {
      toast.error("Name and Phone Number are required.");
      return;
    }
    if (isEnqDetailRequired(leadSource) && !leadSourceDetail.trim()) {
      toast.error("Please enter the Lead Source platform/gym/custom details.");
      return;
    }
    if (
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - finalTotalPrice) > 1
    ) {
      toast.error(
        `Allocated total (${rupee(sumAllocation(customAllocation))}) must match Final Price (${rupee(finalTotalPrice)}). Click "Split Remaining to Food" or reset.`
      );
      return;
    }

    const subtotal =
      Math.round(
        (avgFoodPerBox + productPerBox + kitchenPerBox + profitPerBox + deliveryPerBox) *
          boxes *
          100
      ) / 100;
    const discountAmount =
      discountType === "percent"
        ? Math.round(subtotal * (Math.min(100, Math.max(0, discountValue)) / 100) * 100) /
          100
        : discountType === "flat"
          ? Math.min(subtotal, Math.max(0, discountValue))
          : 0;

    setBusy(true);
    try {
      await updateEnquiry({
        enquiryId: enquiry.id,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        heightCm,
        weightKg,
        goal,
        activity,
        leadSource,
        leadSourceDetail: isEnqDetailRequired(leadSource)
          ? leadSourceDetail.trim()
          : "",
        targetProtein: protein,
        targetCarbs: carbs,
        targetFat: fat,
        targetFiber: fiber,
        targetCalories: calories,
        splitMode,
        customMealTargets: {
          ...(enquiry.custom_meal_targets || {}),
          dietPreference,
          customAllocation,
          preferredStartDate: startDate,
          preferredEndDate: calculatedEndDate,
        },
        planType,
        durationDays,
        schedule,
        meals: selectedMeals.map((m) => ({
          meal: MEAL_LABEL_MAP[m],
          time: mealTimes[m],
        })),
        scaledMenu,
        avgFoodPerBox,
        productCostPerBox: productPerBox,
        kitchenCostPerBox: kitchenPerBox,
        profitPerBox,
        deliveryCostPerBox: deliveryPerBox,
        discountType,
        discountValue,
        discountAmount,
        finalTotalPrice,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Updated enquiry for ${name.trim()}!`);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to update enquiry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Enquiry: ${enquiry.name}`}
      subtitle="Modify all lead details, nutrition targets, plan options, amounts & allocation preview"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Customer Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Phone *
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-5">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Height (cm)
            </label>
            <input
              type="number"
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Weight (kg)
            </label>
            <input
              type="number"
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Goal
            </label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value as Goal)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="Weight Loss">Weight Loss</option>
              <option value="Weight Gain">Weight Gain</option>
              <option value="Healthy Meal">Healthy Meal</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Diet Preference
            </label>
            <select
              value={dietPreference}
              onChange={(e) => setDietPreference(e.target.value as DietPreference)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="Non-Veg">Non-Veg</option>
              <option value="Eggetarian">Eggetarian (Veg + Egg)</option>
              <option value="Pure Veg">Pure Veg</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Activity
            </label>
            <select
              value={activity}
              onChange={(e) => setActivity(e.target.value as ActivityLevel)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              {ACTIVITY_OPTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Lead Source *
            </label>
            <select
              value={leadSource}
              onChange={(e) => {
                const next = e.target.value;
                setLeadSource(next);
                if (!isEnqDetailRequired(next)) setLeadSourceDetail("");
              }}
              className="mt-1.5 w-full rounded-xl border bg-card px-3 py-2"
            >
              {ENQ_LEAD_SOURCES.map((ls) => (
                <option key={ls} value={ls}>
                  {ls}
                </option>
              ))}
            </select>
          </div>
          {isEnqDetailRequired(leadSource) && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {leadSource === "Social Media"
                  ? "Platform Name *"
                  : leadSource === "Gym"
                    ? "Gym Name *"
                    : "Custom Source Details *"}
              </label>
              <input
                required
                value={leadSourceDetail}
                onChange={(e) => setLeadSourceDetail(e.target.value)}
                placeholder={
                  leadSource === "Social Media"
                    ? "e.g. Instagram, Facebook, YouTube"
                    : leadSource === "Gym"
                      ? "Enter Gym Name"
                      : "Enter custom source details"
                }
                className="mt-1.5 w-full rounded-xl border px-3 py-2"
              />
            </div>
          )}
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Macro Split Mode
            </label>
            <select
              value={splitMode}
              onChange={(e) => setSplitMode(e.target.value)}
              className="mt-1.5 w-full rounded-xl border bg-card px-3 py-2"
            >
              <option value="equal_33">33.33% Standard Split</option>
              <option value="custom">Custom Per-Meal Target</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border bg-muted/30 p-3">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Daily Target Nutrition
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Protein (g)", protein, setProtein],
              ["Carbs (g)", carbs, setCarbs],
              ["Fat (g)", fat, setFat],
              ["Fiber (g)", fiber, setFiber],
              ["Calories", calories, setCalories],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="text-[11px] text-muted-foreground">
                  {lbl as string}
                </label>
                <input
                  type="number"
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

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Plan Type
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
              }}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="trial">Trial Plan</option>
              <option value="package">Package</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Schedule
            </label>
            <select
              value={schedule}
              onChange={(e) => setSchedule(e.target.value as Schedule)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="mon_to_fri">Mon–Fri</option>
              <option value="mon_to_sat">Mon–Sat</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Duration (Days)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) || 1)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5 font-semibold"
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
                onChange={(e) => setStartDate(e.target.value || todayISO())}
                className="w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
              />
              <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-1 text-xs font-bold text-primary">
                → {ddmmyyyy(calculatedEndDate)}
              </span>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Selected Meals &amp; Times
            </label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {(["breakfast", "lunch", "dinner"] as MealType[]).map((m) => {
                const active = selectedMeals.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMeal(m)}
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground"
                    }`}
                  >
                    {MEAL_LABEL_MAP[m]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {selectedMeals.map((m) => (
            <div key={m}>
              <label className="text-[11px] text-muted-foreground">
                {MEAL_LABEL_MAP[m]} Delivery Time
              </label>
              <input
                value={mealTimes[m]}
                onChange={(e) =>
                  setMealTimes((prev) => ({ ...prev, [m]: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border px-2.5 py-1 text-xs"
              />
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-primary/20 bg-muted/20 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase text-primary">
              Pricing, Unit Costs &amp; Quoted Amount ({boxes} boxes)
            </span>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={handleRecalculateMenuAndPrice}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-Scale Menu &amp; Recalculate Price
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-7">
            <div>
              <label className="text-[11px] text-muted-foreground">
                Avg Food/box
              </label>
              <input
                type="number"
                value={avgFoodPerBox}
                onChange={(e) => setAvgFoodPerBox(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border bg-card px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground">
                Box/box (₹)
              </label>
              <input
                type="number"
                value={productPerBox}
                onChange={(e) => setProductPerBox(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border bg-card px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground">
                Kitchen/box (₹)
              </label>
              <input
                type="number"
                value={kitchenPerBox}
                onChange={(e) => setKitchenPerBox(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border bg-card px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground">
                Profit/box (₹)
              </label>
              <input
                type="number"
                value={profitPerBox}
                onChange={(e) => setProfitPerBox(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border bg-card px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground">
                Delivery/box
              </label>
              <input
                type="number"
                value={deliveryPerBox}
                onChange={(e) => setDeliveryPerBox(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border bg-card px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground">
                Discount
              </label>
              <div className="mt-1 flex gap-1">
                <select
                  value={discountType}
                  onChange={(e) =>
                    setDiscountType(e.target.value as "none" | "percent" | "flat")
                  }
                  className="w-20 rounded-lg border bg-card px-1.5 py-1 text-[11px]"
                >
                  <option value="none">None</option>
                  <option value="percent">%</option>
                  <option value="flat">₹</option>
                </select>
                <input
                  type="number"
                  disabled={discountType === "none"}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border bg-card px-1.5 py-1 text-xs disabled:opacity-40"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-primary">
                Final Price (₹)
              </label>
              <input
                type="number"
                value={finalTotalPrice}
                onChange={(e) => {
                  setFinalTotalPrice(Number(e.target.value) || 0);
                  setCustomAllocation(null);
                }}
                className="mt-1 w-full rounded-lg border border-primary/40 bg-card px-2 py-1 text-xs font-bold text-primary"
              />
            </div>
          </div>

          <EditableAllocationPreview
            boxes={boxes}
            targetAmount={finalTotalPrice}
            autoSplit={autoSplit}
            foodOpenPct={data.settings.foodOpenPct}
            foodReservePct={data.settings.foodReservePct}
            productRate={productPerBox}
            deliveryRate={deliveryPerBox}
            kitchenRate={kitchenPerBox}
            profitRate={profitPerBox}
            onRatesChange={(nextRates) => {
              setProductPerBox(nextRates.productRate);
              setDeliveryPerBox(nextRates.deliveryRate);
              setKitchenPerBox(nextRates.kitchenRate);
              setProfitPerBox(nextRates.profitRate);
              setCustomAllocation(null);
            }}
            value={customAllocation}
            onChange={setCustomAllocation}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={busy}>
            Save Enquiry Changes
          </Button>
        </div>
      </div>
    </Modal>
  );
}
