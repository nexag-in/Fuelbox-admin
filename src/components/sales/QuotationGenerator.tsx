import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import {
  calculatePaymentSplit,
  rupee,
  type CustomAllocationOverride,
} from "@/lib/finance";
import {
  EditableAllocationPreview,
  sumAllocation,
} from "@/components/shared/EditableAllocationPreview";
import { StickerCard } from "@/components/shared/StickerCard";
import {
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getStandardIngredientPerUnit,
  MEAL_LABEL_MAP,
  type MealType,
} from "@/lib/master-menu";
import {
  downloadClientQuotationPdf,
  downloadCustomerStickersPdf,
} from "@/lib/pdf-export";
import {
  ACTIVITY_OPTIONS,
  adaptMenuForDiet,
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
import { DEFAULT_MEAL_SLOTS, type MealSlot, type Schedule } from "@/lib/schedule";
import { createEnquiry, type TfbData } from "@/lib/supabase-data";
import { Badge, Button, Card } from "../ui";

const LEAD_SOURCES = [
  "Direct TFB Website",
  "Instagram",
  "Poster",
  "Gym",
  "Reference",
] as const;

export function QuotationGenerator({
  data,
  onSaved,
}: {
  data: TfbData;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  // Lead & Body Metrics
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [address, setAddress] = useState("");
  const [heightCm, setHeightCm] = useState<number>(170);
  const [weightKg, setWeightKg] = useState<number>(72);
  const [ageInput, setAgeInput] = useState<string>("");
  const [gender, setGender] = useState<Gender>("Male");
  const [goal, setGoal] = useState<Goal>("Weight Loss");
  const [dietPreference, setDietPreference] = useState<DietPreference>("Non-Veg");
  const [activity, setActivity] = useState<ActivityLevel>(
    "Gym / Moderately Active (3–5 days/wk)"
  );
  const [leadSource, setLeadSource] = useState<string>("Direct TFB Website");
  const [leadSourceDetail, setLeadSourceDetail] = useState("");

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
  const [manualMacros, setManualMacros] = useState<TargetMacrosInput | null>(null);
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

  // Meal Selection & Customize Toggle
  const [selectedMeals, setSelectedMeals] = useState<MealType[]>([
    "breakfast",
    "lunch",
    "dinner",
  ]);
  const [mealTimes, setMealTimes] = useState<Record<MealType, string>>({
    breakfast: DEFAULT_MEAL_SLOTS.Breakfast,
    lunch: DEFAULT_MEAL_SLOTS.Lunch,
    dinner: DEFAULT_MEAL_SLOTS.Dinner,
  });
  const [customizeSplit, setCustomizeSplit] = useState(false);
  const [customMealTargets, setCustomMealTargets] = useState<
    Partial<Record<MealType, Partial<TargetMacrosInput>>>
  >({});

  // Plan & Trial Days (22 Days Mon-Fri and 26 Days Mon-Sat calculated automatically alongside Trial Days)
  const [planType, setPlanType] = useState<"trial" | "package">("package");
  const [trialDays, setTrialDays] = useState<number>(6);
  const durationDays = planType === "trial" ? trialDays : 26;
  const schedule: Schedule =
    planType === "trial" && trialDays <= 5 ? "mon_to_fri" : "mon_to_sat";

  // Internal Pricing Controls (hidden from client view)
  const [productPerBox, setProductPerBox] = useState<number>(
    data.settings.productPerBox
  );
  const [deliveryPerBox, setDeliveryPerBox] = useState<number>(
    data.settings.deliveryPerBox
  );
  const [profitPerBoxOverride, setProfitPerBoxOverride] = useState<number | null>(
    null
  );
  const profitPerBox = profitPerBoxOverride ?? 100;

  const [discountType, setDiscountType] = useState<"none" | "percent" | "flat">(
    "none"
  );
  const [discountValue, setDiscountValue] = useState<number>(0);

  const [showPreview, setShowPreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<"client" | "internal" | "stickers">(
    "client"
  );
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(null);
  const [expandedDetailDays, setExpandedDetailDays] = useState<
    Record<string, boolean>
  >({});
  const [editedMealsByKey, setEditedMealsByKey] = useState<
    Record<string, ScaledMeal>
  >({});
  const [addingToMealKey, setAddingToMealKey] = useState<string | null>(null);
  const [newIngSelection, setNewIngSelection] = useState<string>("Egg");
  const [editingMenuKey, setEditingMenuKey] = useState<string | null>(null);

  const [generatedSnapshot, setGeneratedSnapshot] = useState<{
    selectedMeals: MealType[];
    dailyTargets: TargetMacrosInput;
    customizeSplit: boolean;
    goal: Goal;
    dietPreference: DietPreference;
    customMealTargets: Partial<Record<MealType, Partial<TargetMacrosInput>>>;
  }>(() => ({
    selectedMeals,
    dailyTargets,
    customizeSplit,
    goal,
    dietPreference,
    customMealTargets,
  }));

  const isPlanStale = useMemo(
    () =>
      JSON.stringify(generatedSnapshot) !==
      JSON.stringify({
        selectedMeals,
        dailyTargets,
        customizeSplit,
        goal,
        dietPreference,
        customMealTargets,
      }),
    [
      generatedSnapshot,
      selectedMeals,
      dailyTargets,
      customizeSplit,
      goal,
      dietPreference,
      customMealTargets,
    ]
  );

  function handleGenerateMealPlan() {
    setGeneratedSnapshot({
      selectedMeals: [...selectedMeals],
      dailyTargets: { ...dailyTargets },
      customizeSplit,
      goal,
      dietPreference,
      customMealTargets: JSON.parse(JSON.stringify(customMealTargets)),
    });
    setEditedMealsByKey({});
    setEditingMenuKey(null);
    setCustomAllocation(null);
    setShowPreview(true);
    toast.success("6-Day Meal Plan regenerated with updated targets & rules!");
  }

  const perMealTargets = useMemo(
    () =>
      resolvePerMealTargets({
        selectedMeals: generatedSnapshot.selectedMeals,
        dailyTarget: generatedSnapshot.dailyTargets,
        customize: generatedSnapshot.customizeSplit,
        customTargets: generatedSnapshot.customMealTargets,
      }),
    [generatedSnapshot]
  );

  const liveInputPerMealTargets = useMemo(
    () =>
      resolvePerMealTargets({
        selectedMeals,
        dailyTarget: dailyTargets,
        customize: customizeSplit,
        customTargets: customMealTargets,
      }),
    [selectedMeals, dailyTargets, customizeSplit, customMealTargets]
  );

  const autoAllMealsMenu = useMemo(
    () =>
      buildScaledSixDayMenu(
        {
          selectedMeals: generatedSnapshot.selectedMeals,
          dailyTarget: generatedSnapshot.dailyTargets,
          customize: generatedSnapshot.customizeSplit,
          goal: generatedSnapshot.goal,
          dietPreference: generatedSnapshot.dietPreference,
          customTargets: generatedSnapshot.customMealTargets,
        },
        data.masterMenu
      ),
    [generatedSnapshot, data.masterMenu]
  );

  useEffect(() => {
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
    () =>
      fullAll3Menu.filter((m) =>
        generatedSnapshot.selectedMeals.includes(m.meal)
      ),
    [fullAll3Menu, generatedSnapshot.selectedMeals]
  );

  const internalAllMealsMenu = useMemo(() => {
    const adapted = adaptMenuForDiet(
      data.masterMenu,
      generatedSnapshot.dietPreference
    );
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
            generatedSnapshot.goal,
            generatedSnapshot.customizeSplit
          ),
          isSelected: false,
        };
      })
    ).filter(
      (x): x is { mealObj: ScaledMeal; isSelected: boolean } => Boolean(x)
    );
  }, [data.masterMenu, generatedSnapshot, scaledMenu, perMealTargets]);

  const planMatrix = useMemo(
    () =>
      calculateThreeTierPlanMatrix({
        scaledMenu: fullAll3Menu,
        selectedMeals,
        trialDays,
        productPerBox,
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
      profitPerBox,
      deliveryPerBox,
      discountType,
      discountValue,
    ]
  );

  const knownIngredientCatalog = useMemo(() => {
    const map = new Map<string, (typeof data.masterMenu)[number]["ingredients"][number]>();
    for (const meal of data.masterMenu) {
      for (const d of getDisplayIngredients(meal.ingredients)) {
        const key = d.name.toLowerCase();
        if (!map.has(key)) {
          if (d.isIncludedCore) {
            const perUnit = getStandardIngredientPerUnit(d.name, d.unit);
            map.set(key, {
              ...d.raw,
              name: d.name,
              qty: d.qty,
              unit: d.unit,
              unitCost: d.cost / Math.max(1, d.qty),
              costLabel: d.costLabel,
              baseCost: d.cost,
              ...perUnit,
            });
          } else {
            map.set(key, { ...d.raw, name: d.name });
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.masterMenu]);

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
          scaledCost: matched.unit === "included" ? matched.baseCost : matched.baseCost,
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
        profitPerBox,
        deliveryPerBox,
        discountType,
        discountValue,
      }),
    [
      scaledMenu,
      selectedMeals,
      durationDays,
      schedule,
      productPerBox,
      profitPerBox,
      deliveryPerBox,
      discountType,
      discountValue,
    ]
  );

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

  const autoAllocationPreview = useMemo(
    () =>
      calculatePaymentSplit({
        amountPaid: pricing.finalTotal,
        totalBoxes: pricing.totalBoxes,
        productRate: productPerBox,
        deliveryRate: deliveryPerBox,
        profitRate: profitPerBox,
        foodOpenPct: data.settings.foodOpenPct,
        foodReservePct: data.settings.foodReservePct,
      }),
    [
      pricing.finalTotal,
      pricing.totalBoxes,
      productPerBox,
      deliveryPerBox,
      profitPerBox,
      data.settings.foodOpenPct,
      data.settings.foodReservePct,
    ]
  );

  useEffect(() => {
    setCustomAllocation(null);
  }, [pricing.finalTotal, pricing.totalBoxes]);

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
    setPlanType(nextType);
  }

  function buildMealSlots(): MealSlot[] {
    return selectedMeals.map((m) => ({
      meal: MEAL_LABEL_MAP[m],
      time: mealTimes[m],
    }));
  }

  function handleCreateQuotationPreview() {
    if (!name.trim() || !phone.trim()) {
      toast.error("Please enter Customer Name and Phone Number first.");
      return;
    }
    if (isPlanStale) {
      setGeneratedSnapshot({
        selectedMeals: [...selectedMeals],
        dailyTargets: { ...dailyTargets },
        customizeSplit,
        goal,
        dietPreference,
        customMealTargets: JSON.parse(JSON.stringify(customMealTargets)),
      });
    }
    setShowPreview(true);
    setPreviewMode("client");
    toast.success("Quotation & 6-Day Scaled Menu preview generated.");
  }

  async function handleFinalQuotationAndDownload(alsoStickers = false) {
    if (!name.trim() || !phone.trim()) {
      toast.error("Customer Name and Phone Number are required.");
      return;
    }
    if (
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - pricing.finalTotal) > 1
    ) {
      toast.error(
        `Dashboard Allocation Preview total (${rupee(sumAllocation(customAllocation))}) must match Overall Price (${rupee(pricing.finalTotal)}). Click "Split Remaining to Food" or reset.`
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
        heightCm,
        weightKg,
        goal,
        activity,
        leadSource,
        leadSourceDetail:
          leadSource === "Gym" || leadSource === "Reference"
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
          ...(customAllocation ? { customAllocation } : {}),
        },
        planType,
        durationDays,
        schedule,
        meals: mealSlots,
        scaledMenu,
        avgFoodPerBox: pricing.avgFoodPerBox,
        productCostPerBox: productPerBox,
        profitPerBox,
        deliveryCostPerBox: deliveryPerBox,
        discountType,
        discountValue,
        discountAmount: pricing.discountAmount,
        finalTotalPrice: pricing.finalTotal,
      });

      await qc.invalidateQueries({ queryKey: ["tfb-data"] });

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

      if (alsoStickers) {
        downloadCustomerStickersPdf({
          customerName: name.trim(),
          phone: phone.trim(),
          goal,
          scaledMenu,
        });
      }

      toast.success(
        `Saved to Supabase Enquiries & downloaded "The Fuel Box - ${name.trim()} Quotation.pdf"`
      );
      onSaved?.();
    } catch (e: any) {
      toast.error(e.message || "Failed to save quotation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-7">
          <Card className="p-5 shadow-card">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 1
                </p>
                <h2 className="text-lg font-bold">New Client / Enquiry</h2>
              </div>
              <Badge variant="green">Lead Entry</Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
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
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                />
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

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Diet Preference *
                </label>
                <select
                  value={dietPreference}
                  onChange={(e) =>
                    setDietPreference(e.target.value as DietPreference)
                  }
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm font-semibold text-primary"
                >
                  <option value="Pure Veg">Pure Veg</option>
                  <option value="Eggetarian">Eggetarian (Veg + Egg)</option>
                  <option value="Non-Veg">Non-Veg</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Lead Source
                </label>
                <select
                  value={leadSource}
                  onChange={(e) => setLeadSource(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
              {(leadSource === "Gym" || leadSource === "Reference") && (
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    {leadSource === "Gym"
                      ? "Gym Name (Optional)"
                      : "Referrer Name (Optional)"}
                  </label>
                  <input
                    value={leadSourceDetail}
                    onChange={(e) => setLeadSourceDetail(e.target.value)}
                    placeholder={
                      leadSource === "Gym" ? "Enter Gym Name" : "Enter Referrer Name"
                    }
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5 shadow-card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                  Step 2
                </p>
                <h2 className="text-lg font-bold">
                  Nutrition Target, 33.33% Split & Meal Slots
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {manualMacros && (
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
                      setManualMacros({
                        ...dailyTargets,
                        [key]: val,
                      });
                    }}
                    className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-sm font-semibold"
                  />
                </div>
              ))}
            </div>

            {/* 1-Month Estimated Weight Projection Card */}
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

            <div className="mt-5 grid gap-4 border-t pt-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Meal Slots & Delivery Times
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-primary">
                    <input
                      type="checkbox"
                      checked={customizeSplit}
                      onChange={(e) => setCustomizeSplit(e.target.checked)}
                    />
                    Customize
                  </label>
                </div>
                <div className="space-y-2">
                  {(["breakfast", "lunch", "dinner"] as MealType[]).map((m) => {
                    const checked = selectedMeals.includes(m);
                    return (
                      <div
                        key={m}
                        className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      >
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMeal(m)}
                          />
                          {MEAL_LABEL_MAP[m]}
                        </label>
                        <input
                          value={mealTimes[m]}
                          onChange={(e) =>
                            setMealTimes({ ...mealTimes, [m]: e.target.value })
                          }
                          disabled={!checked}
                          className="w-24 rounded-lg border px-2 py-1 text-xs disabled:opacity-40"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Trial Days (Default 6)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={26}
                      value={trialDays}
                      onChange={(e) =>
                        setTrialDays(
                          Math.max(1, Math.min(26, Number(e.target.value) || 6))
                        )
                      }
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm font-bold text-primary"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Primary Enquiry Plan
                    </label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePlanTypeChange("trial")}
                        className={`rounded-xl border py-2 text-xs font-semibold ${
                          planType === "trial"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-foreground"
                        }`}
                      >
                        {trialDays}d Trial
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlanTypeChange("package")}
                        className={`rounded-xl border py-2 text-xs font-semibold ${
                          planType === "package"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-foreground"
                        }`}
                      >
                        26d Plan
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live 3-Tier Meal Pricing Summary Matrix */}
                <div className="overflow-hidden rounded-xl border bg-card text-xs">
                  <table className="w-full text-right">
                    <thead>
                      <tr className="border-b bg-forest text-[10px] uppercase text-forest-foreground">
                        <th className="p-2 text-left">Meal</th>
                        <th className="p-2">{planMatrix.trialDays}-Day Trial</th>
                        <th className="p-2">22 Days (Mon–Fri)</th>
                        <th className="p-2">26 Days (Mon–Sat)</th>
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
                            <td className="p-2 text-left font-medium">{lbl}</td>
                            <td className="p-2 font-semibold">{rupee(vals.trial)}</td>
                            <td className="p-2 font-semibold">{rupee(vals.days22)}</td>
                            <td className="p-2 font-semibold">{rupee(vals.days26)}</td>
                          </tr>
                        ))}
                      <tr className="bg-accent/60 font-bold text-primary">
                        <td className="p-2 text-left">
                          {planMatrix.selectedMeals.length === 3
                            ? "All 3 Meals"
                            : `Total (${planMatrix.selectedMeals.map((m) => MEAL_LABEL_MAP[m]).join(" + ")})`}
                        </td>
                        <td className="p-2">{rupee(planMatrix.selectedTotal.trial)}</td>
                        <td className="p-2">{rupee(planMatrix.selectedTotal.days22)}</td>
                        <td className="p-2">{rupee(planMatrix.selectedTotal.days26)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl bg-muted/60 p-3 text-xs">
                  <div className="font-semibold text-foreground">
                    {!customizeSplit
                      ? `Strict 33.33% Per-Meal Split (${selectedMeals.length} meal${selectedMeals.length > 1 ? "s" : ""} = ${Math.round((selectedMeals.length / 3) * 10000) / 100}% of daily target)`
                      : `Customized Per-Meal Targets (${selectedMeals.length} meal${selectedMeals.length > 1 ? "s" : ""})`}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-muted-foreground">
                    {selectedMeals.map((m) => (
                      <span key={m}>
                        {MEAL_LABEL_MAP[m]}:{" "}
                        <strong className="text-foreground">
                          {liveInputPerMealTargets[m].protein}g P · {liveInputPerMealTargets[m].calories} kcal
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {customizeSplit && (
              <div className="mt-4 rounded-xl border border-dashed bg-accent/40 p-3">
                <div className="mb-2 text-xs font-bold text-primary">
                  Custom Per-Meal Macro Assignment
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {selectedMeals.map((m) => (
                    <div key={m} className="rounded-xl bg-card p-2.5 shadow-xs">
                      <div className="text-xs font-bold">{MEAL_LABEL_MAP[m]}</div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        <div>
                          <span className="text-[10px] text-muted-foreground">
                            Protein (g)
                          </span>
                          <input
                            type="number"
                            value={liveInputPerMealTargets[m].protein}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  protein: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground">
                            Carbs (g)
                          </span>
                          <input
                            type="number"
                            value={liveInputPerMealTargets[m].carbs}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  carbs: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground">
                            Calories
                          </span>
                          <input
                            type="number"
                            value={liveInputPerMealTargets[m].calories}
                            onChange={(e) =>
                              setCustomMealTargets((prev) => ({
                                ...prev,
                                [m]: {
                                  ...prev[m],
                                  calories: Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="text-xs">
                {isPlanStale ? (
                  <span className="font-semibold text-amber-700">
                    Targets or meal slots updated — click{" "}
                    <strong>Generate Meal Plan</strong> to recalculate the 6-day
                    menu, macros &amp; costs.
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    6-day meal plan matches current Step 2 targets &amp; meal slots.
                  </span>
                )}
              </div>
              <Button
                type="button"
                size="md"
                onClick={handleGenerateMealPlan}
                className={isPlanStale ? "ring-2 ring-amber-400/70" : ""}
              >
                <Sparkles className="h-4 w-4" />{" "}
                {isPlanStale ? "Generate Meal Plan *" : "Generate Meal Plan"}
              </Button>
            </div>
          </Card>
        </div>

        {/* Right: Internal Cost Engine */}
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
                  Total Boxes ({durationDays}d × {selectedMeals.length})
                </span>
                <span className="font-bold">{pricing.totalBoxes} boxes</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border px-3 py-2">
                <div>
                  <div className="font-medium">Scaled Food Material Cost</div>
                  <div className="text-[11px] text-muted-foreground">
                    Avg {rupee(pricing.avgFoodPerBox)} / box
                  </div>
                </div>
                <span className="font-bold">{rupee(pricing.totalFoodCost)}</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Box / box
                  </label>
                  <input
                    type="number"
                    value={productPerBox}
                    onChange={(e) => setProductPerBox(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {rupee(pricing.totalProductCost)}
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">
                    Profit / box
                  </label>
                  <input
                    type="number"
                    value={profitPerBox}
                    onChange={(e) =>
                      setProfitPerBoxOverride(Number(e.target.value) || 0)
                    }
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
                    onChange={(e) => setDeliveryPerBox(Number(e.target.value) || 0)}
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
                    onChange={(e) =>
                      setDiscountType(e.target.value as "none" | "percent" | "flat")
                    }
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
                    onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
                    placeholder="Value"
                    className="rounded-xl border px-2.5 py-1.5 text-sm disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-wine p-4 text-wine-foreground">
                <div className="flex items-center justify-between text-xs opacity-80">
                  <span>Overall Quotation Price</span>
                  <span>{rupee(pricing.perBoxPrice)} / box</span>
                </div>
                <div className="mt-1 text-3xl font-bold">
                  {rupee(pricing.finalTotal)}
                </div>
                {pricing.discountAmount > 0 && (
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

              <EditableAllocationPreview
                compact
                boxes={pricing.totalBoxes}
                targetAmount={pricing.finalTotal}
                autoSplit={autoAllocationPreview}
                foodOpenPct={data.settings.foodOpenPct}
                foodReservePct={data.settings.foodReservePct}
                productRate={productPerBox}
                deliveryRate={deliveryPerBox}
                profitRate={profitPerBox}
                onRatesChange={(nextRates) => {
                  setProductPerBox(nextRates.productRate);
                  setDeliveryPerBox(nextRates.deliveryRate);
                  setProfitPerBoxOverride(nextRates.profitRate);
                  setCustomAllocation(null);
                }}
                value={customAllocation}
                onChange={setCustomAllocation}
              />

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  size="lg"
                  variant="outline"
                  onClick={handleCreateQuotationPreview}
                >
                  <Eye className="h-4 w-4" /> Create Quotation
                </Button>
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
                  <Sparkles className="h-4 w-4" /> Download Quotation + 6 Stickers
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {(showPreview || scaledMenu.length > 0) && (
        <Card className="p-5 shadow-card">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div>
              <h3 className="text-base font-bold">
                Scaled 6-Day Menu, Client Quotation & Stickers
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
                6 Customer Stickers ({scaledMenu.length})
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
                    {planType === "trial" ? "Trial Plan" : "Package"} ({durationDays} Days ·{" "}
                    {schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"}) ·{" "}
                    {selectedMeals.map((m) => MEAL_LABEL_MAP[m]).join(", ")}
                  </div>
                </div>
                <div className="text-right">
                  {pricing.discountAmount > 0 && (
                    <div className="text-xs text-amber-700">
                      Original: {rupee(pricing.subtotal)} · Discount: -
                      {rupee(pricing.discountAmount)}
                    </div>
                  )}
                  <div className="text-2xl font-bold text-primary">
                    {rupee(pricing.finalTotal)}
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

              {/* Client-Facing Page 8 Pricing Comparison Preview */}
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
                        ["breakfast", "Breakfast", mealTimes.breakfast, planMatrix.breakfast],
                        ["lunch", "Lunch", mealTimes.lunch, planMatrix.lunch],
                        ["dinner", "Dinner", mealTimes.dinner, planMatrix.dinner],
                      ] as const
                    )
                      .filter(([key]) => planMatrix.selectedMeals.includes(key))
                      .map(([key, lbl, tm, vals]) => (
                        <tr key={key} className="border-b">
                          <td className="p-3 text-left">
                            <div className="font-bold">{lbl}</div>
                            <div className="text-[10px] text-muted-foreground">
                              Delivered {tm}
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

                          if (!isEditingThisMeal) {
                            return (
                              <div
                                key={m.meal}
                                className={`space-y-1.5 rounded-xl border p-2.5 text-xs transition ${
                                  isMealEdited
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

                              {/* Inline Ingredient Rows (25 Core Weighed Ingredients Only) */}
                              <div className="space-y-1.5">
                                {getDisplayIngredients(m.ingredients).map(
                                  (d, _vIdx, visibleList) => {
                                    const ing = d.raw;
                                    const idx = d.sourceIndex;
                                    const cap = INGREDIENT_PORTION_CAPS[d.name];
                                    const step =
                                      d.name === "Oats"
                                        ? 30
                                        : d.unit === "pcs"
                                          ? 1
                                          : 5;
                                    const minQty = cap ? cap.min : 0;
                                    const maxQty = cap ? cap.max : undefined;
                                    const clampEditorQty = (val: number) => {
                                      const clampedLow = Math.max(minQty, val);
                                      return maxQty !== undefined
                                        ? Math.min(maxQty, clampedLow)
                                        : clampedLow;
                                    };
                                    return (
                                      <div
                                        key={ing.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-2.5 py-1.5 text-xs ring-1 ring-border/60"
                                      >
                                        <input
                                          type="text"
                                          value={d.isIncludedCore ? d.name : ing.name}
                                          disabled={d.isIncludedCore}
                                          onChange={(e) => {
                                            const next = m.ingredients.map(
                                              (it, i) =>
                                                i === idx
                                                  ? { ...it, name: e.target.value }
                                                  : it
                                            );
                                            updateInlineMeal(
                                              recalculateEditedMeal(m, next)
                                            );
                                          }}
                                          className="min-w-[110px] flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-medium text-foreground hover:border-border focus:border-primary focus:outline-none disabled:hover:border-transparent"
                                        />
                                        {cap && (
                                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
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
                                                  const nextQty = clampEditorQty(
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
                                                title={`Decrease by ${step}${d.unit}${cap ? ` (min ${cap.min}${d.unit})` : ""}`}
                                              >
                                                <Minus className="h-3 w-3" />
                                              </button>
                                              <input
                                                type="number"
                                                min={minQty}
                                                max={maxQty}
                                                step={step}
                                                value={ing.scaledQty}
                                                onChange={(e) => {
                                                  const nextQty = clampEditorQty(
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
                                                className="w-12 bg-transparent text-center text-xs font-bold text-primary focus:outline-none"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const nextQty = clampEditorQty(
                                                    ing.scaledQty + step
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
                                                title={`Increase by ${step}${d.unit}${cap ? ` (max ${cap.max}${d.unit})` : ""}`}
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
                                      className="flex-1 rounded-md border bg-background px-2 py-1 text-xs"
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
                {DAYS_OF_WEEK.map((day) => {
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
                                  className={`border-b ${
                                    isSelected ? "" : "bg-muted/20 opacity-60"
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
                    })
                  }
                >
                  <Download className="h-3.5 w-3.5" /> Download Stickers PDF
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {scaledMenu.map((m) => (
                  <StickerCard
                    key={`${m.day}-${m.meal}`}
                    customerName={name || "Customer"}
                    phone={phone || "—"}
                    goal={goal}
                    meal={m}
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
