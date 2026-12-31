import type { DayOfWeek, MealType } from "./master-menu";
import type { ScaledMeal } from "./scaling";
import {
  allocateTotalBoxesBySlot,
  dailyPlannedBoxes,
  MEAL_ORDER,
  slotBoxCount,
  type MealName,
  type MealSlot,
  type Schedule,
} from "./schedule";

export interface MealSlotPayEntry {
  total: number;
  paid: number;
}

export type MealSlotPayMap = Partial<Record<MealName, MealSlotPayEntry>>;
export type MealPaidSplit = Partial<Record<MealName, number>>;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const MEAL_PAY_TAG_RE = /\[MealPay:(\{[^}]*\})\]/i;

export function encodeMealPayTag(
  mealPaid: MealPaidSplit | null | undefined,
  baseNotes = ""
): string {
  const cleanBase = extractMealPayFromNotes(baseNotes).cleanNotes;
  if (!mealPaid) return cleanBase;
  const payload: Record<string, number> = {};
  for (const mn of MEAL_ORDER) {
    const val = Number(mealPaid[mn] ?? 0);
    if (Number.isFinite(val) && val > 0) {
      payload[mn] = round2(val);
    }
  }
  if (Object.keys(payload).length === 0) return cleanBase;
  const tag = `[MealPay:${JSON.stringify(payload)}]`;
  return cleanBase ? `${cleanBase} ${tag}` : tag;
}

export function extractMealPayFromNotes(notes: string): {
  cleanNotes: string;
  mealPaid: MealPaidSplit | null;
} {
  const raw = (notes || "").trim();
  const match = raw.match(MEAL_PAY_TAG_RE);
  if (!match) {
    return { cleanNotes: raw, mealPaid: null };
  }
  const cleanNotes = raw.replace(MEAL_PAY_TAG_RE, "").trim();
  try {
    const parsed = JSON.parse(match[1]);
    const mealPaid: MealPaidSplit = {};
    let hasAny = false;
    for (const mn of MEAL_ORDER) {
      if (parsed && typeof parsed[mn] === "number" && parsed[mn] >= 0) {
        mealPaid[mn] = round2(Number(parsed[mn]));
        hasAny = true;
      }
    }
    return { cleanNotes, mealPaid: hasAny ? mealPaid : null };
  } catch {
    return { cleanNotes, mealPaid: null };
  }
}

export function getActiveMealNames(meals: MealSlot[]): MealName[] {
  const set = new Set(meals.map((m) => m.meal));
  const ordered = MEAL_ORDER.filter((mn) => set.has(mn));
  return ordered.length > 0 ? ordered : ["Breakfast"];
}

export function distributeTotalAcrossMeals(
  meals: MealName[],
  overallTotal: number,
  weights?: Partial<Record<MealName, number>>
): MealPaidSplit {
  const active = meals.length > 0 ? meals : (["Breakfast"] as MealName[]);
  const safeTotal = Math.max(0, round2(overallTotal));
  const weightSum = active.reduce(
    (s, mn) => s + Math.max(0, Number(weights?.[mn] ?? 0)),
    0
  );
  const out: MealPaidSplit = {};
  let allocated = 0;
  active.forEach((mn, idx) => {
    if (idx === active.length - 1) {
      out[mn] = Math.max(0, round2(safeTotal - allocated));
    } else if (weightSum > 0) {
      const share = round2((Math.max(0, Number(weights?.[mn] ?? 0)) / weightSum) * safeTotal);
      out[mn] = share;
      allocated = round2(allocated + share);
    } else {
      const share = round2(safeTotal / active.length);
      out[mn] = share;
      allocated = round2(allocated + share);
    }
  });
  return out;
}

export function distributePaidAcrossMeals(
  meals: MealName[],
  overallPaid: number,
  slotTotalsOrDues: Partial<Record<MealName, number>>
): MealPaidSplit {
  const active = meals.length > 0 ? meals : (["Breakfast"] as MealName[]);
  const safePaid = Math.max(0, round2(overallPaid));
  const weightSum = active.reduce(
    (s, mn) => s + Math.max(0, Number(slotTotalsOrDues[mn] ?? 0)),
    0
  );
  const out: MealPaidSplit = {};
  if (safePaid <= 0) {
    for (const mn of active) out[mn] = 0;
    return out;
  }

  let assigned = 0;
  active.forEach((mn, idx) => {
    if (idx === active.length - 1) {
      out[mn] = Math.max(0, round2(safePaid - assigned));
    } else if (weightSum > 0) {
      const cap = Math.max(0, Number(slotTotalsOrDues[mn] ?? 0));
      const share = round2((cap / weightSum) * safePaid);
      out[mn] = share;
      assigned = round2(assigned + share);
    } else {
      const share = round2(safePaid / active.length);
      out[mn] = share;
      assigned = round2(assigned + share);
    }
  });
  return out;
}

export function sumMealPaymentMap(
  meals: MealName[],
  map: MealSlotPayMap
): { totalAmount: number; paidAmount: number; balanceAmount: number } {
  const totalAmount = round2(
    meals.reduce((s, mn) => s + Math.max(0, Number(map[mn]?.total ?? 0)), 0)
  );
  const paidAmount = round2(
    meals.reduce((s, mn) => s + Math.max(0, Number(map[mn]?.paid ?? 0)), 0)
  );
  const balanceAmount = Math.max(0, round2(totalAmount - paidAmount));
  return { totalAmount, paidAmount, balanceAmount };
}

