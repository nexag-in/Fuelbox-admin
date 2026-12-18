export type DayOfWeek =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";

export type MealType = "breakfast" | "lunch" | "dinner";
export type MealName = "Breakfast" | "Lunch" | "Dinner";
export type MacroRole = "protein" | "carb" | "fixed";
export type IngredientUnit = "g" | "pcs" | "included";

export interface Macros {
  protein: number;
  carbs: number;
  fiber: number;
  fat: number;
  calories: number;
}

export interface MenuIngredient {
  id: string;
  name: string;
  qty: number; // grams for 'g', count for 'pcs', 1 for 'included'
  unit: IngredientUnit;
  /** Unit cost in ₹ per 1g (when unit==='g'), per 1 pc (when unit==='pcs'), or flat ₹ (when unit==='included') */
  unitCost: number;
  costLabel: string;
  baseCost: number;
  macroRole: MacroRole;
  /** Approximate protein contribution per 1 unit (1g or 1pc) for precise scaling */
  proteinPerUnit: number;
  /** Approximate carbs contribution per 1 unit */
  carbsPerUnit: number;
  /** Approximate fiber contribution per 1 unit */
  fiberPerUnit: number;
  /** Approximate fat contribution per 1 unit */
  fatPerUnit: number;
  /** Approximate calories contribution per 1 unit */
  caloriesPerUnit: number;
  /** Trackable key raw material name if applicable */
  rawMaterialKey?: "Chicken" | "Paneer" | "Soya" | "Oats" | "Dry Channa" | "Egg" | "Rice" | "Green Gram";
}

export interface MasterMeal {
  day: DayOfWeek;
  dayIndex: 1 | 2 | 3 | 4 | 5 | 6;
  meal: MealType;
  mealLabel: MealName;
  title: string;
  baseCost: number;
  macros: Macros;
  ingredients: MenuIngredient[];
}

