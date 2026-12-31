import {
  DAY_DAILY_TOTALS,
  DAYS_OF_WEEK,
  MASTER_MENU,
  computeIngredientCost,
  getStandardIngredientPerUnit,
  sumIngredientsMacros,
  type DayOfWeek,
  type Macros,
  type MasterMeal,
  type MealType,
  type MenuIngredient,
} from "./master-menu.ts";

export type Goal =
  | "Weight Loss"
  | "Weight Gain"
  | "Muscle Gain"
  | "Healthy Meal"
  | "Maintenance Diet";
export type Gender = "Male" | "Female";
export type DietPreference = "Pure Veg" | "Eggetarian" | "Non-Veg";
export type ActivityLevel =
  | "Mostly Sitting / Sedentary"
  | "Lightly Active (1–3 days/wk)"
  | "Gym / Moderately Active (3–5 days/wk)"
  | "Very Active / Athlete"
  | "Mostly Sitting"
  | "Gym / Active";

export const ACTIVITY_OPTIONS: {
  value: ActivityLevel;
  label: string;
  multiplier: number;
}[] = [
  { value: "Mostly Sitting / Sedentary", label: "Mostly Sitting / Sedentary (×1.2)", multiplier: 1.2 },
  { value: "Lightly Active (1–3 days/wk)", label: "Lightly Active 1–3d/wk (×1.375)", multiplier: 1.375 },
  { value: "Gym / Moderately Active (3–5 days/wk)", label: "Gym / Moderately Active 3–5d/wk (×1.55)", multiplier: 1.55 },
  { value: "Very Active / Athlete", label: "Very Active / Athlete (×1.725)", multiplier: 1.725 },
];

/**
 * Strict Per-Meal Minimum and Maximum Portion Caps.
 * Scaled quantities NEVER exceed max or drop below min.
 */
export const INGREDIENT_PORTION_CAPS: Record<
  string,
  { min: number; max: number }
> = {
  Chicken: { min: 100, max: 250 },
  Paneer: { min: 100, max: 250 },
  "Low Fat Paneer": { min: 100, max: 250 },
  Soya: { min: 50, max: 60 },
  "Dry Channa": { min: 30, max: 60 },
  Channa: { min: 40, max: 50 },
  "Black Channa (Dry)": { min: 30, max: 60 },
  "White Channa (Dry)": { min: 40, max: 60 },
  "Channa Salad": { min: 50, max: 50 },
  "Green Gram": { min: 40, max: 60 },
  "Green Grams (Dry)": { min: 40, max: 60 },
  "Kidney Beans/Rajma": { min: 30, max: 50 },
  Fruits: { min: 100, max: 100 },
  "Fresh Fruits": { min: 100, max: 100 },
  Vegetables: { min: 100, max: 100 },
  Cucumber: { min: 100, max: 100 },
  "Sweet Potato": { min: 100, max: 250 },
  Rice: { min: 75, max: 350 },
  Oats: { min: 30, max: 60 },
  "Oats (Dry)": { min: 30, max: 60 },
  Aval: { min: 40, max: 60 },
  "Millet Noodles": { min: 75, max: 200 },
  Egg: { min: 1, max: 2 },
  "Whole Egg": { min: 1, max: 2 },
  "Soya Omelette": { min: 3, max: 3 },
  "Bread Omelette": { min: 2, max: 3 },
  "Egg Chapathi": { min: 2, max: 3 },
  "Plain Chapathi": { min: 2, max: 3 },
  Chapati: { min: 2, max: 3 },
  "Millet Dosa": { min: 3, max: 3 },
  "Kambu Dosa": { min: 2, max: 4 },
  "Ragi Dosa": { min: 2, max: 4 },
  "Green Gram Dosa": { min: 2, max: 4 },
  "French Toast": { min: 2, max: 2 },
  Pancake: { min: 3, max: 3 },
  "Bread (Milk)": { min: 3, max: 3 },
  Bread: { min: 1, max: 3 },
  Banana: { min: 1, max: 1 },
  Dates: { min: 4, max: 4 },
};

export type BmiCategory = "Underweight" | "Normal" | "Overweight" | "Obese";

export interface BmiResult {
  bmi: number;
  category: BmiCategory;
  suggestedGoal: Goal;
}

export interface ScientificNutritionResult extends TargetMacrosInput {
  bmi: number;
  bmiCategory: BmiCategory;
  suggestedGoal: Goal;
  bmr: number;
  tdee: number;
}

export interface WeightProjectionResult {
  dailyCalorieDiff: number;
  monthlyCalorieDiff: number;
  estimatedKgChange: number;
  minKg: number;
  maxKg: number;
  summaryText: string;
  disclaimer: string;
}

export interface ScaledIngredient extends MenuIngredient {
  scaledQty: number;
  scaledCost: number;
  isScaled: boolean;
  wasCapped?: boolean;
}

export interface ScaledMeal {
  day: DayOfWeek;
  dayIndex: 1 | 2 | 3 | 4 | 5 | 6;
  meal: MealType;
  mealLabel: "Breakfast" | "Lunch" | "Dinner";
  title: string;
  baseCost: number;
  scaledCost: number;
  baseMacros: Macros;
  scaledMacros: Macros;
  ingredients: ScaledIngredient[];
  exceedsCap?: boolean;
}

export interface TargetMacrosInput {
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  calories: number;
}

export function getActivityMultiplier(activity: ActivityLevel): number {
  switch (activity) {
    case "Mostly Sitting / Sedentary":
    case "Mostly Sitting":
      return 1.2;
    case "Lightly Active (1–3 days/wk)":
      return 1.375;
    case "Gym / Moderately Active (3–5 days/wk)":
    case "Gym / Active":
      return 1.55;
    case "Very Active / Athlete":
      return 1.725;
    default:
      return 1.2;
  }
}

export function calculateBmi(heightCm: number, weightKg: number): BmiResult {
  const hMeters = Math.max(1.0, (heightCm || 170) / 100);
  const w = Math.max(30, weightKg || 70);
  const bmi = roundOne(w / (hMeters * hMeters));

  let category: BmiCategory = "Normal";
  let suggestedGoal: Goal = "Healthy Meal";
  if (bmi < 18.5) {
    category = "Underweight";
    suggestedGoal = "Weight Gain";
  } else if (bmi < 25) {
    category = "Normal";
    suggestedGoal = "Healthy Meal";
  } else if (bmi < 30) {
    category = "Overweight";
    suggestedGoal = "Weight Loss";
  } else {
    category = "Obese";
    suggestedGoal = "Weight Loss";
  }

  return { bmi, category, suggestedGoal };
}

/**
 * Scientific BMI -> Mifflin-St Jeor BMR -> TDEE -> Goal Calories -> Macro Distribution.
 */
export function calculateScientificNutrition(params: {
  heightCm: number;
  weightKg: number;
  age?: number;
  gender?: Gender;
  goal: Goal;
  activity: ActivityLevel;
}): ScientificNutritionResult {
  const h = Math.max(100, Math.min(230, params.heightCm || 170));
  const w = Math.max(30, Math.min(200, params.weightKg || 70));
  const age = Math.max(14, Math.min(90, params.age || 25));
  const gender: Gender = params.gender === "Female" ? "Female" : "Male";

  const { bmi, category: bmiCategory, suggestedGoal } = calculateBmi(h, w);

  const bmr = Math.round(
    10 * w + 6.25 * h - 5 * age + (gender === "Male" ? 5 : -161)
  );
  const tdee = Math.round(bmr * getActivityMultiplier(params.activity));

  let calories = tdee;
  if (params.goal === "Weight Loss") {
    const floor = gender === "Female" ? 1200 : 1500;
    calories = Math.max(floor, Math.round((tdee - 400) / 10) * 10);
  } else if (params.goal === "Weight Gain" || params.goal === "Muscle Gain") {
    const minGain = bmi < 18.5 ? 1900 : 1800;
    calories = Math.max(minGain, Math.round((tdee + 350) / 10) * 10);
  } else {
    calories = Math.round(tdee / 10) * 10;
  }

  const proteinFactor =
    params.goal === "Muscle Gain"
      ? 1.8
      : params.goal === "Weight Gain"
        ? 1.6
        : params.goal === "Weight Loss"
          ? 1.8
          : 1.2;
  const protein = Math.round(w * proteinFactor);

  const fatPct = params.goal === "Weight Loss" ? 0.22 : 0.25;
  const fat = Math.round((calories * fatPct) / 9);

  const carbs = Math.max(
    50,
    Math.round((calories - protein * 4 - fat * 9) / 4)
  );
  const fiber = Math.round((calories / 1000) * 14);

  return {
    bmi,
    bmiCategory,
    suggestedGoal,
    bmr,
    tdee,
    protein,
    carbs,
    fat,
    fiber,
    calories,
  };
}

/**
 * Computes the 1-Month Estimated Weight Projection based on daily calorie surplus/deficit
 * (~7,700 kcal ≈ 1 kg of body weight).
 */
