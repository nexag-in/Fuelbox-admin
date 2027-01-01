import type { DayOfWeek, MealName, MealType } from "./master-menu.ts";
export type { DayOfWeek, MealName, MealType };

export type Schedule = "mon_to_fri" | "mon_to_sat";
export type DayMealStatus = "delivered" | "upcoming" | "skipped" | "rejected";

export interface MealSlot {
  meal: MealName;
  time: string;
  boxes?: number;
}

export function slotBoxCount(slot?: Pick<MealSlot, "boxes"> | null): number {
  const n = Number(slot?.boxes ?? 1);
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : 1;
}

export function dailyPlannedBoxes(meals: MealSlot[]): number {
  return meals.reduce((sum, m) => sum + slotBoxCount(m), 0);
}

export function isBoxTypeSubscription(sub: {
  meals: MealSlot[];
  target_macros?: Record<string, any> | null;
}): boolean {
  return (
    sub.target_macros?.customerType === "box" ||
    sub.meals.some((m) => slotBoxCount(m) > 1)
  );
}

export function getDeliveredBoxCount(
  sub: { meals: MealSlot[]; target_macros?: Record<string, any> | null },
  date: string,
  mealType: MealType,
  status: DayMealStatus,
  plannedBoxesOverride?: number
): number {
  if (status !== "delivered") return 0;
  const planned =
    typeof plannedBoxesOverride === "number" && Number.isFinite(plannedBoxesOverride)
      ? Math.max(0, Math.round(plannedBoxesOverride))
      : slotBoxCount(sub.meals.find((m) => m.meal.toLowerCase() === mealType));
  const counts = sub.target_macros?.deliveredCounts as
    | Record<string, number>
    | undefined;
  const override = counts?.[`${date}|${mealType}`];
  if (typeof override === "number" && Number.isFinite(override)) {
    return Math.max(0, Math.min(planned, Math.round(override)));
  }
  return planned;
}

export interface MealLogRecord {
  id: string;
  subscription_id: string;
  client_id: string;
  log_date: string;
  meal_type: MealType;
  status: "delivered" | "skipped" | "rejected" | "scheduled";
  action_type: "skip" | "reject" | null;
  is_carry_forward: boolean;
}

export interface PlanDayMeal {
  meal: MealName;
  mealType: MealType;
  status: DayMealStatus;
  plannedBoxes?: number;
  deliveredBoxes?: number;
}

export interface PlanDay<TMeal extends PlanDayMeal = PlanDayMeal> {
  n: number;
  date: string;
  carry: boolean;
  dayOfWeek: DayOfWeek;
  meals: TMeal[];
}

export type SubscriptionPlanDay = PlanDay<Required<PlanDayMeal>>;

export const DEFAULT_MEAL_SLOTS: Record<MealName, string> = {
  Breakfast: "07:30 AM",
  Lunch: "12:30 PM",
  Dinner: "07:30 PM",
};

export const MEAL_ORDER: MealName[] = ["Breakfast", "Lunch", "Dinner"];

export function mealNameToType(meal: MealName): MealType {
  return meal.toLowerCase() as MealType;
}