export const DAYS_OF_WEEK: DayOfWeek[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner"];

export const MEAL_LABEL_MAP: Record<MealType, MealName> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export interface StandardIngredientSpec {
  id: number;
  name: string;
  aliases: string[];
  basisQty: number;
  basisUnit: IngredientUnit;
  basisLabel: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

/**
 * Single Source of Truth: Standardized 25-Ingredient Nutrition Reference Table.
 * Every meal's Calories, Protein, Carbs, Fat, and Fiber are summed directly from these values.
 */
export const STANDARD_INGREDIENT_NUTRITION: StandardIngredientSpec[] = [
  { id: 1, name: "Chicken", aliases: ["chicken breast", "chicken"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 165, protein: 31.0, carbs: 0.0, fat: 3.6, fiber: 0.0 },
  { id: 2, name: "Egg", aliases: ["egg", "eggs", "boiled egg"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~50 g)", calories: 78, protein: 6.3, carbs: 0.6, fat: 5.3, fiber: 0.0 },
  { id: 3, name: "Paneer", aliases: ["paneer"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw)", calories: 265, protein: 18.3, carbs: 1.2, fat: 20.8, fiber: 0.0 },
  { id: 4, name: "Soya", aliases: ["soya", "soya chunks"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 345, protein: 52.0, carbs: 33.0, fat: 0.5, fiber: 13.0 },
  { id: 5, name: "Dry Channa", aliases: ["dry channa", "black channa", "channa"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 164, protein: 8.9, carbs: 27.4, fat: 2.6, fiber: 7.6 },
  { id: 6, name: "Green Gram", aliases: ["green gram", "moong"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 105, protein: 7.0, carbs: 19.2, fat: 0.4, fiber: 7.6 },
  { id: 7, name: "Kidney Beans/Rajma", aliases: ["kidney beans/rajma", "kidney beans", "rajma"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 127, protein: 8.7, carbs: 22.8, fat: 0.5, fiber: 6.4 },
  { id: 8, name: "Rice", aliases: ["rice", "white rice"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4 },
  { id: 9, name: "Oats", aliases: ["oats", "rolled oats"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 380, protein: 13.5, carbs: 67.0, fat: 6.7, fiber: 10.2 },
  { id: 10, name: "Aval", aliases: ["aval", "poha"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 346, protein: 6.6, carbs: 77.3, fat: 1.2, fiber: 1.8 },
  { id: 11, name: "Bread", aliases: ["bread", "whole wheat bread"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 slice (~30 g)", calories: 75, protein: 3.6, carbs: 13.0, fat: 1.0, fiber: 1.9 },
  { id: 12, name: "Chapati", aliases: ["chapati", "chapathi"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~40 g)", calories: 105, protein: 3.1, carbs: 18.5, fat: 2.2, fiber: 2.5 },
  { id: 13, name: "Ragi Dosa", aliases: ["ragi dosa"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~60 g)", calories: 100, protein: 2.2, carbs: 18.5, fat: 2.0, fiber: 2.0 },
  { id: 14, name: "Kambu Dosa", aliases: ["kambu dosa"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~60 g)", calories: 105, protein: 2.8, carbs: 19.0, fat: 2.0, fiber: 2.0 },
  { id: 15, name: "Green Gram Dosa", aliases: ["green gram dosa", "pesarattu"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~60 g)", calories: 100, protein: 5.2, carbs: 15.0, fat: 2.0, fiber: 2.6 },
  { id: 16, name: "Pancake", aliases: ["pancake", "pancakes"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~40 g)", calories: 90, protein: 2.5, carbs: 13.5, fat: 3.0, fiber: 0.5 },
  { id: 17, name: "Sweet Potato", aliases: ["sweet potato"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 90, protein: 2.0, carbs: 20.7, fat: 0.2, fiber: 3.3 },
  { id: 18, name: "Fresh Fruits", aliases: ["fresh fruits", "fruits"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw)", calories: 55, protein: 0.8, carbs: 14.0, fat: 0.2, fiber: 2.0 },
  { id: 19, name: "Banana", aliases: ["banana"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~118 g)", calories: 105, protein: 1.3, carbs: 27.0, fat: 0.4, fiber: 3.1 },
  { id: 20, name: "Dates", aliases: ["dates", "date"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~7-8 g)", calories: 21, protein: 0.2, carbs: 5.6, fat: 0.0, fiber: 0.6 },
  { id: 21, name: "Nuts", aliases: ["nuts", "nuts & others"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw/dry)", calories: 585, protein: 21.5, carbs: 19.5, fat: 50.0, fiber: 9.0 },
  { id: 22, name: "Honey", aliases: ["honey"], basisQty: 1, basisUnit: "included", basisLabel: "1 tbsp (~21 g)", calories: 64, protein: 0.1, carbs: 17.3, fat: 0.0, fiber: 0.0 },
  { id: 23, name: "Carrot & Peas", aliases: ["carrot & peas"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 58, protein: 2.7, carbs: 11.0, fat: 0.4, fiber: 3.8 },
  { id: 24, name: "Keerai", aliases: ["keerai", "spinach", "greens"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 23, protein: 3.0, carbs: 3.8, fat: 0.3, fiber: 2.4 },
  { id: 25, name: "Vegetables", aliases: ["vegetables", "mixed vegetables", "carrot/cucumber/onion & dressing", "vegetables & others", "vegetables & dressing"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw salad avg)", calories: 30, protein: 1.3, carbs: 6.0, fat: 0.2, fiber: 2.2 },
];

export function getStandardIngredientPerUnit(
  name: string,
  unit: IngredientUnit
): Pick<
  MenuIngredient,
  "proteinPerUnit" | "carbsPerUnit" | "fiberPerUnit" | "fatPerUnit" | "caloriesPerUnit"
> {
  const norm = name.trim().toLowerCase();
  const spec = STANDARD_INGREDIENT_NUTRITION.find(
    (s) => s.name.toLowerCase() === norm || s.aliases.includes(norm)
  );
  if (!spec) {
    // Non-macro spices/condiments (Oil/Masala)
    return {
      proteinPerUnit: 0,
      carbsPerUnit: 0,
      fiberPerUnit: 0,
      fatPerUnit: 0,
      caloriesPerUnit: 0,
    };
  }

  // Included servings on fixed meal templates (100g Mixed Veg salad, ~20g Nuts, 1 tbsp Honey)
  if (unit === "included") {
    if (spec.id === 21) {
      // Nuts & Others: ~20g serving
      const factor = 0.2;
      return {
        proteinPerUnit: Math.round(spec.protein * factor * 100) / 100,
        carbsPerUnit: Math.round(spec.carbs * factor * 100) / 100,
        fiberPerUnit: Math.round(spec.fiber * factor * 100) / 100,
        fatPerUnit: Math.round(spec.fat * factor * 100) / 100,
        caloriesPerUnit: Math.round(spec.calories * factor * 100) / 100,
      };
    }
    // Mixed Vegetables included salad (100g) or Honey (1 tbsp)
    return {
      proteinPerUnit: spec.protein,
      carbsPerUnit: spec.carbs,
      fiberPerUnit: spec.fiber,
      fatPerUnit: spec.fat,
      caloriesPerUnit: spec.calories,
    };
  }

  const divisor = spec.basisQty;
  return {
    proteinPerUnit: spec.protein / divisor,
    carbsPerUnit: spec.carbs / divisor,
    fiberPerUnit: spec.fiber / divisor,
    fatPerUnit: spec.fat / divisor,
    caloriesPerUnit: spec.calories / divisor,
  };
}

export function sumIngredientsMacros(
  ingredients: {
    qty?: number;
    scaledQty?: number;
    unit: IngredientUnit;
    proteinPerUnit: number;
    carbsPerUnit: number;
    fiberPerUnit: number;
    fatPerUnit: number;
    caloriesPerUnit: number;
  }[]
): Macros {
  let protein = 0;
  let carbs = 0;
  let fiber = 0;
  let fat = 0;
  let calories = 0;

  for (const ing of ingredients) {
    const q = ing.scaledQty !== undefined ? ing.scaledQty : (ing.qty ?? 0);
    const effectiveQty = ing.unit === "included" ? 1 : Math.max(0, q);
    protein += effectiveQty * (ing.proteinPerUnit || 0);
    carbs += effectiveQty * (ing.carbsPerUnit || 0);
    fiber += effectiveQty * (ing.fiberPerUnit || 0);
    fat += effectiveQty * (ing.fatPerUnit || 0);
    calories += effectiveQty * (ing.caloriesPerUnit || 0);
  }

  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    protein: round1(protein),
    carbs: round1(carbs),
    fiber: round1(fiber),
    fat: round1(fat),
    calories: Math.round(calories),
  };
}

export interface DisplayIngredient<
  T extends MenuIngredient = MenuIngredient,
> {
  sourceIndex: number;
  name: string;
  qty: number;
  unit: "g" | "pcs";
  cost: number;
  costLabel: string;
  isIncludedCore: boolean;
  raw: T;
}

const CORE_SALAD_DISPLAY_ALIASES = new Set([
  "carrot/cucumber/onion & dressing",
  "vegetables & others",
  "vegetables & dressing",
]);

/**
 * Strips non-core filler items (Masala, Oil, Onion, Dressing, & Others, (Included))
 * while mapping weighed core inclusions (Salad -> Mixed Vegetables 100g, Nuts -> 20g, Honey -> 21g).
 * Underlying costs & nutrition in `meal.ingredients` stay 100% intact.
 */
export function getDisplayIngredients<
  T extends MenuIngredient & { scaledQty?: number; scaledCost?: number },
>(ingredients: T[]): DisplayIngredient<T>[] {
  const out: DisplayIngredient<T>[] = [];
  ingredients.forEach((ing, sourceIndex) => {
    const rawName = (ing.name || "").trim();
    const norm = rawName.toLowerCase();
    const cost =
      ing.scaledCost !== undefined ? ing.scaledCost : ing.baseCost;

    if (CORE_SALAD_DISPLAY_ALIASES.has(norm)) {
      const qty =
        ing.unit === "included"
          ? 100
          : (ing.scaledQty !== undefined ? ing.scaledQty : ing.qty);
      if (qty > 0) {
        out.push({
          sourceIndex,
          name: "Mixed Vegetables",
          qty,
          unit: "g",
          cost,
          costLabel: "₹25/100g",
          isIncludedCore: ing.unit === "included",
          raw: ing,
        });
      }
      return;
    }

    if (norm === "nuts & others" || norm === "nuts") {
      const qty =
        ing.unit === "included"
          ? 20
          : (ing.scaledQty !== undefined ? ing.scaledQty : ing.qty);
      if (qty > 0) {
        out.push({
          sourceIndex,
          name: "Nuts",
          qty,
          unit: "g",
          cost,
          costLabel: ing.costLabel === "Included" ? "₹100/100g" : ing.costLabel,
          isIncludedCore: ing.unit === "included",
          raw: ing,
        });
      }
      return;
    }

    if (norm === "honey") {
      const qty =
        ing.unit === "included"
          ? 21
          : (ing.scaledQty !== undefined ? ing.scaledQty : ing.qty);
      if (qty > 0) {
        out.push({
          sourceIndex,
          name: "Honey",
          qty,
          unit: "g",
          cost,
          costLabel: ing.costLabel === "Included" ? "₹50/100g" : ing.costLabel,
          isIncludedCore: ing.unit === "included",
          raw: ing,
        });
      }
      return;
    }

    // Omit all non-core fillers: Masala, Oil, Dressing, Onion, & Others, (Included)
    if (
      ing.unit === "included" ||
      /\b(masala|oil|dressing|onion)\b/i.test(norm) ||
      norm.includes("& others")
    ) {
      return;
    }

    const qty = ing.scaledQty !== undefined ? ing.scaledQty : ing.qty;
    if (qty <= 0) return;

    const cleanName = rawName
      .replace(/\s*\(Included\)/gi, "")
      .replace(/\s*&\s*Others/gi, "")
      .trim();

    out.push({
      sourceIndex,
      name: cleanName,
      qty,
      unit: ing.unit === "pcs" ? "pcs" : "g",
      cost,
      costLabel: ing.costLabel,
      isIncludedCore: false,
      raw: ing,
    });
  });
  return out;
}

const RAW_MASTER_MENU: MasterMeal[] = [
  // ==================== MONDAY ====================
  {
    day: "Monday",
    dayIndex: 1,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Channa Salad",
    baseCost: 79,
    macros: { protein: 18.1, carbs: 51.4, fiber: 12.5, fat: 9.3, calories: 354 },
    ingredients: [
      {
        id: "mon-b-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.21,
        carbsPerUnit: 0.61,
        fiberPerUnit: 0.17,
        fatPerUnit: 0.06,
        caloriesPerUnit: 3.64,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "mon-b-veg",
        name: "Carrot/Cucumber/Onion & Dressing",
        qty: 1,
        unit: "included",
        unitCost: 30,
        costLabel: "Included",
        baseCost: 30,
        macroRole: "fixed",
        proteinPerUnit: 0.9,
        carbsPerUnit: 6.9,
        fiberPerUnit: 2.0,
        fatPerUnit: 1.0,
        caloriesPerUnit: 42,
      },
      {
        id: "mon-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
      {
        id: "mon-b-egg",
        name: "Egg",
        qty: 1,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 9,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
    ],
  },
  {
    day: "Monday",
    dayIndex: 1,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Egg Rice, Chicken Masala",
    baseCost: 163,
    macros: { protein: 44.9, carbs: 103.8, fiber: 7.3, fat: 19.8, calories: 794 },
    ingredients: [
      {
        id: "mon-l-rice",
        name: "Rice",
        qty: 100,
        unit: "g",
        unitCost: 0.1,
        costLabel: "₹10/100g",
        baseCost: 10,
        macroRole: "carb",
        proteinPerUnit: 0.07,
        carbsPerUnit: 0.78,
        fiberPerUnit: 0.013,
        fatPerUnit: 0.006,
        caloriesPerUnit: 3.5,
        rawMaterialKey: "Rice",
      },
      {
        id: "mon-l-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "mon-l-oil",
        name: "Oil/Onion & Masala",
        qty: 1,
        unit: "included",
        unitCost: 20,
        costLabel: "Included",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.5,
        carbsPerUnit: 4.8,
        fiberPerUnit: 0.8,
        fatPerUnit: 5.0,
        caloriesPerUnit: 66,
      },
      {
        id: "mon-l-chicken",
        name: "Chicken",
        qty: 100,
        unit: "g",
        unitCost: 0.6,
        costLabel: "₹60/100g",
        baseCost: 60,
        macroRole: "protein",
        proteinPerUnit: 0.22,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 0.036,
        caloriesPerUnit: 1.2,
        rawMaterialKey: "Chicken",
      },
      {
        id: "mon-l-masala",
        name: "Chicken Masala",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.4,
        carbsPerUnit: 1.0,
        fiberPerUnit: 0.2,
        fatPerUnit: 0.3,
        caloriesPerUnit: 8,
      },
      {
        id: "mon-l-veg",
        name: "Carrot & Peas",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.023,
        carbsPerUnit: 0.06,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.46,
      },
      {
        id: "mon-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Monday",
    dayIndex: 1,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Soya Omelette",
    baseCost: 103,
    macros: { protein: 51.0, carbs: 82.8, fiber: 20.5, fat: 18.9, calories: 695 },
    ingredients: [
      {
        id: "mon-d-soya",
        name: "Soya",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.52,
        carbsPerUnit: 0.33,
        fiberPerUnit: 0.13,
        fatPerUnit: 0.01,
        caloriesPerUnit: 3.45,
        rawMaterialKey: "Soya",
      },
      {
        id: "mon-d-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "mon-d-oil",
        name: "Oil & Others",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.3,
        carbsPerUnit: 1.8,
        fiberPerUnit: 0.5,
        fatPerUnit: 5.0,
        caloriesPerUnit: 54,
      },
      {
        id: "mon-d-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.21,
        carbsPerUnit: 0.61,
        fiberPerUnit: 0.17,
        fatPerUnit: 0.06,
        caloriesPerUnit: 3.64,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "mon-d-sweetpotato",
        name: "Sweet Potato",
        qty: 100,
        unit: "g",
        unitCost: 0.15,
        costLabel: "₹15/100g",
        baseCost: 15,
        macroRole: "carb",
        proteinPerUnit: 0.015,
        carbsPerUnit: 0.2,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.001,
        caloriesPerUnit: 0.86,
      },
      {
        id: "mon-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },

  // ==================== TUESDAY ====================
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Oats with Banana",
    baseCost: 85,
    macros: { protein: 12.6, carbs: 87.2, fiber: 12.6, fat: 14.2, calories: 515 },
    ingredients: [
      {
        id: "tue-b-oats",
        name: "Oats",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 0.135,
        carbsPerUnit: 0.67,
        fiberPerUnit: 0.1,
        fatPerUnit: 0.07,
        caloriesPerUnit: 3.89,
        rawMaterialKey: "Oats",
      },
      {
        id: "tue-b-banana",
        name: "Banana",
        qty: 1,
        unit: "pcs",
        unitCost: 15,
        costLabel: "₹15/pc",
        baseCost: 15,
        macroRole: "carb",
        proteinPerUnit: 1.3,
        carbsPerUnit: 27.0,
        fiberPerUnit: 3.1,
        fatPerUnit: 0.4,
        caloriesPerUnit: 105,
      },
      {
        id: "tue-b-nuts",
        name: "Nuts & Others",
        qty: 1,
        unit: "included",
        unitCost: 20,
        costLabel: "Included",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 3.8,
        carbsPerUnit: 4.5,
        fiberPerUnit: 2.5,
        fatPerUnit: 10.0,
        caloriesPerUnit: 118,
      },
      {
        id: "tue-b-honey",
        name: "Honey",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.0,
        carbsPerUnit: 8.2,
        fiberPerUnit: 0.0,
        fatPerUnit: 0.0,
        caloriesPerUnit: 41,
      },
      {
        id: "tue-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "French Toast & Paneer",
    baseCost: 149,
    macros: { protein: 38.9, carbs: 56.8, fiber: 7.5, fat: 37.6, calories: 724 },
    ingredients: [
      {
        id: "tue-l-bread",
        name: "Bread",
        qty: 2,
        unit: "pcs",
        unitCost: 8,
        costLabel: "₹8/pc",
        baseCost: 16,
        macroRole: "carb",
        proteinPerUnit: 2.6,
        carbsPerUnit: 15.0,
        fiberPerUnit: 1.5,
        fatPerUnit: 1.0,
        caloriesPerUnit: 80,
      },
      {
        id: "tue-l-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "tue-l-oil",
        name: "Oil & Others",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.2,
        carbsPerUnit: 2.0,
        fiberPerUnit: 0.5,
        fatPerUnit: 5.0,
        caloriesPerUnit: 54,
      },
      {
        id: "tue-l-paneer",
        name: "Paneer",
        qty: 100,
        unit: "g",
        unitCost: 0.6,
        costLabel: "₹60/100g",
        baseCost: 60,
        macroRole: "protein",
        proteinPerUnit: 0.19,
        carbsPerUnit: 0.038,
        fiberPerUnit: 0.0,
        fatPerUnit: 0.2,
        caloriesPerUnit: 2.65,
        rawMaterialKey: "Paneer",
      },
      {
        id: "tue-l-veg",
        name: "Vegetables",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.018,
        carbsPerUnit: 0.07,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.41,
      },
      {
        id: "tue-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Ragi Dosa",
    baseCost: 100,
    macros: { protein: 46.1, carbs: 135, fiber: 28.5, fat: 2.7, calories: 748 },
    ingredients: [
      {
        id: "tue-d-ragi",
        name: "Ragi Dosa",
        qty: 4,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 40,
        macroRole: "carb",
        proteinPerUnit: 1.9,
        carbsPerUnit: 18.5,
        fiberPerUnit: 3.0,
        fatPerUnit: 0.3,
        caloriesPerUnit: 84,
      },
      {
        id: "tue-d-greengram",
        name: "Green Gram",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.24,
        carbsPerUnit: 0.61,
        fiberPerUnit: 0.16,
        fatPerUnit: 0.014,
        caloriesPerUnit: 3.47,
        rawMaterialKey: "Green Gram",
      },
      {
        id: "tue-d-soya",
        name: "Soya",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.52,
        carbsPerUnit: 0.33,
        fiberPerUnit: 0.13,
        fatPerUnit: 0.01,
        caloriesPerUnit: 3.65,
        rawMaterialKey: "Soya",
      },
      {
        id: "tue-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.005,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },

  // ==================== WEDNESDAY ====================
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Aval with Dates",
    baseCost: 78,
    macros: { protein: 17.9, carbs: 85.8, fiber: 6.5, fat: 11, calories: 501 },
    ingredients: [
      {
        id: "wed-b-aval",
        name: "Aval",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 0.074,
        carbsPerUnit: 0.77,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.012,
        caloriesPerUnit: 3.48,
      },
      {
        id: "wed-b-dates",
        name: "Dates",
        qty: 4,
        unit: "pcs",
        unitCost: 5,
        costLabel: "₹5/pc",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 0.375,
        carbsPerUnit: 8.3,
        fiberPerUnit: 0.875,
        fatPerUnit: 0.025,
        caloriesPerUnit: 30.75,
      },
      {
        id: "wed-b-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "wed-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.141,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Egg Chapati",
    baseCost: 113,
    macros: { protein: 48.4, carbs: 72.8, fiber: 18, fat: 20.3, calories: 657 },
    ingredients: [
      {
        id: "wed-l-chapati",
        name: "Chapati",
        qty: 2,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 3.0,
        carbsPerUnit: 17.5,
        fiberPerUnit: 3.0,
        fatPerUnit: 1.5,
        caloriesPerUnit: 92,
      },
      {
        id: "wed-l-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "wed-l-oil",
        name: "Oil/Onion & Masala",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.4,
        carbsPerUnit: 3.0,
        fiberPerUnit: 0.5,
        fatPerUnit: 6.0,
        caloriesPerUnit: 68,
      },
      {
        id: "wed-l-soya",
        name: "Soya",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.52,
        carbsPerUnit: 0.33,
        fiberPerUnit: 0.13,
        fatPerUnit: 0.01,
        caloriesPerUnit: 3.45,
        rawMaterialKey: "Soya",
      },
      {
        id: "wed-l-keerai",
        name: "Keerai",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.033,
        carbsPerUnit: 0.043,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.005,
        caloriesPerUnit: 0.28,
      },
      {
        id: "wed-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.565,
      },
    ],
  },
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Kambu Dosa",
    baseCost: 98,
    macros: { protein: 34.4, carbs: 112.8, fiber: 18.5, fat: 17.3, calories: 721 },
    ingredients: [
      {
        id: "wed-d-kambu",
        name: "Kambu Dosa",
        qty: 4,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 40,
        macroRole: "carb",
        proteinPerUnit: 2.8,
        carbsPerUnit: 17.0,
        fiberPerUnit: 2.0,
        fatPerUnit: 1.0,
        caloriesPerUnit: 84,
      },
      {
        id: "wed-d-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.21,
        carbsPerUnit: 0.616,
        fiberPerUnit: 0.17,
        fatPerUnit: 0.06,
        caloriesPerUnit: 3.62,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "wed-d-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "wed-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },

  // ==================== THURSDAY ====================
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Soya Salad",
    baseCost: 90,
    macros: { protein: 39.8, carbs: 69, fiber: 19.5, fat: 2.4, calories: 447 },
    ingredients: [
      {
        id: "thu-b-soya",
        name: "Soya",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.52,
        carbsPerUnit: 0.33,
        fiberPerUnit: 0.13,
        fatPerUnit: 0.01,
        caloriesPerUnit: 3.45,
        rawMaterialKey: "Soya",
      },
      {
        id: "thu-b-veg",
        name: "Vegetables & Others",
        qty: 1,
        unit: "included",
        unitCost: 30,
        costLabel: "Included",
        baseCost: 30,
        macroRole: "fixed",
        proteinPerUnit: 1.1,
        carbsPerUnit: 8.0,
        fiberPerUnit: 3.0,
        fatPerUnit: 0.9,
        caloriesPerUnit: 45,
      },
      {
        id: "thu-b-greengram",
        name: "Green Gram",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.24,
        carbsPerUnit: 0.61,
        fiberPerUnit: 0.16,
        fatPerUnit: 0.014,
        caloriesPerUnit: 3.47,
        rawMaterialKey: "Green Gram",
      },
      {
        id: "thu-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Vegetable Pulao & Green Chicken Masala",
    baseCost: 135,
    macros: { protein: 32.3, carbs: 103, fiber: 7.3, fat: 4.8, calories: 605 },
    ingredients: [
      {
        id: "thu-l-rice",
        name: "Rice",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 0.07,
        carbsPerUnit: 0.78,
        fiberPerUnit: 0.013,
        fatPerUnit: 0.006,
        caloriesPerUnit: 3.5,
        rawMaterialKey: "Rice",
      },
      {
        id: "thu-l-veg",
        name: "Vegetables",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.02,
        carbsPerUnit: 0.08,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.45,
      },
      {
        id: "thu-l-chicken",
        name: "Chicken",
        qty: 100,
        unit: "g",
        unitCost: 0.6,
        costLabel: "₹60/100g",
        baseCost: 60,
        macroRole: "protein",
        proteinPerUnit: 0.22,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 0.036,
        caloriesPerUnit: 1.2,
        rawMaterialKey: "Chicken",
      },
      {
        id: "thu-l-masala",
        name: "Green Chicken Masala",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.6,
        carbsPerUnit: 3.0,
        fiberPerUnit: 1.0,
        fatPerUnit: 0.0,
        caloriesPerUnit: 34,
      },
      {
        id: "thu-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Chapati",
    baseCost: 75,
    macros: { protein: 18.4, carbs: 101, fiber: 19.5, fat: 7.4, calories: 533 },
    ingredients: [
      {
        id: "thu-d-chapati",
        name: "Chapati",
        qty: 2,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 20,
        macroRole: "carb",
        proteinPerUnit: 3.0,
        carbsPerUnit: 17.5,
        fiberPerUnit: 3.0,
        fatPerUnit: 2.0,
        caloriesPerUnit: 92,
      },
      {
        id: "thu-d-sweetpotato",
        name: "Sweet Potato",
        qty: 100,
        unit: "g",
        unitCost: 0.15,
        costLabel: "₹15/100g",
        baseCost: 15,
        macroRole: "carb",
        proteinPerUnit: 0.015,
        carbsPerUnit: 0.21,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.001,
        caloriesPerUnit: 0.86,
      },
      {
        id: "thu-d-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.204,
        carbsPerUnit: 0.62,
        fiberPerUnit: 0.17,
        fatPerUnit: 0.06,
        caloriesPerUnit: 3.64,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "thu-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.81,
      },
    ],
  },

  // ==================== FRIDAY ====================
  {
    day: "Friday",
    dayIndex: 5,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Bread Omelette",
    baseCost: 84,
    macros: { protein: 28.9, carbs: 75.8, fiber: 12.5, fat: 20.3, calories: 596 },
    ingredients: [
      {
        id: "fri-b-bread",
        name: "Bread",
        qty: 2,
        unit: "pcs",
        unitCost: 8,
        costLabel: "₹8/pc",
        baseCost: 16,
        macroRole: "carb",
        proteinPerUnit: 2.6,
        carbsPerUnit: 14.5,
        fiberPerUnit: 1.0,
        fatPerUnit: 1.0,
        caloriesPerUnit: 80,
      },
      {
        id: "fri-b-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "fri-b-oil",
        name: "Oil/Onion & Masala",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.5,
        carbsPerUnit: 2.3,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 50,
      },
      {
        id: "fri-b-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.21,
        carbsPerUnit: 0.61,
        fiberPerUnit: 0.17,
        fatPerUnit: 0.06,
        caloriesPerUnit: 3.64,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "fri-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Friday",
    dayIndex: 5,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Rice & Paneer",
    baseCost: 115,
    macros: { protein: 27.8, carbs: 104, fiber: 6.8, fat: 21.3, calories: 735 },
    ingredients: [
      {
        id: "fri-l-rice",
        name: "Rice",
        qty: 100,
        unit: "g",
        unitCost: 0.1,
        costLabel: "₹10/100g",
        baseCost: 10,
        macroRole: "carb",
        proteinPerUnit: 0.07,
        carbsPerUnit: 0.78,
        fiberPerUnit: 0.013,
        fatPerUnit: 0.006,
        caloriesPerUnit: 3.5,
        rawMaterialKey: "Rice",
      },
      {
        id: "fri-l-paneer",
        name: "Paneer",
        qty: 100,
        unit: "g",
        unitCost: 0.6,
        costLabel: "₹60/100g",
        baseCost: 60,
        macroRole: "protein",
        proteinPerUnit: 0.183,
        carbsPerUnit: 0.04,
        fiberPerUnit: 0.0,
        fatPerUnit: 0.2,
        caloriesPerUnit: 2.65,
        rawMaterialKey: "Paneer",
      },
      {
        id: "fri-l-veg",
        name: "Vegetables",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.018,
        carbsPerUnit: 0.08,
        fiberPerUnit: 0.035,
        fatPerUnit: 0.004,
        caloriesPerUnit: 0.64,
      },
      {
        id: "fri-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Friday",
    dayIndex: 5,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Pancake & Rajma",
    baseCost: 88,
    macros: { protein: 31.4, carbs: 90.8, fiber: 12.5, fat: 16.8, calories: 637 },
    ingredients: [
      {
        id: "fri-d-pancake",
        name: "Pancake",
        qty: 3,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 30,
        macroRole: "carb",
        proteinPerUnit: 2.6,
        carbsPerUnit: 15.3,
        fiberPerUnit: 1.0,
        fatPerUnit: 2.1,
        caloriesPerUnit: 90,
      },
      {
        id: "fri-d-rajma",
        name: "Kidney Beans/Rajma",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.22,
        carbsPerUnit: 0.618,
        fiberPerUnit: 0.15,
        fatPerUnit: 0.004,
        caloriesPerUnit: 3.26,
      },
      {
        id: "fri-d-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "fri-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.006,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },

  // ==================== SATURDAY ====================
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Egg Salad",
    baseCost: 77,
    macros: { protein: 20.7, carbs: 22.2, fiber: 4.5, fat: 16.3, calories: 316 },
    ingredients: [
      {
        id: "sat-b-egg",
        name: "Egg",
        qty: 3,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 27,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "sat-b-veg",
        name: "Vegetables & Dressing",
        qty: 1,
        unit: "included",
        unitCost: 30,
        costLabel: "Included",
        baseCost: 30,
        macroRole: "fixed",
        proteinPerUnit: 2.0,
        carbsPerUnit: 8.2,
        fiberPerUnit: 2.5,
        fatPerUnit: 1.0,
        caloriesPerUnit: 38,
      },
      {
        id: "sat-b-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Egg Bread",
    baseCost: 109,
    macros: { protein: 46.9, carbs: 70.8, fiber: 14.5, fat: 18.1, calories: 632 },
    ingredients: [
      {
        id: "sat-l-bread",
        name: "Bread",
        qty: 2,
        unit: "pcs",
        unitCost: 8,
        costLabel: "₹8/pc",
        baseCost: 16,
        macroRole: "carb",
        proteinPerUnit: 2.6,
        carbsPerUnit: 15.0,
        fiberPerUnit: 1.5,
        fatPerUnit: 1.0,
        caloriesPerUnit: 80,
      },
      {
        id: "sat-l-egg",
        name: "Egg",
        qty: 2,
        unit: "pcs",
        unitCost: 9,
        costLabel: "₹9/pc",
        baseCost: 18,
        macroRole: "protein",
        proteinPerUnit: 6.0,
        carbsPerUnit: 0.0,
        fiberPerUnit: 0.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 74,
        rawMaterialKey: "Egg",
      },
      {
        id: "sat-l-oil",
        name: "Oil/Onion & Masala",
        qty: 1,
        unit: "included",
        unitCost: 10,
        costLabel: "Included",
        baseCost: 10,
        macroRole: "fixed",
        proteinPerUnit: 0.5,
        carbsPerUnit: 2.3,
        fiberPerUnit: 1.0,
        fatPerUnit: 5.0,
        caloriesPerUnit: 50,
      },
      {
        id: "sat-l-veg",
        name: "Vegetables",
        qty: 100,
        unit: "g",
        unitCost: 0.25,
        costLabel: "₹25/100g",
        baseCost: 25,
        macroRole: "fixed",
        proteinPerUnit: 0.025,
        carbsPerUnit: 0.08,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.45,
      },
      {
        id: "sat-l-soya",
        name: "Soya",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.52,
        carbsPerUnit: 0.33,
        fiberPerUnit: 0.13,
        fatPerUnit: 0.01,
        caloriesPerUnit: 3.45,
        rawMaterialKey: "Soya",
      },
      {
        id: "sat-l-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Green Gram Dosa",
    baseCost: 85,
    macros: { protein: 24.4, carbs: 96, fiber: 21.5, fat: 4, calories: 507 },
    ingredients: [
      {
        id: "sat-d-dosa",
        name: "Green Gram Dosa",
        qty: 3,
        unit: "pcs",
        unitCost: 10,
        costLabel: "₹10/pc",
        baseCost: 30,
        macroRole: "carb",
        proteinPerUnit: 3.5,
        carbsPerUnit: 10.3,
        fiberPerUnit: 2.5,
        fatPerUnit: 0.2,
        caloriesPerUnit: 56,
      },
      {
        id: "sat-d-sweetpotato",
        name: "Sweet Potato",
        qty: 100,
        unit: "g",
        unitCost: 0.15,
        costLabel: "₹15/100g",
        baseCost: 15,
        macroRole: "carb",
        proteinPerUnit: 0.015,
        carbsPerUnit: 0.2,
        fiberPerUnit: 0.03,
        fatPerUnit: 0.001,
        caloriesPerUnit: 0.86,
      },
      {
        id: "sat-d-channa",
        name: "Dry Channa",
        qty: 50,
        unit: "g",
        unitCost: 0.4,
        costLabel: "₹40/100g",
        baseCost: 20,
        macroRole: "protein",
        proteinPerUnit: 0.234,
        carbsPerUnit: 0.62,
        fiberPerUnit: 0.18,
        fatPerUnit: 0.068,
        caloriesPerUnit: 3.94,
        rawMaterialKey: "Dry Channa",
      },
      {
        id: "sat-d-fruits",
        name: "Fresh Fruits",
        qty: 100,
        unit: "g",
        unitCost: 0.2,
        costLabel: "₹20/100g",
        baseCost: 20,
        macroRole: "fixed",
        proteinPerUnit: 0.007,
        carbsPerUnit: 0.14,
        fiberPerUnit: 0.02,
        fatPerUnit: 0.003,
        caloriesPerUnit: 0.56,
      },
    ],
  },
];

export const MASTER_MENU: MasterMeal[] = RAW_MASTER_MENU.map((meal) => {
  const normalizedIngredients: MenuIngredient[] = meal.ingredients.map((ing) => ({
    ...ing,
    ...getStandardIngredientPerUnit(ing.name, ing.unit),
  }));
  return {
    ...meal,
    ingredients: normalizedIngredients,
    macros: sumIngredientsMacros(normalizedIngredients),
  };
});

export const DAY_DAILY_TOTALS: Record<DayOfWeek, Macros> = DAYS_OF_WEEK.reduce(
  (acc, day) => {
    const dayMeals = MASTER_MENU.filter((m) => m.day === day);
    const round1 = (n: number) => Math.round(n * 10) / 10;
    acc[day] = {
      protein: round1(dayMeals.reduce((s, m) => s + m.macros.protein, 0)),
      carbs: round1(dayMeals.reduce((s, m) => s + m.macros.carbs, 0)),
      fiber: round1(dayMeals.reduce((s, m) => s + m.macros.fiber, 0)),
      fat: round1(dayMeals.reduce((s, m) => s + m.macros.fat, 0)),
      calories: Math.round(dayMeals.reduce((s, m) => s + m.macros.calories, 0)),
    };
    return acc;
  },
  {} as Record<DayOfWeek, Macros>
);

export function getMasterMeal(day: DayOfWeek, meal: MealType): MasterMeal {
  const found = MASTER_MENU.find((m) => m.day === day && m.meal === meal);
  if (!found) {
    throw new Error(`Master meal not found for ${day} ${meal}`);
  }
  return found;
}
