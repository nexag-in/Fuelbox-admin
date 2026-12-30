import { isProfitLinkedExpenseFor, rupee } from "./finance";
import type { MealType } from "./master-menu";
import {
  addDays,
  buildSubscriptionPlanDays,
  ddmmyyyy,
  type MealName,
} from "./schedule";
import type {
  ClientRecord,
  SubscriptionRecord,
  TfbData,
} from "./supabase-data";

export interface DailyDeliveryItem {
  client: ClientRecord;
  sub: SubscriptionRecord;
  meal: MealName;
  mealType: MealType;
  time: string;
  status: "delivered" | "upcoming" | "skipped" | "rejected";
  carry: boolean;
  plannedBoxes: number;
  deliveredBoxes: number;
}

export interface ProfitMilestoneStage {
  stage: number;
  label: string;
  target: number;
  incrementNote: string;
  status: "completed" | "processing" | "upcoming";
  remaining: number;
}

export interface EodSummaryResult {
  date: string;
  yesterday: string;
  activeDeliveries: DailyDeliveryItem[];
  pendingMealsCount: number;
  allMealsUpdated: boolean;
  foodExpenseDone: boolean;
  foodNoExpenseMarked: boolean;
  eodUnlocked: boolean;
  deliveredBreakfast: number;
  deliveredLunch: number;
  deliveredDinner: number;
  deliveredTotal: number;
  foodExpenseToday: number;
  foodRemainingOpen: number;
  foodRemainingReserve: number;
  deliveryExpenseToday: number;
  deliveryRemaining: number;
  packagingExpenseToday: number;
  packagingRemaining: number;
  newEnquiriesToday: number;
  trialConversionsToday: number;
  packageConversionsToday: number;
  yesterdayEnquiriesCount: number;
  yesterdayTrialsConvertedToday: number;
  yesterdayPackagesConvertedToday: number;
  paymentsReceivedToday: number;
  paymentFoodBreakdown: number;
  paymentProfitBreakdown: number;
  paymentDeliveryBreakdown: number;
  paymentPackagingBreakdown: number;
  cumulativeProfit: number;
  milestones: ProfitMilestoneStage[];
  whatsappText: string;
}

