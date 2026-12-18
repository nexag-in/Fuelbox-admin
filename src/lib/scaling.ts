import {
  DAY_DAILY_TOTALS,
  DAYS_OF_WEEK,
  MASTER_MENU,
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
  Soya: { min: 20, max: 50 },
  "Dry Channa": { min: 30, max: 50 },
  "Green Gram": { min: 20, max: 50 },
  "Kidney Beans/Rajma": { min: 30, max: 50 },
  "Fresh Fruits": { min: 70, max: 100 },
  "Sweet Potato": { min: 100, max: 250 },
  Rice: { min: 75, max: 200 },
  Oats: { min: 30, max: 60 },
  Aval: { min: 30, max: 50 },
  Egg: { min: 1, max: 2 },
  "Kambu Dosa": { min: 2, max: 4 },
  "Ragi Dosa": { min: 2, max: 4 },
  "Green Gram Dosa": { min: 2, max: 4 },
  Chapati: { min: 2, max: 3 },
  Bread: { min: 2, max: 3 },
  Banana: { min: 1, max: 2 },
  Dates: { min: 2, max: 6 },
  Pancake: { min: 2, max: 4 },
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
    // Alternate Soya (Days 1,3,5) and Paneer (Days 2,4,6), avoiding duplicate ingredient in same meal
    const preferSoya = meal.dayIndex % 2 === 1;

    let newIngredients: MenuIngredient[] = meal.ingredients
      .filter((ing) => {
        if (ing.rawMaterialKey === "Chicken") return false;
        if (diet === "Pure Veg" && ing.rawMaterialKey === "Egg") return false;
        return true;
      })
      .map((ing) => {
        if (ing.name === "Chicken Masala") {
          return { ...ing, name: "Veg Masala" };
        }
        if (ing.name === "Green Chicken Masala") {
          return { ...ing, name: "Green Paneer Masala" };
        }
        return ing;
      });

    // Helper to create replacement Soya or Paneer ingredient
    const makeSoya = (qty: number): MenuIngredient => ({
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-soya-sub`,
      name: "Soya",
      qty,
      unit: "g",
      unitCost: 0.4,
      costLabel: "₹40/100g",
      baseCost: roundMoney(qty * 0.4),
      macroRole: "protein",
      proteinPerUnit: 0.52,
      carbsPerUnit: 0.33,
      fiberPerUnit: 0.13,
      fatPerUnit: 0.01,
      caloriesPerUnit: 3.45,
      rawMaterialKey: "Soya",
    });

    const makePaneer = (qty: number): MenuIngredient => ({
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal[0]}-paneer-sub`,
      name: "Paneer",
      qty,
      unit: "g",
      unitCost: 0.6,
      costLabel: "₹60/100g",
      baseCost: roundMoney(qty * 0.6),
      macroRole: "protein",
      proteinPerUnit: 0.19,
      carbsPerUnit: 0.038,
      fiberPerUnit: 0,
      fatPerUnit: 0.2,
      caloriesPerUnit: 2.65,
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
      const soyaQty = Math.max(25, Math.min(50, Math.round((removedProtein / 0.52) / 5) * 5));
      newIngredients.push(makeSoya(soyaQty));
    } else if (!alreadyHasPaneer) {
      const paneerQty = Math.max(100, Math.min(180, Math.round((removedProtein / 0.19) / 5) * 5));
      newIngredients.push(makePaneer(paneerQty));
    } else {
      // Meal already has Paneer (e.g., Tuesday Lunch French Toast & Paneer): boost Paneer cleanly within 100..250g
      newIngredients = newIngredients.map((ing) => {
        if (ing.rawMaterialKey !== "Paneer") return ing;
        const nextQty = Math.min(250, ing.qty + 60);
        return {
          ...ing,
          qty: nextQty,
          baseCost: roundMoney(nextQty * ing.unitCost),
        };
      });
    }

    // Recompute exact dish baseCost & macros from ingredient deltas
    const removedIngs = meal.ingredients.filter(
      (i) =>
        i.rawMaterialKey === "Chicken" ||
        (diet === "Pure Veg" && i.rawMaterialKey === "Egg")
    );
    let deltaP = 0;
    let deltaC = 0;
    let deltaFib = 0;
    let deltaF = 0;
    let deltaCal = 0;
    for (const r of removedIngs) {
      deltaP -= r.qty * r.proteinPerUnit;
      deltaC -= r.qty * r.carbsPerUnit;
      deltaFib -= r.qty * r.fiberPerUnit;
      deltaF -= r.qty * r.fatPerUnit;
      deltaCal -= r.qty * r.caloriesPerUnit;
    }
    for (const n of newIngredients) {
      const orig = meal.ingredients.find((o) => o.id === n.id);
      if (!orig) {
        deltaP += n.qty * n.proteinPerUnit;
        deltaC += n.qty * n.carbsPerUnit;
        deltaFib += n.qty * n.fiberPerUnit;
        deltaF += n.qty * n.fatPerUnit;
        deltaCal += n.qty * n.caloriesPerUnit;
      } else if (orig.qty !== n.qty) {
        const diff = n.qty - orig.qty;
        deltaP += diff * n.proteinPerUnit;
        deltaC += diff * n.carbsPerUnit;
        deltaFib += diff * n.fiberPerUnit;
        deltaF += diff * n.fatPerUnit;
        deltaCal += diff * n.caloriesPerUnit;
      }
    }

    const titleMap: Record<string, string> = {
      "Channa Salad": diet === "Pure Veg" ? "Channa & Soya Salad" : meal.title,
      "Egg Rice, Chicken Masala":
        diet === "Pure Veg"
          ? "Veg Rice, Soya Masala"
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
      macros: {
        protein: roundOne(Math.max(1, meal.macros.protein + deltaP)),
        carbs: roundOne(Math.max(1, meal.macros.carbs + deltaC)),
        fiber: roundOne(Math.max(0.5, meal.macros.fiber + deltaFib)),
        fat: roundOne(Math.max(0.5, meal.macros.fat + deltaF)),
        calories: Math.max(50, Math.round(meal.macros.calories + deltaCal)),
      },
      ingredients: newIngredients,
    };
  });
}

