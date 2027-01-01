import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  calculatePaymentSplit,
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
  distributePaidAcrossMeals,
  distributeTotalAcrossMeals,
  getActiveMealNames,
  sumMealPaymentMap,
  type MealPaidSplit,
  type MealSlotPayMap,
} from "@/lib/meal-payment";
import {
  expandMenuForPerBoxStickers,
  StickerCard,
} from "@/components/shared/StickerCard";
import {
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getStandardIngredientPerUnit,
  MEAL_LABEL_MAP,
  type DayOfWeek,
  type IngredientUnit,
  type MealType,
} from "@/lib/master-menu";
import {
  downloadClientQuotationPdf,
  downloadClientQuotationWithStickersPdf,
  downloadCustomerStickersPdf,
} from "@/lib/pdf-export";
import {
  ACTIVITY_OPTIONS,
  adaptMenuForDiet,
  buildManualFixedSixDayMenu,
  buildScaledSixDayMenu,
  calculateOneMonthWeightProjection,
  calculateScaledPricing,
  calculateScientificNutrition,
  calculateThreeTierPlanMatrix,
  evaluateDayTargetMatch,
  forecastKeyRawMaterials,
  formatIngredientQty,
  INGREDIENT_PORTION_CAPS,
  recalculateEditedMeal,
  removeEditedMealIngredient,
  resolvePerMealTargets,
  scaleMealToTarget,
  type ActivityLevel,
  type DietPreference,
  type Gender,
  type Goal,
  type ScaledIngredient,
  type ScaledMeal,
  type TargetMacrosInput,
} from "@/lib/scaling";
import {
  addDays,
  allocateTotalBoxesBySlot,
  computeEndDate,
  ddmmyyyy,
  DEFAULT_MEAL_SLOTS,
  todayISO,
  type MealName,
  type MealSlot,
  type Schedule,
} from "@/lib/schedule";
import {
  catalogItemToMenuIngredient,
  createDirectClient,
  createEnquiry,
  resolveMasterItemsCatalog,
  updateEnquiry,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card } from "../ui";

const LEAD_SOURCES = [
  "Direct TFB Website",
  "Google",
  "Social Media",
  "Direct Shop Visit",
  "Gym",
  "Others",
] as const;