export function calculateSlotPlanDefaults(params: {
  scaledMenu: ScaledMeal[];
  meals: MealSlot[];
  durationDays: number;
  schedule: Schedule;
  productRate: number;
  deliveryRate: number;
  kitchenRate: number;
  profitRate: number;
  discountType?: "none" | "percent" | "flat";
  discountValue?: number;
  totalBoxesOverride?: number;
}): MealPaidSplit {
  const activeMeals = getActiveMealNames(params.meals);
  const totalBoxes =
    params.totalBoxesOverride && params.totalBoxesOverride > 0
      ? Math.round(params.totalBoxesOverride)
      : Math.max(1, params.durationDays) * Math.max(1, dailyPlannedBoxes(params.meals));
  const perMealBoxes = allocateTotalBoxesBySlot(
    params.meals,
    totalBoxes,
    params.durationDays
  );

  const activeDaysSet = new Set<DayOfWeek>(
    params.schedule === "mon_to_fri"
      ? ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  );

  const rawByMeal: Partial<Record<MealName, number>> = {};
  const overheadPerBox = round2(
    params.productRate +
      params.deliveryRate +
      params.kitchenRate +
      params.profitRate
  );

  for (const mealName of activeMeals) {
    const mealKey = mealName.toLowerCase() as MealType;
    const boxes = Math.max(
      0,
      perMealBoxes[mealName] ||
        Math.max(1, params.durationDays) *
          slotBoxCount(params.meals.find((m) => m.meal === mealName))
    );
    const matchingScaled = (params.scaledMenu || []).filter(
      (sm) => sm.meal === mealKey && activeDaysSet.has(sm.day)
    );
    const avgFood =
      matchingScaled.length > 0
        ? round2(
            matchingScaled.reduce(
              (s, sm) => s + Number(sm.scaledCost ?? sm.baseCost ?? 0),
              0
            ) / matchingScaled.length
          )
        : 0;
    rawByMeal[mealName] = round2((avgFood + overheadPerBox) * boxes);
  }

  const subtotal = round2(
    activeMeals.reduce((s, mn) => s + (rawByMeal[mn] || 0), 0)
  );
  let discountAmount = 0;
  if (params.discountType === "percent" && (params.discountValue || 0) > 0) {
    discountAmount = round2(
      (subtotal * Math.min(100, Math.max(0, params.discountValue || 0))) / 100
    );
  } else if (params.discountType === "flat" && (params.discountValue || 0) > 0) {
    discountAmount = round2(Math.min(subtotal, params.discountValue || 0));
  }
  const finalTotal = Math.max(0, round2(subtotal - discountAmount));

  return distributeTotalAcrossMeals(activeMeals, finalTotal, rawByMeal);
}

export function resolveInitialMealPaymentPlan(params: {
  meals: MealSlot[];
  scaledMenu?: ScaledMeal[];
  durationDays?: number;
  schedule?: Schedule;
  productRate?: number;
  deliveryRate?: number;
  kitchenRate?: number;
  profitRate?: number;
  storedPlan?: MealSlotPayMap | null;
  overallTotal: number;
  overallPaid: number;
}): MealSlotPayMap {
  const active = getActiveMealNames(params.meals);
  const stored = params.storedPlan;

  const hasStoredTotals =
    stored &&
    active.some((mn) => Number(stored[mn]?.total ?? 0) > 0);

  let totals: MealPaidSplit;
  if (hasStoredTotals && stored) {
    const storedSum = active.reduce(
      (s, mn) => s + Math.max(0, Number(stored[mn]?.total ?? 0)),
      0
    );
    if (Math.abs(storedSum - params.overallTotal) <= 1) {
      totals = Object.fromEntries(
        active.map((mn) => [mn, round2(Math.max(0, Number(stored[mn]?.total ?? 0)))])
      );
    } else {
      totals = distributeTotalAcrossMeals(
        active,
        params.overallTotal,
        Object.fromEntries(
          active.map((mn) => [mn, Math.max(0, Number(stored[mn]?.total ?? 0))])
        )
      );
    }
  } else if (params.scaledMenu && params.scaledMenu.length > 0 && params.durationDays) {
    const calcWeights = calculateSlotPlanDefaults({
      scaledMenu: params.scaledMenu,
      meals: params.meals,
      durationDays: params.durationDays,
      schedule: params.schedule ?? "mon_to_sat",
      productRate: params.productRate ?? 20,
      deliveryRate: params.deliveryRate ?? 8,
      kitchenRate: params.kitchenRate ?? 5,
      profitRate: params.profitRate ?? 100,
    });
    totals = distributeTotalAcrossMeals(active, params.overallTotal, calcWeights);
  } else {
    totals = distributeTotalAcrossMeals(active, params.overallTotal);
  }

  const hasStoredPaid =
    stored &&
    active.some((mn) => Number(stored[mn]?.paid ?? 0) > 0);
  let paids: MealPaidSplit;
  if (hasStoredPaid && stored) {
    const storedPaidSum = active.reduce(
      (s, mn) => s + Math.max(0, Number(stored[mn]?.paid ?? 0)),
      0
    );
    if (Math.abs(storedPaidSum - params.overallPaid) <= 1) {
      paids = Object.fromEntries(
        active.map((mn) => [mn, round2(Math.max(0, Number(stored[mn]?.paid ?? 0)))])
      );
    } else {
      paids = distributePaidAcrossMeals(active, params.overallPaid, totals);
    }
  } else {
    paids = distributePaidAcrossMeals(active, params.overallPaid, totals);
  }

  const out: MealSlotPayMap = {};
  for (const mn of active) {
    out[mn] = {
      total: round2(Number(totals[mn] ?? 0)),
      paid: round2(Number(paids[mn] ?? 0)),
    };
  }
  return out;
}
