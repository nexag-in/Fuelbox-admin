import { describe, expect, it } from "vitest";
import {
  normalizeLoginEmail,
  ROLE_BY_EMAIL,
  ROLE_CONFIG,
  ROLE_CREDENTIALS,
} from "../config/auth";
import { computeAccountSummaries } from "../lib/supabase-data";

describe("6-Role Auth Config & Zero-Demo Financial Baseline", () => {
  it("defines 6 strictly isolated role credentials with unique emails and home paths", () => {
    expect(ROLE_CREDENTIALS).toHaveLength(6);
    const emails = new Set(ROLE_CREDENTIALS.map((r) => r.email));
    const homes = new Set(ROLE_CREDENTIALS.map((r) => r.homePath));
    expect(emails.size).toBe(6);
    expect(homes.size).toBe(6);

    expect(ROLE_CONFIG.admin.homePath).toBe("/admin");
    expect(ROLE_CONFIG.sales.homePath).toBe("/sales");
    expect(ROLE_CONFIG.kitchen.homePath).toBe("/kitchen");
    expect(ROLE_CONFIG.product.homePath).toBe("/product");
    expect(ROLE_CONFIG.delivery.homePath).toBe("/delivery");
    expect(ROLE_CONFIG.finance.homePath).toBe("/profit");

    expect(normalizeLoginEmail("kitchen")).toBe("kitchen@tfb.in");
    expect(ROLE_BY_EMAIL["finance@tfb.in"].role).toBe("finance");
  });

  it("computes zero balances when Supabase has no demo data", () => {
    const summaries = computeAccountSummaries({
      openingBalances: {
        food_open: 0,
        food_reserve: 0,
        product: 0,
        delivery: 0,
        profit: 0,
      },
      paymentAllocations: [],
      expenses: [],
      unlockRequests: [],
      manualIncome: [],
    });

    expect(summaries.product.balance).toBe(0);
    expect(summaries.delivery.balance).toBe(0);
    expect(summaries.profit.balance).toBe(0);
    expect(summaries.foodOpen.balance).toBe(0);
    expect(summaries.foodReserve.lockedBalance).toBe(0);
  });
});