function normalizeLeadSourceForSelect(
  src?: string,
  detail?: string
): { leadSource: string; leadSourceDetail: string } {
  const s = (src || "").trim();
  const d = (detail || "").trim();
  if ((LEAD_SOURCES as readonly string[]).includes(s)) {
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

function isDetailRequiredLeadSource(src: string): boolean {
  return src === "Social Media" || src === "Gym" || src === "Others";
}

const DRAFT_STORAGE_KEY = "tfb_new_client_enquiry_draft_v1";

interface NewLeadDraftState {
  entryMode?: "enquiry" | "direct";
  customerType?: "normal" | "box";
  name?: string;
  phone?: string;
  location?: string;
  address?: string;
  heightCm?: number;
  weightKg?: number;
  ageInput?: string;
  gender?: Gender;
  goal?: Goal;
  dietPreference?: DietPreference;
  activity?: ActivityLevel;
  leadSource?: string;
  leadSourceDetail?: string;
  manualMacros?: TargetMacrosInput | null;
  selectedMeals?: MealType[];
  mealTimes?: Record<MealType, string>;
  mealBoxCounts?: Record<MealType, number>;
  customizeSplit?: boolean;
  customMealTargets?: Partial<Record<MealType, Partial<TargetMacrosInput>>>;
  planType?: "trial" | "package";
  trialDays?: number;
  packageDays?: number;
  normalSchedule?: Schedule;
  boxSchedule?: Schedule;
  startDate?: string;
  totalBoxesInput?: number;
  proteinPerBox?: number;
  productPerBox?: number;
  kitchenPerBox?: number;
  deliveryPerBox?: number;
  profitPerBoxOverride?: number | null;
  discountType?: "none" | "percent" | "flat";
  discountValue?: number;
  directMenuCalculated?: boolean;
  directSaveToClient?: boolean;
  directPaidAmount?: number | null;
  directPaymentMethod?: string;
  directDueDate?: string;
  editableOverallTotal?: number | null;
  editedMealsByKey?: Record<string, ScaledMeal>;
  customAllocation?: CustomAllocationOverride | null;
}

function loadDraftFromSession(): NewLeadDraftState | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function QuotationGenerator({
  data,
  onSaved,
  onDirectSaved,
}: {
  data: TfbData;
  onSaved?: () => void;
  onDirectSaved?: (clientId: string) => void;
}) {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const editEnquiryId = searchParams.get("editEnquiry");
  const editingEnquiryRecord = useMemo(
    () =>
      editEnquiryId
        ? data.enquiries.find((e) => e.id === editEnquiryId) ?? null
        : null,
    [editEnquiryId, data.enquiries]
  );

  const [initialDraft] = useState<NewLeadDraftState | null>(() =>
    editEnquiryId ? null : loadDraftFromSession()
  );

  const [busy, setBusy] = useState(false);
  const [entryMode, setEntryMode] = useState<"enquiry" | "direct">(
    initialDraft?.entryMode ?? "enquiry"
  );
  const [customerType, setCustomerType] = useState<"normal" | "box">(
    initialDraft?.customerType ?? "normal"
  );

  // Lead & Body Metrics
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [phone, setPhone] = useState(
    (initialDraft?.phone ?? "").replace(/\D/g, "").slice(0, 10)
  );
  const [phoneError, setPhoneError] = useState("");
  const [location, setLocation] = useState(initialDraft?.location ?? "");
  const [address, setAddress] = useState(initialDraft?.address ?? "");
  const [heightCm, setHeightCm] = useState<number>(
    initialDraft?.heightCm ?? 170
  );
  const [weightKg, setWeightKg] = useState<number>(
    initialDraft?.weightKg ?? 72
  );
  const [ageInput, setAgeInput] = useState<string>(
    initialDraft?.ageInput ?? ""
  );
  const [gender, setGender] = useState<Gender>(initialDraft?.gender ?? "Male");
  const [goal, setGoal] = useState<Goal>(initialDraft?.goal ?? "Weight Loss");
  const [dietPreference, setDietPreference] = useState<DietPreference>(
    initialDraft?.dietPreference ?? "Non-Veg"
  );
  const [activity, setActivity] = useState<ActivityLevel>(
    initialDraft?.activity ?? "Gym / Moderately Active (3–5 days/wk)"
  );
  const [leadSource, setLeadSource] = useState<string>(
    initialDraft?.leadSource ?? "Direct TFB Website"
  );
  const [leadSourceDetail, setLeadSourceDetail] = useState(
    initialDraft?.leadSourceDetail ?? ""
  );

  const effectiveAge = ageInput.trim() ? Number(ageInput) || 25 : 25;

  // Nutrition & Manual Override (Scientific BMI -> Mifflin-St Jeor BMR -> TDEE -> Macros)
  const scientific = useMemo(
    () =>
      calculateScientificNutrition({
        heightCm,
        weightKg,
        age: effectiveAge,
        gender,
        goal,
        activity,
      }),
    [heightCm, weightKg, effectiveAge, gender, goal, activity]
  );
  const autoMacros: TargetMacrosInput = useMemo(
    () => ({
      protein: scientific.protein,
      carbs: scientific.carbs,
      fat: scientific.fat,
      fiber: scientific.fiber,
      calories: scientific.calories,
    }),
    [scientific]
  );
  const [manualMacros, setManualMacros] = useState<TargetMacrosInput | null>(
    initialDraft?.manualMacros ?? null
  );
  const dailyTargets = manualMacros ?? autoMacros;

  const weightProjection = useMemo(
    () =>
      calculateOneMonthWeightProjection({
        targetCalories: dailyTargets.calories,
        tdee: scientific.tdee,
        goal,
        projectionDays: 30,
      }),
    [dailyTargets.calories, scientific.tdee, goal]
  );

  // Meal Selection, Box Counts & Customize Toggle
  const [selectedMeals, setSelectedMeals] = useState<MealType[]>(
    initialDraft?.selectedMeals?.length
      ? initialDraft.selectedMeals
      : ["breakfast", "lunch", "dinner"]
  );
  const [mealTimes, setMealTimes] = useState<Record<MealType, string>>(
    initialDraft?.mealTimes ?? {
      breakfast: DEFAULT_MEAL_SLOTS.Breakfast,
      lunch: DEFAULT_MEAL_SLOTS.Lunch,
      dinner: DEFAULT_MEAL_SLOTS.Dinner,
    }
  );
  const [mealBoxCounts, setMealBoxCounts] = useState<Record<MealType, number>>(
    initialDraft?.mealBoxCounts ?? {
      breakfast: 1,
      lunch: 1,
      dinner: 1,
    }
  );
  const [customizeSplit, setCustomizeSplit] = useState(
    initialDraft?.customizeSplit ?? false
  );
  const [customMealTargets, setCustomMealTargets] = useState<
    Partial<Record<MealType, Partial<TargetMacrosInput>>>
  >(initialDraft?.customMealTargets ?? {});

  // Plan & Box-Type / Trial Days
  const [planType, setPlanType] = useState<"trial" | "package">(
    initialDraft?.planType ?? "package"
  );
  const [trialDays, setTrialDays] = useState<number>(
    initialDraft?.trialDays ?? 6
  );
  const [packageDays, setPackageDays] = useState<number>(
    initialDraft?.packageDays ?? 26
  );
  const [normalSchedule, setNormalSchedule] = useState<Schedule>(
    initialDraft?.normalSchedule ?? "mon_to_sat"
  );
  const [boxSchedule, setBoxSchedule] = useState<Schedule>(
    initialDraft?.boxSchedule ?? "mon_to_sat"
  );
  const [startDate, setStartDate] = useState<string>(
    initialDraft?.startDate ?? todayISO()
  );
  const [totalBoxesInput, setTotalBoxesInput] = useState<number>(
    initialDraft?.totalBoxesInput ?? 26
  );
  const [proteinPerBox, setProteinPerBox] = useState<number>(
    initialDraft?.proteinPerBox ?? 0
  );

  const dailyBoxes = useMemo(
    () =>
      customerType === "box"
        ? selectedMeals.reduce(
            (sum, m) => sum + Math.max(1, Math.round(mealBoxCounts[m] || 1)),
            0
          )
        : selectedMeals.length,
    [customerType, selectedMeals, mealBoxCounts]
  );

  const effectivePlanType: "trial" | "package" =
    customerType === "box" ? "package" : planType;
  const durationDays =
    customerType === "box"
      ? Math.max(
          1,
          Math.ceil(
            Math.max(dailyBoxes, totalBoxesInput || dailyBoxes) /
              Math.max(1, dailyBoxes)
          )
        )
      : effectivePlanType === "trial"
        ? Math.max(1, trialDays)
        : Math.max(1, packageDays);
  const schedule: Schedule =
    customerType === "box" ? boxSchedule : normalSchedule;
  const boxEndDate = useMemo(
    () => computeEndDate(startDate, durationDays, schedule),
    [startDate, durationDays, schedule]
  );

  // Direct Mode & Editable Overall Amount States
  const [directMenuCalculated, setDirectMenuCalculated] = useState<boolean>(
    initialDraft?.directMenuCalculated ?? false
  );
  const [directSaveToClient, setDirectSaveToClient] = useState<boolean>(
    initialDraft?.directSaveToClient ?? false
  );
  const [directPaidAmount, setDirectPaidAmount] = useState<number | null>(
    initialDraft?.directPaidAmount ?? null
  );
  const [directPaymentMethod, setDirectPaymentMethod] = useState<string>(
    initialDraft?.directPaymentMethod ?? "UPI"
  );
  const [directDueDate, setDirectDueDate] = useState<string>(
    initialDraft?.directDueDate ?? addDays(todayISO(), 5)
  );
  const [editableOverallTotal, setEditableOverallTotal] = useState<
    number | null
  >(initialDraft?.editableOverallTotal ?? null);
  const [directMealTotalsOverride, setDirectMealTotalsOverride] =
    useState<MealPaidSplit | null>(null);
  const [directMealPaidOverride, setDirectMealPaidOverride] =
    useState<MealPaidSplit | null>(null);

  // Internal Pricing Controls (hidden from client view)
  const [productPerBox, setProductPerBox] = useState<number>(
    initialDraft?.productPerBox ?? data.settings.productPerBox
  );
  const [kitchenPerBox, setKitchenPerBox] = useState<number>(
    initialDraft?.kitchenPerBox ?? data.settings.kitchenPerBox ?? 5
  );
  const [deliveryPerBox, setDeliveryPerBox] = useState<number>(
    initialDraft?.deliveryPerBox ?? data.settings.deliveryPerBox
  );
  const [profitPerBoxOverride, setProfitPerBoxOverride] = useState<number | null>(
    initialDraft?.profitPerBoxOverride ?? null
  );
  const profitPerBox = profitPerBoxOverride ?? 100;

  const [discountType, setDiscountType] = useState<"none" | "percent" | "flat">(
    initialDraft?.discountType ?? "none"
  );
  const [discountValue, setDiscountValue] = useState<number>(
    initialDraft?.discountValue ?? 0
  );

  const [showPreview, setShowPreview] = useState(
    Boolean(editEnquiryId || initialDraft?.editedMealsByKey)
  );
  const [previewMode, setPreviewMode] = useState<"client" | "internal" | "stickers">(
    "client"
  );
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(
      initialDraft?.customAllocation ?? null
    );
  const [expandedDetailDays, setExpandedDetailDays] = useState<
    Record<string, boolean>
  >({});
  const [editedMealsByKey, setEditedMealsByKey] = useState<
    Record<string, ScaledMeal>
  >(initialDraft?.editedMealsByKey ?? {});
  const [addingToMealKey, setAddingToMealKey] = useState<string | null>(null);
  const [newIngSelection, setNewIngSelection] = useState<string>("Chicken");
  const [editingMenuKey, setEditingMenuKey] = useState<string | null>(null);
  const [applyToMealKey, setApplyToMealKey] = useState<string | null>(null);
  const [applyToDays, setApplyToDays] = useState<DayOfWeek[]>([]);

  const skipAutoMenuResetRef = useRef<boolean>(
    Boolean(
      editEnquiryId ||
        (initialDraft?.editedMealsByKey &&
          Object.keys(initialDraft.editedMealsByKey).length > 0)
    )
  );
  const loadedEditIdRef = useRef<string | null>(null);

  function resetAllFormFields() {
    try {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    skipAutoMenuResetRef.current = false;
    setEntryMode("enquiry");
    setCustomerType("normal");
    setName("");
    setPhone("");
    setPhoneError("");
    setLocation("");
    setAddress("");
    setHeightCm(170);
    setWeightKg(72);
    setAgeInput("");
    setGender("Male");
    setGoal("Weight Loss");
    setDietPreference("Non-Veg");
    setActivity("Gym / Moderately Active (3–5 days/wk)");
    setLeadSource("Direct TFB Website");
    setLeadSourceDetail("");
    setManualMacros(null);
    setSelectedMeals(["breakfast", "lunch", "dinner"]);
    setMealTimes({
      breakfast: DEFAULT_MEAL_SLOTS.Breakfast,
      lunch: DEFAULT_MEAL_SLOTS.Lunch,
      dinner: DEFAULT_MEAL_SLOTS.Dinner,
    });
    setMealBoxCounts({ breakfast: 1, lunch: 1, dinner: 1 });
    setCustomizeSplit(false);
    setCustomMealTargets({});
    setPlanType("package");
    setTrialDays(6);
    setPackageDays(26);
    setNormalSchedule("mon_to_sat");
    setBoxSchedule("mon_to_sat");
    setStartDate(todayISO());
    setTotalBoxesInput(26);
    setProteinPerBox(0);
    setDirectMenuCalculated(false);
    setDirectSaveToClient(false);
    setDirectPaidAmount(null);
    setDirectPaymentMethod("UPI");
    setDirectDueDate(addDays(todayISO(), 5));
    setEditableOverallTotal(null);
    setDirectMealTotalsOverride(null);
    setDirectMealPaidOverride(null);
    setProductPerBox(data.settings.productPerBox);
    setKitchenPerBox(data.settings.kitchenPerBox ?? 5);
    setDeliveryPerBox(data.settings.deliveryPerBox);
    setProfitPerBoxOverride(null);
    setDiscountType("none");
    setDiscountValue(0);
    setEditedMealsByKey({});
    setEditingMenuKey(null);
    setCustomAllocation(null);
    setShowPreview(false);
  }

  // Load existing enquiry when navigated via ?editEnquiry=<id>
  useEffect(() => {
    if (!editingEnquiryRecord) {
      loadedEditIdRef.current = null;
      return;
    }
    if (loadedEditIdRef.current === editingEnquiryRecord.id) return;
    loadedEditIdRef.current = editingEnquiryRecord.id;
    skipAutoMenuResetRef.current = true;

    const cTargets = editingEnquiryRecord.custom_meal_targets || {};
    const nextCustType: "normal" | "box" =
      cTargets.customerType === "box" ? "box" : "normal";
    setEntryMode("enquiry");
    setCustomerType(nextCustType);
    setName(editingEnquiryRecord.name || "");
    setPhone(
      String(editingEnquiryRecord.phone || "")
        .replace(/\D/g, "")
        .slice(0, 10)
    );
    setPhoneError("");
    setLocation(String(cTargets.location || ""));
    setAddress(editingEnquiryRecord.address || "");
    setHeightCm(
      editingEnquiryRecord.height_cm ?? (nextCustType === "box" ? 0 : 170)
    );
    setWeightKg(
      editingEnquiryRecord.weight_kg ?? (nextCustType === "box" ? 0 : 72)
    );
    setGoal((editingEnquiryRecord.goal as Goal) || "Weight Loss");
    setDietPreference(
      (cTargets.dietPreference as DietPreference) || "Non-Veg"
    );
    setActivity(
      (editingEnquiryRecord.activity as ActivityLevel) ||
        "Gym / Moderately Active (3–5 days/wk)"
    );
    const normLead = normalizeLeadSourceForSelect(
      editingEnquiryRecord.lead_source,
      editingEnquiryRecord.lead_source_detail
    );
    setLeadSource(normLead.leadSource);
    setLeadSourceDetail(normLead.leadSourceDetail);

    const parsedMeals: MealType[] =
      editingEnquiryRecord.meals && editingEnquiryRecord.meals.length > 0
        ? editingEnquiryRecord.meals.map(
            (m) => m.meal.toLowerCase() as MealType
          )
        : ["breakfast", "lunch", "dinner"];
    setSelectedMeals(parsedMeals);

    const nextTimes: Record<MealType, string> = {
      breakfast: DEFAULT_MEAL_SLOTS.Breakfast,
      lunch: DEFAULT_MEAL_SLOTS.Lunch,
      dinner: DEFAULT_MEAL_SLOTS.Dinner,
    };
    const nextCounts: Record<MealType, number> = {
      breakfast: 1,
      lunch: 1,
      dinner: 1,
    };
    for (const sl of editingEnquiryRecord.meals || []) {
      const k = sl.meal.toLowerCase() as MealType;
      nextTimes[k] = sl.time || nextTimes[k];
      nextCounts[k] = Math.max(1, Math.round(sl.boxes || 1));
    }
    setMealTimes(nextTimes);
    setMealBoxCounts(nextCounts);

    setManualMacros({
      protein: editingEnquiryRecord.target_protein || 0,
      carbs: editingEnquiryRecord.target_carbs || 0,
      fat: editingEnquiryRecord.target_fat || 0,
      fiber: editingEnquiryRecord.target_fiber || 0,
      calories: editingEnquiryRecord.target_calories || 0,
    });
    setCustomizeSplit(editingEnquiryRecord.split_mode === "custom");
    setCustomMealTargets({
      ...(cTargets.breakfast ? { breakfast: cTargets.breakfast } : {}),
      ...(cTargets.lunch ? { lunch: cTargets.lunch } : {}),
      ...(cTargets.dinner ? { dinner: cTargets.dinner } : {}),
    });
    setPlanType(
      nextCustType === "box" ? "package" : editingEnquiryRecord.plan_type
    );
    const loadedSched = editingEnquiryRecord.schedule || "mon_to_sat";
    setNormalSchedule(loadedSched);
    if (editingEnquiryRecord.plan_type === "trial") {
      setTrialDays(editingEnquiryRecord.duration_days || 6);
    } else {
      setPackageDays(editingEnquiryRecord.duration_days || (loadedSched === "mon_to_fri" ? 22 : 26));
    }
    setBoxSchedule(loadedSched);
    setStartDate(
      (editingEnquiryRecord.custom_meal_targets?.preferredStartDate as string) ||
        todayISO()
    );
    const loadedDaily = parsedMeals.reduce(
      (s, m) => s + (nextCustType === "box" ? nextCounts[m] : 1),
      0
    );
    setTotalBoxesInput(
      Number(cTargets.totalBoxes) ||
        editingEnquiryRecord.duration_days * Math.max(1, loadedDaily)
    );
    setProteinPerBox(Number(cTargets.proteinPerBox) || 0);
    setProductPerBox(
      editingEnquiryRecord.product_cost_per_box ?? data.settings.productPerBox
    );
    setKitchenPerBox(
      editingEnquiryRecord.kitchen_cost_per_box ??
        Number(cTargets.kitchenPerBox ?? data.settings.kitchenPerBox ?? 5)
    );
    setDeliveryPerBox(
      editingEnquiryRecord.delivery_cost_per_box ?? data.settings.deliveryPerBox
    );
    setProfitPerBoxOverride(editingEnquiryRecord.profit_per_box ?? 100);
    setDiscountType(editingEnquiryRecord.discount_type || "none");
    setDiscountValue(editingEnquiryRecord.discount_value || 0);
    setCustomAllocation(cTargets.customAllocation ?? null);
    setEditableOverallTotal(null);

    const mealMap: Record<string, ScaledMeal> = {};
    for (const m of editingEnquiryRecord.scaled_menu || []) {
      mealMap[`${m.day}:${m.meal}`] = m;
    }
    setEditedMealsByKey(mealMap);
    setShowPreview(true);
  }, [
    editingEnquiryRecord,
    data.settings.productPerBox,
    data.settings.kitchenPerBox,
    data.settings.deliveryPerBox,
  ]);

  // Persist draft across tab switches when creating a new Lead/Direct entry
  useEffect(() => {
    if (editEnquiryId) return;
    const draft: NewLeadDraftState = {
      entryMode,
      customerType,
      name,
      phone,
      location,
      address,
      heightCm,
      weightKg,
      ageInput,
      gender,
      goal,
      dietPreference,
      activity,
      leadSource,
      leadSourceDetail,
      manualMacros,
      selectedMeals,
      mealTimes,
      mealBoxCounts,
      customizeSplit,
      customMealTargets,
      planType,
      trialDays,
      packageDays,
      normalSchedule,
      boxSchedule,
      startDate,
      totalBoxesInput,
      proteinPerBox,
      productPerBox,
      kitchenPerBox,
      deliveryPerBox,
      profitPerBoxOverride,
      discountType,
      discountValue,
      directMenuCalculated,
      directSaveToClient,
      directPaidAmount,
      directPaymentMethod,
      directDueDate,
      editableOverallTotal,
      editedMealsByKey,
      customAllocation,
    };
    try {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [
    editEnquiryId,
    entryMode,
    customerType,
    name,
    phone,
    location,
    address,
    heightCm,
    weightKg,
    ageInput,
    gender,
    goal,
    dietPreference,
    activity,
    leadSource,
    leadSourceDetail,
    manualMacros,
    selectedMeals,
    mealTimes,
    mealBoxCounts,
    customizeSplit,
    customMealTargets,
    planType,
    trialDays,
    packageDays,
    normalSchedule,
    boxSchedule,
    startDate,
    totalBoxesInput,
    proteinPerBox,
    productPerBox,
    kitchenPerBox,
    deliveryPerBox,
    profitPerBoxOverride,
    discountType,
    discountValue,
    directMenuCalculated,
    directSaveToClient,
    directPaidAmount,
    directPaymentMethod,
    directDueDate,
    editableOverallTotal,
    editedMealsByKey,
    customAllocation,
  ]);

  function handleGenerateMealPlan() {
    skipAutoMenuResetRef.current = false;
    setEditedMealsByKey({});
    setEditingMenuKey(null);
    setCustomAllocation(null);
    setEditableOverallTotal(null);
    setShowPreview(true);
    toast.success("6-Day Meal Plan generated with current Step 2 targets!");
  }

  function handleCalculateAndChangeDirectMenu() {
    skipAutoMenuResetRef.current = false;
    setDirectMenuCalculated(true);
    setEditedMealsByKey({});
    setEditingMenuKey(null);
    setCustomAllocation(null);
    setEditableOverallTotal(null);
    setShowPreview(true);
    toast.success("Calculated nutrition targets & updated 6-day menu!");
  }

  const perMealTargets = useMemo(
    () =>
      resolvePerMealTargets({
        selectedMeals,
        dailyTarget: dailyTargets,
        customize: customizeSplit,
        customTargets: customMealTargets,
      }),
    [selectedMeals, dailyTargets, customizeSplit, customMealTargets]
  );

  const hasBoxMacroTarget =
    customerType === "box" &&
    (dailyTargets.protein > 0 ||
      dailyTargets.carbs > 0 ||
      dailyTargets.fat > 0 ||
      dailyTargets.fiber > 0 ||
      dailyTargets.calories > 0);

  const autoAllMealsMenu = useMemo(() => {
    if (customerType === "box") {
      if (hasBoxMacroTarget) {
        return buildScaledSixDayMenu(
          {
            selectedMeals,
            dailyTarget: dailyTargets,
            customize: customizeSplit,
            goal,
            dietPreference,
            customTargets: customMealTargets,
          },
          data.masterMenu
        );
      }
      return buildManualFixedSixDayMenu(
        adaptMenuForDiet(data.masterMenu, dietPreference)
      );
    }

    if (entryMode === "direct" && !directMenuCalculated) {
      return buildManualFixedSixDayMenu(
        adaptMenuForDiet(data.masterMenu, dietPreference)
      );
    }

    return buildScaledSixDayMenu(
      {
        selectedMeals,
        dailyTarget: dailyTargets,
        customize: customizeSplit,
        goal,
        dietPreference,
        customTargets: customMealTargets,
      },
      data.masterMenu
    );
  }, [
    customerType,
    hasBoxMacroTarget,
    entryMode,
    directMenuCalculated,
    selectedMeals,
    dailyTargets,
    customizeSplit,
    goal,
    dietPreference,
    customMealTargets,
    data.masterMenu,
  ]);

  useEffect(() => {
    if (skipAutoMenuResetRef.current) {
      skipAutoMenuResetRef.current = false;
      return;
    }
    setEditedMealsByKey({});
    setEditingMenuKey(null);
  }, [autoAllMealsMenu]);

  const fullAll3Menu = useMemo(
    () =>
      autoAllMealsMenu.map(
        (m) => editedMealsByKey[`${m.day}:${m.meal}`] ?? m
      ),
    [autoAllMealsMenu, editedMealsByKey]
  );

  const scaledMenu = useMemo(
    () => fullAll3Menu.filter((m) => selectedMeals.includes(m.meal)),
    [fullAll3Menu, selectedMeals]
  );

  const internalAllMealsMenu = useMemo(() => {
    const adapted = adaptMenuForDiet(data.masterMenu, dietPreference);
    const mealOrder: MealType[] = ["breakfast", "lunch", "dinner"];
    return DAYS_OF_WEEK.flatMap((day) =>
      mealOrder.map((meal) => {
        const active = scaledMenu.find((m) => m.day === day && m.meal === meal);
        if (active) return { mealObj: active, isSelected: true };
        const baseMeal = adapted.find((m) => m.day === day && m.meal === meal);
        if (!baseMeal) return null;
        return {
          mealObj: scaleMealToTarget(
            baseMeal,
            perMealTargets[meal],
            goal,
            customizeSplit
          ),
          isSelected: false,
        };
      })
    ).filter(
      (x): x is { mealObj: ScaledMeal; isSelected: boolean } => Boolean(x)
    );
  }, [data.masterMenu, dietPreference, scaledMenu, perMealTargets, goal, customizeSplit]);

  const activeBoxCountsParam = useMemo(
    () => (customerType === "box" ? mealBoxCounts : undefined),
    [customerType, mealBoxCounts]
  );
  const effectiveTotalBoxesOverride = useMemo(
    () =>
      customerType === "box"
        ? Math.max(dailyBoxes, Math.round(totalBoxesInput || dailyBoxes))
        : undefined,
    [customerType, dailyBoxes, totalBoxesInput]
  );

  const planMatrix = useMemo(
    () =>
      calculateThreeTierPlanMatrix({
        scaledMenu: fullAll3Menu,
        selectedMeals,
        trialDays,
        productPerBox,
        kitchenPerBox,
        profitPerBox,
        deliveryPerBox,
        discountType,
        discountValue,
      }),
    [
      fullAll3Menu,
      selectedMeals,
      trialDays,
      productPerBox,
      kitchenPerBox,
      profitPerBox,
      deliveryPerBox,
      discountType,
      discountValue,
    ]
  );

  const knownIngredientCatalog = useMemo(
    () =>
      resolveMasterItemsCatalog(data).map((item) =>
        catalogItemToMenuIngredient(item, item.id)
      ),
    [data]
  );

  function updateInlineMeal(updatedMeal: ScaledMeal) {
    const key = `${updatedMeal.day}:${updatedMeal.meal}`;
    setEditedMealsByKey((prev) => ({ ...prev, [key]: updatedMeal }));
  }

  function resetInlineMeal(day: string, meal: string) {
    const key = `${day}:${meal}`;
    setEditedMealsByKey((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function openApplyToSelector(sourceMeal: ScaledMeal) {
    const key = `${sourceMeal.day}:${sourceMeal.meal}`;
    if (applyToMealKey === key) {
      setApplyToMealKey(null);
      return;
    }
    const activeDays =
      schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
    setApplyToDays(activeDays.filter((d) => d !== sourceMeal.day));
    setApplyToMealKey(key);
  }

  function handleApplyMealToDays(sourceMeal: ScaledMeal, targetDays: DayOfWeek[]) {
    const validTargets = targetDays.filter((d) => d !== sourceMeal.day);
    if (validTargets.length === 0) {
      toast.error("Select at least one other day to apply this meal to.");
      return;
    }
    const stamped = Date.now();
    setEditedMealsByKey((prev) => {
      const next = { ...prev };
      validTargets.forEach((targetDay, dIdx) => {
        const dayIndex = (DAYS_OF_WEEK.indexOf(targetDay) + 1) as
          | 1
          | 2
          | 3
          | 4
          | 5
          | 6;
        const dayPrefix = targetDay.toLowerCase().slice(0, 3);
        const clonedIngredients = sourceMeal.ingredients.map((ing, iIdx) => ({
          ...ing,
          id: `${dayPrefix}-${sourceMeal.meal}-apply-${stamped}-${dIdx}-${iIdx}`,
        }));
        const baseCopy: ScaledMeal = {
          ...sourceMeal,
          day: targetDay,
          dayIndex,
          ingredients: clonedIngredients,
        };
        next[`${targetDay}:${sourceMeal.meal}`] = recalculateEditedMeal(
          baseCopy,
          clonedIngredients,
          sourceMeal.title
        );
      });
      return next;
    });
    setApplyToMealKey(null);
    toast.success(
      `Applied ${sourceMeal.day} ${sourceMeal.mealLabel} ("${sourceMeal.title}") to ${validTargets.length} day(s)!`
    );
  }

  function handleAddIngredientToMeal(mealObj: ScaledMeal, templateName: string) {
    const matched = knownIngredientCatalog.find(
      (i) => i.name.toLowerCase() === templateName.trim().toLowerCase()
    );
    const newIng: ScaledIngredient = matched
      ? {
        ...matched,
        id: `${mealObj.day.toLowerCase().slice(0, 3)}-${mealObj.meal}-add-${Date.now()}`,
        qty: 0, // Baseline qty=0 so adding this item adds full macro contribution
        scaledQty: matched.unit === "included" ? 1 : matched.qty,
        scaledCost: matched.baseCost,
        isScaled: true,
      }
      : {
        id: `${mealObj.day.toLowerCase().slice(0, 3)}-${mealObj.meal}-add-${Date.now()}`,
        name: templateName.trim() || "Custom Item",
        qty: 0,
        scaledQty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 0,
        scaledCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0,
        carbsPerUnit: 0,
        fiberPerUnit: 0,
        fatPerUnit: 0,
        caloriesPerUnit: 0,
        isScaled: true,
      };
    updateInlineMeal(
      recalculateEditedMeal(mealObj, [...mealObj.ingredients, newIng])
    );
    setAddingToMealKey(null);
  }

  const pricing = useMemo(
    () =>
      calculateScaledPricing({
        scaledMenu,
        selectedMeals,
        durationDays,
        schedule,
        productPerBox,
        kitchenPerBox,
        profitPerBox,
        deliveryPerBox,
        discountType,
        discountValue,
        mealBoxCounts: activeBoxCountsParam,
        totalBoxesOverride: effectiveTotalBoxesOverride,
      }),
    [
      scaledMenu,
      selectedMeals,
      durationDays,
      schedule,
      productPerBox,
      kitchenPerBox,
      profitPerBox,
      deliveryPerBox,
      discountType,
      discountValue,
      activeBoxCountsParam,
      effectiveTotalBoxesOverride,
    ]
  );

  const effectiveOverallTotal =
    entryMode === "direct" && editableOverallTotal !== null
      ? Math.max(0, editableOverallTotal)
      : pricing.finalTotal;
  const effectiveTotalFoodCost =
    entryMode === "direct" && editableOverallTotal !== null
      ? Math.max(
          0,
          effectiveOverallTotal -
            pricing.totalProductCost -
            pricing.totalKitchenCost -
            pricing.totalDeliveryCost -
            pricing.totalProfit
        )
      : pricing.totalFoodCost;
  const effectiveAvgFoodPerBox =
    pricing.totalBoxes > 0
      ? Math.round((effectiveTotalFoodCost / pricing.totalBoxes) * 100) / 100
      : pricing.avgFoodPerBox;
  const effectivePerBoxPrice =
    pricing.totalBoxes > 0
      ? Math.round((effectiveOverallTotal / pricing.totalBoxes) * 100) / 100
      : pricing.perBoxPrice;

  const boxPlanBreakdown = useMemo(() => {
    if (customerType !== "box") return [];
    const activeDays =
      schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
    const slots = selectedMeals.map((m) => ({
      meal: MEAL_LABEL_MAP[m],
      time: mealTimes[m],
      boxes: Math.max(1, Math.round(mealBoxCounts[m] || 1)),
    }));
    const allocated = allocateTotalBoxesBySlot(
      slots,
      pricing.totalBoxes,
      durationDays
    );
    const rawItems = selectedMeals.map((m) => {
      const mealName = MEAL_LABEL_MAP[m] as MealName;
      const boxesPerDay = Math.max(1, Math.round(mealBoxCounts[m] || 1));
      const totalMealBoxes = allocated[mealName] || 0;
      const mealEntries = scaledMenu.filter(
        (sm) => sm.meal === m && activeDays.includes(sm.day)
      );
      const avgFood =
        mealEntries.length > 0
          ? mealEntries.reduce((s, e) => s + e.scaledCost, 0) / mealEntries.length
          : 0;
      const unitRate = Math.round(
        avgFood + productPerBox + kitchenPerBox + profitPerBox + deliveryPerBox
      );
      const rawSubtotal = Math.round(unitRate * totalMealBoxes);
      return {
        mealType: m,
        mealName,
        boxesPerDay,
        totalMealBoxes,
        unitRate,
        rawSubtotal,
      };
    });
    const rawSum = rawItems.reduce((s, r) => s + r.rawSubtotal, 0);
    const scaleRatio = rawSum > 0 ? effectiveOverallTotal / rawSum : 1;
    let allocatedAmountSum = 0;
    return rawItems.map((item, idx) => {
      const planAmount =
        idx === rawItems.length - 1
          ? Math.max(0, Math.round(effectiveOverallTotal - allocatedAmountSum))
          : Math.round(item.rawSubtotal * scaleRatio);
      allocatedAmountSum += planAmount;
      return {
        ...item,
        effectiveRatePerBox:
          item.totalMealBoxes > 0
            ? Math.round((planAmount / item.totalMealBoxes) * 100) / 100
            : item.unitRate,
        planAmount,
      };
    });
  }, [
    customerType,
    schedule,
    selectedMeals,
    mealTimes,
    mealBoxCounts,
    pricing.totalBoxes,
    durationDays,
    scaledMenu,
    productPerBox,
    kitchenPerBox,
    profitPerBox,
    deliveryPerBox,
    effectiveOverallTotal,
  ]);

  const rawForecast = useMemo(
    () =>
      forecastKeyRawMaterials({
        scaledMenu,
        selectedMeals,
        durationDays,
        schedule,
      }),
    [scaledMenu, selectedMeals, durationDays, schedule]
  );

  const directMealSlots = useMemo(
    () =>
      selectedMeals.map((m) => ({
        meal: MEAL_LABEL_MAP[m],
        time: mealTimes[m],
        boxes: customerType === "box" ? mealBoxCounts[m] || 1 : 1,
      })),
    [selectedMeals, mealTimes, customerType, mealBoxCounts]
  );

  const calcDirectMealDefaults = useMemo(
    () =>
      calculateSlotPlanDefaults({
        scaledMenu,
        meals: directMealSlots,
        durationDays,
        schedule,
        productRate: productPerBox,
        deliveryRate: deliveryPerBox,
        kitchenRate: kitchenPerBox,
        profitRate: profitPerBox,
        discountType,
        discountValue,
        totalBoxesOverride: effectiveTotalBoxesOverride,
      }),
    [
      scaledMenu,
      directMealSlots,
      durationDays,
      schedule,
      productPerBox,
      deliveryPerBox,
      kitchenPerBox,
      profitPerBox,
      discountType,
      discountValue,
      effectiveTotalBoxesOverride,
    ]
  );

  const directMealPaymentPlan = useMemo<MealSlotPayMap>(() => {
    const active = getActiveMealNames(directMealSlots);
    const totals = directMealTotalsOverride
      ? directMealTotalsOverride
      : editableOverallTotal !== null
        ? distributeTotalAcrossMeals(
            active,
            Math.max(0, editableOverallTotal),
            calcDirectMealDefaults
          )
        : calcDirectMealDefaults;
    const paids = directMealPaidOverride
      ? directMealPaidOverride
      : directPaidAmount !== null
        ? distributePaidAcrossMeals(active, Math.max(0, directPaidAmount), totals)
        : totals;
    const out: MealSlotPayMap = {};
    for (const mn of active) {
      out[mn] = {
        total: Number(totals[mn] ?? 0),
        paid: Number(paids[mn] ?? 0),
      };
    }
    return out;
  }, [
    directMealSlots,
    directMealTotalsOverride,
    directMealPaidOverride,
    editableOverallTotal,
    directPaidAmount,
    calcDirectMealDefaults,
  ]);

  const allocationSourceTotal =
    entryMode === "direct" && directSaveToClient && directPaidAmount !== null
      ? directPaidAmount
      : effectiveOverallTotal;

  const autoAllocationPreview = useMemo(
    () =>
      calculatePaymentSplit({
        amountPaid: allocationSourceTotal,
        totalBoxes: pricing.totalBoxes,
        productRate: productPerBox,
        deliveryRate: deliveryPerBox,
        kitchenRate: kitchenPerBox,
        profitRate: profitPerBox,
        foodOpenPct: data.settings.foodOpenPct,
        foodReservePct: data.settings.foodReservePct,
      }),
    [
      allocationSourceTotal,
      pricing.totalBoxes,
      productPerBox,
      deliveryPerBox,
      kitchenPerBox,
      profitPerBox,
      data.settings.foodOpenPct,
      data.settings.foodReservePct,
    ]
  );

  useEffect(() => {
    setCustomAllocation(null);
  }, [allocationSourceTotal, pricing.totalBoxes]);

  const perBoxStickerItems = useMemo(
    () =>
      expandMenuForPerBoxStickers(
        scaledMenu,
        selectedMeals.map((m) => ({
          meal: MEAL_LABEL_MAP[m],
          time: mealTimes[m],
          boxes: customerType === "box" ? mealBoxCounts[m] || 1 : 1,
        })),
        activeBoxCountsParam,
        schedule
      ),
    [
      scaledMenu,
      selectedMeals,
      mealTimes,
      customerType,
      mealBoxCounts,
      activeBoxCountsParam,
      schedule,
    ]
  );

  function toggleMeal(meal: MealType) {
    setSelectedMeals((prev) => {
      if (prev.includes(meal)) {
        if (prev.length === 1) {
          toast.error("Select at least 1 meal slot.");
          return prev;
        }
        return prev.filter((m) => m !== meal);
      }
      return (["breakfast", "lunch", "dinner"] as MealType[]).filter(
        (m) => m === meal || prev.includes(m)
      );
    });
  }

  function handlePlanTypeChange(nextType: "trial" | "package") {
    if (customerType === "box" && nextType === "trial") {
      toast.info("Box Type customers use Direct Package plans only (no 6-day trial).");
      return;
    }
    setPlanType(nextType);
  }

  function handleCustomerTypeChange(nextType: "normal" | "box") {
    if (nextType === customerType) return;
    skipAutoMenuResetRef.current = false;
    setCustomerType(nextType);
    setEditableOverallTotal(null);
    setCustomAllocation(null);
    if (nextType === "box") {
      setHeightCm(0);
      setWeightKg(0);
      setManualMacros({
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
        calories: 0,
      });
      setPlanType("package");
      const currentDaily = selectedMeals.reduce(
        (sum, m) => sum + Math.max(1, mealBoxCounts[m] || 1),
        0
      );
      setTotalBoxesInput((prev) =>
        prev > 0 ? prev : Math.max(currentDaily, 26)
      );
    } else {
      setHeightCm((prev) => (prev === 0 ? 170 : prev));
      setWeightKg((prev) => (prev === 0 ? 72 : prev));
      setManualMacros(null);
      setProteinPerBox(0);
      setMealBoxCounts({ breakfast: 1, lunch: 1, dinner: 1 });
    }
  }

  function buildMealSlots(): MealSlot[] {
    return selectedMeals.map((m) => ({
      meal: MEAL_LABEL_MAP[m],
      time: mealTimes[m],
      ...(customerType === "box"
        ? { boxes: Math.max(1, Math.round(mealBoxCounts[m] || 1)) }
        : {}),
    }));
  }

  function validateLeadNameAndPhone(): boolean {
    if (!name.trim()) {
      toast.error("Please enter Customer Name first.");
      return false;
    }
    const cleanDigits = phone.replace(/\D/g, "");
    if (cleanDigits.length !== 10) {
      setPhoneError("Please enter a valid 10-digit phone number.");
      toast.error("Please enter a valid 10-digit phone number.");
      return false;
    }
    setPhoneError("");
    if (isDetailRequiredLeadSource(leadSource) && !leadSourceDetail.trim()) {
      const lbl =
        leadSource === "Social Media"
          ? "Social Media platform (e.g. Instagram, Facebook, YouTube)"
          : leadSource === "Gym"
            ? "Gym name"
            : "custom Lead Source details";
      toast.error(`Please enter the ${lbl}.`);
      return false;
    }
    return true;
  }

  async function handleSaveEditedEnquiry() {
    if (!editingEnquiryRecord) return;
    if (!validateLeadNameAndPhone()) return;
    if (
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - effectiveOverallTotal) > 1
    ) {
      toast.error(
        `Dashboard Allocation Preview total (${rupee(sumAllocation(customAllocation))}) must match Overall Price (${rupee(effectiveOverallTotal)}). Click "Split Remaining to Food" or reset.`
      );
      return;
    }
    setBusy(true);
    const mealSlots = buildMealSlots();
    try {
      await updateEnquiry({
        enquiryId: editingEnquiryRecord.id,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        heightCm: customerType === "box" && heightCm === 0 ? 0 : heightCm,
        weightKg: customerType === "box" && weightKg === 0 ? 0 : weightKg,
        goal,
        activity,
        leadSource,
        leadSourceDetail: isDetailRequiredLeadSource(leadSource)
          ? leadSourceDetail.trim()
          : "",
        targetProtein: dailyTargets.protein,
        targetCarbs: dailyTargets.carbs,
        targetFat: dailyTargets.fat,
        targetFiber: dailyTargets.fiber,
        targetCalories: dailyTargets.calories,
        splitMode:
          selectedMeals.length === 3 && !customizeSplit ? "equal_33" : "custom",
        customMealTargets: {
          ...customMealTargets,
          dietPreference,
          location: location.trim(),
          customerType,
          proteinPerBox,
          preferredStartDate: startDate,
          preferredEndDate: boxEndDate,
          ...(customerType === "box" && effectiveTotalBoxesOverride
            ? { totalBoxes: effectiveTotalBoxesOverride }
            : {}),
          ...(customAllocation ? { customAllocation } : {}),
        },
        planType: effectivePlanType,
        durationDays,
        schedule,
        meals: mealSlots,
        scaledMenu,
        avgFoodPerBox: effectiveAvgFoodPerBox,
        productCostPerBox: productPerBox,
        kitchenCostPerBox: kitchenPerBox,
        profitPerBox,
        deliveryCostPerBox: deliveryPerBox,
        discountType,
        discountValue,
        discountAmount: pricing.discountAmount,
        finalTotalPrice: effectiveOverallTotal,
      });

      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Saved changes to enquiry for ${name.trim()}!`);
      setSearchParams({});
      onSaved?.();
    } catch (e: any) {
      toast.error(e.message || "Failed to update enquiry");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDirectClientFlow(alsoStickers = false) {
    if (!validateLeadNameAndPhone()) return;
    if (!address.trim()) {
      toast.error("Delivery Address is required to save directly to Clients.");
      return;
    }
    const paidNow = Math.max(
      0,
      directPaidAmount !== null ? directPaidAmount : effectiveOverallTotal
    );
    if (
      paidNow > 0 &&
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - paidNow) > 1
    ) {
      toast.error(
        `Dashboard Allocation Preview total (${rupee(sumAllocation(customAllocation))}) must match Amount Paid (${rupee(paidNow)}). Click "Split Remaining to Food" or reset.`
      );
      return;
    }
    setBusy(true);
    const mealSlots = buildMealSlots();
    try {
      const client = await createDirectClient({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        heightCm: customerType === "box" && heightCm === 0 ? 0 : heightCm,
        weightKg: customerType === "box" && weightKg === 0 ? 0 : weightKg,
        goal,
        activity,
        leadSource,
        leadSourceDetail: isDetailRequiredLeadSource(leadSource)
          ? leadSourceDetail.trim()
          : "",
        dietPreference,
        customerType,
        proteinPerBox,
        settings: data.settings,
        planType: effectivePlanType,
        meals: mealSlots,
        schedule,
        durationDays,
        startDate,
        totalBoxesOverride: effectiveTotalBoxesOverride,
        targetMacros: {
          protein: dailyTargets.protein,
          carbs: dailyTargets.carbs,
          fat: dailyTargets.fat,
          fiber: dailyTargets.fiber,
          calories: dailyTargets.calories,
          customerType,
          proteinPerBox,
          ...(effectiveTotalBoxesOverride
            ? { totalBoxes: effectiveTotalBoxesOverride }
            : {}),
        },
        scaledMenu,
        totalAmount: effectiveOverallTotal,
        paidAmount: paidNow,
        method: directPaymentMethod,
        dueDate: effectiveOverallTotal - paidNow > 0 ? directDueDate : null,
        productRate: productPerBox,
        deliveryRate: deliveryPerBox,
        kitchenRate: kitchenPerBox,
        profitRate: profitPerBox,
        customAllocation,
        mealPaymentPlan: directMealPaymentPlan,
        notes: "Direct client added (skipped Enquiries)",
      });

      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      if (alsoStickers) {
        await downloadClientQuotationWithStickersPdf({
          customerName: name.trim(),
          age: effectiveAge,
          heightCm,
          weightKg,
          phone: phone.trim(),
          address: address.trim(),
          location: location.trim(),
          goal,
          dietPreference,
          selectedMeals,
          planMatrix,
          scaledMenu,
          meals: mealSlots,
          mealBoxCounts: activeBoxCountsParam,
          schedule,
        });
      }

      toast.success(
        `Saved ${name.trim()} (${client.code}) directly to Clients — payment queued in Finance → Convert!`
      );
      resetAllFormFields();
      onDirectSaved?.(client.id);
    } catch (e: any) {
      toast.error(e.message || "Failed to save direct client");
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalQuotationAndDownload(alsoStickers = false) {
    if (editingEnquiryRecord) {
      await handleSaveEditedEnquiry();
      return;
    }
    if (entryMode === "direct" && directSaveToClient) {
      await handleSaveDirectClientFlow(alsoStickers);
      return;
    }
    if (!validateLeadNameAndPhone()) return;
    if (
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - effectiveOverallTotal) > 1
    ) {
      toast.error(
        `Dashboard Allocation Preview total (${rupee(sumAllocation(customAllocation))}) must match Overall Price (${rupee(effectiveOverallTotal)}). Click "Split Remaining to Food" or reset.`
      );
      return;
    }
    setBusy(true);
    const mealSlots = buildMealSlots();
    try {
      await createEnquiry({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        heightCm: customerType === "box" && heightCm === 0 ? 0 : heightCm,
        weightKg: customerType === "box" && weightKg === 0 ? 0 : weightKg,
        goal,
        activity,
        leadSource,
        leadSourceDetail: isDetailRequiredLeadSource(leadSource)
          ? leadSourceDetail.trim()
          : "",
        targetProtein: dailyTargets.protein,
        targetCarbs: dailyTargets.carbs,
        targetFat: dailyTargets.fat,
        targetFiber: dailyTargets.fiber,
        targetCalories: dailyTargets.calories,
        splitMode: selectedMeals.length === 3 && !customizeSplit ? "equal_33" : "custom",
        customMealTargets: {
          ...customMealTargets,
          dietPreference,
          location: location.trim(),
          customerType,
          proteinPerBox,
          preferredStartDate: startDate,
          preferredEndDate: boxEndDate,
          ...(customerType === "box" && effectiveTotalBoxesOverride
            ? { totalBoxes: effectiveTotalBoxesOverride }
            : {}),
          ...(customAllocation ? { customAllocation } : {}),
        },
        planType: effectivePlanType,
        durationDays,
        schedule,
        meals: mealSlots,
        scaledMenu,
        avgFoodPerBox: effectiveAvgFoodPerBox,
        productCostPerBox: productPerBox,
        kitchenCostPerBox: kitchenPerBox,
        profitPerBox,
        deliveryCostPerBox: deliveryPerBox,
        discountType,
        discountValue,
        discountAmount: pricing.discountAmount,
        finalTotalPrice: effectiveOverallTotal,
      });

      await qc.invalidateQueries({ queryKey: ["tfb-data"] });

      if (alsoStickers) {
        await downloadClientQuotationWithStickersPdf({
          customerName: name.trim(),
          age: effectiveAge,
          heightCm,
          weightKg,
          phone: phone.trim(),
          address: address.trim(),
          location: location.trim(),
          goal,
          dietPreference,
          selectedMeals,
          planMatrix,
          scaledMenu,
          meals: mealSlots,
          mealBoxCounts: activeBoxCountsParam,
          schedule,
        });
        toast.success(
          `Saved to Supabase Enquiries & downloaded "The Fuel Box - ${name.trim()} Quotation & Stickers.pdf"`
        );
      } else {
        await downloadClientQuotationPdf({
          customerName: name.trim(),
          age: effectiveAge,
          heightCm,
          weightKg,
          phone: phone.trim(),
          address: address.trim(),
          location: location.trim(),
          goal,
          dietPreference,
          selectedMeals,
          planMatrix,
        });
        toast.success(
          `Saved to Supabase Enquiries & downloaded "The Fuel Box - ${name.trim()} Quotation.pdf"`
        );
      }
      resetAllFormFields();
      onSaved?.();
    } catch (e: any) {
      toast.error(e.message || "Failed to save quotation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {editingEnquiryRecord ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm text-amber-950">
          <div className="flex items-center gap-2">
            <Edit3 className="h-4 w-4 text-amber-700" />
            <span>
              <strong>Editing Enquiry:</strong> {editingEnquiryRecord.name} (
              {editingEnquiryRecord.phone})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => {
                setSearchParams({});
                resetAllFormFields();
              }}
            >
              <X className="h-3.5 w-3.5" /> Cancel Edit
            </Button>
            <Button
              size="sm"
              type="button"
              disabled={busy}
              onClick={handleSaveEditedEnquiry}
            >
              <Save className="h-3.5 w-3.5" /> Save Changes
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEntryMode("enquiry")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                entryMode === "enquiry"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              Enquiry / Quotation
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("direct")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                entryMode === "direct"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" /> Direct (Phone-Call / Direct Client)
            </button>
          </div>
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() => {
              resetAllFormFields();
              toast.success("Form draft cleared.");
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Clear / Reset
          </Button>
        </div>
      )}

      <div className="grid gap-7 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <Card className="p-6 shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 1
                </p>
                <h2 className="text-lg font-bold">
                  {editingEnquiryRecord
                    ? "Edit Enquiry Details"
                    : entryMode === "direct"
                      ? "Direct Client / Phone-Call Entry"
                      : "New Client / Enquiry"}
                </h2>
              </div>
              <Badge variant={customerType === "box" ? "amber" : "green"}>
                {customerType === "box"
                  ? "Box Type Customer"
                  : entryMode === "direct"
                    ? "Direct Mode"
                    : "Lead Entry"}
              </Badge>
            </div>

            <div className="mb-4">
              <label className="text-xs font-semibold text-muted-foreground">
                Customer Type
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleCustomerTypeChange("normal")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    customerType === "normal"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-foreground hover:bg-muted/60"
                  }`}
                >
                  Normal Customer
                </button>
                <button
                  type="button"
                  onClick={() => handleCustomerTypeChange("box")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    customerType === "box"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-foreground hover:bg-muted/60"
                  }`}
                >
                  <Package className="h-3.5 w-3.5" /> Box Type Customer
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Customer Name *
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                    setPhone(digitsOnly);
                    if (phoneError) setPhoneError("");
                  }}
                  placeholder="10-digit mobile"
                  className={`mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm focus:ring-2 focus:ring-ring focus:outline-none ${
                    phoneError ? "border-rose-500" : ""
                  }`}
                />
                {phoneError && (
                  <p className="mt-1 text-xs font-semibold text-rose-600">
                    {phoneError}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Location / Area
                </label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Nava India, Peelamedu"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Delivery Address
                </label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Flat / Street / Landmark"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Height (cm)
                </label>
                <input
                  type="number"
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Weight (kg)
                </label>
                <input
                  type="number"
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Age (Opt · def 25)
                </label>
                <input
                  type="number"
                  min={14}
                  max={90}
                  placeholder="25"
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Gender
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Goal
                </label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as Goal)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                >
                  <option value="Weight Loss">Weight Loss</option>
                  <option value="Weight Gain">Weight Gain</option>
                  <option value="Muscle Gain">Muscle Gain</option>
                  <option value="Maintenance Diet">Maintenance Diet</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Activity
                </label>
                <select
                  value={activity}
                  onChange={(e) => setActivity(e.target.value as ActivityLevel)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                >
                  {ACTIVITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Scientific BMI & BMR/TDEE Indicator */}
            {customerType === "normal" && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      scientific.bmiCategory === "Normal"
                        ? "green"
                        : scientific.bmiCategory === "Underweight"
                          ? "blue"
                          : "amber"
                    }
                  >
                    BMI {scientific.bmi} · {scientific.bmiCategory}
                  </Badge>
                  <span className="text-muted-foreground">
                    Suggested Goal: <strong className="text-foreground">{scientific.suggestedGoal}</strong>
                  </span>
                  <span className="text-muted-foreground">
                    · BMR: <strong>{scientific.bmr}</strong> kcal · TDEE: <strong>{scientific.tdee}</strong> kcal
                  </span>
                </div>
                {goal !== scientific.suggestedGoal && (
                  <button
                    type="button"
                    onClick={() => setGoal(scientific.suggestedGoal)}
                    className="font-semibold text-primary hover:underline"
                  >
                    Apply {scientific.suggestedGoal}
                  </button>
                )}
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Diet Preference *
                </label>
                <select
                  value={dietPreference}
                  onChange={(e) =>
                    setDietPreference(e.target.value as DietPreference)
                  }
                  className="mt-1.5 w-full rounded-xl border bg-card px-3 py-2 text-sm font-semibold text-primary"
                >
                  <option value="Pure Veg">Pure Veg</option>
                  <option value="Eggetarian">Eggetarian (Veg + Egg)</option>
                  <option value="Non-Veg">Non-Veg</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Lead Source *
                </label>
                <select
                  value={leadSource}
                  onChange={(e) => {
                    const next = e.target.value;
                    setLeadSource(next);
                    if (!isDetailRequiredLeadSource(next)) {
                      setLeadSourceDetail("");
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
              {isDetailRequiredLeadSource(leadSource) && (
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
                    className="mt-1.5 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6 shadow-card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 2
                </p>
                <h2 className="text-lg font-bold">
                  {customerType === "box"
                    ? "Box Counts, Protein / Fixed Menu & Schedule"
                    : "Nutrition Target, 33.33% Split & Meal Slots"}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {entryMode === "direct" && customerType === "normal" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={directMenuCalculated ? "secondary" : "primary"}
                    onClick={handleCalculateAndChangeDirectMenu}
                  >
                    <Calculator className="h-3.5 w-3.5" /> Calculate and Change Menu
                  </Button>
                )}
                {entryMode === "direct" &&
                  customerType === "normal" &&
                  directMenuCalculated && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        skipAutoMenuResetRef.current = false;
                        setDirectMenuCalculated(false);
                        setEditedMealsByKey({});
                      }}
                    >
                      Use Fixed Menu
                    </Button>
                  )}
                {customerType === "box" && hasBoxMacroTarget && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      skipAutoMenuResetRef.current = false;
                      setManualMacros({
                        protein: 0,
                        carbs: 0,
                        fat: 0,
                        fiber: 0,
                        calories: 0,
                      });
                    }}
                  >
                    Reset Fixed Menu (0)
                  </Button>
                )}
                {manualMacros && customerType === "normal" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setManualMacros(null)}
                  >
                    Reset Auto
                  </Button>
                )}
                <Badge variant="blue">
                  <Flame className="h-3 w-3" /> {dailyTargets.calories} kcal
                </Badge>
              </div>
            </div>

            {entryMode === "direct" && customerType === "normal" && (
              <div className="mb-3 rounded-xl border border-primary/25 bg-accent/40 px-3 py-2 text-xs">
                {directMenuCalculated ? (
                  <span className="font-semibold text-emerald-800">
                    Nutrition-scaled menu active. Click <strong>Use Fixed Menu</strong> to revert to the unscaled Fixed Menu.
                  </span>
                ) : (
                  <span className="font-semibold text-primary">
                    Fixed Menu active by default. Enter targets below or click{" "}
                    <strong>Calculate and Change Menu</strong> to scale the menu.
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ["protein", "Protein (g)"],
                  ["carbs", "Carbs (g)"],
                  ["fat", "Fat (g)"],
                  ["fiber", "Fiber (g)"],
                  ["calories", "Calories"],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    {label}
                  </label>
                  <input
                    type="number"
                    value={dailyTargets[key]}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      skipAutoMenuResetRef.current = false;
                      setManualMacros({
                        ...dailyTargets,
                        [key]: val,
                      });
                      if (entryMode === "direct" && customerType === "normal") {
                        setDirectMenuCalculated(true);
                      }
                    }}
                    className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-sm font-semibold"
                  />
                </div>
              ))}
            </div>

            {/* 1-Month Estimated Weight Projection Card */}
            {customerType === "normal" && (
              <div className="mt-4 rounded-xl border border-primary/25 bg-accent/40 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-primary">
                    Estimated 1-Month Projection ({weightProjection.dailyCalorieDiff >= 0 ? "+" : ""}
                    {weightProjection.dailyCalorieDiff} kcal/day)
                  </span>
                  <Badge variant="green">Assumption / Estimate</Badge>
                </div>
                <div className="mt-1 text-sm font-bold text-foreground">
                  {weightProjection.summaryText}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {weightProjection.disclaimer}
                </div>
              </div>
            )}

            <div className="mt-5 space-y-5 border-t pt-4">
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {customerType === "box"
                      ? "Meal Slots, Boxes / Day & Times"
                      : "Meal Slots & Delivery Times"}
                  </label>
                  {customerType === "normal" && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-primary">
                      <input
                        type="checkbox"
                        checked={customizeSplit}
                        onChange={(e) => setCustomizeSplit(e.target.checked)}
                      />
                      Customize Per-Meal Targets
                    </label>
                  )}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {(["breakfast", "lunch", "dinner"] as MealType[]).map((m) => {
                    const checked = selectedMeals.includes(m);
                    return (
                      <div
                        key={m}
                        className={`flex flex-wrap items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 transition ${
                          checked ? "border-primary/40 bg-card shadow-2xs" : "bg-muted/30 opacity-75"
                        }`}
                      >
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMeal(m)}
                          />
                          {MEAL_LABEL_MAP[m]}
                        </label>
                        <div className="flex items-center gap-1.5">
                          {customerType === "box" && (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={100}
                                disabled={!checked}
                                value={mealBoxCounts[m] ?? 1}
                                onChange={(e) =>
                                  setMealBoxCounts((prev) => ({
                                    ...prev,
                                    [m]: Math.max(1, Number(e.target.value) || 1),
                                  }))
                                }
                                title="Boxes per day for this slot"
                                className="w-12 rounded-lg border px-1 py-1 text-center text-xs font-bold text-primary disabled:opacity-40"
                              />
                              <span className="text-[10px] font-semibold text-muted-foreground">
                                box/d
                              </span>
                            </div>
                          )}
                          <input
                            value={mealTimes[m]}
                            onChange={(e) =>
                              setMealTimes({ ...mealTimes, [m]: e.target.value })
                            }
                            disabled={!checked}
                            className="w-20 rounded-lg border bg-card px-2 py-1 text-xs disabled:opacity-40"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                {customerType === "box" ? (
                  <div className="space-y-3 rounded-2xl border bg-muted/25 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary">
                        Direct Box Plan (No 6d Trial)
                      </span>
                      <Badge variant="amber">{dailyBoxes} boxes / day</Badge>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Total Boxes
                        </label>
                        <input
                          type="number"
                          min={dailyBoxes}
                          value={totalBoxesInput}
                          onChange={(e) =>
                            setTotalBoxesInput(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-sm font-bold text-primary"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Schedule
                        </label>
                        <select
                          value={boxSchedule}
                          onChange={(e) => setBoxSchedule(e.target.value as Schedule)}
                          className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-xs font-semibold"
                        >
                          <option value="mon_to_sat">Mon–Sat</option>
                          <option value="mon_to_fri">Mon–Fri</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="rounded-xl border bg-card px-3 py-1.5 text-xs">
                        <div className="text-[10px] text-muted-foreground">
                          Auto Days &amp; End Date
                        </div>
                        <div className="mt-0.5 font-bold text-foreground">
                          {durationDays} Days → {ddmmyyyy(boxEndDate)}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                      <span className="text-muted-foreground">Quick plan:</span>
                      {[
                        { d: 6, label: `6d (${6 * dailyBoxes} boxes)`, sched: "mon_to_sat" as Schedule },
                        { d: 22, label: `22d (${22 * dailyBoxes} boxes)`, sched: "mon_to_fri" as Schedule },
                        { d: 26, label: `26d (${26 * dailyBoxes} boxes)`, sched: "mon_to_sat" as Schedule },
                      ].map((preset) => (
                        <button
                          key={preset.d}
                          type="button"
                          onClick={() => {
                            setTotalBoxesInput(preset.d * dailyBoxes);
                            setBoxSchedule(preset.sched);
                          }}
                          className={`rounded-lg border px-2.5 py-1 font-semibold ${
                            totalBoxesInput === preset.d * dailyBoxes &&
                            boxSchedule === preset.sched
                              ? "border-primary bg-primary/10 text-primary"
                              : "bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border bg-muted/25 p-4">
                    {/* Primary Enquiry Plan: Trial, 22d (Mon-Fri), 26d (Mon-Sat) + Editable Days */}
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground">
                          Primary Enquiry Plan
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              handlePlanTypeChange("trial");
                              setNormalSchedule(trialDays <= 5 ? "mon_to_fri" : "mon_to_sat");
                            }}
                            className={`whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                              planType === "trial"
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "bg-card text-foreground hover:bg-muted/50"
                            }`}
                          >
                            {trialDays}d Trial
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handlePlanTypeChange("package");
                              setNormalSchedule("mon_to_fri");
                              setPackageDays(22);
                            }}
                            className={`whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                              planType === "package" && normalSchedule === "mon_to_fri"
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "bg-card text-foreground hover:bg-muted/50"
                            }`}
                          >
                            22d Plan (Mon–Fri)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handlePlanTypeChange("package");
                              setNormalSchedule("mon_to_sat");
                              setPackageDays(26);
                            }}
                            className={`whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                              planType === "package" && normalSchedule === "mon_to_sat"
                                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                                : "bg-card text-foreground hover:bg-muted/50"
                            }`}
                          >
                            26d Plan (Mon–Sat)
                          </button>
                        </div>
                      </div>

                      <div className="sm:w-44">
                        <label className="text-xs font-semibold text-muted-foreground">
                          {planType === "trial"
                            ? "Trial Days (Default 6)"
                            : `Package Days (Default ${normalSchedule === "mon_to_fri" ? 22 : 26})`}
                        </label>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={90}
                            value={planType === "trial" ? trialDays : packageDays}
                            onChange={(e) => {
                              const val = Math.max(
                                1,
                                Math.min(90, Number(e.target.value) || 1)
                              );
                              if (planType === "trial") {
                                setTrialDays(val);
                                setNormalSchedule(val <= 5 ? "mon_to_fri" : "mon_to_sat");
                              } else {
                                setPackageDays(val);
                              }
                            }}
                            className="w-24 rounded-xl border border-primary/40 bg-card px-3 py-2 text-center text-sm font-extrabold text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                          />
                          <span className="text-xs font-semibold text-muted-foreground">
                            days
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Custom Day Chips + Start Date / End Date Summary Bar */}
                    <div className="space-y-2.5 rounded-xl border bg-card px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-muted-foreground">
                            Quick Days:
                          </span>
                          {[20, 22, 26, 30].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => {
                                handlePlanTypeChange("package");
                                setPackageDays(d);
                                if (d === 22) setNormalSchedule("mon_to_fri");
                                if (d === 26) setNormalSchedule("mon_to_sat");
                              }}
                              className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold transition ${
                                planType === "package" && packageDays === d
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "bg-muted/40 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {d}d
                            </button>
                          ))}
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          Selected:{" "}
                          <strong className="text-foreground">
                            {durationDays} Days ({planType === "trial" ? "Trial" : "Package"} ·{" "}
                            {schedule === "mon_to_fri" ? "Mon–Fri" : "Mon–Sat"})
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-2">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
                          <span>Start Date</span>
                          <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value || todayISO())}
                            className="rounded-lg border border-primary/30 bg-background px-2.5 py-1 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        </label>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-[11px] text-muted-foreground">End Date:</span>
                          <strong className="rounded-lg bg-primary/10 px-2.5 py-1 text-primary">
                            {ddmmyyyy(boxEndDate)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="text-xs text-muted-foreground">
                Live synced with Step 2 macros, carbs, fiber &amp; meal slots (zero stale prices).
              </div>
              <Button
                type="button"
                size="md"
                onClick={handleGenerateMealPlan}
              >
                <Sparkles className="h-4 w-4" /> Generate Meal Plan
              </Button>
            </div>
          </Card>
        </div>

        {/* Right: Internal Cost Engine -> Plan Pricing Summary (with Custom Macro Assignment on Click) */}
        <div className="space-y-5 xl:col-span-5">
          <Card className="p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-primary" />
                <h2 className="text-base font-bold">Internal Pricing Engine</h2>
              </div>
              <Badge variant="wine">
                <EyeOff className="h-3 w-3" /> Hidden from Client
              </Badge>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2">
                <span>
                  {customerType === "box"
                    ? `Total Boxes (${durationDays}d · ${dailyBoxes} boxes/day)`
                    : `Total Boxes (${durationDays}d × ${selectedMeals.length})`}
                </span>
                <span className="font-bold">{pricing.totalBoxes} boxes</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border px-3 py-2">
                <div>
                  <div className="font-medium">Scaled Food Material Cost</div>
                  <div className="text-[11px] text-muted-foreground">
                    Avg {rupee(effectiveAvgFoodPerBox)} / box
                  </div>
                </div>
                <span className="font-bold">{rupee(effectiveTotalFoodCost)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Box / box
                  </label>
                  <input
                    type="number"
                    value={productPerBox}
                    onChange={(e) => {
                      setProductPerBox(Number(e.target.value) || 0);
                      setEditableOverallTotal(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {rupee(pricing.totalProductCost)}
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Kitchen / box
                  </label>
                  <input
                    type="number"
                    value={kitchenPerBox}
                    onChange={(e) => {
                      setKitchenPerBox(Number(e.target.value) || 0);
                      setEditableOverallTotal(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {rupee(pricing.totalKitchenCost)}
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Profit / box
                  </label>
                  <input
                    type="number"
                    value={profitPerBox}
                    onChange={(e) => {
                      setProfitPerBoxOverride(Number(e.target.value) || 0);
                      setEditableOverallTotal(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {rupee(pricing.totalProfit)}
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Delivery / box
                  </label>
                  <input
                    type="number"
                    value={deliveryPerBox}
                    onChange={(e) => {
                      setDeliveryPerBox(Number(e.target.value) || 0);
                      setEditableOverallTotal(null);
                    }}
                    className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {rupee(pricing.totalDeliveryCost)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-dashed p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Tag className="h-3.5 w-3.5" /> Optional Discount (hidden if empty)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={discountType}
                    onChange={(e) => {
                      setDiscountType(e.target.value as "none" | "percent" | "flat");
                      setEditableOverallTotal(null);
                    }}
                    className="rounded-xl border bg-card px-2.5 py-1.5 text-sm"
                  >
                    <option value="none">No Discount</option>
                    <option value="percent">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                  <input
                    type="number"
                    disabled={discountType === "none"}
                    min={0}
                    max={discountType === "percent" ? 100 : undefined}
                    value={discountValue}
                    onChange={(e) => {
                      setDiscountValue(Number(e.target.value) || 0);
                      setEditableOverallTotal(null);
                    }}
                    placeholder="Value"
                    className="rounded-xl border px-2.5 py-1.5 text-sm disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-wine p-4 text-wine-foreground">
                <div className="flex items-center justify-between text-xs opacity-80">
                  <span>
                    {entryMode === "direct"
                      ? "Overall Amount (Editable)"
                      : "Overall Quotation Price"}
                  </span>
                  <span>{rupee(effectivePerBoxPrice)} / box</span>
                </div>
                {entryMode === "direct" ? (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-2xl font-bold">₹</span>
                    <input
                      type="number"
                      min={0}
                      value={effectiveOverallTotal}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        setEditableOverallTotal(
                          Number.isFinite(raw) ? Math.max(0, raw) : 0
                        );
                        setDirectMealTotalsOverride(null);
                        setCustomAllocation(null);
                      }}
                      className="w-full rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-2xl font-bold text-white focus:border-white focus:outline-none"
                    />
                    {editableOverallTotal !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditableOverallTotal(null);
                          setDirectMealTotalsOverride(null);
                        }}
                        className="shrink-0 rounded-lg border border-white/25 px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
                        title="Reset to auto calculated total"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-1 text-3xl font-bold">
                    {rupee(effectiveOverallTotal)}
                  </div>
                )}
                {pricing.discountAmount > 0 && editableOverallTotal === null && (
                  <div className="mt-1 text-xs text-amber-300">
                    Discount: -{rupee(pricing.discountAmount)} (Subtotal:{" "}
                    {rupee(pricing.subtotal)})
                  </div>
                )}
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/15 pt-2.5 text-[11px] opacity-90">
                  <div>
                    Chicken: <strong>{rawForecast.chickenKg} kg</strong>
                  </div>
                  <div>
                    Paneer: <strong>{rawForecast.paneerKg} kg</strong>
                  </div>
                  <div>
                    Soya: <strong>{rawForecast.soyaKg} kg</strong>
                  </div>
                </div>
              </div>

              {entryMode === "direct" && !editingEnquiryRecord && (
                <div className="space-y-3 rounded-xl border border-primary/30 bg-accent/35 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-primary">
                    <input
                      type="checkbox"
                      checked={directSaveToClient}
                      onChange={(e) => setDirectSaveToClient(e.target.checked)}
                    />
                    Save to Direct Client (Skip Enquiries &amp; Activate Immediately)
                  </label>
                  {directSaveToClient && (
                    <div className="space-y-3 border-t border-primary/15 pt-2 text-xs">
                      <MealWisePaymentSection
                        compact
                        meals={directMealSlots}
                        value={directMealPaymentPlan}
                        defaultTotals={calcDirectMealDefaults}
                        onChange={(next) => {
                          const active = getActiveMealNames(directMealSlots);
                          const sums = sumMealPaymentMap(active, next);
                          const totalsMap: MealPaidSplit = {};
                          const paidsMap: MealPaidSplit = {};
                          for (const mn of active) {
                            totalsMap[mn] = Number(next[mn]?.total ?? 0);
                            paidsMap[mn] = Number(next[mn]?.paid ?? 0);
                          }
                          setDirectMealTotalsOverride(totalsMap);
                          setDirectMealPaidOverride(paidsMap);
                          setEditableOverallTotal(sums.totalAmount);
                          setDirectPaidAmount(sums.paidAmount);
                          setCustomAllocation(null);
                        }}
                        onResetTotals={() => {
                          setDirectMealTotalsOverride(null);
                          setEditableOverallTotal(null);
                        }}
                        title="Direct Client Total & Paid — Meal-Wise / Overall"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="font-semibold text-muted-foreground">
                            Method
                          </label>
                          <select
                            value={directPaymentMethod}
                            onChange={(e) => setDirectPaymentMethod(e.target.value)}
                            className="mt-1 w-full rounded-xl border bg-card px-2 py-1.5"
                          >
                            {PAYMENT_METHODS.map((pm) => (
                              <option key={pm} value={pm}>
                                {pm}
                              </option>
                            ))}
                          </select>
                        </div>
                        {customerType === "normal" && (
                          <div>
                            <label className="font-semibold text-muted-foreground">
                              Start Date
                            </label>
                            <input
                              type="date"
                              value={startDate}
                              onChange={(e) => setStartDate(e.target.value)}
                              className="mt-1 w-full rounded-xl border bg-card px-2 py-1.5"
                            />
                          </div>
                        )}
                      </div>
                      {effectiveOverallTotal -
                        (directPaidAmount !== null
                          ? directPaidAmount
                          : effectiveOverallTotal) >
                        0 && (
                        <div>
                          <label className="font-semibold text-muted-foreground">
                            Balance Due Date
                          </label>
                          <input
                            type="date"
                            value={directDueDate}
                            onChange={(e) => setDirectDueDate(e.target.value)}
                            className="mt-1 w-full rounded-xl border bg-card px-2 py-1.5"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                {editingEnquiryRecord ? (
                  <Button
                    size="lg"
                    onClick={handleSaveEditedEnquiry}
                    disabled={busy}
                  >
                    <Save className="h-4 w-4" /> Save Changes
                  </Button>
                ) : entryMode === "direct" && directSaveToClient ? (
                  <>
                    <Button
                      size="lg"
                      onClick={() => handleSaveDirectClientFlow(false)}
                      disabled={busy}
                    >
                      <UserCheck className="h-4 w-4" /> Save to Direct Client
                    </Button>
                    <Button
                      size="md"
                      variant="secondary"
                      onClick={() => handleSaveDirectClientFlow(true)}
                      disabled={busy}
                    >
                      <Sparkles className="h-4 w-4" /> Save Direct Client + Quotation &amp; Stickers (1 PDF)
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="lg"
                      onClick={() => handleFinalQuotationAndDownload(false)}
                      disabled={busy}
                    >
                      <Download className="h-4 w-4" /> Download Quotation (Save &amp; PDF)
                    </Button>
                    <Button
                      size="md"
                      variant="secondary"
                      onClick={() => handleFinalQuotationAndDownload(true)}
                      disabled={busy}
                    >
                      <Sparkles className="h-4 w-4" /> Download Quotation + Stickers (1 PDF)
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>

          {/* Plan Pricing Summary Matrix Card (After Internal Pricing Engine) */}
          <Card className="p-5 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                  Plan Matrix
                </p>
                <h2 className="text-base font-bold">
                  {customerType === "box"
                    ? "Box Plan Breakdown"
                    : "Plan Pricing Summary"}
                </h2>
              </div>
              <Badge variant="green">
                {durationDays}d · {schedule === "mon_to_fri" ? "Mon–Fri" : "Mon–Sat"}
              </Badge>
            </div>

            {customerType === "box" ? (
              <div className="overflow-x-auto rounded-xl border bg-card text-xs">
                <table className="w-full text-right">
                  <thead>
                    <tr className="border-b bg-forest text-[10px] uppercase text-forest-foreground">
                      <th className="px-2.5 py-2 text-left">Meal</th>
                      <th className="px-2 py-2">Box/d</th>
                      <th className="px-2 py-2">Boxes</th>
                      <th className="px-2 py-2">Rate</th>
                      <th className="px-2.5 py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {boxPlanBreakdown.map((row) => (
                      <tr key={row.mealType} className="border-b last:border-0">
                        <td className="px-2.5 py-2 text-left font-medium">
                          {row.mealName}
                        </td>
                        <td className="px-2 py-2 font-semibold">{row.boxesPerDay}</td>
                        <td className="px-2 py-2 font-semibold">
                          {row.totalMealBoxes}
                        </td>
                        <td className="px-2 py-2 text-muted-foreground tabular-nums">
                          {rupee(row.effectiveRatePerBox)}
                        </td>
                        <td className="px-2.5 py-2 font-bold tabular-nums">
                          {rupee(row.planAmount)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-accent/60 font-bold text-primary">
                      <td className="px-2.5 py-2 text-left">
                        Total ({durationDays}d)
                      </td>
                      <td className="px-2 py-2">{dailyBoxes}/d</td>
                      <td className="px-2 py-2">{pricing.totalBoxes}</td>
                      <td className="px-2 py-2 tabular-nums">
                        {rupee(effectivePerBoxPrice)}
                      </td>
                      <td className="px-2.5 py-2 tabular-nums">
                        {rupee(effectiveOverallTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className="border-t bg-muted/30 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  1-box/meal ref — 6d: <strong>{rupee(planMatrix.selectedTotal.trial)}</strong> · 22d (Mon–Fri): <strong>{rupee(planMatrix.selectedTotal.days22)}</strong> · 26d (Mon–Sat): <strong>{rupee(planMatrix.selectedTotal.days26)}</strong>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card text-xs">
                <table className="w-full text-right">
                  <thead>
                    <tr className="border-b bg-forest text-[10px] uppercase text-forest-foreground">
                      <th className="px-2.5 py-2 text-left">Meal</th>
                      <th className="px-2 py-2 whitespace-nowrap">{planMatrix.trialDays}-Day Trial</th>
                      <th className="px-2 py-2 whitespace-nowrap">22 Days (Mon–Fri)</th>
                      <th className="px-2.5 py-2 whitespace-nowrap">26 Days (Mon–Sat)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ["breakfast", "Breakfast", planMatrix.breakfast],
                        ["lunch", "Lunch", planMatrix.lunch],
                        ["dinner", "Dinner", planMatrix.dinner],
                      ] as const
                    )
                      .filter(([key]) => planMatrix.selectedMeals.includes(key))
                      .map(([key, lbl, vals]) => (
                        <tr key={key} className="border-b last:border-0">
                          <td className="px-2.5 py-2 text-left font-medium">{lbl}</td>
                          <td className="px-2 py-2 font-semibold tabular-nums whitespace-nowrap">
                            {rupee(vals.trial)}
                          </td>
                          <td className="px-2 py-2 font-semibold tabular-nums whitespace-nowrap">
                            {rupee(vals.days22)}
                          </td>
                          <td className="px-2.5 py-2 font-semibold tabular-nums whitespace-nowrap">
                            {rupee(vals.days26)}
                          </td>
                        </tr>
                      ))}
                    <tr className="bg-accent/60 font-bold text-primary">
                      <td className="px-2.5 py-2 text-left">
                        {planMatrix.selectedMeals.length === 3
                          ? "All 3 Meals"
                          : `Total (${planMatrix.selectedMeals.map((m) => MEAL_LABEL_MAP[m]).join(" + ")})`}
                      </td>
                      <td className="px-2 py-2 tabular-nums whitespace-nowrap">
                        {rupee(planMatrix.selectedTotal.trial)}
                      </td>
                      <td className="px-2 py-2 tabular-nums whitespace-nowrap">
                        {rupee(planMatrix.selectedTotal.days22)}
                      </td>
                      <td className="px-2.5 py-2 tabular-nums whitespace-nowrap">
                        {rupee(planMatrix.selectedTotal.days26)}
                      </td>
                    </tr>
                  </tbody>
                </table>
                {planType === "package" && durationDays !== 22 && durationDays !== 26 && (
                  <div className="flex items-center justify-between border-t bg-primary/5 px-3 py-2 text-xs font-bold text-primary">
                    <span>
                      Custom Selected Plan ({durationDays} Days ·{" "}
                      {schedule === "mon_to_fri" ? "Mon–Fri" : "Mon–Sat"})
                    </span>
                    <span className="tabular-nums">{rupee(effectiveOverallTotal)}</span>
                  </div>
                )}
              </div>
            )}

            {customerType === "normal" && customizeSplit && (
              <div className="space-y-2.5 border-t border-border/70 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-primary">
                    Custom Per-Meal Macro Assignment
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomizeSplit(false)}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    Hide
                  </button>
                </div>
                <div className="grid gap-2">
                  {selectedMeals.map((m) => (
                    <div
                      key={m}
                      className="rounded-xl border border-dashed border-primary/35 bg-accent/35 p-2.5"
                    >
                      <div className="mb-1.5 text-xs font-bold text-foreground">
                        {MEAL_LABEL_MAP[m]}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            Protein (g)
                          </span>
                          <input
                            type="number"
                            value={perMealTargets[m].protein}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  protein: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            Carbs (g)
                          </span>
                          <input
                            type="number"
                            value={perMealTargets[m].carbs}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  carbs: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            Calories
                          </span>
                          <input
                            type="number"
                            value={perMealTargets[m].calories}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  calories: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      {(showPreview || scaledMenu.length > 0) && (
        <Card className="p-5 shadow-card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div>
              <h3 className="text-base font-bold">
                Scaled {schedule === "mon_to_fri" ? "5-Day (Mon–Fri)" : "6-Day"} Menu, Client Quotation &amp; Stickers
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={previewMode === "client" ? "primary" : "outline"}
                onClick={() => setPreviewMode("client")}
              >
                <FileText className="h-3.5 w-3.5" /> Client Quotation View
              </Button>
              <Button
                size="sm"
                variant={previewMode === "internal" ? "primary" : "outline"}
                onClick={() => setPreviewMode("internal")}
              >
                Internal Cost Breakdown
              </Button>
              <Button
                size="sm"
                variant={previewMode === "stickers" ? "primary" : "outline"}
                onClick={() => setPreviewMode("stickers")}
              >
                Customer Stickers ({perBoxStickerItems.length})
              </Button>
            </div>
          </div>

          {previewMode === "client" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/20 bg-accent/40 p-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-primary">
                    The Fuel Box · Client Quotation
                  </div>
                  <div className="text-lg font-bold">
                    {name || "Prospective Client"} · {goal} ·{" "}
                    <span className="text-primary">{dietPreference}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {customerType === "box"
                      ? `Box Type Package (${pricing.totalBoxes} boxes · ${durationDays} Days · ${
                          schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"
                        })`
                      : `${effectivePlanType === "trial" ? "Trial Plan" : "Package"} (${durationDays} Days · ${
                          schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"
                        })`}{" "}
                    ·{" "}
                    {selectedMeals
                      .map((m) =>
                        customerType === "box" && (mealBoxCounts[m] || 1) > 1
                          ? `${MEAL_LABEL_MAP[m]} x${mealBoxCounts[m]}`
                          : MEAL_LABEL_MAP[m]
                      )
                      .join(", ")}
                  </div>
                </div>
                <div className="text-right">
                  {pricing.discountAmount > 0 && editableOverallTotal === null && (
                    <div className="text-xs text-amber-700">
                      Original: {rupee(pricing.subtotal)} · Discount: -
                      {rupee(pricing.discountAmount)}
                    </div>
                  )}
                  <div className="text-2xl font-bold text-primary">
                    {rupee(effectiveOverallTotal)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Overall Plan Price
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    className="mt-2"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        await downloadClientQuotationPdf({
                          customerName: name.trim() || "Client",
                          age: effectiveAge,
                          heightCm,
                          weightKg,
                          phone: phone.trim(),
                          address: address.trim(),
                          location: location.trim(),
                          goal,
                          dietPreference,
                          selectedMeals,
                          planMatrix,
                        });
                        toast.success("Quotation PDF downloaded!");
                      } catch (err: any) {
                        toast.error(err.message || "PDF generation failed");
                      }
                    }}
                  >
                    <Download className="h-3.5 w-3.5" /> Download Quotation
                  </Button>
                </div>
              </div>

              {/* Client-Facing Pricing Preview */}
              {customerType === "box" ? (
                <div className="overflow-hidden rounded-2xl border bg-card">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-forest text-forest-foreground">
                        <th className="p-3 text-left">MEAL</th>
                        <th className="p-3">BOXES / DAY</th>
                        <th className="p-3">TOTAL BOXES</th>
                        <th className="p-3">RATE / BOX</th>
                        <th className="p-3">PLAN AMOUNT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {boxPlanBreakdown.map((row) => (
                        <tr key={row.mealType} className="border-b">
                          <td className="p-3 text-left">
                            <div className="font-bold">{row.mealName}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {durationDays} Days ·{" "}
                              {schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"}
                            </div>
                          </td>
                          <td className="p-3 text-sm font-semibold">
                            {row.boxesPerDay}
                          </td>
                          <td className="p-3 text-sm font-semibold">
                            {row.totalMealBoxes}
                          </td>
                          <td className="p-3 text-sm text-muted-foreground">
                            {rupee(row.effectiveRatePerBox)}
                          </td>
                          <td className="p-3 text-sm font-bold text-primary">
                            ₹{row.planAmount.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-accent/50 font-bold text-primary">
                        <td className="p-3 text-left">
                          <div>
                            Total Box Plan ({durationDays} Days · {pricing.totalBoxes}{" "}
                            Boxes)
                          </div>
                          <div className="text-[10px] font-normal text-muted-foreground">
                            1-box/meal reference — 6d:{" "}
                            {rupee(planMatrix.selectedTotal.trial)} · 22d:{" "}
                            {rupee(planMatrix.selectedTotal.days22)} · 26d:{" "}
                            {rupee(planMatrix.selectedTotal.days26)}
                          </div>
                        </td>
                        <td className="p-3 text-base">{dailyBoxes}/d</td>
                        <td className="p-3 text-base">{pricing.totalBoxes}</td>
                        <td className="p-3 text-sm">
                          {rupee(effectivePerBoxPrice)}
                        </td>
                        <td className="p-3 text-base">
                          ₹{effectiveOverallTotal.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border bg-card">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-forest text-forest-foreground">
                        <th className="p-3 text-left">MEAL</th>
                        <th className="p-3">
                          <div className="text-amber-300">
                            {planMatrix.trialDays}-DAY TRIAL
                          </div>
                          <div className="text-[10px] font-normal opacity-80">
                            {planMatrix.trialDays}{" "}
                            {planMatrix.trialDays === 1 ? "day" : "days"}
                          </div>
                        </th>
                        <th className="p-3">
                          <div className="text-amber-300">22 DAYS</div>
                          <div className="text-[10px] font-normal opacity-80">
                            Mon to Fri
                          </div>
                        </th>
                        <th className="p-3">
                          <div className="text-amber-300">26 DAYS</div>
                          <div className="text-[10px] font-normal opacity-80">
                            Mon to Sat
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          ["breakfast", "Breakfast", "8 - 9 AM", planMatrix.breakfast],
                          ["lunch", "Lunch", "1 - 2 PM", planMatrix.lunch],
                          ["dinner", "Dinner", "8 - 9 PM", planMatrix.dinner],
                        ] as const
                      )
                        .filter(([key]) => planMatrix.selectedMeals.includes(key))
                        .map(([key, lbl, fixedWindow, vals]) => (
                          <tr key={key} className="border-b">
                            <td className="p-3 text-left">
                              <div className="font-bold">{lbl}</div>
                              <div className="text-[10px] text-muted-foreground">
                                Delivered {fixedWindow}
                              </div>
                            </td>
                            <td className="p-3 text-sm font-bold text-primary">
                              ₹{vals.trial.toLocaleString("en-IN")}
                            </td>
                            <td className="p-3 text-sm font-bold text-primary">
                              ₹{vals.days22.toLocaleString("en-IN")}
                            </td>
                            <td className="p-3 text-sm font-bold text-primary">
                              ₹{vals.days26.toLocaleString("en-IN")}
                            </td>
                          </tr>
                        ))}
                      <tr className="bg-accent/50 font-bold text-primary">
                        <td className="p-3 text-left">
                          <div>
                            {planMatrix.selectedMeals.length === 3
                              ? "All 3 Meals"
                              : `Total (${planMatrix.selectedMeals.map((m) => MEAL_LABEL_MAP[m]).join(" + ")})`}
                          </div>
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {planMatrix.selectedMeals.length === 3
                              ? "Breakfast + Lunch + Dinner"
                              : `${planMatrix.selectedMeals.length} Selected ${planMatrix.selectedMeals.length === 1 ? "Meal" : "Meals"}`}
                          </div>
                        </td>
                        <td className="p-3 text-base">
                          ₹{planMatrix.selectedTotal.trial.toLocaleString("en-IN")}
                        </td>
                        <td className="p-3 text-base">
                          ₹{planMatrix.selectedTotal.days22.toLocaleString("en-IN")}
                        </td>
                        <td className="p-3 text-base">
                          ₹{planMatrix.selectedTotal.days26.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              <div className="rounded-xl border border-primary/20 bg-card p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-primary">
                    Estimated 1-Month Outcome: {weightProjection.summaryText}
                  </span>
                  <Badge variant="neutral">Estimate</Badge>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {weightProjection.disclaimer}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    6-Day Meal Plan
                  </span>
                  <span>
                    · Click <strong>Edit</strong> on any meal to customize dishes or quantities.
                  </span>
                </div>
                {Object.keys(editedMealsByKey).length > 0 && (
                  <div className="flex items-center gap-2">
                    <Badge variant="amber">
                      {Object.keys(editedMealsByKey).length} Meal(s) Edited
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => {
                        setEditedMealsByKey({});
                        setEditingMenuKey(null);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset All Meals
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {(schedule === "mon_to_fri"
                  ? DAYS_OF_WEEK.slice(0, 5)
                  : DAYS_OF_WEEK
                ).map((day) => {
                  const meals = scaledMenu.filter((m) => m.day === day);
                  const dayP =
                    Math.round(
                      meals.reduce((s, m) => s + m.scaledMacros.protein, 0) * 10
                    ) / 10;
                  const dayC =
                    Math.round(
                      meals.reduce((s, m) => s + m.scaledMacros.carbs, 0) * 10
                    ) / 10;
                  const dayF =
                    Math.round(
                      meals.reduce((s, m) => s + m.scaledMacros.fat, 0) * 10
                    ) / 10;
                  const dayFib =
                    Math.round(
                      meals.reduce((s, m) => s + m.scaledMacros.fiber, 0) * 10
                    ) / 10;
                  const dayCal = Math.round(
                    meals.reduce((s, m) => s + m.scaledMacros.calories, 0)
                  );

                  return (
                    <div
                      key={day}
                      className="overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/15 bg-accent/40 px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-primary" />
                          <span className="text-sm font-bold text-primary">
                            {day}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 font-bold text-primary">
                            {dayP}g P
                          </span>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                            {dayCal} kcal
                          </span>
                          <span className="rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground">
                            {dayC}g C · {dayF}g F · {dayFib}g Fib
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5 p-3">
                        {meals.map((m) => {
                          const mealKey = `${m.day}:${m.meal}`;
                          const isMealEdited = Boolean(editedMealsByKey[mealKey]);
                          const isEditingThisMeal = editingMenuKey === mealKey;
                          const isApplyOpen = applyToMealKey === mealKey;
                          const availableTargetDays = (
                            schedule === "mon_to_fri"
                              ? DAYS_OF_WEEK.slice(0, 5)
                              : DAYS_OF_WEEK
                          ).filter((d) => d !== m.day);

                          const applyToPopover = isApplyOpen && (
                            <div className="mt-2 space-y-2 rounded-xl border border-primary/40 bg-card p-2.5 text-xs shadow-xs">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="text-[11px] font-bold text-primary">
                                  Apply {m.day} {m.mealLabel} to:
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setApplyToDays(availableTargetDays)}
                                    className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/20"
                                  >
                                    All Days
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setApplyToDays([])}
                                    className="rounded border px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:bg-muted"
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {availableTargetDays.map((td) => {
                                  const checked = applyToDays.includes(td);
                                  return (
                                    <button
                                      key={td}
                                      type="button"
                                      onClick={() =>
                                        setApplyToDays((prev) =>
                                          prev.includes(td)
                                            ? prev.filter((x) => x !== td)
                                            : [...prev, td]
                                        )
                                      }
                                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                        checked
                                          ? "border-primary bg-primary text-primary-foreground"
                                          : "bg-background text-muted-foreground hover:text-foreground"
                                      }`}
                                    >
                                      {td.slice(0, 3)}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex justify-end gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setApplyToMealKey(null)}
                                  className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-muted"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={applyToDays.length === 0}
                                  onClick={() => handleApplyMealToDays(m, applyToDays)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40"
                                >
                                  <Copy className="h-3 w-3" /> Apply ({applyToDays.length})
                                </button>
                              </div>
                            </div>
                          );

                          if (!isEditingThisMeal) {
                            return (
                              <div
                                key={m.meal}
                                className={`space-y-1.5 rounded-xl border p-2.5 text-xs transition ${isMealEdited
                                  ? "border-primary/40 bg-accent/20"
                                  : "border-border/70 bg-muted/15"
                                  }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <span className="font-bold text-primary">
                                      {m.mealLabel}:
                                    </span>{" "}
                                    <span className="font-semibold text-foreground">
                                      {m.title}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    {isMealEdited && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          resetInlineMeal(m.day, m.meal)
                                        }
                                        className="inline-flex items-center gap-0.5 rounded-md border border-primary/30 bg-card px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                                        title="Reset meal to auto-generated baseline"
                                      >
                                        <RotateCcw className="h-2.5 w-2.5" /> Reset
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openApplyToSelector(m)}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                                        isApplyOpen
                                          ? "border-primary bg-primary/10 text-primary"
                                          : "bg-card text-foreground hover:border-primary/50 hover:text-primary"
                                      }`}
                                      title={`Copy ${m.day} ${m.mealLabel} to other days`}
                                    >
                                      <Copy className="h-3 w-3" /> Apply To
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMenuKey(mealKey)}
                                      className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground hover:border-primary/50 hover:text-primary"
                                    >
                                      <Edit3 className="h-3 w-3" /> Edit
                                    </button>
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-1 text-[10px]">
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                    P: {m.scaledMacros.protein}g
                                  </span>
                                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">
                                    {m.scaledMacros.calories} kcal
                                  </span>
                                  <span className="rounded bg-card px-1.5 py-0.5 text-muted-foreground ring-1 ring-border/60">
                                    C: {m.scaledMacros.carbs}g
                                  </span>
                                  <span className="rounded bg-card px-1.5 py-0.5 text-muted-foreground ring-1 ring-border/60">
                                    F: {m.scaledMacros.fat}g
                                  </span>
                                  <span className="rounded bg-card px-1.5 py-0.5 text-muted-foreground ring-1 ring-border/60">
                                    Fib: {m.scaledMacros.fiber}g
                                  </span>
                                </div>

                                <div className="text-[11px] leading-relaxed text-foreground/80">
                                  {getDisplayIngredients(m.ingredients)
                                    .map(
                                      (i) =>
                                        `${i.name} (${formatIngredientQty(i.qty, i.unit)})`
                                    )
                                    .join(", ")}
                                </div>
                                {applyToPopover}
                              </div>
                            );
                          }

                          return (
                            <div
                              key={m.meal}
                              className="space-y-2.5 rounded-xl border border-primary/50 bg-accent/25 p-3 shadow-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                  <span className="shrink-0 rounded-lg bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                                    {m.mealLabel}
                                  </span>
                                  <input
                                    type="text"
                                    value={m.title}
                                    onChange={(e) =>
                                      updateInlineMeal(
                                        recalculateEditedMeal(
                                          m,
                                          m.ingredients,
                                          e.target.value
                                        )
                                      )
                                    }
                                    aria-label={`${day} ${m.mealLabel} dish title`}
                                    className="min-w-0 flex-1 rounded-lg border border-primary/30 bg-card px-2 py-1 text-xs font-bold text-foreground focus:border-primary focus:outline-none"
                                  />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded-md bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground ring-1 ring-border/70">
                                    {rupee(m.scaledCost)}
                                  </span>
                                  {isMealEdited && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        resetInlineMeal(m.day, m.meal)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-card px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10"
                                      title="Reset meal to auto-generated baseline"
                                    >
                                      <RotateCcw className="h-3 w-3" /> Reset
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openApplyToSelector(m)}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                                      isApplyOpen
                                        ? "border-primary bg-primary/10 text-primary"
                                        : "bg-card text-foreground hover:border-primary/50 hover:text-primary"
                                    }`}
                                    title={`Copy ${m.day} ${m.mealLabel} to other days`}
                                  >
                                    <Copy className="h-3 w-3" /> Apply To
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMenuKey(null);
                                      setAddingToMealKey(null);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                                  >
                                    <Check className="h-3 w-3" /> Done
                                  </button>
                                </div>
                              </div>
                              {applyToPopover}

                              {/* Crisp Meal Macro Pills */}
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200/80">
                                  Protein: {m.scaledMacros.protein}g
                                </span>
                                <span className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary ring-1 ring-primary/20">
                                  Calories: {m.scaledMacros.calories} kcal
                                </span>
                                <span className="rounded-md bg-card px-2 py-0.5 font-medium text-muted-foreground ring-1 ring-border/70">
                                  Carbs: {m.scaledMacros.carbs}g
                                </span>
                                <span className="rounded-md bg-card px-2 py-0.5 font-medium text-muted-foreground ring-1 ring-border/70">
                                  Fat: {m.scaledMacros.fat}g
                                </span>
                                <span className="rounded-md bg-card px-2 py-0.5 font-medium text-muted-foreground ring-1 ring-border/70">
                                  Fiber: {m.scaledMacros.fiber}g
                                </span>
                              </div>

                              {/* Inline Ingredient Rows (Clean Edit — Manual Custom Quantities Not Blocked by Auto-Scale Range) */}
                              <div className="space-y-1.5">
                                {getDisplayIngredients(m.ingredients).map(
                                  (d, _vIdx, visibleList) => {
                                    const ing = d.raw;
                                    const idx = d.sourceIndex;
                                    const cap =
                                      ing.minQty != null && ing.maxQty != null
                                        ? { min: ing.minQty, max: ing.maxQty }
                                        : INGREDIENT_PORTION_CAPS[d.name];
                                    const step = d.unit === "pcs" ? 1 : 5;
                                    const matchedCatalog = knownIngredientCatalog.find(
                                      (cat) =>
                                        cat.name.toLowerCase() ===
                                        (d.isIncludedCore ? d.name : ing.name)
                                          .trim()
                                          .toLowerCase()
                                    );
                                    return (
                                      <div
                                        key={ing.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-2.5 py-1.5 text-xs ring-1 ring-border/60"
                                      >
                                        <select
                                          value={
                                            matchedCatalog
                                              ? matchedCatalog.name
                                              : "__custom__"
                                          }
                                          disabled={d.isIncludedCore}
                                          onChange={(e) => {
                                            const tmpl = knownIngredientCatalog.find(
                                              (c) => c.name === e.target.value
                                            );
                                            if (!tmpl) return;
                                            const next = m.ingredients.map(
                                              (it, i) =>
                                                i === idx
                                                  ? {
                                                      ...tmpl,
                                                      id: it.id,
                                                      qty:
                                                        it.qty === 0
                                                          ? 0
                                                          : tmpl.qty,
                                                      scaledQty:
                                                        tmpl.unit === "included"
                                                          ? 1
                                                          : tmpl.qty,
                                                      scaledCost: tmpl.baseCost,
                                                      isScaled: true,
                                                    }
                                                  : it
                                            );
                                            updateInlineMeal(
                                              recalculateEditedMeal(m, next)
                                            );
                                          }}
                                          aria-label="Select item or ingredient"
                                          className="min-w-[130px] flex-1 rounded-md border bg-background px-2 py-1 text-xs font-semibold text-foreground disabled:opacity-70"
                                        >
                                          {knownIngredientCatalog.map((item) => (
                                            <option
                                              key={item.name}
                                              value={item.name}
                                            >
                                              {item.name}
                                            </option>
                                          ))}
                                          {!matchedCatalog && (
                                            <option value="__custom__">
                                              {d.isIncludedCore
                                                ? d.name
                                                : ing.name}
                                            </option>
                                          )}
                                        </select>
                                        {cap && (
                                          <span
                                            className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                            title="Auto-scale range (custom entries are unrestricted)"
                                          >
                                            {cap.min}–{cap.max}
                                            {d.unit}
                                          </span>
                                        )}

                                        <div className="flex items-center gap-1.5">
                                          {d.isIncludedCore ? (
                                            <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                              {formatIngredientQty(d.qty, d.unit)}
                                            </span>
                                          ) : (
                                            <div className="flex items-center rounded-lg border bg-background">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const nextQty = Math.max(
                                                    0,
                                                    ing.scaledQty - step
                                                  );
                                                  const next = m.ingredients.map(
                                                    (it, i) =>
                                                      i === idx
                                                        ? {
                                                            ...it,
                                                            scaledQty: nextQty,
                                                          }
                                                        : it
                                                  );
                                                  updateInlineMeal(
                                                    recalculateEditedMeal(m, next)
                                                  );
                                                }}
                                                className="px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                                title={`Decrease by ${step}${d.unit}`}
                                              >
                                                <Minus className="h-3 w-3" />
                                              </button>
                                              <input
                                                type="number"
                                                min={0}
                                                step={step}
                                                value={ing.scaledQty}
                                                onChange={(e) => {
                                                  const nextQty = Math.max(
                                                    0,
                                                    Number(e.target.value) || 0
                                                  );
                                                  const next = m.ingredients.map(
                                                    (it, i) =>
                                                      i === idx
                                                        ? {
                                                            ...it,
                                                            scaledQty: nextQty,
                                                          }
                                                        : it
                                                  );
                                                  updateInlineMeal(
                                                    recalculateEditedMeal(m, next)
                                                  );
                                                }}
                                                className="w-14 bg-transparent text-center text-xs font-bold text-primary focus:outline-none"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const nextQty =
                                                    ing.scaledQty + step;
                                                  const next = m.ingredients.map(
                                                    (it, i) =>
                                                      i === idx
                                                        ? {
                                                            ...it,
                                                            scaledQty: nextQty,
                                                          }
                                                        : it
                                                  );
                                                  updateInlineMeal(
                                                    recalculateEditedMeal(m, next)
                                                  );
                                                }}
                                                className="px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                                title={`Increase by ${step}${d.unit}`}
                                              >
                                                <Plus className="h-3 w-3" />
                                              </button>
                                              <span className="border-l px-1.5 text-[10px] font-medium text-muted-foreground">
                                                {d.unit}
                                              </span>
                                            </div>
                                          )}

                                          <button
                                            type="button"
                                            disabled={visibleList.length <= 1}
                                            onClick={() =>
                                              updateInlineMeal(
                                                removeEditedMealIngredient(m, idx)
                                              )
                                            }
                                            className="rounded p-1 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                                            title="Remove ingredient"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  }
                                )}

                                {addingToMealKey === mealKey ? (
                                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-primary/40 bg-card p-1.5 text-xs">
                                    <select
                                      value={newIngSelection}
                                      onChange={(e) =>
                                        setNewIngSelection(e.target.value)
                                      }
                                      className="flex-1 rounded-md border bg-background px-2 py-1 text-xs font-semibold"
                                    >
                                      {knownIngredientCatalog.map((item) => (
                                        <option key={item.name} value={item.name}>
                                          {item.name} ({item.costLabel})
                                        </option>
                                      ))}
                                    </select>
                                    <Button
                                      size="sm"
                                      type="button"
                                      onClick={() =>
                                        handleAddIngredientToMeal(
                                          m,
                                          newIngSelection
                                        )
                                      }
                                    >
                                      Add
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      type="button"
                                      onClick={() => setAddingToMealKey(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setAddingToMealKey(mealKey)}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
                                  >
                                    <Plus className="h-3 w-3" /> Add Ingredient
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {previewMode === "internal" && (
            <div className="space-y-4">
              {/* Target Match Verification & 5-Macro Progress Bars per Day */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(schedule === "mon_to_fri"
                  ? DAYS_OF_WEEK.slice(0, 5)
                  : DAYS_OF_WEEK
                ).map((day) => {
                  const dayMeals = scaledMenu.filter((m) => m.day === day);
                  const match = evaluateDayTargetMatch({
                    dayMeals,
                    selectedMeals,
                    perMealTargets,
                  });
                  const showDetailsTrigger =
                    match.exceedsMaxCap ||
                    match.status === "low" ||
                    match.status === "low_protein";
                  const isExpanded = Boolean(expandedDetailDays[day]);

                  const macroRows = [
                    {
                      key: "calories",
                      label: "Calories",
                      actual: match.actualCalories,
                      expected: match.expectedCalories,
                      unit: " kcal",
                      isProtein: false,
                    },
                    {
                      key: "protein",
                      label: "Protein",
                      actual: match.actualProtein,
                      expected: match.expectedProtein,
                      unit: "g",
                      isProtein: true,
                    },
                    {
                      key: "carbs",
                      label: "Carbs",
                      actual: match.actualCarbs,
                      expected: match.expectedCarbs,
                      unit: "g",
                      isProtein: false,
                    },
                    {
                      key: "fat",
                      label: "Fat",
                      actual: match.actualFat,
                      expected: match.expectedFat,
                      unit: "g",
                      isProtein: false,
                    },
                    {
                      key: "fiber",
                      label: "Fiber",
                      actual: match.actualFiber,
                      expected: match.expectedFiber,
                      unit: "g",
                      isProtein: false,
                    },
                  ];

                  return (
                    <div
                      key={day}
                      className="rounded-xl border bg-muted/30 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-1.5">
                        <span className="text-sm font-bold">{day}</span>
                        <div className="flex flex-col items-end gap-1">
                          {match.status === "low_protein" ? (
                            <Badge variant="red" className="px-1.5 py-0 text-[10px]">
                              ⚠️ Low Protein
                            </Badge>
                          ) : match.withinTenPercent ? (
                            <Badge variant="green" className="px-1.5 py-0 text-[10px]">
                              ✅ {match.calorieMatchPct}% Match
                            </Badge>
                          ) : match.exceedsMaxCap ? (
                            <Badge variant="amber" className="px-1.5 py-0 text-[10px]">
                              ⚠️ Target exceeds max portion cap
                            </Badge>
                          ) : (
                            <Badge variant="amber" className="px-1.5 py-0 text-[10px]">
                              ⚠️ {match.status === "low" ? "Low kcal" : "High kcal"}
                            </Badge>
                          )}

                          {showDetailsTrigger && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDetailDays((prev) => ({
                                  ...prev,
                                  [day]: !prev[day],
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-amber-800 underline-offset-2 hover:bg-amber-100/70 hover:underline"
                            >
                              {isExpanded ? "Hide Details" : "View Details"}
                              {isExpanded ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {showDetailsTrigger && isExpanded && (
                        <div className="mt-2.5 space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] text-amber-950">
                          <div className="font-semibold">
                            {match.calorieDeficit > 0
                              ? `Deficit Summary: Short by ${match.calorieDeficit} kcal (${match.actualCalories} / ${match.expectedCalories} kcal)`
                              : `Protein Shortfall: ${match.actualProtein}g / ${match.expectedProtein}g`}
                          </div>
                          {match.cappedIngredients.length > 0 ? (
                            <div>
                              <div className="font-medium text-amber-900">
                                Capped Ingredients:
                              </div>
                              <ul className="mt-0.5 list-inside list-disc space-y-0.5 text-amber-900">
                                {match.cappedIngredients.map((c) => (
                                  <li key={`${c.meal}-${c.name}`}>
                                    {c.name} hit max{" "}
                                    {formatIngredientQty(c.maxQty, c.unit)} (
                                    {MEAL_LABEL_MAP[c.meal]})
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : (
                            <div className="text-amber-900">
                              Menu base items remained below target within whole-unit rounding limits.
                            </div>
                          )}
                          <p className="border-t border-amber-200/80 pt-1 text-[10px] italic text-amber-800">
                            No extra/external ingredients were added, and portion caps were strictly enforced per menu guidelines.
                          </p>
                        </div>
                      )}

                      <div className="mt-2.5 space-y-2">
                        {macroRows.map((m) => {
                          const ratio =
                            m.expected > 0 ? m.actual / m.expected : 1;
                          const pctWidth = Math.min(
                            100,
                            Math.max(4, Math.round(ratio * 100))
                          );
                          let barColor = "bg-emerald-500";
                          let valueColor = "text-emerald-700";

                          if (m.isProtein) {
                            if (m.actual >= m.expected - 5) {
                              barColor = "bg-emerald-500";
                              valueColor = "text-emerald-700";
                            } else {
                              barColor = "bg-red-500";
                              valueColor = "text-red-700";
                            }
                          } else if (ratio >= 0.9 && ratio <= 1.1) {
                            barColor = "bg-emerald-500";
                            valueColor = "text-emerald-700";
                          } else if (ratio < 0.8) {
                            barColor = "bg-red-500";
                            valueColor = "text-red-700";
                          } else {
                            barColor = "bg-amber-500";
                            valueColor = "text-amber-700";
                          }

                          return (
                            <div key={m.key} className="space-y-0.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-muted-foreground">
                                  {m.label}
                                </span>
                                <span className={`font-semibold ${valueColor}`}>
                                  {m.actual}
                                  {m.unit} / {m.expected}
                                  {m.unit}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className={`h-full rounded-full transition-all ${barColor}`}
                                  style={{ width: `${pctWidth}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Day-by-Day Internal Cost Breakdown (Each Day with Breakfast, Lunch & Dinner) */}
              <div className="space-y-3">
                {(schedule === "mon_to_fri"
                  ? DAYS_OF_WEEK.slice(0, 5)
                  : DAYS_OF_WEEK
                ).map((day) => {
                  const dayRows = internalAllMealsMenu.filter(
                    (r) => r.mealObj.day === day
                  );
                  const selectedRows = dayRows.filter((r) => r.isSelected);
                  const sumBaseFood = selectedRows.reduce(
                    (s, r) => s + r.mealObj.baseCost,
                    0
                  );
                  const sumScaledFood = selectedRows.reduce(
                    (s, r) => s + r.mealObj.scaledCost,
                    0
                  );
                  const sumBox = selectedRows.length * productPerBox;
                  const sumDelivery = selectedRows.length * deliveryPerBox;
                  const sumProfit = selectedRows.length * profitPerBox;
                  const sumDayTotal =
                    sumScaledFood + sumBox + sumDelivery + sumProfit;
                  const sumP =
                    Math.round(
                      selectedRows.reduce(
                        (s, r) => s + r.mealObj.scaledMacros.protein,
                        0
                      ) * 10
                    ) / 10;
                  const sumC =
                    Math.round(
                      selectedRows.reduce(
                        (s, r) => s + r.mealObj.scaledMacros.carbs,
                        0
                      ) * 10
                    ) / 10;
                  const sumFib =
                    Math.round(
                      selectedRows.reduce(
                        (s, r) => s + r.mealObj.scaledMacros.fiber,
                        0
                      ) * 10
                    ) / 10;
                  const sumF =
                    Math.round(
                      selectedRows.reduce(
                        (s, r) => s + r.mealObj.scaledMacros.fat,
                        0
                      ) * 10
                    ) / 10;
                  const sumCal = selectedRows.reduce(
                    (s, r) => s + r.mealObj.scaledMacros.calories,
                    0
                  );

                  return (
                    <div
                      key={`internal-day-${day}`}
                      className="overflow-hidden rounded-xl border bg-card"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-xs">
                        <span className="font-bold text-primary">{day}</span>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="text-muted-foreground">
                            Food:{" "}
                            <strong className="text-foreground">
                              {rupee(sumScaledFood)}
                            </strong>
                          </span>
                          <span className="text-muted-foreground">
                            Box:{" "}
                            <strong className="text-foreground">
                              {rupee(sumBox)}
                            </strong>
                          </span>
                          <span className="text-muted-foreground">
                            Delivery:{" "}
                            <strong className="text-foreground">
                              {rupee(sumDelivery)}
                            </strong>
                          </span>
                          <span className="text-muted-foreground">
                            Profit:{" "}
                            <strong className="text-foreground">
                              {rupee(sumProfit)}
                            </strong>
                          </span>
                          <Badge variant="green" className="px-2 py-0 text-[11px]">
                            Day Total: {rupee(sumDayTotal)}
                          </Badge>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b bg-muted/20 text-[11px] text-muted-foreground">
                              <th className="p-2.5">Meal</th>
                              <th className="p-2.5">Dish</th>
                              <th className="p-2.5">Base</th>
                              <th className="p-2.5">Scaled Food</th>
                              <th className="p-2.5">Box / Del / Profit</th>
                              <th className="p-2.5">Meal Total</th>
                              <th className="p-2.5">Scaled Macros</th>
                              <th className="p-2.5">Scaled Ingredients</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dayRows.map(({ mealObj: m, isSelected }) => {
                              const mealTotal =
                                m.scaledCost +
                                productPerBox +
                                deliveryPerBox +
                                profitPerBox;
                              return (
                                <tr
                                  key={`${m.day}-${m.meal}`}
                                  className={`border-b ${isSelected ? "" : "bg-muted/20 opacity-60"
                                    }`}
                                >
                                  <td className="p-2.5 font-semibold">
                                    <div className="flex items-center gap-1.5">
                                      <span>{m.mealLabel}</span>
                                      <Badge
                                        variant={isSelected ? "green" : "neutral"}
                                        className="px-1.5 py-0 text-[9px]"
                                      >
                                        {isSelected ? "Selected" : "Unchecked"}
                                      </Badge>
                                    </div>
                                  </td>
                                  <td className="p-2.5 font-medium">{m.title}</td>
                                  <td className="p-2.5">{rupee(m.baseCost)}</td>
                                  <td className="p-2.5 font-bold text-primary">
                                    {rupee(m.scaledCost)}
                                  </td>
                                  <td className="p-2.5 text-[11px] text-muted-foreground">
                                    {rupee(productPerBox)} /{" "}
                                    {rupee(deliveryPerBox)} /{" "}
                                    {rupee(profitPerBox)}
                                  </td>
                                  <td className="p-2.5 font-semibold">
                                    {rupee(mealTotal)}
                                  </td>
                                  <td className="p-2.5">
                                    {m.scaledMacros.protein}g P ·{" "}
                                    {m.scaledMacros.carbs}g C ·{" "}
                                    {m.scaledMacros.fiber}g Fib ·{" "}
                                    {m.scaledMacros.fat}g F ·{" "}
                                    {m.scaledMacros.calories} kcal
                                  </td>
                                  <td className="p-2.5">
                                    {getDisplayIngredients(m.ingredients)
                                      .map(
                                        (i) =>
                                          `${i.name}: ${formatIngredientQty(i.qty, i.unit)} (${rupee(i.cost)})`
                                      )
                                      .join(" | ")}
                                  </td>
                                </tr>
                              );
                            })}
                            <tr className="bg-accent/30 font-semibold">
                              <td className="p-2.5" colSpan={2}>
                                {day} Selected Total ({selectedRows.length}{" "}
                                {selectedRows.length === 1 ? "meal" : "meals"})
                              </td>
                              <td className="p-2.5">{rupee(sumBaseFood)}</td>
                              <td className="p-2.5 font-bold text-primary">
                                {rupee(sumScaledFood)}
                              </td>
                              <td className="p-2.5 text-[11px]">
                                {rupee(sumBox)} / {rupee(sumDelivery)} /{" "}
                                {rupee(sumProfit)}
                              </td>
                              <td className="p-2.5 font-bold text-primary">
                                {rupee(sumDayTotal)}
                              </td>
                              <td className="p-2.5">
                                {sumP}g P · {sumC}g C · {sumFib}g Fib · {sumF}g
                                F · {sumCal} kcal
                              </td>
                              <td className="p-2.5 text-[11px] text-muted-foreground">
                                Sum of checked meals for {day}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {previewMode === "stickers" && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <Button
                  size="sm"
                  onClick={() =>
                    downloadCustomerStickersPdf({
                      customerName: name || "Customer",
                      phone: phone || "—",
                      goal,
                      scaledMenu,
                      meals: buildMealSlots(),
                      mealBoxCounts: activeBoxCountsParam,
                      schedule,
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Download Stickers PDF
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {perBoxStickerItems.map((item) => (
                  <StickerCard
                    key={`${item.meal.day}-${item.meal.meal}-${item.boxNumber}`}
                    customerName={name || "Customer"}
                    phone={phone || "—"}
                    goal={goal}
                    meal={item.meal}
                    boxNumber={item.boxNumber}
                    boxTotal={item.boxTotal}
                  />
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