export function mealTypeToName(mealType: MealType): MealName {
  if (mealType === "breakfast") return "Breakfast";
  if (mealType === "lunch") return "Lunch";
  return "Dinner";
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseUTCDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatUTCDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const dt = parseUTCDate(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUTCDate(dt);
}

export function isWorkingDay(iso: string, schedule: Schedule): boolean {
  const wd = parseUTCDate(iso).getUTCDay(); // 0=Sun..6=Sat
  if (wd === 0) return false;
  if (wd === 6 && schedule === "mon_to_fri") return false;
  return true;
}

/**
 * Maps an ISO date to the 6-day rotating menu weekday (Monday..Saturday).
 * Sundays default to Monday in case of manual inspection.
 */
export function dayOfWeekForDate(iso: string): DayOfWeek {
  const wd = parseUTCDate(iso).getUTCDay();
  const map: Record<number, DayOfWeek> = {
    1: "Monday",
    2: "Tuesday",
    3: "Wednesday",
    4: "Thursday",
    5: "Friday",
    6: "Saturday",
    0: "Monday",
  };
  return map[wd] ?? "Monday";
}

export function deliveryDates(
  start: string,
  duration: number,
  schedule: Schedule,
  legacySkips: string[] = []
): string[] {
  if (!start || duration < 1) return [];
  const skipSet = new Set(legacySkips);
  const out: string[] = [];
  let cur = start;
  let guard = 0;
  while (out.length < duration && guard < 1000) {
    if (isWorkingDay(cur, schedule) && !skipSet.has(cur)) {
      out.push(cur);
    }
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

export function computeEndDate(
  start: string,
  duration: number,
  schedule: Schedule,
  legacySkips: string[] = []
): string {
  const dates = deliveryDates(start, duration, schedule, legacySkips);
  return dates[dates.length - 1] ?? start;
}

export function workingDaysAfter(
  date: string,
  count: number,
  schedule: Schedule
): string[] {
  const out: string[] = [];
  let cur = addDays(date, 1);
  let guard = 0;
  while (out.length < count && guard < 1000) {
    if (isWorkingDay(cur, schedule)) {
      out.push(cur);
    }
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

export function carryForwardDate(
  baseEnd: string,
  schedule: Schedule,
  existingCarryCountForMeal: number
): string {
  const days = workingDaysAfter(baseEnd, existingCarryCountForMeal + 1, schedule);
  return days[existingCarryCountForMeal] ?? baseEnd;
}

export function endWithCarry(baseEnd: string, logs: MealLogRecord[]): string {
  let maxDate = baseEnd;
  for (const log of logs) {
    if (log.is_carry_forward && log.log_date > maxDate) {
      maxDate = log.log_date;
    }
  }
  return maxDate;
}

/**
 * Generates day-by-day plan boxes (1..26+) with per-meal statuses,
 * preserving carry-forward dates from skipped meals and keeping rejected meals
 * without extending the end date.
 */
export function buildPlanDays(
  start: string,
  duration: number,
  schedule: Schedule,
  meals: MealName[],
  logs: MealLogRecord[],
  legacySkips: string[] = []
): PlanDay[] {
  const marks = new Map<string, MealLogRecord>();
  for (const l of logs) {
    if (!l.is_carry_forward) {
      marks.set(`${l.log_date}|${l.meal_type}`, l);
    }
  }

  // Carry-forward rows can also later receive a non-carry status mark or be updated in place
  for (const l of logs) {
    if (l.is_carry_forward && l.status !== "scheduled") {
      marks.set(`${l.log_date}|${l.meal_type}`, l);
    }
  }

  const dayMap = new Map<string, { carry: boolean; meals: Set<MealName> }>();

  for (const date of deliveryDates(start, duration, schedule, legacySkips)) {
    dayMap.set(date, { carry: false, meals: new Set(meals) });
  }

  for (const l of logs) {
    if (l.is_carry_forward) {
      const existing = dayMap.get(l.log_date);
      if (existing) {
        existing.meals.add(mealTypeToName(l.meal_type));
      } else {
        dayMap.set(l.log_date, {
          carry: true,
          meals: new Set([mealTypeToName(l.meal_type)]),
        });
      }
    }
  }

  const sortedDates = Array.from(dayMap.keys()).sort();

  return sortedDates.map((date, idx) => {
    const entry = dayMap.get(date)!;
    const orderedMeals = MEAL_ORDER.filter((m) => entry.meals.has(m)).map(
      (meal) => {
        const mealType = mealNameToType(meal);
        const mark = marks.get(`${date}|${mealType}`);
        let status: DayMealStatus = "upcoming";
        if (mark) {
          if (mark.status === "delivered") status = "delivered";
          else if (mark.status === "skipped") status = "skipped";
          else if (mark.status === "rejected") status = "rejected";
        }
        return { meal, mealType, status };
      }
    );

    return {
      n: idx + 1,
      date,
      carry: entry.carry,
      dayOfWeek: dayOfWeekForDate(date),
      meals: orderedMeals,
    };
  });
}

export function dayStatus(day: PlanDay): DayMealStatus {
  if (day.meals.some((m) => m.status === "rejected")) return "rejected";
  if (day.meals.some((m) => m.status === "skipped")) return "skipped";
  if (day.meals.length > 0 && day.meals.every((m) => m.status === "delivered")) {
    return "delivered";
  }
  return "upcoming";
}

export function daySummary(days: PlanDay[]) {
  return {
    total: days.length,
    delivered: days.filter(
      (d) => d.meals.length > 0 && d.meals.every((m) => m.status === "delivered")
    ).length,
    skipped: days.filter((d) => d.meals.some((m) => m.status === "skipped"))
      .length,
    rejected: days.filter((d) => d.meals.some((m) => m.status === "rejected"))
      .length,
    remaining: days.filter((d) => d.meals.some((m) => m.status === "upcoming"))
      .length,
  };
}

/**
 * Kitchen prep only excludes skipped meals. Rejected meals were still cooked.
 */
export function kitchenMealsForDay(day: PlanDay): MealName[] {
  return day.meals
    .filter((m) => m.status !== "skipped")
    .map((m) => m.meal);
}

export interface BoxMealBreakdown {
  meal: MealName;
  boxesPerDay: number;
  totalBoxes: number;
  deliveredBoxes: number;
  remainingBoxes: number;
  skippedBoxes: number;
  rejectedBoxes: number;
}

export interface BoxSubscriptionStats {
  totalBoxes: number;
  boxesPerDay: number;
  deliveredBoxes: number;
  remainingBoxes: number;
  skippedBoxes: number;
  rejectedBoxes: number;
  byMeal: Record<MealName, BoxMealBreakdown>;
}

export function allocateTotalBoxesBySlot(
  meals: MealSlot[],
  totalBoxes: number,
  durationDays: number
): Record<MealName, number> {
  const allocated: Record<MealName, number> = {
    Breakfast: 0,
    Lunch: 0,
    Dinner: 0,
  };
  const active = MEAL_ORDER.map((mn) =>
    meals.find((sl) => sl.meal === mn)
  ).filter((sl): sl is MealSlot => Boolean(sl));

  let remainingCap = Math.max(0, Math.round(totalBoxes));
  const safeDays = Math.max(1, Math.round(durationDays));

  for (let d = 0; d < safeDays && remainingCap > 0; d++) {
    for (const slot of active) {
      if (remainingCap <= 0) break;
      const take = Math.min(remainingCap, slotBoxCount(slot));
      allocated[slot.meal] += take;
      remainingCap -= take;
    }
  }
  return allocated;
}

export function buildSubscriptionPlanDays(
  sub: {
    start_date: string;
    duration_days: number;
    schedule: Schedule;
    meals: MealSlot[];
    target_macros?: Record<string, any> | null;
  },
  logs: MealLogRecord[],
  legacySkips: string[] = []
): SubscriptionPlanDay[] {
  const marks = new Map<string, MealLogRecord>();
  for (const l of logs) {
    if (!l.is_carry_forward) {
      marks.set(`${l.log_date}|${l.meal_type}`, l);
    }
  }
  for (const l of logs) {
    if (l.is_carry_forward && l.status !== "scheduled") {
      marks.set(`${l.log_date}|${l.meal_type}`, l);
    }
  }

  const baseDates = deliveryDates(
    sub.start_date,
    sub.duration_days,
    sub.schedule,
    legacySkips
  );
  const boxesPerDay = dailyPlannedBoxes(sub.meals);
  const storedTotal = Number(sub.target_macros?.totalBoxes);
  const isBoxSub = isBoxTypeSubscription(sub);
  const hasTotalCap =
    isBoxSub && Number.isFinite(storedTotal) && storedTotal > 0;
  let remainingCap = hasTotalCap
    ? Math.round(storedTotal)
    : Math.max(1, sub.duration_days) * boxesPerDay;

  const activeSlotsOrdered = MEAL_ORDER.map((mn) =>
    sub.meals.find((m) => m.meal === mn)
  ).filter((s): s is MealSlot => Boolean(s));

  const dayMap = new Map<
    string,
    { carry: boolean; mealBoxes: Partial<Record<MealName, number>> }
  >();

  for (const date of baseDates) {
    const mealBoxes: Partial<Record<MealName, number>> = {};
    for (const slot of activeSlotsOrdered) {
      const slotQty = slotBoxCount(slot);
      const take = hasTotalCap ? Math.min(remainingCap, slotQty) : slotQty;
      remainingCap = Math.max(0, remainingCap - take);
      if (take > 0) {
        mealBoxes[slot.meal] = take;
      }
    }
    if (Object.keys(mealBoxes).length > 0) {
      dayMap.set(date, { carry: false, mealBoxes });
    }
  }

  const cfBoxesMap =
    (sub.target_macros?.carryForwardBoxes as Record<string, number> | undefined) ||
    {};

  for (const l of logs) {
    if (!l.is_carry_forward) continue;
    const mName = mealTypeToName(l.meal_type);
    const cfOverride = cfBoxesMap[`${l.log_date}|${l.meal_type}`];
    const defaultBoxes = slotBoxCount(
      sub.meals.find((s) => s.meal === mName)
    );
    const boxes =
      typeof cfOverride === "number" && Number.isFinite(cfOverride)
        ? Math.max(0, Math.round(cfOverride))
        : defaultBoxes;
    if (boxes <= 0) continue;

    const existing = dayMap.get(l.log_date);
    if (existing) {
      existing.mealBoxes[mName] = boxes;
    } else {
      dayMap.set(l.log_date, {
        carry: true,
        mealBoxes: { [mName]: boxes },
      });
    }
  }

  const sortedDates = Array.from(dayMap.keys()).sort();

  return sortedDates.map((date, idx) => {
    const entry = dayMap.get(date)!;
    const orderedMeals = MEAL_ORDER.filter(
      (mn) => (entry.mealBoxes[mn] ?? 0) > 0
    ).map((meal) => {
      const mealType = mealNameToType(meal);
      const mark = marks.get(`${date}|${mealType}`);
      let status: DayMealStatus = "upcoming";
      if (mark) {
        if (mark.status === "delivered") status = "delivered";
        else if (mark.status === "skipped") status = "skipped";
        else if (mark.status === "rejected") status = "rejected";
      }
      const plannedBoxes = entry.mealBoxes[meal] ?? 1;
      const deliveredBoxes = getDeliveredBoxCount(
        sub,
        date,
        mealType,
        status,
        plannedBoxes
      );
      return { meal, mealType, status, plannedBoxes, deliveredBoxes };
    });

    return {
      n: idx + 1,
      date,
      carry: entry.carry,
      dayOfWeek: dayOfWeekForDate(date),
      meals: orderedMeals,
    };
  });
}

export interface MealTrackBox {
  n: number;
  date: string;
  dayOfWeek: DayOfWeek;
  carry: boolean;
  meal: SubscriptionPlanDay["meals"][number];
  sourceDay: SubscriptionPlanDay;
}

/**
 * Splits a combined SubscriptionPlanDay[] schedule into independent per-meal tracking
 * sequences (1..N_meal) so Breakfast, Lunch, and Dinner reflect their own individual skip
 * carry-forwards and day counts separately.
 */
export function buildPerMealPlanDays(
  days: SubscriptionPlanDay[],
  logs: MealLogRecord[],
  mealName: MealName
): MealTrackBox[] {
  const carryKeys = new Set(
    logs
      .filter((l) => l.is_carry_forward)
      .map((l) => `${l.log_date}|${l.meal_type}`)
  );

  const out: MealTrackBox[] = [];
  for (const d of days) {
    const slotMeal = d.meals.find(
      (m) => m.meal === mealName && m.plannedBoxes > 0
    );
    if (!slotMeal) continue;
    const isCarry =
      d.carry || carryKeys.has(`${d.date}|${slotMeal.mealType}`);
    out.push({
      n: out.length + 1,
      date: d.date,
      dayOfWeek: d.dayOfWeek,
      carry: isCarry,
      meal: slotMeal,
      sourceDay: d,
    });
  }
  return out;
}

export function computeBoxTypeSubscriptionStats(
  sub: {
    meals: MealSlot[];
    schedule: Schedule;
    duration_days: number;
    start_date: string;
    target_macros?: Record<string, any> | null;
  },
  logs: MealLogRecord[]
): BoxSubscriptionStats {
  const boxesPerDay = dailyPlannedBoxes(sub.meals);
  const storedTotal = Number(sub.target_macros?.totalBoxes);
  const totalBoxes =
    Number.isFinite(storedTotal) && storedTotal > 0
      ? Math.round(storedTotal)
      : Math.max(1, sub.duration_days) * boxesPerDay;

  const perMealTotal = allocateTotalBoxesBySlot(
    sub.meals,
    totalBoxes,
    sub.duration_days
  );

  const days = buildSubscriptionPlanDays(sub, logs);

  const byMeal: Record<MealName, BoxMealBreakdown> = {
    Breakfast: {
      meal: "Breakfast",
      boxesPerDay: slotBoxCount(sub.meals.find((m) => m.meal === "Breakfast")),
      totalBoxes: perMealTotal.Breakfast,
      deliveredBoxes: 0,
      remainingBoxes: perMealTotal.Breakfast,
      skippedBoxes: 0,
      rejectedBoxes: 0,
    },
    Lunch: {
      meal: "Lunch",
      boxesPerDay: slotBoxCount(sub.meals.find((m) => m.meal === "Lunch")),
      totalBoxes: perMealTotal.Lunch,
      deliveredBoxes: 0,
      remainingBoxes: perMealTotal.Lunch,
      skippedBoxes: 0,
      rejectedBoxes: 0,
    },
    Dinner: {
      meal: "Dinner",
      boxesPerDay: slotBoxCount(sub.meals.find((m) => m.meal === "Dinner")),
      totalBoxes: perMealTotal.Dinner,
      deliveredBoxes: 0,
      remainingBoxes: perMealTotal.Dinner,
      skippedBoxes: 0,
      rejectedBoxes: 0,
    },
  };

  for (const mn of MEAL_ORDER) {
    if (!sub.meals.some((m) => m.meal === mn)) {
      byMeal[mn].boxesPerDay = 0;
    }
  }

  for (const d of days) {
    for (const m of d.meals) {
      if (m.status === "delivered") {
        byMeal[m.meal].deliveredBoxes += m.deliveredBoxes;
      } else if (m.status === "skipped") {
        byMeal[m.meal].skippedBoxes += m.plannedBoxes;
      } else if (m.status === "rejected") {
        byMeal[m.meal].rejectedBoxes += m.plannedBoxes;
      }
    }
  }

  for (const mn of MEAL_ORDER) {
    // Clamp deliveredBoxes to never exceed allocated totalBoxes for this slot
    byMeal[mn].deliveredBoxes = Math.min(
      byMeal[mn].totalBoxes,
      byMeal[mn].deliveredBoxes
    );
    byMeal[mn].remainingBoxes = Math.max(
      0,
      byMeal[mn].totalBoxes - byMeal[mn].deliveredBoxes - byMeal[mn].rejectedBoxes
    );
  }

  const deliveredBoxes = MEAL_ORDER.reduce(
    (s, mn) => s + byMeal[mn].deliveredBoxes,
    0
  );
  const skippedBoxes = MEAL_ORDER.reduce(
    (s, mn) => s + byMeal[mn].skippedBoxes,
    0
  );
  const rejectedBoxes = MEAL_ORDER.reduce(
    (s, mn) => s + byMeal[mn].rejectedBoxes,
    0
  );
  const remainingBoxes = MEAL_ORDER.reduce(
    (s, mn) => s + byMeal[mn].remainingBoxes,
    0
  );

  return {
    totalBoxes,
    boxesPerDay,
    deliveredBoxes,
    remainingBoxes,
    skippedBoxes,
    rejectedBoxes,
    byMeal,
  };
}

export function ddmmyyyy(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}
