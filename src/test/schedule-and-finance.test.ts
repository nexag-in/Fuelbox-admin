import { describe, expect, it } from "vitest";
import {
  calculatePaymentSplit,
  calculateProRataPaymentSplit,
  DEFAULT_ALLOCATION_SETTINGS,
  isProfitLinkedExpenseFor,
  PROFIT_CATEGORIES,
  resolvePaymentSplit,
} from "../lib/finance";
import {
  addExpense,
  computeMealSlotBillBreakdown,
  encodePaymentEntryNotes,
  evaluateUnifiedFoodExpenseFunding,
  getPaymentEntryEditSnapshot,
  getSkipDisplayStatus,
  isPaymentEntryConverted,
  isSkipAutoApproveDue,
  parsePaymentEntryNotes,
} from "../lib/supabase-data";
import {
  calculateSlotPlanDefaults,
  distributePaidAcrossMeals,
  distributeTotalAcrossMeals,
  encodeMealPayTag,
  extractMealPayFromNotes,
  sumMealPaymentMap,
} from "../lib/meal-payment";
import { computeEodSummary } from "../lib/eod-report";
import {
  allocateTotalBoxesBySlot,
  buildPerMealPlanDays,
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
          kitchen: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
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

  it("allocates ₹5/box default Kitchen Cost into Kitchen Finance and blocks negative Kitchen expenses", async () => {
    expect(DEFAULT_ALLOCATION_SETTINGS.kitchenPerBox).toBe(5);
    const split = calculatePaymentSplit({
      amountPaid: 5000,
      totalBoxes: 26,
      productRate: 15,
      deliveryRate: 25,
      kitchenRate: 5,
      profitRate: 100,
      foodOpenPct: 70,
      foodReservePct: 30,
    });
    expect(split.productAmount).toBe(390);
    expect(split.deliveryAmount).toBe(650);
    expect(split.kitchenAmount).toBe(130);
    expect(split.profitAmount).toBe(2600);
    expect(split.foodTotalAmount).toBe(1230);

    await expect(
      addExpense({
        data: {
          clients: [],
          subscriptions: [],
          mealLogs: [],
          payments: [],
          paymentEntries: [],
          paymentAllocations: [],
          expenses: [],
          manualIncome: [],
          unlockRequests: [],
          dailyChecklists: [],
          auditLogs: [],
          enquiries: [],
          skipRequests: [],
          masterMenu: [],
          foodItems: [],
          openingBalances: { kitchen: 0 },
          settings: DEFAULT_ALLOCATION_SETTINGS,
          accountSummaries: {
            product: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
            delivery: { opening: 0, allocated: 0, expenses: 0, balance: 0, purchases: 0 },
            kitchen: { opening: 0, allocated: 130, expenses: 30, balance: 100, purchases: 1 },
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
        account: "kitchen",
        category: "Gas & Fuel",
        party: "HP Gas",
        itemName: "Cylinder",
        quantity: 1,
        unit: "Nos",
        amount: 150,
        expenseDate: "2026-12-31",
        notes: "",
        usesReserve: false,
      })
    ).rejects.toThrow("Insufficient balance. Cannot add this expense.");
  });

  it("tracks Finance Convert bills independently per payment entry and computes Breakfast/Lunch/Dinner breakdown", () => {
    const entry1 = {
      id: "pe-1",
      payment_id: "pay-1",
      txn_id: "TXN-1",
      amount: 10000,
      paid_on: "2026-12-30",
      method: "UPI",
      notes: "Conversion payment",
      created_at: "2026-12-30T10:00:00Z",
    };
    const entry2 = {
      id: "pe-2",
      payment_id: "pay-1",
      txn_id: "TXN-1",
      amount: 5000,
      paid_on: "2026-12-31",
      method: "UPI",
      notes: "Balance payment",
      created_at: "2026-12-31T10:00:00Z",
    };

    // Initially unconverted
    expect(isPaymentEntryConverted(entry1, [entry1, entry2], [])).toBe(false);
    expect(isPaymentEntryConverted(entry2, [entry1, entry2], [])).toBe(false);

    // After converting entry1 only, entry2 (new ₹5,000 bill) remains pending
    const allocForEntry1 = [
      {
        id: "pa-1",
        payment_id: "pay-1",
        payment_entry_id: "pe-1",
        txn_id: "TXN-1",
        boxes: 78,
        product_amount: 1560,
        delivery_amount: 624,
        kitchen_amount: 390,
        profit_amount: 7426,
        food_total_amount: 0,
        food_open_amount: 0,
        food_reserve_amount: 0,
        allocation_date: "2026-12-30",
        active: true,
        created_at: "2026-12-30T10:05:00Z",
      },
    ];
    expect(isPaymentEntryConverted(entry1, [entry1, entry2], allocForEntry1)).toBe(true);
    expect(isPaymentEntryConverted(entry2, [entry1, entry2], allocForEntry1)).toBe(false);

    // Legacy null payment_entry_id covers only cumulative paid total matching allocation sum
    const legacyAlloc = [
      {
        ...allocForEntry1[0],
        id: "pa-legacy",
        payment_entry_id: null,
      },
    ];
    expect(isPaymentEntryConverted(entry1, [entry1, entry2], legacyAlloc)).toBe(true);
    expect(isPaymentEntryConverted(entry2, [entry1, entry2], legacyAlloc)).toBe(false);

    // Breakfast / Lunch / Dinner bill breakdown allocates partial ₹5,000 cleanly across slots
    const breakdown = computeMealSlotBillBreakdown({
      sub: {
        id: "sub-bld",
        client_id: "c1",
        type: "package",
        goal: "Weight Loss",
        meals: [
          { meal: "Breakfast", time: "07:30 AM", boxes: 1 },
          { meal: "Lunch", time: "12:30 PM", boxes: 1 },
          { meal: "Dinner", time: "07:30 PM", boxes: 1 },
        ],
        schedule: "mon_to_sat",
        start_date: "2026-12-30",
        duration_days: 26,
        base_end_date: "2027-01-29",
        end_date: "2027-01-29",
        status: "active",
        converted_from: null,
        target_macros: {},
        scaled_menu: [
          {
            day: "Monday",
            dayIndex: 1,
            meal: "breakfast",
            mealLabel: "Breakfast",
            title: "BF",
            ingredients: [],
            baseCost: 60,
            scaledCost: 60,
            baseMacros: { protein: 30, carbs: 40, fiber: 8, fat: 8, calories: 350 },
            scaledMacros: { protein: 30, carbs: 40, fiber: 8, fat: 8, calories: 350 },
          },
          {
            day: "Monday",
            dayIndex: 1,
            meal: "lunch",
            mealLabel: "Lunch",
            title: "LN",
            ingredients: [],
            baseCost: 110,
            scaledCost: 110,
            baseMacros: { protein: 40, carbs: 50, fiber: 8, fat: 10, calories: 450 },
            scaledMacros: { protein: 40, carbs: 50, fiber: 8, fat: 10, calories: 450 },
          },
          {
            day: "Monday",
            dayIndex: 1,
            meal: "dinner",
            mealLabel: "Dinner",
            title: "DN",
            ingredients: [],
            baseCost: 80,
            scaledCost: 80,
            baseMacros: { protein: 35, carbs: 40, fiber: 8, fat: 9, calories: 400 },
            scaledMacros: { protein: 35, carbs: 40, fiber: 8, fat: 9, calories: 400 },
          },
        ],
        package_amount: 15000,
        product_rate: 20,
        delivery_rate: 8,
        kitchen_rate: 5,
        profit_rate: 100,
        notes: "",
        created_at: "2026-12-30T00:00:00Z",
      },
      amountPaid: 5000,
      paymentTotalAmount: 15000,
      productRate: 20,
      deliveryRate: 8,
      kitchenRate: 5,
      profitRate: 100,
    });

    expect(breakdown.totalBoxes).toBe(78);
    expect(breakdown.slots.map((s) => s.meal)).toEqual([
      "Breakfast",
      "Lunch",
      "Dinner",
    ]);
    const paidSum =
      breakdown.slots[0].paidShare +
      breakdown.slots[1].paidShare +
      breakdown.slots[2].paidShare;
    expect(Math.round(paidSum * 100) / 100).toBe(5000);
    // Lunch has highest food cost (₹110 vs ₹60 Breakfast, ₹80 Dinner) -> highest paidShare
    expect(breakdown.slots[1].paidShare).toBeGreaterThan(breakdown.slots[2].paidShare);
    expect(breakdown.slots[2].paidShare).toBeGreaterThan(breakdown.slots[0].paidShare);
  });

  it("handles meal-wise Totals, Paid Now & Balances (Breakfast ₹5k, Lunch ₹7k, Dinner ₹5k -> Paid ₹8k) and preserves Paid when Overall Total edits", () => {
    const plan = {
      Breakfast: { total: 5000, paid: 5000 },
      Lunch: { total: 7000, paid: 3000 },
      Dinner: { total: 5000, paid: 0 },
    };
    const sums = sumMealPaymentMap(["Breakfast", "Lunch", "Dinner"], plan);
    expect(sums).toEqual({
      totalAmount: 17000,
      paidAmount: 8000,
      balanceAmount: 9000,
    });

    // Manually changing Overall Total to 15000 distributes slot totals cleanly without erasing Paid
    const adjustedTotals = distributeTotalAcrossMeals(
      ["Breakfast", "Lunch", "Dinner"],
      15000,
      { Breakfast: 5000, Lunch: 7000, Dinner: 5000 }
    );
    expect(
      Math.round(
        ((adjustedTotals.Breakfast || 0) +
          (adjustedTotals.Lunch || 0) +
          (adjustedTotals.Dinner || 0)) *
          100
      ) / 100
    ).toBe(15000);

    // Overall Paid distribution covers dues cleanly
    const overallPaidDist = distributePaidAcrossMeals(
      ["Breakfast", "Lunch", "Dinner"],
      8000,
      { Breakfast: 5000, Lunch: 4000, Dinner: 5000 }
    );
    expect(
      Math.round(
        ((overallPaidDist.Breakfast || 0) +
          (overallPaidDist.Lunch || 0) +
          (overallPaidDist.Dinner || 0)) *
          100
      ) / 100
    ).toBe(8000);

    // MealPay tag encodes cleanly into payment_entries.notes and strips via parsePaymentEntryNotes
    const taggedNotes = encodeMealPayTag(
      { Breakfast: 5000, Lunch: 3000, Dinner: 0 },
      "Conversion payment"
    );
    expect(parsePaymentEntryNotes(taggedNotes, "Breakfast").cleanNotes).toBe(
      "Conversion payment"
    );
    expect(extractMealPayFromNotes(taggedNotes).mealPaid).toEqual({
      Breakfast: 5000,
      Lunch: 3000,
    });

    // computeMealSlotBillBreakdown respects stored mealPaymentPlan & entry [MealPay] tag
    const billBreakdown = computeMealSlotBillBreakdown({
      sub: {
        id: "sub-mealpay",
        client_id: "c1",
        type: "package",
        goal: "Weight Loss",
        meals: [
          { meal: "Breakfast", time: "07:30 AM", boxes: 1 },
          { meal: "Lunch", time: "12:30 PM", boxes: 1 },
          { meal: "Dinner", time: "07:30 PM", boxes: 1 },
        ],
        schedule: "mon_to_sat",
        start_date: "2026-12-30",
        duration_days: 26,
        base_end_date: "2027-01-29",
        end_date: "2027-01-29",
        status: "active",
        converted_from: null,
        target_macros: { mealPaymentPlan: plan },
        scaled_menu: [],
        package_amount: 17000,
        product_rate: 20,
        delivery_rate: 8,
        kitchen_rate: 5,
        profit_rate: 100,
        notes: "",
        created_at: "2026-12-30T00:00:00Z",
      },
      amountPaid: 8000,
      paymentTotalAmount: 17000,
      productRate: 20,
      deliveryRate: 8,
      kitchenRate: 5,
      profitRate: 100,
      entryNotes: taggedNotes,
    });

    expect(billBreakdown.slots.map((s) => [s.meal, s.slotPlanAmount, s.paidShare])).toEqual([
      ["Breakfast", 5000, 5000],
      ["Lunch", 7000, 3000],
      ["Dinner", 5000, 0],
    ]);

    // Default slot calculator sums accurately to total
    const calcDefaults = calculateSlotPlanDefaults({
      scaledMenu: [],
      meals: [
        { meal: "Breakfast", time: "07:30 AM", boxes: 1 },
        { meal: "Lunch", time: "12:30 PM", boxes: 2 },
      ],
      durationDays: 10,
      schedule: "mon_to_sat",
      productRate: 20,
      deliveryRate: 8,
      kitchenRate: 5,
      profitRate: 100,
    });
    expect(calcDefaults.Breakfast).toBe(1330);
    expect(calcDefaults.Lunch).toBe(2660);
  });

  it("handles 24h auto-approve detection and exact skip status badges (Pending Confirmation, Confirmed, Auto-Approved, Reverted / Cancelled)", () => {
    const nowMs = Date.parse("2026-12-31T18:00:00Z");
    const under24h = "2026-12-30T19:00:00Z"; // 23h ago
    const over24h = "2026-12-30T17:30:00Z"; // 24.5h ago

    expect(
      isSkipAutoApproveDue(
        { initiated_by: "admin", status: "pending_client", created_at: under24h },
        nowMs
      )
    ).toBe(false);
    expect(
      isSkipAutoApproveDue(
        { initiated_by: "admin", status: "pending_client", created_at: over24h },
        nowMs
      )
    ).toBe(true);

    expect(
      getSkipDisplayStatus(
        { initiated_by: "admin", status: "pending_client", created_at: under24h, admin_note: "" },
        nowMs
      ).label
    ).toBe("Pending Confirmation");

    expect(
      getSkipDisplayStatus(
        { initiated_by: "admin", status: "pending_client", created_at: over24h, admin_note: "" },
        nowMs
      ).label
    ).toBe("Auto-Approved");

    expect(
      getSkipDisplayStatus(
        { initiated_by: "admin", status: "auto_approved", created_at: over24h, admin_note: "Auto-Approved after 24h" },
        nowMs
      ).label
    ).toBe("Auto-Approved");

    expect(
      getSkipDisplayStatus(
        { initiated_by: "admin", status: "confirmed", created_at: under24h, admin_note: "" },
        nowMs
      ).label
    ).toBe("Confirmed");

    expect(
      getSkipDisplayStatus(
        { initiated_by: "admin", status: "reverted", created_at: under24h, admin_note: "Reverted by Admin" },
        nowMs
      ).label
    ).toBe("Reverted / Cancelled");
  });

  it("allocates partial payments pro-rata by days covered so total allocated strictly equals amount paid", () => {
    // Example 1: Full bill ₹10,000 for 30 days (30 boxes), client pays ₹3,000 now => 9 days covered
    const ex1 = calculateProRataPaymentSplit({
      amountPaid: 3000,
      fullBillAmount: 10000,
      totalPlanDays: 30,
      totalBoxes: 30,
      productRate: 20,
      deliveryRate: 8,
      kitchenRate: 5,
      profitRate: 100,
      foodOpenPct: 70,
      foodReservePct: 30,
    });
    expect(ex1.isPartialPayment).toBe(true);
    expect(ex1.paidDaysCovered).toBe(9);
    expect(ex1.productAmount).toBe(180);
    expect(ex1.deliveryAmount).toBe(72);
    expect(ex1.kitchenAmount).toBe(45);
    expect(ex1.profitAmount).toBe(900);
    expect(ex1.foodTotalAmount).toBe(1803);
    expect(
      Math.round(
        (ex1.productAmount +
          ex1.deliveryAmount +
          ex1.kitchenAmount +
          ex1.profitAmount +
          ex1.foodOpenAmount +
          ex1.foodReserveAmount) *
          100
      ) / 100
    ).toBe(3000);

    // Example 2: Full bill ₹7,410 for 26 days (26 boxes), client pays ₹2,000 now => strict cap to ₹2,000
    const ex2 = calculateProRataPaymentSplit({
      amountPaid: 2000,
      fullBillAmount: 7410,
      totalPlanDays: 26,
      totalBoxes: 26,
      productRate: 20,
      deliveryRate: 8,
      kitchenRate: 5,
      profitRate: 100,
      foodOpenPct: 70,
      foodReservePct: 30,
    });
    expect(ex2.isPartialPayment).toBe(true);
    expect(ex2.paidDaysCovered).toBe(7.02);
    const ex2Sum =
      Math.round(
        (ex2.productAmount +
          ex2.deliveryAmount +
          ex2.kitchenAmount +
          ex2.profitAmount +
          ex2.foodOpenAmount +
          ex2.foodReserveAmount) *
          100
      ) / 100;
    expect(ex2Sum).toBe(2000);
  });

  it("tracks Breakfast, Lunch, and Dinner days independently when only one meal is skipped", () => {
    const start = "2026-12-01";
    const sub = {
      start_date: start,
      duration_days: 26,
      schedule: "mon_to_sat" as const,
      meals: [
        { meal: "Lunch" as const, time: "12:30 PM" },
        { meal: "Dinner" as const, time: "07:30 PM" },
      ],
      target_macros: {},
    };
    const baseEnd = computeEndDate(start, 26, "mon_to_sat");
    const cfLunchDate = carryForwardDate(baseEnd, "mon_to_sat", 0);

    const logs: MealLogRecord[] = [
      {
        id: "l1",
        subscription_id: "sub-ganesh",
        client_id: "c-ganesh",
        log_date: "2026-12-05",
        meal_type: "lunch",
        status: "skipped",
        action_type: "skip",
        is_carry_forward: false,
      },
      {
        id: "l2",
        subscription_id: "sub-ganesh",
        client_id: "c-ganesh",
        log_date: "2026-12-05",
        meal_type: "dinner",
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      },
      {
        id: "l3",
        subscription_id: "sub-ganesh",
        client_id: "c-ganesh",
        log_date: cfLunchDate,
        meal_type: "lunch",
        status: "scheduled",
        action_type: "skip",
        is_carry_forward: true,
      },
    ];

    const combined = buildSubscriptionPlanDays(sub, logs);
    const lunchTrack = buildPerMealPlanDays(combined, logs, "Lunch");
    const dinnerTrack = buildPerMealPlanDays(combined, logs, "Dinner");

    // Ganesh skipped 1 Lunch and took Dinner: Lunch spans 1..27 while Dinner stays 1..26
    expect(lunchTrack).toHaveLength(27);
    expect(lunchTrack[lunchTrack.length - 1].n).toBe(27);
    expect(lunchTrack[lunchTrack.length - 1].carry).toBe(true);
    expect(dinnerTrack).toHaveLength(26);
    expect(dinnerTrack[dinnerTrack.length - 1].n).toBe(26);
  });
});
