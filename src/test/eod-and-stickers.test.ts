import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StickerCard } from "../components/shared/StickerCard";
import { computeEodSummary } from "../lib/eod-report";
import { DEFAULT_ALLOCATION_SETTINGS } from "../lib/finance";
import { getMasterMeal, MASTER_MENU } from "../lib/master-menu";
import { scaleMealToTarget } from "../lib/scaling";
import type { MealLogRecord } from "../lib/schedule";
import { getStickerPublishForDate, type TfbData } from "../lib/supabase-data";

function buildBaseTfbData(overrides: Partial<TfbData> = {}): TfbData {
  return {
    settings: DEFAULT_ALLOCATION_SETTINGS,
    openingBalances: {
      product: 1000,
      delivery: 500,
      kitchen: 0,
      profit: 0,
      food_open: 2000,
      food_reserve: 1000,
    },
    foodItems: [],
    masterMenu: MASTER_MENU,
    enquiries: [],
    clients: [],
    subscriptions: [],
    mealLogs: [],
    payments: [],
    paymentEntries: [],
    paymentAllocations: [],
    unlockRequests: [],
    expenses: [],
    manualIncome: [],
    dailyChecklists: [],
    auditLogs: [],
    accountSummaries: {
      product: { opening: 1000, allocated: 200, expenses: 150, balance: 1050, purchases: 1 },
      delivery: { opening: 500, allocated: 80, expenses: 0, balance: 580, purchases: 0 },
      kitchen: { opening: 0, allocated: 150, expenses: 50, balance: 100, purchases: 1 },
      profit: { opening: 0, allocated: 31000, manualIncome: 0, expenses: 0, balance: 31000, purchases: 0 },
      foodOpen: { opening: 2000, allocated: 700, expenses: 450, balance: 2250, purchases: 1 },
      foodReserve: {
        opening: 1000,
        allocated: 300,
        unlockedTotal: 0,
        reserveExpenses: 0,
        unlockedAvailable: 0,
        lockedBalance: 1300,
      },
    },
    ...overrides,
  };
}