export function calculateOneMonthWeightProjection(params: {
  targetCalories: number;
  tdee: number;
  goal: Goal;
  projectionDays?: number;
}): WeightProjectionResult {
  const days = params.projectionDays ?? 30;
  const dailyCalorieDiff = Math.round(params.targetCalories - params.tdee);
  const monthlyCalorieDiff = dailyCalorieDiff * days;
  const estimatedKgChange = roundTwo(monthlyCalorieDiff / 7700);
  const disclaimer =
    "Estimate/assumption based on ~7,700 kcal per kg of body weight; actual results vary with daily routine and meal adherence.";

  if (
    params.goal === "Healthy Meal" ||
    params.goal === "Maintenance Diet" ||
    Math.abs(dailyCalorieDiff) < 100
  ) {
    return {
      dailyCalorieDiff,
      monthlyCalorieDiff,
      estimatedKgChange,
      minKg: -0.3,
      maxKg: 0.3,
      summaryText: "Maintain current weight (±0.3 kg)",
      disclaimer,
    };
  }

  if (dailyCalorieDiff > 0) {
    const minKg = roundOne(estimatedKgChange * 0.88);
    const maxKg = roundOne(estimatedKgChange * 1.1);
    return {
      dailyCalorieDiff,
      monthlyCalorieDiff,
      estimatedKgChange,
      minKg,
      maxKg,
      summaryText: `+${minKg.toFixed(1)} kg to +${maxKg.toFixed(1)} kg (assuming consistent meal adherence)`,
      disclaimer,
    };
  }

  const absMid = Math.abs(estimatedKgChange);
  const minLoss = roundOne(absMid * 0.84);
  const maxLoss = roundOne(absMid * 1.03);
  return {
    dailyCalorieDiff,
    monthlyCalorieDiff,
    estimatedKgChange,
    minKg: -maxLoss,
    maxKg: -minLoss,
    summaryText: `-${minLoss.toFixed(1)} kg to -${maxLoss.toFixed(1)} kg (assuming consistent meal adherence)`,
    disclaimer,
  };
}

export function calculateRecommendedMacros(
  heightCm: number,
  weightKg: number,
  goal: Goal,
  activity: ActivityLevel,
  age = 25,
  gender: Gender = "Male"
): TargetMacrosInput {
  const res = calculateScientificNutrition({
    heightCm,
    weightKg,
    age,
    gender,
    goal,
    activity,
  });
  return {
    protein: res.protein,
    carbs: res.carbs,
    fat: res.fat,
    fiber: res.fiber,
    calories: res.calories,
  };
}

export function formatIngredientQty(qty: number, unit: MenuIngredient["unit"]): string {
  if (unit === "included") return "Included";
  if (unit === "pcs") return qty === 1 ? "1 pc" : `${qty} pcs`;
  return `${qty}g`;
}

/**
 * Adapts the 6-day rotating Master Menu for Diet Preference:
 * - Non-Veg: keeps standard menu.
 * - Eggetarian: removes Chicken only, replacing Mon Lunch with Soya and Thu Lunch with Paneer (keeps Eggs).
 * - Pure Veg: removes ALL Chicken & Egg, alternating Soya (Mon/Wed/Fri) and Paneer (Tue/Thu/Sat).
 */
export function adaptMenuForDiet(
  menuSource: MasterMeal[],
  diet: DietPreference = "Non-Veg"
): MasterMeal[] {
  if (diet === "Non-Veg") return menuSource;

  return menuSource.map((meal) => {
    const hasChicken = meal.ingredients.some((i) => i.rawMaterialKey === "Chicken");
    const hasEgg = meal.ingredients.some((i) => i.rawMaterialKey === "Egg");

    if (diet === "Eggetarian" && !hasChicken) return meal;
    if (diet === "Pure Veg" && !hasChicken && !hasEgg) return meal;

    const alreadyHasSoya = meal.ingredients.some((i) => i.rawMaterialKey === "Soya");
    const alreadyHasPaneer = meal.ingredients.some((i) => i.rawMaterialKey === "Paneer");
    // Match named Veg/Egg Masala dishes cleanly and alternate Soya/Paneer across remaining meals
    const mealOrder = meal.meal === "breakfast" ? 0 : meal.meal === "lunch" ? 1 : 2;
    const preferSoya =
      diet === "Eggetarian" && meal.title === "Egg Rice, Chicken Masala"
        ? true
        : meal.title === "Vegetable Pulao & Green Chicken Masala"
          ? false
          : (meal.dayIndex + mealOrder) % 2 === 1;

    let newIngredients: MenuIngredient[] = meal.ingredients
      .filter((ing) => {
        if (ing.rawMaterialKey === "Chicken") return false;
        if (diet === "Pure Veg" && ing.rawMaterialKey === "Egg") {
          return ing.name === "Egg Chapathi";
        }
        return true;
      })
      .map((ing) => {
        if (diet === "Pure Veg" && ing.name === "Egg Chapathi") {
          return {
            ...ing,
            name: "Plain Chapathi",
            unitCost: 10,
            pricingMode: "per_unit",
            baseCost: ing.qty * 10,
            costLabel: "₹10/pc",
            macroRole: "carb",
            rawMaterialKey: undefined,
            note: undefined,
            ...getStandardIngredientPerUnit("Plain Chapathi", "pcs"),
          };
        }
        if (ing.name === "Chicken Masala") {
          return { ...ing, name: "Veg Masala" };
        }
        if (ing.name === "Green Chicken Masala") {
          return { ...ing, name: "Green Paneer Masala" };
        }
        return ing;
      });

    // Helper to create replacement Soya or Low Fat Paneer ingredient
    const makeSoya = (qty: number): MenuIngredient => ({
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-soya-sub`,
      name: "Soya",
      qty: Math.max(50, Math.min(60, qty)),
      unit: "g",
      unitCost: 0.4,
      pricingMode: "flat",
      costLabel: "₹20 flat",
      baseCost: 20,
      macroRole: "protein",
      minQty: 50,
      maxQty: 60,
      ...getStandardIngredientPerUnit("Soya", "g"),
      rawMaterialKey: "Soya",
    });

    const makePaneer = (qty: number): MenuIngredient => ({
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-paneer-sub`,
      name: "Low Fat Paneer",
      qty,
      unit: "g",
      unitCost: 0.65,
      pricingMode: "per_unit",
      costLabel: "₹65/100g",
      baseCost: roundMoney(qty * 0.65),
      macroRole: "protein",
      minQty: 100,
      maxQty: 250,
      ...getStandardIngredientPerUnit("Low Fat Paneer", "g"),
      rawMaterialKey: "Paneer",
    });

    const removedProtein = meal.ingredients
      .filter(
        (i) =>
          i.rawMaterialKey === "Chicken" ||
          (diet === "Pure Veg" && i.rawMaterialKey === "Egg")
      )
      .reduce((s, i) => s + i.qty * i.proteinPerUnit, 0);

    // Choose replacement protein preserving alternating Soya/Paneer without duplicates
    if (preferSoya && !alreadyHasSoya) {
      const soyaQty = Math.max(50, Math.min(60, Math.round((removedProtein / 0.52) / 5) * 5));
      newIngredients.push(makeSoya(soyaQty));
    } else if (!alreadyHasPaneer) {
      const paneerQty = Math.max(100, Math.min(250, Math.round((removedProtein / 0.21) / 5) * 5));
      newIngredients.push(makePaneer(paneerQty));
    } else {
      newIngredients = newIngredients.map((ing) => {
        if (ing.rawMaterialKey !== "Paneer") return ing;
        const nextQty = Math.min(250, ing.qty + 60);
        return {
          ...ing,
          qty: nextQty,
          baseCost: computeIngredientCost(ing, nextQty),
        };
      });
    }

    const titleMap: Record<string, string> = {
      "Channa Salad": diet === "Pure Veg" ? "Channa & Soya Salad" : meal.title,
      "Egg Rice, Chicken Masala":
        diet === "Pure Veg"
          ? preferSoya && !alreadyHasSoya
            ? "Veg Rice, Soya Masala"
            : "Veg Rice, Paneer Masala"
          : "Egg Rice, Soya Masala",
      "Soya Omelette": diet === "Pure Veg" ? "Soya & Paneer Scramble" : meal.title,
      "French Toast & Paneer":
        diet === "Pure Veg" ? "Herb Toast & Paneer" : meal.title,
      "Aval with Dates": diet === "Pure Veg" ? "Aval, Dates & Soya" : meal.title,
      "Egg Chapati": diet === "Pure Veg" ? "Paneer Soya Chapati" : meal.title,
      "Kambu Dosa": diet === "Pure Veg" ? "Kambu Dosa & Soya" : meal.title,
      "Vegetable Pulao & Green Chicken Masala":
        "Vegetable Pulao & Green Paneer Masala",
      "Bread Omelette": diet === "Pure Veg" ? "Soya Channa Toast" : meal.title,
      "Pancake & Rajma": diet === "Pure Veg" ? "Pancake, Rajma & Soya" : meal.title,
      "Egg Salad": diet === "Pure Veg" ? "Paneer Salad" : meal.title,
      "Egg Bread": diet === "Pure Veg" ? "Paneer Soya Bread" : meal.title,
    };

    const newBaseCost = roundMoney(
      newIngredients.reduce((s, i) => s + i.baseCost, 0)
    );

    return {
      ...meal,
      title: titleMap[meal.title] ?? meal.title,
      baseCost: newBaseCost,
      macros: sumIngredientsMacros(newIngredients),
      ingredients: newIngredients,
    };
  });
}