const PROFIT_MILESTONES: { stage: number; target: number; incrementNote: string }[] = [
  { stage: 1, target: 25_000, incrementNote: "Stage 1" },
  { stage: 2, target: 35_000, incrementNote: "+₹10k" },
  { stage: 3, target: 55_000, incrementNote: "+₹20k" },
  { stage: 4, target: 75_000, incrementNote: "+₹20k" },
  { stage: 5, target: 100_000, incrementNote: "+₹25k" },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getActiveDeliveriesForDate(
  data: TfbData,
  date: string
): DailyDeliveryItem[] {
  const rows: DailyDeliveryItem[] = [];
  for (const client of data.clients) {
    if (client.status !== "active") continue;
    const subs = data.subscriptions.filter(
      (s) => s.client_id === client.id && s.status === "active"
    );
    for (const sub of subs) {
      const subLogs = data.mealLogs.filter((l) => l.subscription_id === sub.id);
      const days = buildSubscriptionPlanDays(sub, subLogs);
      const day = days.find((d) => d.date === date);
      if (!day) continue;

      for (const m of day.meals) {
        if (m.plannedBoxes <= 0) continue;
        const slot = sub.meals.find((s) => s.meal === m.meal);
        rows.push({
          client,
          sub,
          meal: m.meal,
          mealType: m.mealType,
          time: slot?.time || "—",
          status: m.status,
          carry: day.carry,
          plannedBoxes: m.plannedBoxes,
          deliveredBoxes: m.deliveredBoxes,
        });
      }
    }
  }
  return rows;
}

export function computeEodSummary(data: TfbData, date: string): EodSummaryResult {
  const yesterday = addDays(date, -1);
  const activeDeliveries = getActiveDeliveriesForDate(data, date);
  const pendingMealsCount = activeDeliveries.filter(
    (r) => r.status === "upcoming"
  ).length;
  const allMealsUpdated = pendingMealsCount === 0;

  const activeExpensesToday = data.expenses.filter(
    (e) => e.status === "active" && e.expense_date === date
  );
  const foodExps = activeExpensesToday.filter(
    (e) =>
      e.account === "food" || isProfitLinkedExpenseFor(e, "food")
  );
  const delExps = activeExpensesToday.filter((e) => e.account === "delivery");
  const prodExps = activeExpensesToday.filter(
    (e) =>
      e.account === "product" || isProfitLinkedExpenseFor(e, "product")
  );

  const checklist = data.dailyChecklists.find((c) => c.date === date);
  const foodNoExpenseMarked = Boolean(checklist?.food_no_expense);
  const foodExpenseDone = foodExps.length > 0 || foodNoExpenseMarked;
  const eodUnlocked = allMealsUpdated && foodExpenseDone;

  const deliveredBreakfast = activeDeliveries
    .filter((r) => r.mealType === "breakfast" && r.status === "delivered")
    .reduce((sum, r) => sum + r.deliveredBoxes, 0);
  const deliveredLunch = activeDeliveries
    .filter((r) => r.mealType === "lunch" && r.status === "delivered")
    .reduce((sum, r) => sum + r.deliveredBoxes, 0);
  const deliveredDinner = activeDeliveries
    .filter((r) => r.mealType === "dinner" && r.status === "delivered")
    .reduce((sum, r) => sum + r.deliveredBoxes, 0);
  const deliveredTotal = deliveredBreakfast + deliveredLunch + deliveredDinner;

  const foodExpenseToday = round2(foodExps.reduce((s, e) => s + e.amount, 0));
  const deliveryExpenseToday = round2(delExps.reduce((s, e) => s + e.amount, 0));
  const packagingExpenseToday = round2(prodExps.reduce((s, e) => s + e.amount, 0));

  const foodRemainingOpen = data.accountSummaries.foodOpen.balance;
  const foodRemainingReserve = data.accountSummaries.foodReserve.lockedBalance;
  const deliveryRemaining = data.accountSummaries.delivery.balance;
  const packagingRemaining = data.accountSummaries.product.balance;

  const newEnquiriesToday = data.enquiries.filter(
    (e) => e.created_at.slice(0, 10) === date
  ).length;
  const trialConversionsToday = data.subscriptions.filter(
    (s) => s.type === "trial" && s.created_at.slice(0, 10) === date
  ).length;
  const packageConversionsToday = data.subscriptions.filter(
    (s) => s.type === "package" && s.created_at.slice(0, 10) === date
  ).length;

  const yesterdayEnqs = data.enquiries.filter(
    (e) => e.created_at.slice(0, 10) === yesterday
  );
  const yestEnqIds = new Set(yesterdayEnqs.map((e) => e.id));
  const yestClientIds = new Set(
    data.clients
      .filter((c) => c.enquiry_id && yestEnqIds.has(c.enquiry_id))
      .map((c) => c.id)
  );
  const yesterdayTrialsConvertedToday = data.subscriptions.filter(
    (s) =>
      yestClientIds.has(s.client_id) &&
      s.type === "trial" &&
      s.created_at.slice(0, 10) === date
  ).length;
  const yesterdayPackagesConvertedToday = data.subscriptions.filter(
    (s) =>
      yestClientIds.has(s.client_id) &&
      s.type === "package" &&
      s.created_at.slice(0, 10) === date
  ).length;

  const paymentsReceivedToday = round2(
    data.paymentEntries
      .filter((pe) => pe.paid_on === date)
      .reduce((s, pe) => s + pe.amount, 0)
  );
  const allocsToday = data.paymentAllocations.filter(
    (a) => a.active && a.allocation_date === date
  );
  const paymentFoodBreakdown = round2(
    allocsToday.reduce((s, a) => s + a.food_total_amount, 0)
  );
  const paymentProfitBreakdown = round2(
    allocsToday.reduce((s, a) => s + a.profit_amount, 0)
  );
  const paymentDeliveryBreakdown = round2(
    allocsToday.reduce((s, a) => s + a.delivery_amount, 0)
  );
  const paymentPackagingBreakdown = round2(
    allocsToday.reduce((s, a) => s + a.product_amount, 0)
  );

  const prof = data.accountSummaries.profit;
  const cumulativeProfit = round2(
    (prof.opening || 0) + prof.allocated + prof.manualIncome
  );

  let foundProcessing = false;
  const milestones: ProfitMilestoneStage[] = PROFIT_MILESTONES.map((st) => {
    if (cumulativeProfit >= st.target) {
      return {
        stage: st.stage,
        label: `Stage ${st.stage}`,
        target: st.target,
        incrementNote: st.incrementNote,
        status: "completed",
        remaining: 0,
      };
    }
    const status: ProfitMilestoneStage["status"] = !foundProcessing
      ? "processing"
      : "upcoming";
    foundProcessing = true;
    return {
      stage: st.stage,
      label: `Stage ${st.stage}`,
      target: st.target,
      incrementNote: st.incrementNote,
      status,
      remaining: round2(st.target - cumulativeProfit),
    };
  });

  const milestoneLines = milestones.map((m) => {
    if (m.status === "completed") {
      return `• Stage ${m.stage} (${rupee(m.target)}): Completed ✓`;
    }
    if (m.status === "processing") {
      return `• Stage ${m.stage} (${rupee(m.target)} · ${m.incrementNote}): Processing (${rupee(m.remaining)} remaining)`;
    }
    return `• Stage ${m.stage} (${rupee(m.target)} · ${m.incrementNote}): Upcoming`;
  });

  const whatsappText = `*EOD - ${ddmmyyyy(date)}*

*1. Delivered Boxes (${deliveredTotal} Total)*
• Breakfast: ${deliveredBreakfast}
• Lunch: ${deliveredLunch}
• Dinner: ${deliveredDinner}

*2. Today's Expenses & Balances*
• Food Expense Today: ${foodExpenseToday > 0 ? rupee(foodExpenseToday) : "₹0 (No Expense Today)"} | Remaining Balance: ${rupee(foodRemainingOpen)} (Open) / ${rupee(foodRemainingReserve)} (Locked)
${deliveryExpenseToday > 0 ? `• Delivery Expense Today: ${rupee(deliveryExpenseToday)} | Remaining Balance: ${rupee(deliveryRemaining)}` : `• Delivery Expense Today: ₹0 | Remaining Balance: ${rupee(deliveryRemaining)}`}
${packagingExpenseToday > 0 ? `• Packaging Expense Today: ${rupee(packagingExpenseToday)} | Remaining Balance: ${rupee(packagingRemaining)}` : `• Packaging Expense Today: ₹0 | Remaining Balance: ${rupee(packagingRemaining)}`}

*3. Sales & Conversions*
• Today (${ddmmyyyy(date)}): ${newEnquiriesToday} New Enquiries | ${trialConversionsToday} Trials | ${packageConversionsToday} Packages
• Yesterday (${ddmmyyyy(yesterday)} → Converted Today): ${yesterdayTrialsConvertedToday} Trials | ${yesterdayPackagesConvertedToday} Packages (of ${yesterdayEnqs.length} Enquiries)

*4. Overall Payment Summary*
• Total Payment Received Today: ${rupee(paymentsReceivedToday)}
  - Food Material Cost: ${rupee(paymentFoodBreakdown)}
  - Profit: ${rupee(paymentProfitBreakdown)}
  - Delivery: ${rupee(paymentDeliveryBreakdown)}
  - Packaging: ${rupee(paymentPackagingBreakdown)}

*5. Profit Milestones (Current Cumulative: ${rupee(cumulativeProfit)})*
${milestoneLines.join("\n")}`;

  return {
    date,
    yesterday,
    activeDeliveries,
    pendingMealsCount,
    allMealsUpdated,
    foodExpenseDone,
    foodNoExpenseMarked,
    eodUnlocked,
    deliveredBreakfast,
    deliveredLunch,
    deliveredDinner,
    deliveredTotal,
    foodExpenseToday,
    foodRemainingOpen,
    foodRemainingReserve,
    deliveryExpenseToday,
    deliveryRemaining,
    packagingExpenseToday,
    packagingRemaining,
    newEnquiriesToday,
    trialConversionsToday,
    packageConversionsToday,
    yesterdayEnquiriesCount: yesterdayEnqs.length,
    yesterdayTrialsConvertedToday,
    yesterdayPackagesConvertedToday,
    paymentsReceivedToday,
    paymentFoodBreakdown,
    paymentProfitBreakdown,
    paymentDeliveryBreakdown,
    paymentPackagingBreakdown,
    cumulativeProfit,
    milestones,
    whatsappText,
  };
}
