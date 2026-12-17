import type { DayOfWeek, MealName, MealType } from "./master-menu.ts";
export type { DayOfWeek, MealName, MealType };

export type Schedule = "mon_to_fri" | "mon_to_sat";
export type DayMealStatus = "delivered" | "upcoming" | "skipped" | "rejected";

export interface MealSlot {
  meal: MealName;
  time: string;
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

export interface PlanDay {
  n: number;
  date: string;
  carry: boolean;
  dayOfWeek: DayOfWeek;
  meals: { meal: MealName; mealType: MealType; status: DayMealStatus }[];
}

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

export function ddmmyyyy(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}