function clampAndRoundIngredient(
  ing: MenuIngredient,
  rawQty: number
): { qty: number; wasCapped: boolean } {
  if (ing.unit === "included") return { qty: ing.qty, wasCapped: false };

  let rounded: number;
  if (ing.unit === "pcs") {
    rounded = Math.max(1, Math.round(rawQty));
  } else {
    rounded = Math.max(5, Math.round(rawQty / 5) * 5);
  }

  const cap =
    ing.minQty != null && ing.maxQty != null
      ? { min: ing.minQty, max: ing.maxQty }
      : INGREDIENT_PORTION_CAPS[ing.name];
  if (!cap) return { qty: rounded, wasCapped: false };

  const clamped = Math.max(cap.min, Math.min(cap.max, rounded));
  return { qty: clamped, wasCapped: rounded > cap.max };
}

function rebalanceGroupBForCalories(
  ingredients: ScaledIngredient[],
  baseIngredients: MenuIngredient[],
  targetCal: number,
  goal?: Goal
): ScaledIngredient[] {
  const isWeightGain = goal === "Weight Gain" || goal === "Muscle Gain";
  const isWeightLoss = goal === "Weight Loss";
  const groupBCalBase = baseIngredients
    .filter((i) => i.macroRole === "carb" && i.qty > 0)
    .reduce((s, i) => s + i.qty * i.caloriesPerUnit, 0);

  if (groupBCalBase <= 0) return ingredients;

  const nonCarbCal = ingredients
    .filter((i) => i.macroRole !== "carb")
    .reduce(
      (s, i) => s + (i.unit === "included" ? 1 : i.scaledQty) * i.caloriesPerUnit,
      0
    );

  const targetGroupBCal = Math.max(groupBCalBase * 0.35, targetCal - nonCarbCal);
  const minCarbRatio = isWeightLoss ? 0.4 : isWeightGain ? 0.8 : 0.45;
  const maxCarbRatio = isWeightGain ? 3.5 : 2.5;
  const groupBRatio = clamp(targetGroupBCal / groupBCalBase, minCarbRatio, maxCarbRatio);

  return ingredients.map((ing) => {
    if (ing.macroRole !== "carb" || ing.qty <= 0) return ing;
    const { qty, wasCapped } = clampAndRoundIngredient(ing, ing.qty * groupBRatio);
    return {
      ...ing,
      scaledQty: qty,
      scaledCost: computeIngredientCost(ing, qty),
      isScaled: qty !== ing.qty,
      wasCapped,
    };
  });
}

type BoostProteinSource = "Chicken" | "Egg" | "Paneer" | "Soya";

const BOOST_PROTEIN_META: Record<
  BoostProteinSource,
  {
    name: string;
    unit: MenuIngredient["unit"];
    unitCost: number;
    pricingMode: MenuIngredient["pricingMode"];
    baseCost: number;
    costLabel: string;
    step: number;
  }
> = {
  Chicken: {
    name: "Chicken",
    unit: "g",
    unitCost: 0.7,
    pricingMode: "per_unit",
    baseCost: 70,
    costLabel: "₹70/100g",
    step: 5,
  },
  Paneer: {
    name: "Low Fat Paneer",
    unit: "g",
    unitCost: 0.65,
    pricingMode: "per_unit",
    baseCost: 65,
    costLabel: "₹65/100g",
    step: 5,
  },
  Soya: {
    name: "Soya",
    unit: "g",
    unitCost: 0.4,
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    step: 5,
  },
  Egg: {
    name: "Whole Egg",
    unit: "pcs",
    unitCost: 8,
    pricingMode: "per_unit",
    baseCost: 8,
    costLabel: "₹8/pc",
    step: 1,
  },
};

function getAllowedBoostSources(diet: DietPreference): BoostProteinSource[] {
  if (diet === "Pure Veg") return ["Soya", "Paneer"];
  if (diet === "Eggetarian") return ["Egg", "Soya", "Paneer"];
  return ["Egg", "Soya", "Paneer", "Chicken"];
}

function getBoostSourcesInMeal(meal: ScaledMeal | null | undefined): Set<BoostProteinSource> {
  const out = new Set<BoostProteinSource>();
  if (!meal) return out;
  for (const ing of meal.ingredients) {
    if (
      ing.rawMaterialKey === "Chicken" ||
      ing.rawMaterialKey === "Egg" ||
      ing.rawMaterialKey === "Paneer" ||
      ing.rawMaterialKey === "Soya"
    ) {
      out.add(ing.rawMaterialKey);
    }
  }
  return out;
}