function clampAndRoundIngredient(
  ing: MenuIngredient,
  rawQty: number
): { qty: number; wasCapped: boolean } {
  if (ing.unit === "included") return { qty: ing.qty, wasCapped: false };

  // Oats must strictly snap to 30g or 60g only (never 45g, 50g, 95g, etc.)
  if (ing.name === "Oats") {
    const snapped = rawQty >= 45 ? 60 : 30;
    return { qty: snapped, wasCapped: rawQty > 60 };
  }

  let rounded: number;
  if (ing.unit === "pcs") {
    rounded = Math.max(1, Math.round(rawQty));
  } else {
    rounded = Math.max(5, Math.round(rawQty / 5) * 5);
  }

  const cap = INGREDIENT_PORTION_CAPS[ing.name];
  if (!cap) return { qty: rounded, wasCapped: false };

  const clamped = Math.max(cap.min, Math.min(cap.max, rounded));
  return { qty: clamped, wasCapped: rounded > cap.max };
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
  const isWeightLoss = goal === "Weight Loss";

  const minProteinRatio = isWeightGain && !customize ? 0.65 : 0.35;
  const proteinRatio = clamp(targetP / baseP, minProteinRatio, 3.0);

  const computeGroupAAndFixed = (pRatio: number) => {
    return masterMeal.ingredients.map((ing) => {
      if (ing.unit === "included" || ing.macroRole === "fixed") {
        return {
          ...ing,
          scaledQty: ing.qty,
          scaledCost: roundMoney(ing.baseCost),
          isScaled: false,
          wasCapped: false,
        };
      }
      if (ing.macroRole === "protein") {
        const { qty, wasCapped } = clampAndRoundIngredient(ing, ing.qty * pRatio);
        return {
          ...ing,
          scaledQty: qty,
          scaledCost: roundMoney(qty * ing.unitCost),
          isScaled: qty !== ing.qty,
          wasCapped,
        };
      }
      // Group B baseline (also clamped to cap)
      const { qty } = clampAndRoundIngredient(ing, ing.qty);
      return {
        ...ing,
        scaledQty: qty,
        scaledCost: roundMoney(qty * ing.unitCost),
        isScaled: qty !== ing.qty,
        wasCapped: false,
      };
    });
  };

  const sumMacrosFromIngredients = (ings: ScaledIngredient[]): Macros =>
    computeMealMacrosFromIngredients(masterMeal.macros, ings);

  let ingredients = computeGroupAAndFixed(proteinRatio);
  const macrosAfterA = sumMacrosFromIngredients(ingredients);

  // Step 2: Group B (Calorie/Carb-Primary) scaling within strict caps
  const groupBIngs = masterMeal.ingredients.filter((i) => i.macroRole === "carb");
  const groupBCalBase = groupBIngs.reduce(
    (s, i) => s + i.qty * i.caloriesPerUnit,
    0
  );

  if (groupBCalBase > 0) {
    const calGap = targetCal - macrosAfterA.calories;
    const targetGroupBCal = Math.max(groupBCalBase * 0.35, groupBCalBase + calGap);
    const minCarbRatio = isWeightLoss ? 0.4 : isWeightGain ? 0.8 : 0.45;
    const maxCarbRatio = isWeightGain ? 3.5 : 2.5;
    const groupBRatio = clamp(
      targetGroupBCal / groupBCalBase,
      minCarbRatio,
      maxCarbRatio
    );

    ingredients = ingredients.map((ing) => {
      if (ing.macroRole !== "carb") return ing;
      const { qty, wasCapped } = clampAndRoundIngredient(
        ing,
        ing.qty * groupBRatio
      );
      return {
        ...ing,
        scaledQty: qty,
        scaledCost: roundMoney(qty * ing.unitCost),
        isScaled: qty !== ing.qty,
        wasCapped,
      };
    });
  }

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
        const cap = INGREDIENT_PORTION_CAPS[ing.name];
        const maxQty = cap?.max ?? ing.qty * 3;
        if (ing.scaledQty >= maxQty) continue;

        const step = ing.unit === "pcs" ? 1 : 5;
        const nextQty = Math.min(maxQty, ing.scaledQty + step);
        if (nextQty > ing.scaledQty) {
          ingredients[idx] = {
            ...ing,
            scaledQty: nextQty,
            scaledCost: roundMoney(nextQty * ing.unitCost),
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
  baseMacros: Macros,
  ings: ScaledIngredient[]
): Macros {
  let deltaP = 0;
  let deltaC = 0;
  let deltaFiber = 0;
  let deltaFat = 0;
  let deltaCal = 0;
  for (const ing of ings) {
    const diff = ing.scaledQty - ing.qty;
    if (diff !== 0) {
      deltaP += diff * ing.proteinPerUnit;
      deltaC += diff * ing.carbsPerUnit;
      deltaFiber += diff * ing.fiberPerUnit;
      deltaFat += diff * ing.fatPerUnit;
      deltaCal += diff * ing.caloriesPerUnit;
    }
  }
  return {
    protein: roundOne(Math.max(0, baseMacros.protein + deltaP)),
    carbs: roundOne(Math.max(0, baseMacros.carbs + deltaC)),
    fiber: roundOne(Math.max(0, baseMacros.fiber + deltaFiber)),
    fat: roundOne(Math.max(0, baseMacros.fat + deltaFat)),
    calories: Math.max(0, Math.round(baseMacros.calories + deltaCal)),
  };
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
      ing.unit === "included"
        ? roundMoney(ing.scaledCost)
        : roundMoney(effectiveQty * ing.unitCost);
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
  const scaledMacros = computeMealMacrosFromIngredients(
    meal.baseMacros,
    normalized
  );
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
  // Remove baseline macro contribution so baseMacros stays accurate without the deleted item
  const adjustedBase: Macros =
    target.qty > 0
      ? {
          protein: roundOne(
            Math.max(0, meal.baseMacros.protein - target.qty * target.proteinPerUnit)
          ),
          carbs: roundOne(
            Math.max(0, meal.baseMacros.carbs - target.qty * target.carbsPerUnit)
          ),
          fiber: roundOne(
            Math.max(0, meal.baseMacros.fiber - target.qty * target.fiberPerUnit)
          ),
          fat: roundOne(
            Math.max(0, meal.baseMacros.fat - target.qty * target.fatPerUnit)
          ),
          calories: Math.max(
            0,
            Math.round(meal.baseMacros.calories - target.qty * target.caloriesPerUnit)
          ),
        }
      : meal.baseMacros;
  const remaining = meal.ingredients.filter((_, i) => i !== idxToRemove);
  return recalculateEditedMeal({ ...meal, baseMacros: adjustedBase }, remaining);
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

  for (const day of DAYS_OF_WEEK) {
    const dayBases = input.selectedMeals
      .map((meal) => ({
        meal,
        base: adaptedMenu.find((m) => m.day === day && m.meal === meal),
      }))
      .filter((x): x is { meal: MealType; base: MasterMeal } => Boolean(x.base));

    let dayMeals = dayBases.map(({ meal, base }) =>
      scaleMealToTarget(base, perMealTargets[meal], input.goal, input.customize)
    );

    const expectedDayCal = dayBases.reduce(
      (s, { meal }) => s + perMealTargets[meal].calories,
      0
    );
    const actualDayCal = dayMeals.reduce(
      (s, m) => s + m.scaledMacros.calories,
      0
    );
    const dayCalGap = expectedDayCal - actualDayCal;

    // Rebalance calorie deficit across dense-carb meals within their strict portion caps
    if (!input.customize && dayCalGap > expectedDayCal * 0.04) {
      const denseCarbMeals = dayBases.filter(({ base }) =>
        base.ingredients.some(
          (i) => i.macroRole === "carb" && i.name !== "Fresh Fruits"
        )
      );
      if (denseCarbMeals.length > 0) {
        const extraCalPerMeal = dayCalGap / denseCarbMeals.length;
        dayMeals = dayBases.map(({ meal, base }) => {
          const isDense = base.ingredients.some(
            (i) => i.macroRole === "carb" && i.name !== "Fresh Fruits"
          );
          const target = isDense
            ? {
                ...perMealTargets[meal],
                calories: Math.round(
                  perMealTargets[meal].calories + extraCalPerMeal
                ),
              }
            : perMealTargets[meal];
          return scaleMealToTarget(base, target, input.goal, input.customize);
        });
      }
    }

    // Strict Day-Level Protein Floor Enforcement: NEVER allow daily protein < (target - 5g)
    const expectedDayProtein = Math.ceil(
      dayBases.reduce((s, { meal }) => s + perMealTargets[meal].protein, 0)
    );
    let actualDayProtein = dayMeals.reduce(
      (s, m) => s + m.scaledMacros.protein,
      0
    );

    const stepIngredientUp = (
      roleFilter: (ing: ScaledIngredient) => boolean
    ): boolean => {
      for (let mIdx = 0; mIdx < dayMeals.length; mIdx++) {
        const meal = dayMeals[mIdx];
        for (let iIdx = 0; iIdx < meal.ingredients.length; iIdx++) {
          const ing = meal.ingredients[iIdx];
          if (!roleFilter(ing) || ing.proteinPerUnit <= 0) continue;
          const cap = INGREDIENT_PORTION_CAPS[ing.name];
          const maxQty = cap?.max ?? ing.qty * 3;
          if (ing.scaledQty >= maxQty) continue;

          const step = ing.unit === "pcs" ? 1 : 5;
          const nextQty = Math.min(maxQty, ing.scaledQty + step);
          if (nextQty > ing.scaledQty) {
            const diff = nextQty - ing.scaledQty;
            meal.ingredients[iIdx] = {
              ...ing,
              scaledQty: nextQty,
              scaledCost: roundMoney(nextQty * ing.unitCost),
              isScaled: nextQty !== ing.qty,
              wasCapped: nextQty >= maxQty,
            };
            meal.scaledCost = roundMoney(
              meal.ingredients.reduce((s, x) => s + x.scaledCost, 0)
            );
            meal.scaledMacros = {
              protein: roundOne(meal.scaledMacros.protein + diff * ing.proteinPerUnit),
              carbs: roundOne(meal.scaledMacros.carbs + diff * ing.carbsPerUnit),
              fiber: roundOne(meal.scaledMacros.fiber + diff * ing.fiberPerUnit),
              fat: roundOne(meal.scaledMacros.fat + diff * ing.fatPerUnit),
              calories: Math.round(meal.scaledMacros.calories + diff * ing.caloriesPerUnit),
            };
            actualDayProtein = dayMeals.reduce(
              (s, m) => s + m.scaledMacros.protein,
              0
            );
            return true;
          }
        }
      }
      return false;
    };

    let protGuard = 0;
    while (actualDayProtein < expectedDayProtein - 5 && protGuard < 80) {
      protGuard++;
      // Tier 1: Prioritize Group A Protein-Primary items within caps
      const steppedA = stepIngredientUp((ing) => ing.macroRole === "protein");
      if (steppedA) continue;
      // Tier 2: Only if all Group A items on that day are maxed out, use protein-bearing Group B staples (Dosa/Chapati/Bread/Oats) within caps
      const steppedB = stepIngredientUp(
        (ing) => ing.macroRole === "carb" && ing.name !== "Fresh Fruits"
      );
      if (!steppedB) break;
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

export function calculateScaledPricing(params: {
  scaledMenu: ScaledMeal[];
  selectedMeals: MealType[];
  durationDays: number;
  schedule: "mon_to_fri" | "mon_to_sat";
  productPerBox: number;
  profitPerBox: number;
  deliveryPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
}) {
  const activeDays =
    params.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
  const activeMeals = params.scaledMenu.filter(
    (m) => activeDays.includes(m.day) && params.selectedMeals.includes(m.meal)
  );

  const avgFoodPerBox =
    activeMeals.length > 0
      ? roundMoney(
          activeMeals.reduce((s, m) => s + m.scaledCost, 0) / activeMeals.length
        )
      : 0;

  const totalBoxes =
    Math.max(1, params.durationDays) * Math.max(1, params.selectedMeals.length);
  const totalFoodCost = roundMoney(avgFoodPerBox * totalBoxes);
  const totalProductCost = roundMoney(params.productPerBox * totalBoxes);
  const totalProfit = roundMoney(params.profitPerBox * totalBoxes);
  const totalDeliveryCost = roundMoney(params.deliveryPerBox * totalBoxes);

  const subtotal = roundMoney(
    totalFoodCost + totalProductCost + totalProfit + totalDeliveryCost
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
    subtotal,
    discountAmount,
    finalTotal,
    perBoxPrice: roundMoney(finalTotal / totalBoxes),
  };
}

export interface ThreeTierPlanPrices {
  trialDays: number;
  breakfast: { trial: number; days22: number; days26: number };
  lunch: { trial: number; days22: number; days26: number };
  dinner: { trial: number; days22: number; days26: number };
  all3Meals: { trial: number; days22: number; days26: number };
}

export function calculateThreeTierPlanMatrix(params: {
  scaledMenu: ScaledMeal[];
  trialDays: number;
  productPerBox: number;
  profitPerBox: number;
  deliveryPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
}): ThreeTierPlanPrices {
  const safeTrialDays = Math.max(1, Math.min(26, Math.round(params.trialDays || 6)));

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
        discountType:
          params.discountType === "percent" ? "percent" : "none",
        discountValue: params.discountValue,
      }).finalTotal;

    let b = Math.round(raw("breakfast"));
    let l = Math.round(raw("lunch"));
    let d = Math.round(raw("dinner"));

    if (params.discountType === "flat" && params.discountValue > 0) {
      const subSum = Math.max(1, b + l + d);
      const disc = Math.min(subSum, Math.round(params.discountValue));
      const bDisc = Math.round((disc * b) / subSum);
      const lDisc = Math.round((disc * l) / subSum);
      const dDisc = disc - bDisc - lDisc;
      b = Math.max(0, b - bDisc);
      l = Math.max(0, l - lDisc);
      d = Math.max(0, d - dDisc);
    }

    return {
      breakfast: b,
      lunch: l,
      dinner: d,
      all3: b + l + d,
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
    breakfast: { trial: colTrial.breakfast, days22: col22.breakfast, days26: col26.breakfast },
    lunch: { trial: colTrial.lunch, days22: col22.lunch, days26: col26.lunch },
    dinner: { trial: colTrial.dinner, days22: col22.dinner, days26: col26.dinner },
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