describe("EOD Unlock Gate, Report Calculation & Sticker Updates", () => {
  const date = "2026-11-16"; // Monday
  const yesterday = "2026-11-15";

  const baseClientAndSub = () => ({
    clients: [
      {
        id: "c1",
        code: "TFB-001",
        name: "Arjun",
        phone: "9876543210",
        address: "RS Puram",
        height_cm: 175,
        weight_kg: 72,
        goal: "Weight Loss",
        activity: "Gym",
        lead_source: "Instagram",
        lead_source_detail: "",
        status: "active" as const,
        enquiry_id: "e-yest",
        created_at: `${date}T09:00:00.000Z`,
      },
    ],
    subscriptions: [
      {
        id: "s1",
        client_id: "c1",
        type: "package" as const,
        goal: "Weight Loss",
        meals: [
          { meal: "Breakfast" as const, time: "07:30 AM" },
          { meal: "Lunch" as const, time: "12:30 PM" },
        ],
        schedule: "mon_to_sat" as const,
        start_date: date,
        duration_days: 6,
        base_end_date: "2026-11-21",
        end_date: "2026-11-21",
        status: "active" as const,
        converted_from: null,
        target_macros: {},
        scaled_menu: [],
        package_amount: 4000,
        product_rate: 20,
        delivery_rate: 8,
        profit_rate: 100,
        notes: "",
        created_at: `${date}T09:10:00.000Z`,
      },
    ],
  });

  it("keeps EOD locked until BOTH Delivery Status AND Food Expense / No Expense Today are completed", () => {
    const { clients, subscriptions } = baseClientAndSub();

    // 1) Neither meal statuses nor food expense updated -> Locked
    const lockedBoth = computeEodSummary(
      buildBaseTfbData({ clients, subscriptions }),
      date
    );
    expect(lockedBoth.allMealsUpdated).toBe(false);
    expect(lockedBoth.foodExpenseDone).toBe(false);
    expect(lockedBoth.eodUnlocked).toBe(false);
    expect(lockedBoth.pendingMealsCount).toBe(2);

    // 2) Meals updated (1 delivered, 1 skipped), Food expense still missing -> Locked
    const mealLogs: MealLogRecord[] = [
      {
        id: "m1",
        subscription_id: "s1",
        client_id: "c1",
        log_date: date,
        meal_type: "breakfast",
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      },
      {
        id: "m2",
        subscription_id: "s1",
        client_id: "c1",
        log_date: date,
        meal_type: "lunch",
        status: "skipped",
        action_type: "skip",
        is_carry_forward: false,
      },
    ];
    const lockedNoFood = computeEodSummary(
      buildBaseTfbData({ clients, subscriptions, mealLogs }),
      date
    );
    expect(lockedNoFood.allMealsUpdated).toBe(true);
    expect(lockedNoFood.foodExpenseDone).toBe(false);
    expect(lockedNoFood.eodUnlocked).toBe(false);

    // 3) Food "No Expense Today" clicked -> Unlocks even with zero Delivery/Packaging expenses
    const unlockedNoExpense = computeEodSummary(
      buildBaseTfbData({
        clients,
        subscriptions,
        mealLogs,
        dailyChecklists: [
          {
            date,
            meals_updated: true,
            food_expense_checked: false,
            food_no_expense: true,
            product_expense_checked: false,
            product_no_expense: false,
            closed_at: null,
            report_snapshot: null,
          },
        ],
      }),
      date
    );
    expect(unlockedNoExpense.allMealsUpdated).toBe(true);
    expect(unlockedNoExpense.foodExpenseDone).toBe(true);
    expect(unlockedNoExpense.foodNoExpenseMarked).toBe(true);
    expect(unlockedNoExpense.eodUnlocked).toBe(true);
    expect(unlockedNoExpense.deliveredBreakfast).toBe(1);
    expect(unlockedNoExpense.deliveredLunch).toBe(0);
    expect(unlockedNoExpense.deliveredTotal).toBe(1);
    expect(unlockedNoExpense.deliveryExpenseToday).toBe(0);
    expect(unlockedNoExpense.packagingExpenseToday).toBe(0);
  });

  it("generates full WhatsApp EOD report with boxes, expenses, yesterday conversions, payments, and 5 profit milestones", () => {
    const { clients, subscriptions } = baseClientAndSub();
    const data = buildBaseTfbData({
      clients,
      subscriptions,
      mealLogs: [
        {
          id: "m1",
          subscription_id: "s1",
          client_id: "c1",
          log_date: date,
          meal_type: "breakfast",
          status: "delivered",
          action_type: null,
          is_carry_forward: false,
        },
        {
          id: "m2",
          subscription_id: "s1",
          client_id: "c1",
          log_date: date,
          meal_type: "lunch",
          status: "delivered",
          action_type: null,
          is_carry_forward: false,
        },
      ],
      enquiries: [
        {
          id: "e-yest",
          name: "Arjun",
          phone: "9876543210",
          address: "",
          height_cm: null,
          weight_kg: null,
          goal: "Weight Loss",
          activity: "",
          lead_source: "Instagram",
          lead_source_detail: "",
          target_protein: 0,
          target_carbs: 0,
          target_fat: 0,
          target_fiber: 0,
          target_calories: 0,
          split_mode: "equal",
          custom_meal_targets: {},
          plan_type: "package",
          duration_days: 6,
          schedule: "mon_to_sat",
          meals: [],
          scaled_menu: [],
          avg_food_per_box: 0,
          product_cost_per_box: 20,
          profit_per_box: 100,
          delivery_cost_per_box: 8,
          discount_type: "none",
          discount_value: 0,
          discount_amount: 0,
          final_total_price: 4000,
          status: "converted",
          converted_client_id: "c1",
          created_at: `${yesterday}T11:00:00.000Z`,
        },
        {
          id: "e-today",
          name: "Priya",
          phone: "9123456789",
          address: "",
          height_cm: null,
          weight_kg: null,
          goal: "Healthy Meal",
          activity: "",
          lead_source: "Poster",
          lead_source_detail: "",
          target_protein: 0,
          target_carbs: 0,
          target_fat: 0,
          target_fiber: 0,
          target_calories: 0,
          split_mode: "equal",
          custom_meal_targets: {},
          plan_type: "trial",
          duration_days: 6,
          schedule: "mon_to_sat",
          meals: [],
          scaled_menu: [],
          avg_food_per_box: 0,
          product_cost_per_box: 20,
          profit_per_box: 100,
          delivery_cost_per_box: 8,
          discount_type: "none",
          discount_value: 0,
          discount_amount: 0,
          final_total_price: 1500,
          status: "new",
          converted_client_id: null,
          created_at: `${date}T10:00:00.000Z`,
        },
      ],
      expenses: [
        {
          id: "ex1",
          txn_id: "EXP-1",
          account: "food",
          category: "Chicken",
          party: "Market",
          item_name: "Chicken Breast",
          description: "",
          quantity: 2,
          unit: "kg",
          amount: 450,
          expense_date: date,
          notes: "",
          uses_reserve: false,
          status: "active",
          removed_reason: null,
          created_at: `${date}T08:00:00.000Z`,
        },
        {
          id: "ex2",
          txn_id: "EXP-2",
          account: "product",
          category: "Meal Boxes",
          party: "PackCo",
          item_name: "Boxes",
          description: "",
          quantity: 50,
          unit: "pcs",
          amount: 150,
          expense_date: date,
          notes: "",
          uses_reserve: false,
          status: "active",
          removed_reason: null,
          created_at: `${date}T08:30:00.000Z`,
        },
      ],
      paymentEntries: [
        {
          id: "pe1",
          payment_id: "p1",
          txn_id: "TXN-1",
          amount: 4000,
          paid_on: date,
          method: "UPI",
          notes: "",
          created_at: `${date}T09:15:00.000Z`,
        },
      ],
      paymentAllocations: [
        {
          id: "pa1",
          payment_id: "p1",
          payment_entry_id: "pe1",
          txn_id: "TXN-1",
          boxes: 12,
          product_amount: 240,
          delivery_amount: 160,
          profit_amount: 1200,
          food_total_amount: 2400,
          food_open_amount: 1700,
          food_reserve_amount: 700,
          allocation_date: date,
          active: true,
          created_at: `${date}T09:15:00.000Z`,
        },
      ],
    });

    const summary = computeEodSummary(data, date);
    expect(summary.eodUnlocked).toBe(true);
    expect(summary.deliveredTotal).toBe(2);
    expect(summary.deliveredBreakfast).toBe(1);
    expect(summary.deliveredLunch).toBe(1);
    expect(summary.deliveredDinner).toBe(0);
    expect(summary.newEnquiriesToday).toBe(1);
    expect(summary.packageConversionsToday).toBe(1);
    expect(summary.yesterdayPackagesConvertedToday).toBe(1);
    expect(summary.paymentsReceivedToday).toBe(4000);
    expect(summary.paymentFoodBreakdown).toBe(2400);
    expect(summary.paymentProfitBreakdown).toBe(1200);
    expect(summary.paymentDeliveryBreakdown).toBe(160);
    expect(summary.paymentPackagingBreakdown).toBe(240);

    // Cumulative profit = 31000 -> Stage 1 (25k) Completed, Stage 2 (35k) Processing (4k remaining), Stage 3-5 Upcoming
    expect(summary.milestones.map((m) => m.status)).toEqual([
      "completed",
      "processing",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
    expect(summary.milestones[1].remaining).toBe(4000);

    expect(summary.whatsappText).toContain("*EOD - 16-11-2026*");
    expect(summary.whatsappText).toContain("*1. Delivered Boxes (2 Total)*");
    expect(summary.whatsappText).toContain("Yesterday (15-11-2026 → Converted Today): 0 Trials | 1 Packages");
    expect(summary.whatsappText).toContain("Total Payment Received Today:");
    expect(summary.whatsappText).toContain("Stage 1 (₹25,000.00): Completed ✓");
    expect(summary.whatsappText).toContain("Stage 2 (₹35,000.00 · +₹10k): Processing");
  });

  it("renders StickerCard with top-left FuelBox logo, NO veg/non-veg square dot indicator, and NO customer phone number", () => {
    const monLunch = getMasterMeal("Monday", "lunch"); // Contains Chicken & Egg
    const scaled = scaleMealToTarget(monLunch, { protein: 45, calories: 700 }, "Weight Loss");

    const html = renderToStaticMarkup(
      React.createElement(StickerCard, {
        customerName: "Vikram",
        phone: "9999988888",
        goal: "Weight Loss",
        meal: scaled,
      })
    );

    // Top-left brand logo (uploaded sticker emblem) present next to THE FUELBOX
    expect(html).toContain("sticker-logo.png");
    expect(html).toContain('alt="The FuelBox"');
    expect(html).toContain("THE FUELBOX");
    // Veg/Non-veg square indicator removed
    expect(html).not.toContain("border-[#196b3b]");
    expect(html).not.toContain("bg-[#196b3b]");
    expect(html).not.toContain("#9e2a2b");
    // Customer phone must NOT appear anywhere on sticker
    expect(html).not.toContain("9999988888");
  });

  it("resolves today's sticker publish states from dailyStickerPublishes or checklist snapshot fallback", () => {
    const fromTable = buildBaseTfbData({
      dailyStickerPublishes: [
        {
          publish_date: "2026-12-31",
          breakfast: { status: "saved", published: true },
          lunch: { status: "no_update", published: true },
          dinner: { status: "hidden", published: false },
        },
      ],
    });
    expect(getStickerPublishForDate(fromTable, "2026-12-31").breakfast).toEqual({
      status: "saved",
      published: true,
    });
    expect(getStickerPublishForDate(fromTable, "2026-12-31").lunch).toEqual({
      status: "no_update",
      published: true,
    });
    expect(getStickerPublishForDate(fromTable, "2026-12-31").dinner).toEqual({
      status: "hidden",
      published: false,
    });

    const fromFallback = buildBaseTfbData({
      dailyChecklists: [
        {
          date: "2026-12-31",
          meals_updated: false,
          food_expense_checked: false,
          food_no_expense: false,
          product_expense_checked: false,
          product_no_expense: false,
          closed_at: null,
          report_snapshot: {
            date: "2026-12-31",
            scheduledTotal: 0,
            deliveredBreakfast: 0,
            deliveredLunch: 0,
            deliveredDinner: 0,
            deliveredTotal: 0,
            foodExpense: 0,
            productExpense: 0,
            paymentsCollected: 0,
            newEnquiries: 0,
            trialConversions: 0,
            packageConversions: 0,
            stickerPublishes: {
              breakfast: { status: "saved", published: false },
            },
          },
        },
      ],
    });
    expect(getStickerPublishForDate(fromFallback, "2026-12-31").breakfast).toEqual({
      status: "saved",
      published: false,
    });
  });
});