function createBoostProteinIngredient(
  source: BoostProteinSource,
  deficitProtein: number,
  meal: ScaledMeal,
  passIndex: number
): ScaledIngredient {
  const meta = BOOST_PROTEIN_META[source];
  const perUnit = getStandardIngredientPerUnit(meta.name, meta.unit);
  const cap = INGREDIENT_PORTION_CAPS[meta.name] ?? INGREDIENT_PORTION_CAPS[source] ?? { min: meta.step, max: meta.step * 10 };
  const rawQty = deficitProtein / Math.max(0.01, perUnit.proteinPerUnit);
  const stepped = Math.ceil(rawQty / meta.step) * meta.step;
  const qty = Math.max(cap.min, Math.min(cap.max, stepped));

  return {
    id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-boost-${source.toLowerCase()}-${passIndex}`,
    name: meta.name,
    qty: 0, // Dynamically injected boost source
    scaledQty: qty,
    unit: meta.unit,
    unitCost: meta.unitCost,
    pricingMode: meta.pricingMode,
    costLabel: meta.costLabel,
    baseCost: meta.baseCost,
    scaledCost: computeIngredientCost(
      {
        name: meta.name,
        unit: meta.unit,
        unitCost: meta.unitCost,
        baseCost: meta.baseCost,
        pricingMode: meta.pricingMode,
      },
      qty
    ),
    macroRole: "protein",
    minQty: cap.min,
    maxQty: cap.max,
    ...perUnit,
    rawMaterialKey: source,
    isScaled: true,
    wasCapped: qty >= cap.max,
  };
}

function pickAlternatingBoostIngredient(params: {
  mealIndex: number;
  dayMeals: ScaledMeal[];
  injectedSourcesByMeal: Set<BoostProteinSource>[];
  adjacentDayPrimary: Set<BoostProteinSource>;
  deficitProtein: number;
  diet: DietPreference;
  passIndex: number;
}): ScaledIngredient | null {
  const {
    mealIndex,
    dayMeals,
    injectedSourcesByMeal,
    adjacentDayPrimary,
    deficitProtein,
    diet,
    passIndex,
  } = params;
  const meal = dayMeals[mealIndex];
  const prevMeal = mealIndex > 0 ? dayMeals[mealIndex - 1] : null;
  const nextMeal = mealIndex < dayMeals.length - 1 ? dayMeals[mealIndex + 1] : null;
  const prevInjected = mealIndex > 0 ? injectedSourcesByMeal[mealIndex - 1] : new Set<BoostProteinSource>();
  const nextInjected =
    mealIndex < dayMeals.length - 1
      ? injectedSourcesByMeal[mealIndex + 1]
      : new Set<BoostProteinSource>();

  const inThisMeal = getBoostSourcesInMeal(meal);
  const inAdjacentMeals = new Set<BoostProteinSource>([
    ...getBoostSourcesInMeal(prevMeal),
    ...getBoostSourcesInMeal(nextMeal),
    ...prevInjected,
    ...nextInjected,
  ]);
  const usedElsewhereToday = new Set<BoostProteinSource>();
  dayMeals.forEach((m, idx) => {
    if (idx === mealIndex) return;
    getBoostSourcesInMeal(m).forEach((s) => usedElsewhereToday.add(s));
    injectedSourcesByMeal[idx].forEach((s) => usedElsewhereToday.add(s));
  });

  // Rule 1A: Breakfast NEVER receives Chicken, Paneer, or extra Soya injections.
  // If Breakfast lacks Egg and diet allows Egg, only Egg (up to 2 pcs) may be added.
  const allowedBase =
    meal.meal === "breakfast"
      ? diet === "Pure Veg" || inThisMeal.has("Egg")
        ? []
        : (["Egg"] as BoostProteinSource[])
      : getAllowedBoostSources(diet);

  const available = allowedBase.filter((s) => !inThisMeal.has(s));
  if (available.length === 0) return null;

  // Score how cleanly each candidate bridges deficitProtein within its strict cap
  const scoreSource = (source: BoostProteinSource): number => {
    const meta = BOOST_PROTEIN_META[source];
    const perUnit = getStandardIngredientPerUnit(source, meta.unit);
    const cap = INGREDIENT_PORTION_CAPS[source] ?? { min: meta.step, max: meta.step * 10 };
    const maxProtein = cap.max * perUnit.proteinPerUnit;
    const minProtein = cap.min * perUnit.proteinPerUnit;
    if (deficitProtein > maxProtein) {
      // Prioritize sources with larger ceiling so big deficits bridge completely
      return 1000 + (deficitProtein - maxProtein);
    }
    if (deficitProtein < minProtein) {
      // Penalize excessive minimum overshoot (e.g., avoid adding 100g Chicken for a 6g gap)
      return (minProtein - deficitProtein) * 2.5;
    }
    return Math.abs(
      Math.ceil(deficitProtein / (meta.step * perUnit.proteinPerUnit)) *
        meta.step *
        perUnit.proteinPerUnit -
        deficitProtein
    );
  };

  const sortByScore = (list: BoostProteinSource[]) =>
    [...list].sort((a, b) => scoreSource(a) - scoreSource(b));

  // Strict No-Duplicate Across Previous Day AND Next Day (for Chicken, Paneer, Soya)
  const isBlockedByAdjacentDay = (s: BoostProteinSource) =>
    s !== "Egg" && adjacentDayPrimary.has(s);

  // Tier 1: Unused anywhere else today, not in adjacent meals on same day, AND not on prev/next day
  let candidates = available.filter(
    (s) =>
      !usedElsewhereToday.has(s) &&
      !inAdjacentMeals.has(s) &&
      !isBlockedByAdjacentDay(s)
  );
  const bestTier1 = candidates.length > 0 ? sortByScore(candidates)[0] : null;
  const smallGapOvershoot = (source: BoostProteinSource | null) =>
    Boolean(source && deficitProtein < 15 && scoreSource(source) > 20);

  if (!bestTier1 || smallGapOvershoot(bestTier1)) {
    const adjacentHardBlocked = new Set<BoostProteinSource>([
      ...prevInjected,
      ...nextInjected,
    ]);
    // Tier 2A: Not in adjacent meals on same day AND not on previous/next day
    const tier2Day = available.filter(
      (s) => !inAdjacentMeals.has(s) && !isBlockedByAdjacentDay(s)
    );
    const bestTier2Day = tier2Day.length > 0 ? sortByScore(tier2Day)[0] : null;

    // Tier 2B: Not in adjacent meals on same day (same-day safety)
    const tier2 = available.filter((s) => !inAdjacentMeals.has(s));
    const bestTier2 = tier2.length > 0 ? sortByScore(tier2)[0] : null;

    // Tier 2 Soft (small < 15g deficits): Allow small-step Egg (+6.3g) if not injected on adjacent meal,
    // keeping adjacent-day primary block active for Chicken/Paneer/Soya
    const tier2Soft = available.filter(
      (s) =>
        !adjacentHardBlocked.has(s) &&
        !(s === "Chicken" && inAdjacentMeals.has("Chicken")) &&
        !isBlockedByAdjacentDay(s)
    );

    if (bestTier2Day && !smallGapOvershoot(bestTier2Day)) {
      candidates = tier2Day;
    } else if (deficitProtein < 15 && tier2Soft.length > 0) {
      candidates = tier2Soft;
    } else if (tier2Day.length > 0) {
      candidates = tier2Day;
    } else if (bestTier2 && !smallGapOvershoot(bestTier2)) {
      candidates = tier2;
    } else if (tier2Soft.length > 0) {
      candidates = tier2Soft;
    } else if (tier2.length > 0) {
      candidates = tier2;
    } else {
      // Tier 3 fallback (e.g., Pure Veg has only Soya & Paneer): avoid prevMeal injected & prevDay primary first
      const avoidPrev = available.filter(
        (s) => !prevInjected.has(s) && !isBlockedByAdjacentDay(s)
      );
      const avoidSame = available.filter((s) => !prevInjected.has(s));
      candidates =
        avoidPrev.length > 0 ? avoidPrev : avoidSame.length > 0 ? avoidSame : available;
    }
  }

  const chosen = sortByScore(candidates)[0];
  return createBoostProteinIngredient(chosen, deficitProtein, meal, passIndex);
}

type CalorieBoosterKind = "Nuts" | "Banana" | "Dates" | "Honey";

function applyCompactCalorieBoosters(
  dayMeals: ScaledMeal[],
  effectiveTargets: Record<MealType, TargetMacrosInput>,
  expectedDayCal: number,
  goal?: Goal
) {
  if (goal === "Weight Loss") return;

  const calcDayCal = () =>
    dayMeals.reduce((s, m) => s + m.scaledMacros.calories, 0);
  if (calcDayCal() >= expectedDayCal * 0.92) return;

  const buildBooster = (
    kind: CalorieBoosterKind,
    meal: ScaledMeal,
    calGap: number
  ): ScaledIngredient => {
    if (kind === "Nuts") {
      const perUnit = getStandardIngredientPerUnit("Nuts", "g");
      const rawG = calGap / Math.max(0.01, perUnit.caloriesPerUnit);
      const qty = Math.max(15, Math.min(30, Math.round(rawG / 5) * 5));
      return {
        id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-cal-nuts`,
        name: "Nuts",
        qty: 0,
        scaledQty: qty,
        unit: "g",
        unitCost: 1.0,
        costLabel: "₹100/100g",
        baseCost: 0,
        scaledCost: roundMoney(qty * 1.0),
        macroRole: "fixed",
        ...perUnit,
        isScaled: true,
        wasCapped: false,
      };
    }
    if (kind === "Banana") {
      const perUnit = getStandardIngredientPerUnit("Banana", "pcs");
      return {
        id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-cal-banana`,
        name: "Banana",
        qty: 0,
        scaledQty: 1,
        unit: "pcs",
        unitCost: 15,
        costLabel: "₹15/pc",
        baseCost: 0,
        scaledCost: 15,
        macroRole: "fixed",
        ...perUnit,
        isScaled: true,
        wasCapped: false,
      };
    }
    if (kind === "Dates") {
      const perUnit = getStandardIngredientPerUnit("Dates", "pcs");
      const qty = Math.max(2, Math.min(4, Math.round(calGap / Math.max(1, perUnit.caloriesPerUnit))));
      return {
        id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-cal-dates`,
        name: "Dates",
        qty: 0,
        scaledQty: qty,
        unit: "pcs",
        unitCost: 5,
        costLabel: "₹5/pc",
        baseCost: 0,
        scaledCost: roundMoney(qty * 5),
        macroRole: "fixed",
        ...perUnit,
        isScaled: true,
        wasCapped: false,
      };
    }
    const perUnit = getStandardIngredientPerUnit("Honey", "included");
    return {
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-cal-honey`,
      name: "Honey",
      qty: 0,
      scaledQty: 1,
      unit: "included",
      unitCost: 10,
      costLabel: "Included",
      baseCost: 0,
      scaledCost: 10,
      macroRole: "fixed",
      ...perUnit,
      isScaled: true,
      wasCapped: false,
    };
  };

  // Prioritize meals with largest calorie shortfall below their target
  const mealOrder = dayMeals
    .map((m, idx) => ({
      idx,
      gap: effectiveTargets[m.meal].calories - m.scaledMacros.calories,
    }))
    .filter((x) => x.gap > 40)
    .sort((a, b) => b.gap - a.gap);

  for (const { idx } of mealOrder) {
    if (calcDayCal() >= expectedDayCal * 0.92) break;
    const meal = dayMeals[idx];
    const mealCalGap = Math.min(
      effectiveTargets[meal.meal].calories - meal.scaledMacros.calories,
      expectedDayCal - calcDayCal()
    );
    if (mealCalGap < 40) continue;

    const existingNames = new Set(meal.ingredients.map((i) => i.name.toLowerCase()));
    const options: CalorieBoosterKind[] =
      meal.meal === "breakfast"
        ? ["Nuts", "Banana", "Dates", "Honey"]
        : ["Nuts", "Dates", "Banana"];

    for (const kind of options) {
      if (calcDayCal() >= expectedDayCal * 0.92) break;
      const curGap = Math.min(
        effectiveTargets[dayMeals[idx].meal].calories - dayMeals[idx].scaledMacros.calories,
        expectedDayCal - calcDayCal()
      );
      if (curGap < 40) break;

      const hasAlready =
        existingNames.has(kind.toLowerCase()) ||
        (kind === "Nuts" && existingNames.has("nuts & others"));
      if (hasAlready) continue;

      const ing = buildBooster(kind, dayMeals[idx], curGap);
      // Avoid adding Honey/Dates unless deficit genuinely benefits
      if (dayMeals[idx].scaledMacros.calories + ing.caloriesPerUnit * ing.scaledQty > effectiveTargets[dayMeals[idx].meal].calories * 1.12) {
        continue;
      }

      const nextIngs = [...dayMeals[idx].ingredients, ing];
      const nextMacros = sumIngredientsMacros(nextIngs);
      const nextCost = roundMoney(nextIngs.reduce((s, x) => s + x.scaledCost, 0));
      dayMeals[idx] = {
        ...dayMeals[idx],
        ingredients: nextIngs,
        scaledCost: nextCost,
        scaledMacros: nextMacros,
      };
      existingNames.add(kind.toLowerCase());
    }
  }
}

/**
 * Dual-Constraint Meal Auto-Scaling Engine with STRICT Portion Caps:
 *   Group A (Protein-Primary) scales toward per-meal Protein target.
 *   Group B (Calorie/Carb-Primary) scales UP/DOWN to close calorie gap.
 *   Every ingredient is strictly clamped within INGREDIENT_PORTION_CAPS.
 */
export function scaleMealToTarget(
  masterMeal: MasterMeal,
  targetMealMacros: Partial<TargetMacrosInput>,
  goal?: Goal,
  customize = false
): ScaledMeal {
  const baseP = Math.max(1, masterMeal.macros.protein);
  const baseCal = Math.max(1, masterMeal.macros.calories);

  const targetP =
    targetMealMacros.protein !== undefined && targetMealMacros.protein > 0
      ? targetMealMacros.protein
      : baseP;
  const targetCal =
    targetMealMacros.calories !== undefined && targetMealMacros.calories > 0
      ? targetMealMacros.calories
      : baseCal;

  const isWeightGain = goal === "Weight Gain" || goal === "Muscle Gain";

  const minProteinRatio = isWeightGain && !customize ? 0.65 : 0.35;
  const proteinRatio = clamp(targetP / baseP, minProteinRatio, 3.0);

  const computeGroupAAndFixed = (pRatio: number) => {
    return masterMeal.ingredients.map((ing) => {
      if (ing.unit === "included" || ing.macroRole === "fixed") {
        return {
          ...ing,
          scaledQty: ing.qty,
          scaledCost: computeIngredientCost(ing, ing.qty),
          isScaled: false,
          wasCapped: false,
        };
      }
      if (ing.macroRole === "protein") {
        const { qty, wasCapped } = clampAndRoundIngredient(ing, ing.qty * pRatio);
        return {
          ...ing,
          scaledQty: qty,
          scaledCost: computeIngredientCost(ing, qty),
          isScaled: qty !== ing.qty,
          wasCapped,
        };
      }
      // Group B baseline (also clamped to cap)
      const { qty } = clampAndRoundIngredient(ing, ing.qty);
      return {
        ...ing,
        scaledQty: qty,
        scaledCost: computeIngredientCost(ing, qty),
        isScaled: qty !== ing.qty,
        wasCapped: false,
      };
    });
  };

  const sumMacrosFromIngredients = (ings: ScaledIngredient[]): Macros =>
    computeMealMacrosFromIngredients(masterMeal.macros, ings);

  let ingredients: ScaledIngredient[] = computeGroupAAndFixed(proteinRatio);

  // Step 2: Group B (Calorie/Carb-Primary) scaling within strict caps
  ingredients = rebalanceGroupBForCalories(
    ingredients,
    masterMeal.ingredients,
    targetCal,
    goal
  );

  let finalMacros = sumMacrosFromIngredients(ingredients);

  // Step 3: Strict Protein Priority Guard (never sacrifice protein when lowering carbs/calories)
  if (finalMacros.protein < targetP - 1.5) {
    let guard = 0;
    while (finalMacros.protein < targetP - 1.5 && guard < 40) {
      guard++;
      let improved = false;
      for (let idx = 0; idx < ingredients.length; idx++) {
        const ing = ingredients[idx];
        if (ing.macroRole !== "protein") continue;
        const cap =
          ing.minQty != null && ing.maxQty != null
            ? { min: ing.minQty, max: ing.maxQty }
            : INGREDIENT_PORTION_CAPS[ing.name];
        const maxQty = cap?.max ?? ing.qty * 3;
        if (ing.scaledQty >= maxQty) continue;

        const step = ing.unit === "pcs" ? 1 : 5;
        const nextQty = Math.min(maxQty, ing.scaledQty + step);
        if (nextQty > ing.scaledQty) {
          ingredients[idx] = {
            ...ing,
            scaledQty: nextQty,
            scaledCost: computeIngredientCost(ing, nextQty),
            isScaled: nextQty !== ing.qty,
            wasCapped: nextQty >= maxQty,
          };
          improved = true;
          finalMacros = sumMacrosFromIngredients(ingredients);
          if (finalMacros.protein >= targetP - 1.5) break;
        }
      }
      if (!improved) break;
    }
  }

  const scaledCost = roundMoney(
    ingredients.reduce((sum, ing) => sum + ing.scaledCost, 0)
  );
  const anyCapped = ingredients.some((i) => i.wasCapped);
  const stillShortByOverTenPct = finalMacros.calories < targetCal * 0.9;

  return {
    day: masterMeal.day,
    dayIndex: masterMeal.dayIndex,
    meal: masterMeal.meal,
    mealLabel: masterMeal.mealLabel,
    title: masterMeal.title,
    baseCost: masterMeal.baseCost,
    scaledCost,
    baseMacros: masterMeal.macros,
    scaledMacros: finalMacros,
    ingredients,
    exceedsCap: anyCapped && stillShortByOverTenPct,
  };
}

export function computeMealMacrosFromIngredients(
  _baseMacros: Macros,
  ings: ScaledIngredient[]
): Macros {
  return sumIngredientsMacros(ings);
}

export function recalculateEditedMeal(
  meal: ScaledMeal,
  nextIngredients: ScaledIngredient[],
  nextTitle?: string
): ScaledMeal {
  const normalized = nextIngredients.map((ing) => {
    const effectiveQty =
      ing.unit === "included" ? ing.qty : Math.max(0, ing.scaledQty);
    const nextCost =
      ing.customPriceOverride != null && Number.isFinite(ing.customPriceOverride)
        ? roundMoney(Math.max(0, ing.customPriceOverride))
        : ing.unit === "included"
          ? roundMoney(ing.scaledCost)
          : computeIngredientCost(ing, effectiveQty);
    return {
      ...ing,
      scaledQty: effectiveQty,
      scaledCost: nextCost,
      isScaled: effectiveQty !== ing.qty,
    };
  });
  const scaledCost = roundMoney(
    normalized.reduce((s, i) => s + i.scaledCost, 0)
  );
  const scaledMacros = sumIngredientsMacros(normalized);
  return {
    ...meal,
    title: nextTitle !== undefined ? nextTitle : meal.title,
    ingredients: normalized,
    scaledCost,
    scaledMacros,
  };
}

export function removeEditedMealIngredient(
  meal: ScaledMeal,
  idxToRemove: number
): ScaledMeal {
  const target = meal.ingredients[idxToRemove];
  if (!target || meal.ingredients.length <= 1) return meal;
  const remaining = meal.ingredients.filter((_, i) => i !== idxToRemove);
  return recalculateEditedMeal(meal, remaining);
}

export interface MealMacroAllocationInput {
  selectedMeals: MealType[];
  dailyTarget: TargetMacrosInput;
  customize: boolean;
  goal?: Goal;
  dietPreference?: DietPreference;
  customTargets?: Partial<Record<MealType, Partial<TargetMacrosInput>>>;
}

/**
 * STRICT 33.33% Per-Meal Split Rule (NO Redistribution across fewer meals).
 */
export function resolvePerMealTargets(
  input: MealMacroAllocationInput
): Record<MealType, TargetMacrosInput> {
  const { selectedMeals, dailyTarget, customize, customTargets } = input;
  const share = 1 / 3;

  const makeStrictThird = (): TargetMacrosInput => ({
    protein: roundOne(dailyTarget.protein * share),
    carbs: roundOne(dailyTarget.carbs * share),
    fat: roundOne(dailyTarget.fat * share),
    fiber: roundOne(dailyTarget.fiber * share),
    calories: Math.round(dailyTarget.calories * share),
  });

  const out: Record<MealType, TargetMacrosInput> = {
    breakfast: makeStrictThird(),
    lunch: makeStrictThird(),
    dinner: makeStrictThird(),
  };

  if (customize) {
    for (const meal of selectedMeals) {
      const ov = customTargets?.[meal];
      if (ov) {
        out[meal] = {
          protein: ov.protein ?? out[meal].protein,
          carbs: ov.carbs ?? out[meal].carbs,
          fat: ov.fat ?? out[meal].fat,
          fiber: ov.fiber ?? out[meal].fiber,
          calories: ov.calories ?? out[meal].calories,
        };
      }
    }
  }

  return out;
}

export function buildScaledSixDayMenu(
  input: MealMacroAllocationInput,
  menuSource: MasterMeal[] = MASTER_MENU
): ScaledMeal[] {
  const adaptedMenu = adaptMenuForDiet(
    menuSource,
    input.dietPreference ?? "Non-Veg"
  );
  const perMealTargets = resolvePerMealTargets(input);
  const result: ScaledMeal[] = [];
  const diet = input.dietPreference ?? "Non-Veg";

  // Precompute baseline Lunch/Dinner primary proteins (Chicken/Paneer/Soya) per day for prev/next-day check
  const basePrimaryByDay: Set<BoostProteinSource>[] = DAYS_OF_WEEK.map((day) => {
    const s = new Set<BoostProteinSource>();
    for (const m of adaptedMenu) {
      if (m.day !== day || m.meal === "breakfast") continue;
      if (!input.selectedMeals.includes(m.meal)) continue;
      for (const ing of m.ingredients) {
        if (
          ing.rawMaterialKey === "Chicken" ||
          ing.rawMaterialKey === "Paneer" ||
          ing.rawMaterialKey === "Soya"
        ) {
          s.add(ing.rawMaterialKey);
        }
      }
    }
    return s;
  });

  const injectedBoostByDay: Set<BoostProteinSource>[] = DAYS_OF_WEEK.map(
    () => new Set<BoostProteinSource>()
  );

  for (let dayIdx = 0; dayIdx < DAYS_OF_WEEK.length; dayIdx++) {
    const day = DAYS_OF_WEEK[dayIdx];
    const dayBases = input.selectedMeals
      .map((meal) => ({
        meal,
        base: adaptedMenu.find((m) => m.day === day && m.meal === meal),
      }))
      .filter((x): x is { meal: MealType; base: MasterMeal } => Boolean(x.base));

    const adjacentDayPrimary = new Set<BoostProteinSource>();
    if (dayIdx > 0) {
      injectedBoostByDay[dayIdx - 1].forEach((s) => adjacentDayPrimary.add(s));
      basePrimaryByDay[dayIdx - 1].forEach((s) => adjacentDayPrimary.add(s));
    }
    if (dayIdx < DAYS_OF_WEEK.length - 1) {
      basePrimaryByDay[dayIdx + 1].forEach((s) => adjacentDayPrimary.add(s));
    }

    // Step 1: Initial scale of each active meal
    const dayMeals = dayBases.map(({ meal, base }) =>
      scaleMealToTarget(base, perMealTargets[meal], input.goal, input.customize)
    );

    const injectedSourcesByMeal = dayMeals.map(() => new Set<BoostProteinSource>());

    const stepMealProteinUp = (mIdx: number, floorTarget: number): boolean => {
      const meal = dayMeals[mIdx];
      let steppedAny = false;
      let guard = 0;
      while (meal.scaledMacros.protein < floorTarget && guard < 40) {
        guard++;
        let improved = false;
        for (let iIdx = 0; iIdx < meal.ingredients.length; iIdx++) {
          const ing = meal.ingredients[iIdx];
          if (ing.macroRole !== "protein" || ing.proteinPerUnit <= 0) continue;
          const cap =
            ing.minQty != null && ing.maxQty != null
              ? { min: ing.minQty, max: ing.maxQty }
              : INGREDIENT_PORTION_CAPS[ing.name];
          const maxQty = cap?.max ?? ing.qty * 3;
          if (ing.scaledQty >= maxQty) continue;

          const step = ing.unit === "pcs" ? 1 : 5;
          const nextQty = Math.min(maxQty, ing.scaledQty + step);
          if (nextQty > ing.scaledQty) {
            meal.ingredients[iIdx] = {
              ...ing,
              scaledQty: nextQty,
              scaledCost: computeIngredientCost(ing, nextQty),
              isScaled: nextQty !== ing.qty,
              wasCapped: nextQty >= maxQty,
            };
            meal.scaledCost = roundMoney(
              meal.ingredients.reduce((s, x) => s + x.scaledCost, 0)
            );
            meal.scaledMacros = sumIngredientsMacros(meal.ingredients);
            improved = true;
            steppedAny = true;
            if (meal.scaledMacros.protein >= floorTarget) break;
          }
        }
        if (!improved) break;
      }
      return steppedAny;
    };

    const injectAndRebalanceMeal = (
      mIdx: number,
      deficitToBridge: number,
      passIndex: number,
      mealCalTarget: number
    ): boolean => {
      const meal = dayMeals[mIdx];
      const injected = pickAlternatingBoostIngredient({
        mealIndex: mIdx,
        dayMeals,
        injectedSourcesByMeal,
        adjacentDayPrimary,
        deficitProtein: deficitToBridge,
        diet,
        passIndex,
      });
      if (!injected) return false;

      if (injected.rawMaterialKey) {
        const key = injected.rawMaterialKey as BoostProteinSource;
        injectedSourcesByMeal[mIdx].add(key);
        if (meal.meal !== "breakfast" && key !== "Egg") {
          injectedBoostByDay[dayIdx].add(key);
        }
      }

      const rebalancedIngs = rebalanceGroupBForCalories(
        [...meal.ingredients, injected],
        dayBases[mIdx].base.ingredients,
        mealCalTarget,
        input.goal
      );
      const nextMacros = sumIngredientsMacros(rebalancedIngs);
      const nextCost = roundMoney(rebalancedIngs.reduce((s, x) => s + x.scaledCost, 0));
      const anyCapped = rebalancedIngs.some((i) => i.wasCapped);
      dayMeals[mIdx] = {
        ...meal,
        ingredients: rebalancedIngs,
        scaledCost: nextCost,
        scaledMacros: nextMacros,
        exceedsCap: anyCapped && nextMacros.calories < mealCalTarget * 0.9,
      };
      return true;
    };

    // Rule 1A: Protect Breakfast (never inject Chicken/Paneer/Soya; allow Egg up to 2 pcs ONLY if no Egg & diet permits)
    const bfIdx = dayMeals.findIndex((m) => m.meal === "breakfast");
    if (bfIdx !== -1) {
      const bfTarget = perMealTargets.breakfast;
      const bfHasEgg = dayMeals[bfIdx].ingredients.some(
        (i) => i.rawMaterialKey === "Egg"
      );
      if (
        dayMeals[bfIdx].scaledMacros.protein < bfTarget.protein - 2 &&
        !bfHasEgg &&
        diet !== "Pure Veg"
      ) {
        injectAndRebalanceMeal(
          bfIdx,
          bfTarget.protein - dayMeals[bfIdx].scaledMacros.protein,
          1,
          bfTarget.calories
        );
      }
    }

    // Rule 1B: Carry Breakfast's remaining Protein & Calorie deficits evenly into active Lunch & Dinner
    const nonBfIndices = dayMeals
      .map((m, idx) => (m.meal === "lunch" || m.meal === "dinner" ? idx : -1))
      .filter((idx) => idx >= 0);

    const effectiveTargets: Record<MealType, TargetMacrosInput> = {
      breakfast: { ...perMealTargets.breakfast },
      lunch: { ...perMealTargets.lunch },
      dinner: { ...perMealTargets.dinner },
    };

    if (bfIdx !== -1 && nonBfIndices.length > 0) {
      const bfDeficitP = Math.max(
        0,
        roundOne(perMealTargets.breakfast.protein - dayMeals[bfIdx].scaledMacros.protein)
      );
      const bfDeficitCal = Math.max(
        0,
        Math.round(perMealTargets.breakfast.calories - dayMeals[bfIdx].scaledMacros.calories)
      );

      if (bfDeficitP > 0 || bfDeficitCal > 0) {
        const shareP = roundOne(bfDeficitP / nonBfIndices.length);
        const shareCal = Math.round(bfDeficitCal / nonBfIndices.length);
        for (const idx of nonBfIndices) {
          const mType = dayMeals[idx].meal;
          effectiveTargets[mType] = {
            ...effectiveTargets[mType],
            protein: roundOne(effectiveTargets[mType].protein + shareP),
            calories: Math.round(effectiveTargets[mType].calories + shareCal),
          };
          dayMeals[idx] = scaleMealToTarget(
            dayBases[idx].base,
            effectiveTargets[mType],
            input.goal,
            input.customize
          );
        }
      }
    }

    // Rule 1B/1C: Ensure Lunch & Dinner hit their carried targets AND Day hits Protein Target (-5g floor)
    const expectedDayProtein = Math.ceil(
      dayBases.reduce((s, { meal }) => s + perMealTargets[meal].protein, 0)
    );
    const expectedDayCal = dayBases.reduce(
      (s, { meal }) => s + perMealTargets[meal].calories,
      0
    );
    const calcDayProtein = () =>
      dayMeals.reduce((s, m) => s + m.scaledMacros.protein, 0);

    const targetIndices =
      nonBfIndices.length > 0
        ? nonBfIndices
        : dayMeals.map((_, idx) => idx);

    // Pass A: Ensure each Lunch/Dinner slot meets at least its own base meal protein target
    for (const mIdx of targetIndices) {
      const mType = dayMeals[mIdx].meal;
      const baseTgt = perMealTargets[mType];
      const tgt = effectiveTargets[mType];
      const mealFloor = baseTgt.protein - 5 / Math.max(1, targetIndices.length);
      if (dayMeals[mIdx].scaledMacros.protein >= mealFloor) continue;

      stepMealProteinUp(mIdx, tgt.protein);
      for (let pass = 1; pass <= 2; pass++) {
        const curP = dayMeals[mIdx].scaledMacros.protein;
        if (curP >= mealFloor) break;
        const needed = Math.max(tgt.protein - curP, baseTgt.protein - curP);
        const added = injectAndRebalanceMeal(mIdx, needed, pass, tgt.calories);
        if (!added) break;
        if (dayMeals[mIdx].scaledMacros.protein < mealFloor) {
          stepMealProteinUp(mIdx, tgt.protein);
        }
      }
    }

    // Pass B: End-of-day protein floor check (covers Breakfast carryover deficit within Lunch/Dinner)
    let dayGuard = 0;
    while (calcDayProtein() < expectedDayProtein - 5 && dayGuard < 30) {
      dayGuard++;
      const dayGap = expectedDayProtein - calcDayProtein();
      const sortedSlots = [...targetIndices].sort(
        (a, b) =>
          effectiveTargets[dayMeals[b].meal].protein -
          dayMeals[b].scaledMacros.protein -
          (effectiveTargets[dayMeals[a].meal].protein - dayMeals[a].scaledMacros.protein)
      );

      let progressed = false;
      for (const mIdx of sortedSlots) {
        const mType = dayMeals[mIdx].meal;
        if (stepMealProteinUp(mIdx, dayMeals[mIdx].scaledMacros.protein + dayGap)) {
          const reb = rebalanceGroupBForCalories(
            dayMeals[mIdx].ingredients,
            dayBases[mIdx].base.ingredients,
            effectiveTargets[mType].calories,
            input.goal
          );
          dayMeals[mIdx] = {
            ...dayMeals[mIdx],
            ingredients: reb,
            scaledCost: roundMoney(reb.reduce((s, x) => s + x.scaledCost, 0)),
            scaledMacros: sumIngredientsMacros(reb),
          };
          progressed = true;
          if (calcDayProtein() >= expectedDayProtein - 5) break;
        }
      }
      if (calcDayProtein() >= expectedDayProtein - 5) break;

      if (!progressed) {
        // For small end-of-day deficits where existing protein items are capped,
        // try stepping a protein-bearing staple (e.g. Green Gram Dosa/Chapati/Bread) within strict caps before injecting a duplicate.
        let carbStepped = false;
        if (dayGap <= 10) {
          for (const mIdx of sortedSlots) {
            const meal = dayMeals[mIdx];
            for (let iIdx = 0; iIdx < meal.ingredients.length; iIdx++) {
              const ing = meal.ingredients[iIdx];
              if (
                ing.macroRole !== "carb" ||
                ing.name === "Fresh Fruits" ||
                ing.name === "Fruits" ||
                ing.proteinPerUnit <= 0
              ) {
                continue;
              }
              const cap =
                ing.minQty != null && ing.maxQty != null
                  ? { min: ing.minQty, max: ing.maxQty }
                  : INGREDIENT_PORTION_CAPS[ing.name];
              const maxQty = cap?.max ?? ing.qty * 2;
              if (ing.scaledQty >= maxQty) continue;
              const step = ing.unit === "pcs" ? 1 : 5;
              const nextQty = Math.min(maxQty, ing.scaledQty + step);
              if (nextQty > ing.scaledQty) {
                meal.ingredients[iIdx] = {
                  ...ing,
                  scaledQty: nextQty,
                  scaledCost: computeIngredientCost(ing, nextQty),
                  isScaled: nextQty !== ing.qty,
                  wasCapped: nextQty >= maxQty,
                };
                meal.scaledCost = roundMoney(
                  meal.ingredients.reduce((s, x) => s + x.scaledCost, 0)
                );
                meal.scaledMacros = sumIngredientsMacros(meal.ingredients);
                carbStepped = true;
                break;
              }
            }
            if (calcDayProtein() >= expectedDayProtein - 5) break;
          }
        }
        if (calcDayProtein() >= expectedDayProtein - 5) break;
        if (carbStepped) continue;

        let injected = false;
        for (const mIdx of sortedSlots) {
          const mType = dayMeals[mIdx].meal;
          if (
            injectAndRebalanceMeal(
              mIdx,
              dayGap,
              dayGuard + 10,
              effectiveTargets[mType].calories
            )
          ) {
            injected = true;
            break;
          }
        }
        if (!injected) break;
      }
    }

    // Rule 1D: Low-Volume Calorie Boosters (Nuts 15-30g, Dates 2-4 pcs, Banana 1 pc, Honey 1 tbsp)
    // when calories still lag significantly without bloating rice/chapati portions
    applyCompactCalorieBoosters(dayMeals, effectiveTargets, expectedDayCal, input.goal);

    // Refresh final exceedsCap indicator against each meal's target
    for (let mIdx = 0; mIdx < dayMeals.length; mIdx++) {
      const mType = dayMeals[mIdx].meal;
      const anyCapped = dayMeals[mIdx].ingredients.some((i) => i.wasCapped);
      dayMeals[mIdx] = {
        ...dayMeals[mIdx],
        exceedsCap:
          anyCapped &&
          dayMeals[mIdx].scaledMacros.calories < effectiveTargets[mType].calories * 0.9,
      };
    }

    result.push(...dayMeals);
  }
  return result;
}

export interface CappedIngredientDetail {
  name: string;
  meal: MealType;
  maxQty: number;
  unit: MenuIngredient["unit"];
}

export interface DayTargetMatch {
  expectedCalories: number;
  actualCalories: number;
  expectedProtein: number;
  actualProtein: number;
  expectedCarbs: number;
  actualCarbs: number;
  expectedFat: number;
  actualFat: number;
  expectedFiber: number;
  actualFiber: number;
  calorieDeficit: number;
  cappedIngredients: CappedIngredientDetail[];
  calorieMatchPct: number;
  proteinFloorMet: boolean;
  withinTenPercent: boolean;
  exceedsMaxCap: boolean;
  status: "match" | "low" | "high" | "low_protein";
}

export function evaluateDayTargetMatch(params: {
  dayMeals: ScaledMeal[];
  selectedMeals: MealType[];
  perMealTargets: Record<MealType, TargetMacrosInput>;
}): DayTargetMatch {
  const expectedCalories = Math.round(
    params.selectedMeals.reduce((s, m) => s + params.perMealTargets[m].calories, 0)
  );
  const expectedProtein = roundOne(
    params.selectedMeals.reduce((s, m) => s + params.perMealTargets[m].protein, 0)
  );
  const expectedCarbs = roundOne(
    params.selectedMeals.reduce((s, m) => s + params.perMealTargets[m].carbs, 0)
  );
  const expectedFat = roundOne(
    params.selectedMeals.reduce((s, m) => s + params.perMealTargets[m].fat, 0)
  );
  const expectedFiber = roundOne(
    params.selectedMeals.reduce((s, m) => s + params.perMealTargets[m].fiber, 0)
  );

  const actualCalories = Math.round(
    params.dayMeals.reduce((s, m) => s + m.scaledMacros.calories, 0)
  );
  const actualProtein = roundOne(
    params.dayMeals.reduce((s, m) => s + m.scaledMacros.protein, 0)
  );
  const actualCarbs = roundOne(
    params.dayMeals.reduce((s, m) => s + m.scaledMacros.carbs, 0)
  );
  const actualFat = roundOne(
    params.dayMeals.reduce((s, m) => s + m.scaledMacros.fat, 0)
  );
  const actualFiber = roundOne(
    params.dayMeals.reduce((s, m) => s + m.scaledMacros.fiber, 0)
  );

  const seenCaps = new Set<string>();
  const cappedIngredients: CappedIngredientDetail[] = [];
  for (const meal of params.dayMeals) {
    for (const ing of meal.ingredients) {
      const cap = INGREDIENT_PORTION_CAPS[ing.name];
      if (!cap) continue;
      if (ing.scaledQty >= cap.max) {
        const key = `${meal.meal}:${ing.name}`;
        if (!seenCaps.has(key)) {
          seenCaps.add(key);
          cappedIngredients.push({
            name: ing.name,
            meal: meal.meal,
            maxQty: cap.max,
            unit: ing.unit,
          });
        }
      }
    }
  }

  const diffRatio =
    Math.abs(actualCalories - expectedCalories) / Math.max(1, expectedCalories);
  const calorieMatchPct = Math.max(0, Math.round((1 - diffRatio) * 100));
  const withinTenPercent = diffRatio <= 0.1;
  const proteinFloorMet = actualProtein >= expectedProtein - 5;
  const calorieDeficit = Math.max(0, Math.round(expectedCalories - actualCalories));
  const exceedsMaxCap =
    ((!withinTenPercent && actualCalories < expectedCalories) || !proteinFloorMet) &&
    (cappedIngredients.length > 0 ||
      params.dayMeals.some((m) => m.exceedsCap || m.ingredients.some((i) => i.wasCapped)));

  const status: DayTargetMatch["status"] = !proteinFloorMet
    ? "low_protein"
    : withinTenPercent
      ? "match"
      : actualCalories < expectedCalories
        ? "low"
        : "high";

  return {
    expectedCalories,
    actualCalories,
    expectedProtein,
    actualProtein,
    expectedCarbs,
    actualCarbs,
    expectedFat,
    actualFat,
    expectedFiber,
    actualFiber,
    calorieDeficit,
    cappedIngredients,
    calorieMatchPct,
    proteinFloorMet,
    withinTenPercent,
    exceedsMaxCap,
    status,
  };
}

export function buildManualFixedSixDayMenu(
  masterMenu: MasterMeal[]
): ScaledMeal[] {
  return masterMenu.map((m) => ({
    day: m.day,
    dayIndex: m.dayIndex,
    meal: m.meal,
    mealLabel: m.mealLabel,
    title: m.title,
    baseCost: m.baseCost,
    scaledCost: m.baseCost,
    baseMacros: { ...m.macros },
    scaledMacros: { ...m.macros },
    ingredients: m.ingredients.map((i) => ({
      ...i,
      scaledQty: i.qty,
      scaledCost: i.baseCost,
      isScaled: false,
    })),
  }));
}

export function calculateScaledPricing(params: {
  scaledMenu: ScaledMeal[];
  selectedMeals: MealType[];
  durationDays: number;
  schedule: "mon_to_fri" | "mon_to_sat";
  productPerBox: number;
  profitPerBox: number;
  deliveryPerBox: number;
  kitchenPerBox?: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  mealBoxCounts?: Partial<Record<MealType, number>>;
  totalBoxesOverride?: number;
}) {
  const activeDays =
    params.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
  const activeMeals = params.scaledMenu.filter(
    (m) => activeDays.includes(m.day) && params.selectedMeals.includes(m.meal)
  );

  const boxWeightForMeal = (meal: MealType) =>
    Math.max(1, Math.round(Number(params.mealBoxCounts?.[meal] ?? 1)));

  const dailyBoxes = Math.max(
    1,
    params.selectedMeals.reduce((s, m) => s + boxWeightForMeal(m), 0)
  );

  const weightedCostSum = activeMeals.reduce(
    (s, m) => s + m.scaledCost * boxWeightForMeal(m.meal),
    0
  );
  const weightedCountSum = activeMeals.reduce(
    (s, m) => s + boxWeightForMeal(m.meal),
    0
  );

  const avgFoodPerBox =
    weightedCountSum > 0 ? roundMoney(weightedCostSum / weightedCountSum) : 0;

  const totalBoxes =
    params.totalBoxesOverride != null
      ? Math.max(1, Math.round(params.totalBoxesOverride))
      : Math.max(1, params.durationDays) * dailyBoxes;
  const totalFoodCost = roundMoney(avgFoodPerBox * totalBoxes);
  const totalProductCost = roundMoney(params.productPerBox * totalBoxes);
  const totalProfit = roundMoney(params.profitPerBox * totalBoxes);
  const totalDeliveryCost = roundMoney(params.deliveryPerBox * totalBoxes);
  const totalKitchenCost = roundMoney((params.kitchenPerBox ?? 0) * totalBoxes);

  const subtotal = roundMoney(
    totalFoodCost +
      totalProductCost +
      totalProfit +
      totalDeliveryCost +
      totalKitchenCost
  );

  let discountAmount = 0;
  if (params.discountType === "percent" && params.discountValue > 0) {
    const pct = Math.min(100, Math.max(0, params.discountValue));
    discountAmount = roundMoney((subtotal * pct) / 100);
  } else if (params.discountType === "flat" && params.discountValue > 0) {
    discountAmount = roundMoney(Math.min(subtotal, params.discountValue));
  }

  const finalTotal = roundMoney(Math.max(0, subtotal - discountAmount));

  return {
    totalBoxes,
    avgFoodPerBox,
    totalFoodCost,
    totalProductCost,
    totalProfit,
    totalDeliveryCost,
    totalKitchenCost,
    subtotal,
    discountAmount,
    finalTotal,
    perBoxPrice: roundMoney(finalTotal / totalBoxes),
  };
}

export interface ThreeTierPlanPrices {
  trialDays: number;
  selectedMeals: MealType[];
  breakfast: { trial: number; days22: number; days26: number };
  lunch: { trial: number; days22: number; days26: number };
  dinner: { trial: number; days22: number; days26: number };
  selectedTotal: { trial: number; days22: number; days26: number };
  all3Meals: { trial: number; days22: number; days26: number };
}

export function calculateThreeTierPlanMatrix(params: {
  scaledMenu: ScaledMeal[];
  selectedMeals?: MealType[];
  trialDays: number;
  productPerBox: number;
  profitPerBox: number;
  deliveryPerBox: number;
  kitchenPerBox?: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  mealBoxCounts?: Partial<Record<MealType, number>>;
}): ThreeTierPlanPrices {
  const safeTrialDays = Math.max(1, Math.min(26, Math.round(params.trialDays || 6)));
  const orderedMeals: MealType[] = ["breakfast", "lunch", "dinner"];
  const activeMeals: MealType[] = orderedMeals.filter((m) =>
    (params.selectedMeals && params.selectedMeals.length > 0
      ? params.selectedMeals
      : orderedMeals
    ).includes(m)
  );

  const computeColumn = (days: number, schedule: "mon_to_fri" | "mon_to_sat") => {
    const raw = (meal: MealType) =>
      calculateScaledPricing({
        scaledMenu: params.scaledMenu,
        selectedMeals: [meal],
        durationDays: days,
        schedule,
        productPerBox: params.productPerBox,
        profitPerBox: params.profitPerBox,
        deliveryPerBox: params.deliveryPerBox,
        kitchenPerBox: params.kitchenPerBox,
        discountType:
          params.discountType === "percent" ? "percent" : "none",
        discountValue: params.discountValue,
        mealBoxCounts: params.mealBoxCounts,
      }).finalTotal;

    const vals: Record<MealType, number> = {
      breakfast: Math.round(raw("breakfast")),
      lunch: Math.round(raw("lunch")),
      dinner: Math.round(raw("dinner")),
    };

    if (params.discountType === "flat" && params.discountValue > 0) {
      const subSum = Math.max(
        1,
        activeMeals.reduce((s, m) => s + vals[m], 0)
      );
      const disc = Math.min(subSum, Math.round(params.discountValue));
      let remaining = disc;
      activeMeals.forEach((m, idx) => {
        const portion =
          idx === activeMeals.length - 1
            ? remaining
            : Math.round((disc * vals[m]) / subSum);
        remaining -= portion;
        vals[m] = Math.max(0, vals[m] - portion);
      });
    }

    const selectedSum = activeMeals.reduce((s, m) => s + vals[m], 0);

    return {
      breakfast: vals.breakfast,
      lunch: vals.lunch,
      dinner: vals.dinner,
      selectedSum,
      all3: vals.breakfast + vals.lunch + vals.dinner,
    };
  };

  const colTrial = computeColumn(
    safeTrialDays,
    safeTrialDays <= 5 ? "mon_to_fri" : "mon_to_sat"
  );
  const col22 = computeColumn(22, "mon_to_fri");
  const col26 = computeColumn(26, "mon_to_sat");

  return {
    trialDays: safeTrialDays,
    selectedMeals: activeMeals,
    breakfast: { trial: colTrial.breakfast, days22: col22.breakfast, days26: col26.breakfast },
    lunch: { trial: colTrial.lunch, days22: col22.lunch, days26: col26.lunch },
    dinner: { trial: colTrial.dinner, days22: col22.dinner, days26: col26.dinner },
    selectedTotal: { trial: colTrial.selectedSum, days22: col22.selectedSum, days26: col26.selectedSum },
    all3Meals: { trial: colTrial.all3, days22: col22.all3, days26: col26.all3 },
  };
}

export function forecastKeyRawMaterials(params: {
  scaledMenu: ScaledMeal[];
  selectedMeals: MealType[];
  durationDays: number;
  schedule: "mon_to_fri" | "mon_to_sat";
}): {
  chickenKg: number;
  paneerKg: number;
  soyaKg: number;
  dryChannaKg: number;
  eggsPcs: number;
} {
  const activeDays =
    params.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
  const daysPerCycle = activeDays.length;
  const cycles = params.durationDays / daysPerCycle;

  let chickenG = 0;
  let paneerG = 0;
  let soyaG = 0;
  let channaG = 0;
  let eggs = 0;

  for (const meal of params.scaledMenu) {
    if (!activeDays.includes(meal.day) || !params.selectedMeals.includes(meal.meal)) {
      continue;
    }
    for (const ing of meal.ingredients) {
      if (ing.rawMaterialKey === "Chicken") chickenG += ing.scaledQty;
      if (ing.rawMaterialKey === "Paneer") paneerG += ing.scaledQty;
      if (ing.rawMaterialKey === "Soya") soyaG += ing.scaledQty;
      if (ing.rawMaterialKey === "Dry Channa") channaG += ing.scaledQty;
      if (ing.rawMaterialKey === "Egg") eggs += ing.scaledQty;
    }
  }

  return {
    chickenKg: roundTwo((chickenG * cycles) / 1000),
    paneerKg: roundTwo((paneerG * cycles) / 1000),
    soyaKg: roundTwo((soyaG * cycles) / 1000),
    dryChannaKg: roundTwo((channaG * cycles) / 1000),
    eggsPcs: Math.round(eggs * cycles),
  };
}

export function getBaselineDailyTotals(): Record<DayOfWeek, Macros> {
  return DAY_DAILY_TOTALS;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function roundOne(n: number): number {
  return Math.round(n * 10) / 10;
}

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}
