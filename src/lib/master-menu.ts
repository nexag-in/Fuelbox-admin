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
export type PricingMode = "flat" | "per_unit" | "tiered";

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
  /** Unit cost in ₹ per 1g (when unit==='g'), per 1 pc (when unit==='pcs'), or flat ₹ (when pricingMode==='flat') */
  unitCost: number;
  costLabel: string;
  baseCost: number;
  macroRole: MacroRole;
  /** Exact pricing rule for variable scaling */
  pricingMode?: PricingMode;
  minQty?: number;
  maxQty?: number;
  stickerName?: string;
  kitchenName?: string;
  hideWeightOnSticker?: boolean;
  note?: string;
  customPriceOverride?: number | null;
  /** Approximate protein contribution per 1 unit (1g or 1pc) */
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
  rawMaterialKey?:
    | "Chicken"
    | "Paneer"
    | "Soya"
    | "Oats"
    | "Dry Channa"
    | "Egg"
    | "Rice"
    | "Green Gram";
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
 * Single Source of Truth: Standardized Nutrition Reference Table.
 * Every meal's Calories, Protein, Carbs, Fat, and Fiber are summed directly from these values.
 */
export const STANDARD_INGREDIENT_NUTRITION: StandardIngredientSpec[] = [
  { id: 1, name: "Chicken", aliases: ["chicken breast", "chicken", "chicken limitis", "chicken limits"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 165, protein: 31.0, carbs: 0.0, fat: 3.6, fiber: 0.0 },
  { id: 2, name: "Whole Egg", aliases: ["egg", "eggs", "boiled egg", "whole egg"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~50 g)", calories: 78, protein: 6.3, carbs: 0.6, fat: 5.3, fiber: 0.0 },
  { id: 3, name: "Low Fat Paneer", aliases: ["paneer", "low fat paneer"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw)", calories: 195, protein: 21.0, carbs: 3.0, fat: 10.0, fiber: 0.0 },
  { id: 4, name: "Soya", aliases: ["soya", "soya chunks"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 345, protein: 52.0, carbs: 33.0, fat: 0.5, fiber: 13.0 },
  { id: 5, name: "Black Channa (Dry)", aliases: ["dry channa", "black channa", "black channa (dry)"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 364, protein: 19.3, carbs: 61.0, fat: 6.0, fiber: 17.0 },
  { id: 6, name: "White Channa (Dry)", aliases: ["white channa", "white channa (dry)"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 364, protein: 19.3, carbs: 61.0, fat: 6.0, fiber: 12.2 },
  { id: 7, name: "Channa", aliases: ["channa", "channa salad"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled/prep)", calories: 164, protein: 8.9, carbs: 27.4, fat: 2.6, fiber: 7.6 },
  { id: 8, name: "Green Grams (Dry)", aliases: ["green gram", "green grams", "green grams (dry)", "moong"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 347, protein: 23.9, carbs: 62.6, fat: 1.2, fiber: 16.3 },
  { id: 9, name: "Kidney Beans/Rajma", aliases: ["kidney beans/rajma", "kidney beans", "rajma"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 127, protein: 8.7, carbs: 22.8, fat: 0.5, fiber: 6.4 },
  { id: 10, name: "Rice", aliases: ["rice", "white rice"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4 },
  { id: 11, name: "Oats (Dry)", aliases: ["oats", "oats (dry)", "rolled oats"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 380, protein: 13.5, carbs: 67.0, fat: 6.7, fiber: 10.2 },
  { id: 12, name: "Aval", aliases: ["aval", "poha"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (dry)", calories: 346, protein: 6.6, carbs: 77.3, fat: 1.2, fiber: 1.8 },
  { id: 13, name: "Bread (Milk)", aliases: ["bread", "bread (milk)", "whole wheat bread"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 slice", calories: 80, protein: 2.8, carbs: 14.5, fat: 1.2, fiber: 0.8 },
  { id: 14, name: "Plain Chapathi", aliases: ["chapati", "chapathi", "plain chapathi"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~40 g)", calories: 105, protein: 3.1, carbs: 18.5, fat: 2.2, fiber: 2.5 },
  { id: 15, name: "Egg Chapathi", aliases: ["egg chapathi"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (chapathi + egg)", calories: 183, protein: 9.4, carbs: 19.1, fat: 7.5, fiber: 2.5 },
  { id: 16, name: "Millet Dosa", aliases: ["millet dosa", "ragi dosa", "kambu dosa", "green gram dosa"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~60 g)", calories: 100, protein: 3.2, carbs: 18.0, fat: 2.0, fiber: 2.2 },
  { id: 17, name: "Millet Noodles", aliases: ["millet noodles"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (cooked)", calories: 145, protein: 4.2, carbs: 29.0, fat: 1.2, fiber: 2.8 },
  { id: 18, name: "Pancake", aliases: ["pancake", "pancakes"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~40 g)", calories: 90, protein: 2.5, carbs: 13.5, fat: 3.0, fiber: 0.5 },
  { id: 19, name: "French Toast", aliases: ["french toast"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc", calories: 135, protein: 7.0, carbs: 15.0, fat: 5.0, fiber: 1.5 },
  { id: 20, name: "Soya Omelette", aliases: ["soya omelette"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (1/3 of Dry Soya 30g + Egg 2)", calories: 86, protein: 9.4, carbs: 3.7, fat: 3.6, fiber: 1.3 },
  { id: 21, name: "Bread Omelette", aliases: ["bread omelette"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (Bread 2 + Egg 1 split)", calories: 114, protein: 6.8, carbs: 13.3, fat: 3.7, fiber: 1.9 },
  { id: 22, name: "Sweet Potato", aliases: ["sweet potato"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (boiled)", calories: 90, protein: 2.0, carbs: 20.7, fat: 0.2, fiber: 3.3 },
  { id: 23, name: "Fruits", aliases: ["fresh fruits", "fruits"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw)", calories: 55, protein: 0.8, carbs: 14.0, fat: 0.2, fiber: 2.0 },
  { id: 24, name: "Banana", aliases: ["banana"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~118 g)", calories: 105, protein: 1.3, carbs: 27.0, fat: 0.4, fiber: 3.1 },
  { id: 25, name: "Dates", aliases: ["dates", "date"], basisQty: 1, basisUnit: "pcs", basisLabel: "1 pc (~7-8 g)", calories: 21, protein: 0.2, carbs: 5.6, fat: 0.0, fiber: 0.6 },
  { id: 26, name: "Cucumber", aliases: ["cucumber"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw)", calories: 15, protein: 0.7, carbs: 3.6, fat: 0.1, fiber: 0.5 },
  { id: 27, name: "Vegetables", aliases: ["vegetables", "mixed vegetables", "carrot & peas", "keerai", "carrot/cucumber/onion & dressing", "vegetables & others", "vegetables & dressing"], basisQty: 100, basisUnit: "g", basisLabel: "100 g", calories: 30, protein: 1.3, carbs: 6.0, fat: 0.2, fiber: 2.2 },
  { id: 28, name: "Nuts", aliases: ["nuts", "nuts & others"], basisQty: 100, basisUnit: "g", basisLabel: "100 g (raw/dry)", calories: 585, protein: 21.5, carbs: 19.5, fat: 50.0, fiber: 9.0 },
  { id: 29, name: "Honey", aliases: ["honey"], basisQty: 1, basisUnit: "included", basisLabel: "1 tbsp (~21 g)", calories: 64, protein: 0.1, carbs: 17.3, fat: 0.0, fiber: 0.0 },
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
    return {
      proteinPerUnit: 0,
      carbsPerUnit: 0,
      fiberPerUnit: 0,
      fatPerUnit: 0,
      caloriesPerUnit: 0,
    };
  }

  if (unit === "included") {
    if (spec.id === 28) {
      const factor = 0.2;
      return {
        proteinPerUnit: Math.round(spec.protein * factor * 100) / 100,
        carbsPerUnit: Math.round(spec.carbs * factor * 100) / 100,
        fiberPerUnit: Math.round(spec.fiber * factor * 100) / 100,
        fatPerUnit: Math.round(spec.fat * factor * 100) / 100,
        caloriesPerUnit: Math.round(spec.calories * factor * 100) / 100,
      };
    }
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

/**
 * Exact item pricing engine supporting Flat, Per-Gram, Per-Piece, and Tiered (Rice) pricing.
 */
export function computeIngredientCost(
  ing: Pick<
    MenuIngredient,
    "name" | "unit" | "unitCost" | "baseCost" | "pricingMode" | "customPriceOverride"
  >,
  qty: number
): number {
  if (ing.customPriceOverride != null && Number.isFinite(ing.customPriceOverride)) {
    return Math.round(Math.max(0, ing.customPriceOverride) * 100) / 100;
  }
  if (ing.unit === "included") {
    return Math.round(ing.baseCost * 100) / 100;
  }
  const safeQty = Math.max(0, qty);
  if (safeQty <= 0) return 0;

  const norm = (ing.name || "").trim().toLowerCase();
  if (ing.pricingMode === "tiered" || norm === "rice" || norm === "white rice") {
    return safeQty <= 200 ? 20 : 30;
  }
  if (ing.pricingMode === "flat") {
    return Math.round((ing.baseCost > 0 ? ing.baseCost : ing.unitCost) * 100) / 100;
  }
  return Math.round(safeQty * ing.unitCost * 100) / 100;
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
  stickerName?: string;
  kitchenName?: string;
  hideWeightOnSticker?: boolean;
  note?: string;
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
          costLabel: "₹20 flat",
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

    if (
      ing.unit === "included" ||
      /\b(masala|oil|dressing)\b/i.test(norm) ||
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
      stickerName: ing.stickerName,
      kitchenName: ing.kitchenName,
      hideWeightOnSticker:
        ing.hideWeightOnSticker ??
        (cleanName.toLowerCase() === "fruits" ||
          cleanName.toLowerCase() === "fresh fruits"),
      note: ing.note,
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

function makeIng(params: {
  id: string;
  name: string;
  qty: number;
  unit: IngredientUnit;
  pricingMode: PricingMode;
  baseCost: number;
  unitCost?: number;
  costLabel: string;
  macroRole: MacroRole;
  minQty: number;
  maxQty: number;
  rawMaterialKey?: MenuIngredient["rawMaterialKey"];
  stickerName?: string;
  kitchenName?: string;
  hideWeightOnSticker?: boolean;
  note?: string;
}): MenuIngredient {
  const perUnit = getStandardIngredientPerUnit(params.name, params.unit);
  return {
    id: params.id,
    name: params.name,
    qty: params.qty,
    unit: params.unit,
    pricingMode: params.pricingMode,
    unitCost:
      params.unitCost ??
      (params.qty > 0
        ? Math.round((params.baseCost / params.qty) * 10000) / 10000
        : params.baseCost),
    costLabel: params.costLabel,
    baseCost: params.baseCost,
    macroRole: params.macroRole,
    minQty: params.minQty,
    maxQty: params.maxQty,
    stickerName: params.stickerName,
    kitchenName: params.kitchenName,
    hideWeightOnSticker: params.hideWeightOnSticker,
    note: params.note,
    rawMaterialKey: params.rawMaterialKey,
    ...perUnit,
  };
}

const makeFruits = (id: string) =>
  makeIng({
    id,
    name: "Fruits",
    qty: 100,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "fixed",
    minQty: 100,
    maxQty: 100,
    hideWeightOnSticker: true,
  });

const makeVegetables = (id: string) =>
  makeIng({
    id,
    name: "Vegetables",
    qty: 100,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "fixed",
    minQty: 100,
    maxQty: 100,
  });

const makeRice = (id: string) =>
  makeIng({
    id,
    name: "Rice",
    qty: 100,
    unit: "g",
    pricingMode: "tiered",
    baseCost: 20,
    unitCost: 0.2,
    costLabel: "₹20 (100–200g) / ₹30 (200–350g)",
    macroRole: "carb",
    minQty: 75,
    maxQty: 350,
    rawMaterialKey: "Rice",
  });

const makePlainChapathi = (id: string) =>
  makeIng({
    id,
    name: "Plain Chapathi",
    qty: 2,
    unit: "pcs",
    pricingMode: "per_unit",
    baseCost: 20,
    unitCost: 10,
    costLabel: "₹10/pc",
    macroRole: "carb",
    minQty: 2,
    maxQty: 3,
  });

const makeSweetPotato = (id: string) =>
  makeIng({
    id,
    name: "Sweet Potato",
    qty: 100,
    unit: "g",
    pricingMode: "per_unit",
    baseCost: 20,
    unitCost: 0.2,
    costLabel: "₹20/100g",
    macroRole: "carb",
    minQty: 100,
    maxQty: 250,
  });

const makeGreenGrams = (id: string) =>
  makeIng({
    id,
    name: "Green Grams (Dry)",
    qty: 50,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "protein",
    minQty: 40,
    maxQty: 60,
    rawMaterialKey: "Green Gram",
  });

const makeChanna = (id: string) =>
  makeIng({
    id,
    name: "Channa",
    qty: 50,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "protein",
    minQty: 40,
    maxQty: 50,
    rawMaterialKey: "Dry Channa",
  });

const makeSoya = (id: string) =>
  makeIng({
    id,
    name: "Soya",
    qty: 50,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "protein",
    minQty: 50,
    maxQty: 60,
    rawMaterialKey: "Soya",
  });

const makeWholeEgg = (id: string, qty: number, minQty: number, maxQty: number) =>
  makeIng({
    id,
    name: "Whole Egg",
    qty,
    unit: "pcs",
    pricingMode: "per_unit",
    baseCost: qty * 8,
    unitCost: 8,
    costLabel: "₹8/pc",
    macroRole: "protein",
    minQty,
    maxQty,
    rawMaterialKey: "Egg",
  });

const makeMilletDosa = (id: string) =>
  makeIng({
    id,
    name: "Millet Dosa",
    qty: 3,
    unit: "pcs",
    pricingMode: "flat",
    baseCost: 40,
    costLabel: "₹40 flat (3 pcs)",
    macroRole: "carb",
    minQty: 3,
    maxQty: 3,
  });

const makeMonSatBreakfast = (prefix: string) => [
  makeIng({
    id: `${prefix}-oats`,
    name: "Oats (Dry)",
    qty: 50,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "carb",
    minQty: 30,
    maxQty: 60,
    rawMaterialKey: "Oats",
  }),
  makeIng({
    id: `${prefix}-blackchanna`,
    name: "Black Channa (Dry)",
    qty: 50,
    unit: "g",
    pricingMode: "flat",
    baseCost: 20,
    costLabel: "₹20 flat",
    macroRole: "protein",
    minQty: 30,
    maxQty: 60,
    rawMaterialKey: "Dry Channa",
  }),
  makeIng({
    id: `${prefix}-banana`,
    name: "Banana",
    qty: 1,
    unit: "pcs",
    pricingMode: "per_unit",
    baseCost: 10,
    unitCost: 10,
    costLabel: "₹10/pc",
    macroRole: "carb",
    minQty: 1,
    maxQty: 1,
  }),
  makeFruits(`${prefix}-fruits`),
];

const RAW_MASTER_MENU: MasterMeal[] = [
  // ==================== MONDAY ====================
  {
    day: "Monday",
    dayIndex: 1,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Oats & Black Channa Bowl",
    baseCost: 70,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: makeMonSatBreakfast("mon-b"),
  },
  {
    day: "Monday",
    dayIndex: 1,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Rice & Chicken Meal",
    baseCost: 130,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeRice("mon-l-rice"),
      makeIng({
        id: "mon-l-chicken",
        name: "Chicken",
        qty: 100,
        unit: "g",
        pricingMode: "per_unit",
        baseCost: 70,
        unitCost: 0.7,
        costLabel: "₹70/100g",
        macroRole: "protein",
        minQty: 100,
        maxQty: 250,
        rawMaterialKey: "Chicken",
      }),
      makeVegetables("mon-l-veg"),
      makeFruits("mon-l-fruits"),
    ],
  },
  {
    day: "Monday",
    dayIndex: 1,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Soya Omelette & Sweet Potato",
    baseCost: 100,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "mon-d-soyaomelette",
        name: "Soya Omelette",
        qty: 3,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 40,
        costLabel: "₹40 flat (3 pcs)",
        macroRole: "protein",
        minQty: 3,
        maxQty: 3,
        note: "Dry Soya 30g, Egg 2",
      }),
      makeSweetPotato("mon-d-sweetpotato"),
      makeGreenGrams("mon-d-greengram"),
      makeFruits("mon-d-fruits"),
    ],
  },

  // ==================== TUESDAY ====================
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Aval, White Channa & Whole Egg",
    baseCost: 88,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "tue-b-aval",
        name: "Aval",
        qty: 50,
        unit: "g",
        pricingMode: "flat",
        baseCost: 20,
        costLabel: "₹20 flat",
        macroRole: "carb",
        minQty: 40,
        maxQty: 60,
      }),
      makeIng({
        id: "tue-b-whitechanna",
        name: "White Channa (Dry)",
        qty: 50,
        unit: "g",
        pricingMode: "flat",
        baseCost: 20,
        costLabel: "₹20 flat",
        macroRole: "protein",
        minQty: 40,
        maxQty: 60,
        rawMaterialKey: "Dry Channa",
      }),
      makeIng({
        id: "tue-b-dates",
        name: "Dates",
        qty: 4,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 20,
        costLabel: "₹20 flat (4 pcs)",
        macroRole: "carb",
        minQty: 4,
        maxQty: 4,
      }),
      makeWholeEgg("tue-b-egg", 1, 1, 2),
      makeFruits("tue-b-fruits"),
    ],
  },
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Millet Noodles & Low Fat Paneer",
    baseCost: 145,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "tue-l-noodles",
        name: "Millet Noodles",
        qty: 100,
        unit: "g",
        pricingMode: "per_unit",
        baseCost: 40,
        unitCost: 0.4,
        costLabel: "₹40/100g",
        macroRole: "carb",
        minQty: 75,
        maxQty: 200,
      }),
      makeIng({
        id: "tue-l-paneer",
        name: "Paneer",
        stickerName: "Low Fat Paneer",
        qty: 100,
        unit: "g",
        pricingMode: "per_unit",
        baseCost: 65,
        unitCost: 0.65,
        costLabel: "₹65/100g",
        macroRole: "protein",
        minQty: 100,
        maxQty: 250,
        rawMaterialKey: "Paneer",
      }),
      makeVegetables("tue-l-veg"),
      makeFruits("tue-l-fruits"),
    ],
  },
  {
    day: "Tuesday",
    dayIndex: 2,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Egg Chapathi & Sweet Potato",
    baseCost: 100,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "tue-d-eggchapathi",
        name: "Egg Chapathi",
        qty: 2,
        unit: "pcs",
        pricingMode: "per_unit",
        baseCost: 40,
        unitCost: 20,
        costLabel: "₹20/pc",
        macroRole: "protein",
        minQty: 2,
        maxQty: 3,
        rawMaterialKey: "Egg",
        note: "Plain Chapathi = ₹10/pc",
      }),
      makeChanna("tue-d-channa"),
      makeSweetPotato("tue-d-sweetpotato"),
      makeFruits("tue-d-fruits"),
    ],
  },

  // ==================== WEDNESDAY ====================
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Bread Omelette & Green Grams",
    baseCost: 76,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "wed-b-breadomelette",
        name: "Bread Omelette",
        qty: 2,
        unit: "pcs",
        pricingMode: "per_unit",
        baseCost: 16,
        unitCost: 8,
        costLabel: "₹8/pc",
        macroRole: "protein",
        minQty: 2,
        maxQty: 3,
        rawMaterialKey: "Egg",
        note: "Bread 2, Egg 1",
      }),
      makeGreenGrams("wed-b-greengram"),
      makeIng({
        id: "wed-b-dates",
        name: "Dates",
        qty: 4,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 20,
        costLabel: "₹20 flat (4 pcs)",
        macroRole: "carb",
        minQty: 4,
        maxQty: 4,
      }),
      makeFruits("wed-b-fruits"),
    ],
  },
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Plain Chapathi & Soya Meal",
    baseCost: 80,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makePlainChapathi("wed-l-chapathi"),
      makeSoya("wed-l-soya"),
      makeVegetables("wed-l-veg"),
      makeFruits("wed-l-fruits"),
    ],
  },
  {
    day: "Wednesday",
    dayIndex: 3,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Millet Dosa & Whole Egg",
    baseCost: 88,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeMilletDosa("wed-d-dosa"),
      makeWholeEgg("wed-d-egg", 1, 1, 2),
      makeChanna("wed-d-channa"),
      makeFruits("wed-d-fruits"),
    ],
  },

  // ==================== THURSDAY ====================
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Channa Salad, Eggs & Sweet Potato",
    baseCost: 121,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "thu-b-channasalad",
        name: "Channa Salad",
        qty: 50,
        unit: "g",
        pricingMode: "flat",
        baseCost: 40,
        costLabel: "₹40 flat",
        macroRole: "protein",
        minQty: 50,
        maxQty: 50,
        rawMaterialKey: "Dry Channa",
      }),
      makeWholeEgg("thu-b-egg", 2, 2, 2),
      makeSweetPotato("thu-b-sweetpotato"),
      makeIng({
        id: "thu-b-cucumber",
        name: "Cucumber",
        qty: 100,
        unit: "g",
        pricingMode: "flat",
        baseCost: 25,
        costLabel: "₹25 flat",
        macroRole: "fixed",
        minQty: 100,
        maxQty: 100,
      }),
      makeFruits("thu-b-fruits"),
    ],
  },
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "French Toast & Chicken Meal",
    baseCost: 150,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "thu-l-frenchtoast",
        name: "French Toast",
        qty: 2,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 40,
        costLabel: "₹40 flat (2 pcs)",
        macroRole: "carb",
        minQty: 2,
        maxQty: 2,
      }),
      makeIng({
        id: "thu-l-chicken",
        name: "Chicken",
        qty: 100,
        unit: "g",
        pricingMode: "per_unit",
        baseCost: 70,
        unitCost: 0.7,
        costLabel: "₹70/100g",
        macroRole: "protein",
        minQty: 100,
        maxQty: 250,
        rawMaterialKey: "Chicken",
      }),
      makeVegetables("thu-l-veg"),
      makeFruits("thu-l-fruits"),
    ],
  },
  {
    day: "Thursday",
    dayIndex: 4,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Pancake & Sweet Potato",
    baseCost: 100,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "thu-d-pancake",
        name: "Pancake",
        qty: 3,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 40,
        costLabel: "₹40 flat (3 pcs)",
        macroRole: "carb",
        minQty: 3,
        maxQty: 3,
      }),
      makeSweetPotato("thu-d-sweetpotato"),
      makeChanna("thu-d-channa"),
      makeFruits("thu-d-fruits"),
    ],
  },

  // ==================== FRIDAY ====================
  {
    day: "Friday",
    dayIndex: 5,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Bread (Milk), Green Grams & Eggs",
    baseCost: 86,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeIng({
        id: "fri-b-bread",
        name: "Bread (Milk)",
        stickerName: "Bread (Milk)",
        kitchenName: "Bread",
        qty: 3,
        unit: "pcs",
        pricingMode: "flat",
        baseCost: 30,
        costLabel: "₹30 flat (3 pcs)",
        macroRole: "carb",
        minQty: 3,
        maxQty: 3,
      }),
      makeGreenGrams("fri-b-greengram"),
      makeWholeEgg("fri-b-egg", 2, 2, 2),
      makeFruits("fri-b-fruits"),
    ],
  },
  {
    day: "Friday",
    dayIndex: 5,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Rice & Low Fat Paneer Meal",
    baseCost: 125,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeRice("fri-l-rice"),
      makeIng({
        id: "fri-l-paneer",
        name: "Low Fat Paneer",
        qty: 100,
        unit: "g",
        pricingMode: "per_unit",
        baseCost: 65,
        unitCost: 0.65,
        costLabel: "₹65/100g",
        macroRole: "protein",
        minQty: 100,
        maxQty: 250,
        rawMaterialKey: "Paneer",
      }),
      makeVegetables("fri-l-veg"),
      makeFruits("fri-l-fruits"),
    ],
  },
  {
    day: "Friday",
    dayIndex: 5,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Millet Dosa & Sweet Potato",
    baseCost: 100,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeMilletDosa("fri-d-dosa"),
      makeSweetPotato("fri-d-sweetpotato"),
      makeChanna("fri-d-channa"),
      makeFruits("fri-d-fruits"),
    ],
  },

  // ==================== SATURDAY ====================
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "breakfast",
    mealLabel: "Breakfast",
    title: "Oats & Black Channa Bowl",
    baseCost: 70,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: makeMonSatBreakfast("sat-b"),
  },
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "lunch",
    mealLabel: "Lunch",
    title: "Rice & Soya Meal",
    baseCost: 80,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makeRice("sat-l-rice"),
      makeSoya("sat-l-soya"),
      makeVegetables("sat-l-veg"),
      makeFruits("sat-l-fruits"),
    ],
  },
  {
    day: "Saturday",
    dayIndex: 6,
    meal: "dinner",
    mealLabel: "Dinner",
    title: "Plain Chapathi & Whole Egg",
    baseCost: 68,
    macros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    ingredients: [
      makePlainChapathi("sat-d-chapathi"),
      makeWholeEgg("sat-d-egg", 1, 1, 2),
      makeChanna("sat-d-channa"),
      makeFruits("sat-d-fruits"),
    ],
  },
];

export const MASTER_MENU: MasterMeal[] = RAW_MASTER_MENU.map((meal) => {
  const normalizedIngredients: MenuIngredient[] = meal.ingredients.map((ing) => ({
    ...ing,
    baseCost: computeIngredientCost(ing, ing.qty),
    ...getStandardIngredientPerUnit(ing.name, ing.unit),
  }));
  const baseCost =
    Math.round(
      normalizedIngredients.reduce((sum, i) => sum + i.baseCost, 0) * 100
    ) / 100;
  return {
    ...meal,
    baseCost,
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
