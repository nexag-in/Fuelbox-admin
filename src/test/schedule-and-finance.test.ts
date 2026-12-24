import { describe, expect, it } from "vitest";
import {
  calculatePaymentSplit,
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
import {
  buildPlanDays,
  carryForwardDate,
  computeEndDate,
  endWithCarry,
  kitchenMealsForDay,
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
});
