import { describe, expect, it } from "vitest";
import {
  calculatePaymentSplit,
  DEFAULT_ALLOCATION_SETTINGS,
  isProfitLinkedExpenseFor,
  PROFIT_CATEGORIES,
  resolvePaymentSplit,
} from "../lib/finance";
import {
  encodePaymentEntryNotes,
  evaluateUnifiedFoodExpenseFunding,
  getPaymentEntryEditSnapshot,
  parsePaymentEntryNotes,
} from "../lib/supabase-data";
import { computeEodSummary } from "../lib/eod-report";
import {
  allocateTotalBoxesBySlot,
  buildPlanDays,
  buildSubscriptionPlanDays,
  carryForwardDate,
  computeBoxTypeSubscriptionStats,
  computeEndDate,
  dailyPlannedBoxes,
  endWithCarry,
  getDeliveredBoxCount,
  isBoxTypeSubscription,
  kitchenMealsForDay,
  slotBoxCount,
  type MealLogRecord,
} from "../lib/schedule";

describe("Schedule Carry-Forward & 70/30 Financial Split", () => {
  it("computes Mon-Sat and Mon-Fri end dates and extends on skip only", () => {
    // 2026-11-16 is a Monday
    const baseEnd = computeEndDate("2026-11-16", 6, "mon_to_sat");
    expect(baseEnd).toBe("2026-11-21"); // Saturday

    const cfDate = carryForwardDate(baseEnd, "mon_to_sat", 0);
    expect(cfDate).toBe("2026-11-23"); // Skips Sunday -> Monday

    const logs: MealLogRecord[] = [
      {
        id: "1",
        subscription_id: "s1",
        client_id: "c1",
        log_date: "2026-11-18",
        meal_type: "lunch",
        status: "skipped",
        action_type: "skip",
        is_carry_forward: false,
      },
      {
        id: "2",
        subscription_id: "s1",
        client_id: "c1",
        log_date: cfDate,
        meal_type: "lunch",
        status: "scheduled",
        action_type: "skip",
        is_carry_forward: true,
      },
    ];

    expect(endWithCarry(baseEnd, logs)).toBe("2026-11-23");

    const days = buildPlanDays(
      "2026-11-16",
      6,
      "mon_to_sat",
      ["Lunch", "Dinner"],
      logs
    );
    const wed = days.find((d) => d.date === "2026-11-18")!;
    expect(kitchenMealsForDay(wed)).toEqual(["Dinner"]);

    const cfDay = days.find((d) => d.date === "2026-11-23")!;
    expect(cfDay.carry).toBe(true);
    expect(cfDay.meals.map((m) => m.meal)).toEqual(["Lunch"]);
  });

  it("splits payment across Product, Delivery, Profit, and 70/30 Food Open/Reserve", () => {
    const res = calculatePaymentSplit({
      amountPaid: 12000,
      totalBoxes: 78,
      productRate: 20,
      deliveryRate: 8,
      profitRate: 70,
      foodOpenPct: 70,
      foodReservePct: 30,
    });

    expect(res.productAmount).toBe(1560);
    expect(res.deliveryAmount).toBe(624);
    expect(res.profitAmount).toBe(5460);
    expect(res.foodTotalAmount).toBe(4356);
    expect(res.foodOpenAmount).toBe(3049.2);
    expect(res.foodReserveAmount).toBe(1306.8);
    expect(res.insufficientForFixedCosts).toBe(false);
  });

  it("applies custom editable allocation overrides cleanly via resolvePaymentSplit", () => {
    const auto = calculatePaymentSplit({
      amountPaid: 12000,
      totalBoxes: 78,
      productRate: 20,
      deliveryRate: 8,
      profitRate: 70,
      foodOpenPct: 70,
      foodReservePct: 30,
    });
    expect(resolvePaymentSplit(auto, null)).toEqual(auto);

    const edited = resolvePaymentSplit(auto, {
      productAmount: 1500,
      deliveryAmount: 600,
      profitAmount: 4500,
      foodOpenAmount: 3800,
      foodReserveAmount: 1600,
    });
    expect(edited.productAmount).toBe(1500);
    expect(edited.deliveryAmount).toBe(600);
    expect(edited.profitAmount).toBe(4500);
    expect(edited.foodOpenAmount).toBe(3800);
    expect(edited.foodReserveAmount).toBe(1600);
    expect(edited.foodTotalAmount).toBe(5400);
  });

  it("encodes/parses meal slot notes and reads un-reverted payment edit snapshots", () => {
    const encoded = encodePaymentEntryNotes(
      "Package · Lunch, Dinner",
      "Collected via UPI",
      "Package · Breakfast, Lunch, Dinner"
    );
    expect(encoded).toBe("[Slot: Package · Lunch, Dinner] Collected via UPI");
    const parsed = parsePaymentEntryNotes(
      encoded,
      "Package · Breakfast, Lunch, Dinner"
    );
    expect(parsed.mealSlot).toBe("Package · Lunch, Dinner");
    expect(parsed.cleanNotes).toBe("Collected via UPI");

    const snap = getPaymentEntryEditSnapshot("entry-1", [
      {
        id: 2,
        client_id: "c1",
        client_code: "TFBC001",
        actor: "Sales/Admin",
        action: "Payment Entry Snapshot",
        entity: "payment_entry_snapshot",
        entity_id: "entry-1",
        details: JSON.stringify({
          prevAmount: 5000,
          prevPaidOn: "2026-12-10",
          prevMethod: "Cash",
          prevNotes: "Initial",
        }),
        created_at: "2026-12-17T10:00:00Z",
      },
    ]);
    expect(snap?.prevAmount).toBe(5000);

    const reverted = getPaymentEntryEditSnapshot("entry-1", [
      {
        id: 3,
        client_id: "c1",
        client_code: "TFBC001",
        actor: "Sales/Admin",
        action: "Reverted Edited Payment Entry",
        entity: "payment_entry_reverted",
        entity_id: "entry-1",
        details: "Restored",
        created_at: "2026-12-17T10:05:00Z",
      },
      {
        id: 2,
        client_id: "c1",
        client_code: "TFBC001",
        actor: "Sales/Admin",
        action: "Payment Entry Snapshot",
        entity: "payment_entry_snapshot",
        entity_id: "entry-1",
        details: JSON.stringify({
          prevAmount: 5000,
          prevPaidOn: "2026-12-10",
          prevMethod: "Cash",
          prevNotes: "Initial",
        }),
        created_at: "2026-12-17T10:00:00Z",
      },
    ]);
    expect(reverted).toBeNull();
  });

  it("enforces Food 70/30 Profit fallback and Profit Food/Product sub-categories", () => {
    expect([...PROFIT_CATEGORIES]).toContain("Food Material");
    expect([...PROFIT_CATEGORIES]).toContain("Product Material");

    expect(
      isProfitLinkedExpenseFor(
        { account: "profit", category: "Food Material" },
        "food"
      )
    ).toBe(true);
    expect(
      isProfitLinkedExpenseFor(
        { account: "profit", category: "Food Material" },
        "product"
      )
    ).toBe(false);
    expect(
      isProfitLinkedExpenseFor(
        { account: "profit", category: "Product Material" },
        "product"
      )
    ).toBe(true);

    expect(
      evaluateUnifiedFoodExpenseFunding({
        amount: 250,
        foodOpenBalance: 600,
        profitBalance: 1000,
      })
    ).toEqual({ kind: "direct_food" });

    expect(
      evaluateUnifiedFoodExpenseFunding({
        amount: 900,
        foodOpenBalance: 400,
        profitBalance: 1000,
      })
    ).toEqual({
      kind: "needs_profit_confirm",
      fromFood70: 400,
      fromProfit: 500,
    });

    expect(
      evaluateUnifiedFoodExpenseFunding({
        amount: 900,
        foodOpenBalance: 400,
        profitBalance: 300,
      })
    ).toEqual({
      kind: "blocked",
      message: "Insufficient amount to add this expense.",
    });
  });

  it("handles Box Type multi-box counts and partial delivered counts in EOD", () => {
    const meals = [
      { meal: "Lunch" as const, time: "12:30 PM", boxes: 3 },
      { meal: "Dinner" as const, time: "07:30 PM", boxes: 2 },
    ];
    expect(slotBoxCount(meals[0])).toBe(3);
    expect(dailyPlannedBoxes(meals)).toBe(5);
    expect(
      isBoxTypeSubscription({
        meals,
        target_macros: { customerType: "box" },
      })
    ).toBe(true);

    const sub = {
      id: "sub-box-1",
      client_id: "c-box-1",
      type: "package" as const,
      goal: "Healthy Meal",
      meals,
      schedule: "mon_to_sat" as const,
      duration_days: 6,
      start_date: "2026-11-16",
      base_end_date: "2026-11-21",
      end_date: "2026-11-21",
      converted_from: null,
      package_amount: 10000,
      product_rate: 15,
      delivery_rate: 25,
      profit_rate: 100,
      notes: "",
      created_at: "2026-11-16T00:00:00Z",
      target_macros: {
        customerType: "box",
        deliveredCounts: {
          "2026-11-16|lunch": 2,
        },
      },
      scaled_menu: [],
      status: "active" as const,
    };

    expect(getDeliveredBoxCount(sub, "2026-11-16", "lunch", "delivered")).toBe(2);
    expect(getDeliveredBoxCount(sub, "2026-11-16", "dinner", "delivered")).toBe(2);
    expect(getDeliveredBoxCount(sub, "2026-11-16", "lunch", "upcoming")).toBe(0);

    const eod = computeEodSummary(
      {
        enquiries: [],
        clients: [
          {
            id: "c-box-1",
            code: "TFBC099",
            name: "Box Client",
            phone: "9876543210",
            address: "Coimbatore",
            height_cm: 0,
            weight_kg: 0,
            goal: "Healthy Meal",
            activity: "Sedentary",
            lead_source: "Direct",
            lead_source_detail: "",
            status: "active",
            enquiry_id: null,
            created_at: "2026-11-16T00:00:00Z",
          },
        ],
        subscriptions: [sub],
        mealLogs: [
          {
            id: "ml-1",
            subscription_id: "sub-box-1",
            client_id: "c-box-1",
            log_date: "2026-11-16",
            meal_type: "lunch",
            status: "delivered",
            action_type: null,
            is_carry_forward: false,
          },
          {
            id: "ml-2",
            subscription_id: "sub-box-1",
            client_id: "c-box-1",
            log_date: "2026-11-16",
            meal_type: "dinner",
            status: "delivered",
            action_type: null,
            is_carry_forward: false,
          },
        ],
        payments: [],
        paymentEntries: [],
        paymentAllocations: [],
        expenses: [],
        manualIncome: [],
        unlockRequests: [],
        dailyChecklists: [],
        auditLogs: [],
        skipRequests: [],
        masterMenu: [],
        foodItems: [],
        openingBalances: {},
        settings: DEFAULT_ALLOCATION_SETTINGS,
        accountSummaries: {
          product: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
          delivery: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
          profit: { opening: 0, allocated: 0, manualIncome: 0, expenses: 0, balance: 0, purchases: 0 },
          foodOpen: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
          foodReserve: {
            opening: 0,
            allocated: 0,
            unlockedTotal: 0,
            reserveExpenses: 0,
            unlockedAvailable: 0,
            lockedBalance: 0,
          },
        },
      },
      "2026-11-16"
    );

    expect(eod.deliveredLunch).toBe(2);
    expect(eod.deliveredDinner).toBe(2);
    expect(eod.deliveredTotal).toBe(4);

    // Per-meal Box Type breakdown reconciles total, delivered, and remaining accurately
    const boxStats = computeBoxTypeSubscriptionStats(sub, [
      {
        id: "ml-1",
        subscription_id: "sub-box-1",
        client_id: "c-box-1",
        log_date: "2026-11-16",
        meal_type: "lunch",
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      },
      {
        id: "ml-2",
        subscription_id: "sub-box-1",
        client_id: "c-box-1",
        log_date: "2026-11-16",
        meal_type: "dinner",
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      },
    ]);
    expect(boxStats.totalBoxes).toBe(30);
    expect(boxStats.deliveredBoxes).toBe(4);
    expect(boxStats.remainingBoxes).toBe(26);
    expect(boxStats.byMeal.Breakfast.boxesPerDay).toBe(0);
    expect(boxStats.byMeal.Lunch).toMatchObject({
      boxesPerDay: 3,
      totalBoxes: 18,
      deliveredBoxes: 2,
      remainingBoxes: 16,
    });
    expect(boxStats.byMeal.Dinner).toMatchObject({
      boxesPerDay: 2,
      totalBoxes: 12,
      deliveredBoxes: 2,
      remainingBoxes: 10,
    });

    // Sequential total cap reconciles even when totalBoxes is not divisible by dailyBoxes
    expect(allocateTotalBoxesBySlot(meals, 12, 3)).toEqual({
      Breakfast: 0,
      Lunch: 8,
      Dinner: 4,
    });
  });

  it("caps partial final days, hides 0-box slots, and carries forward exact partial delivery remainders", () => {
    const boxSub = {
      id: "sub-cap-130",
      client_id: "c-cap",
      type: "package" as const,
      goal: "Weight Loss",
      meals: [
        { meal: "Breakfast" as const, time: "07:30 AM", boxes: 15 },
        { meal: "Lunch" as const, time: "12:30 PM", boxes: 8 },
        { meal: "Dinner" as const, time: "07:30 PM", boxes: 8 },
      ],
      schedule: "mon_to_sat" as const,
      duration_days: 5,
      start_date: "2026-12-30",
      base_end_date: "2027-01-04",
      end_date: "2027-01-05",
      converted_from: null,
      package_amount: 30412.2,
      product_rate: 15,
      delivery_rate: 25,
      profit_rate: 100,
      notes: "",
      created_at: "2026-12-30T00:00:00Z",
      target_macros: {
        customerType: "box",
        totalBoxes: 130,
        deliveredCounts: {
          "2026-12-30|breakfast": 14,
        },
        carryForwardBoxes: {
          "2027-01-05|breakfast": 1,
        },
        carryForwardLinks: {
          "2026-12-30|breakfast": "2027-01-05",
        },
      },
      scaled_menu: [],
      status: "active" as const,
    };

    const logs: MealLogRecord[] = [
      {
        id: "l1",
        subscription_id: "sub-cap-130",
        client_id: "c-cap",
        log_date: "2026-12-30",
        meal_type: "breakfast",
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      },
      {
        id: "l2",
        subscription_id: "sub-cap-130",
        client_id: "c-cap",
        log_date: "2027-01-05",
        meal_type: "breakfast",
        status: "scheduled",
        action_type: "skip",
        is_carry_forward: true,
      },
    ];

    const days = buildSubscriptionPlanDays(boxSub, logs);
    // Day 1 stays 15 planned (14 delivered); Days 2-4 untouched at 15/8/8
    expect(days[0].meals[0]).toMatchObject({
      meal: "Breakfast",
      plannedBoxes: 15,
      deliveredBoxes: 14,
    });
    expect(days[1].meals.map((m) => [m.meal, m.plannedBoxes])).toEqual([
      ["Breakfast", 15],
      ["Lunch", 8],
      ["Dinner", 8],
    ]);

    // Day 5 (2027-01-04) shows ONLY the remaining 6 Breakfast boxes; Lunch & Dinner (0 boxes) are hidden
    const day5 = days.find((d) => d.date === "2027-01-04")!;
    expect(day5.meals.map((m) => [m.meal, m.plannedBoxes])).toEqual([
      ["Breakfast", 6],
    ]);

    // Carry-forward Day 6 (2027-01-05) carries ONLY the 1 remaining Breakfast box, not 15
    const day6 = days.find((d) => d.date === "2027-01-05")!;
    expect(day6.carry).toBe(true);
    expect(day6.meals.map((m) => [m.meal, m.plannedBoxes])).toEqual([
      ["Breakfast", 1],
    ]);

    // Totals & remaining balance match across Breakfast + Lunch + Dinner and Got never exceeds Total
    const stats = computeBoxTypeSubscriptionStats(boxSub, logs);
    expect(stats.totalBoxes).toBe(130);
    expect(stats.deliveredBoxes).toBe(14);
    expect(stats.remainingBoxes).toBe(116);
    expect(stats.byMeal.Breakfast).toMatchObject({
      totalBoxes: 66,
      deliveredBoxes: 14,
      remainingBoxes: 52,
    });
    expect(stats.byMeal.Lunch).toMatchObject({
      totalBoxes: 32,
      deliveredBoxes: 0,
      remainingBoxes: 32,
    });
    expect(stats.byMeal.Dinner).toMatchObject({
      totalBoxes: 32,
      deliveredBoxes: 0,
      remainingBoxes: 32,
    });
    expect(
      stats.byMeal.Breakfast.remainingBoxes +
        stats.byMeal.Lunch.remainingBoxes +
        stats.byMeal.Dinner.remainingBoxes
    ).toBe(stats.remainingBoxes);
  });
});
