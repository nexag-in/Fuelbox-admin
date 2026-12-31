export type FinAccount = "food" | "kitchen" | "product" | "delivery" | "profit";

export const KITCHEN_CATEGORIES = [
  "Gas & Fuel",
  "Electricity & Water",
  "Utensils & Equipment",
  "Cleaning & Hygiene",
  "Kitchen Maintenance",
  "Other Kitchen",
] as const;

export const PROFIT_CATEGORIES = [
  "Food Material",
  "Product Material",
  "Salary",
  "Shop Rent",
  "₹5 Lakh EMI",
  "Business Upgrade",
  "Canzo Development",
  "Other Expenses",
] as const;

export function isProfitLinkedExpenseFor(
  e: { account: FinAccount; category: string },
  targetAccount: "food" | "product"
): boolean {
  return (
    e.account === "profit" &&
    (targetAccount === "food"
      ? e.category === "Food Material"
      : e.category === "Product Material")
  );
}

export const FOOD_CATEGORIES = [
  "Chicken",
  "Paneer",
  "Soya",
  "Fruits",
  "Vegetables",
  "Eggs",
  "Chapathi",
  "Dry Channa & Oats",
  "Others",
] as const;

export const PRODUCT_CATEGORIES = [
  "Meal Boxes",
  "Stickers & Labels",
  "Cutlery & Bags",
  "Packaging Supplies",
  "Other Packaging",
] as const;

export const DELIVERY_CATEGORIES = [
  "Delivery Partner Payout",
  "Fuel Allowance",
  "Route Bonus",
  "Other Delivery",
] as const;

export const PAYMENT_METHODS = [
  "UPI",
  "Cash",
  "Bank Transfer",
  "Card",
  "Cheque",
] as const;

export interface AllocationSettings {
  productPerBox: number;
  deliveryPerBox: number;
  kitchenPerBox: number;
  profitPerBox1Meal: number;
  profitPerBox2Meals: number;
  profitPerBox3Meals: number;
  foodOpenPct: number; // default 70
  foodReservePct: number; // default 30
  autoExpireHours: number; // default 24 (up to 72)
}

export const DEFAULT_ALLOCATION_SETTINGS: AllocationSettings = {
  productPerBox: 20,
  deliveryPerBox: 8,
  kitchenPerBox: 5,
  profitPerBox1Meal: 100,
  profitPerBox2Meals: 100,
  profitPerBox3Meals: 100,
  foodOpenPct: 70,
  foodReservePct: 30,
  autoExpireHours: 24,
};

export function defaultProfitPerBox(mealCount: number, settings: AllocationSettings): number {
  if (mealCount <= 1) return settings.profitPerBox1Meal;
  if (mealCount === 2) return settings.profitPerBox2Meals;
  return settings.profitPerBox3Meals;
}

export interface PaymentSplitInput {
  amountPaid: number;
  totalBoxes: number;
  productRate: number;
  deliveryRate: number;
  kitchenRate?: number;
  profitRate: number;
  foodOpenPct: number; // e.g. 70
  foodReservePct: number; // e.g. 30
  priorProductAllocated?: number;
  priorDeliveryAllocated?: number;
  priorKitchenAllocated?: number;
  priorProfitAllocated?: number;
}

export interface PaymentSplitResult {
  productAmount: number;
  deliveryAmount: number;
  kitchenAmount: number;
  profitAmount: number;
  foodTotalAmount: number;
  foodOpenAmount: number;
  foodReserveAmount: number;
  insufficientForFixedCosts: boolean;
}

export interface CustomAllocationOverride {
  productAmount: number;
  deliveryAmount: number;
  kitchenAmount?: number;
  profitAmount: number;
  foodOpenAmount: number;
  foodReserveAmount: number;
}

export function resolvePaymentSplit(
  autoSplit: PaymentSplitResult,
  override?: CustomAllocationOverride | null
): PaymentSplitResult {
  if (!override) return autoSplit;
  const productAmount = round2(Math.max(0, override.productAmount));
  const deliveryAmount = round2(Math.max(0, override.deliveryAmount));
  const kitchenAmount = round2(
    Math.max(0, override.kitchenAmount ?? autoSplit.kitchenAmount)
  );
  const profitAmount = round2(Math.max(0, override.profitAmount));
  const foodOpenAmount = round2(Math.max(0, override.foodOpenAmount));
  const foodReserveAmount = round2(Math.max(0, override.foodReserveAmount));
  const foodTotalAmount = round2(foodOpenAmount + foodReserveAmount);
  return {
    productAmount,
    deliveryAmount,
    kitchenAmount,
    profitAmount,
    foodTotalAmount,
    foodOpenAmount,
    foodReserveAmount,
    insufficientForFixedCosts: autoSplit.insufficientForFixedCosts,
  };
}

/**
 * Waterfall + 70/30 Food Split Engine:
 * 1. Product Cost (₹20 × boxes) -> Product Dashboard
 * 2. Delivery Cost (₹8 × boxes) -> Delivery Dashboard
 * 3. Kitchen Cost (₹5 × boxes) -> Kitchen Finance Ledger
 * 4. Profit (₹100/80/70 × boxes) -> Profit Dashboard
 * 5. Remaining Food Material Cost -> split 70% Open Budget / 30% Locked Reserve (editable ratio).
 */
export function calculatePaymentSplit(input: PaymentSplitInput): PaymentSplitResult {
  let rem = Math.max(0, input.amountPaid);

  const productCap = Math.max(
    0,
    input.totalBoxes * input.productRate - (input.priorProductAllocated ?? 0)
  );
  const deliveryCap = Math.max(
    0,
    input.totalBoxes * input.deliveryRate - (input.priorDeliveryAllocated ?? 0)
  );
  const kitchenCap = Math.max(
    0,
    input.totalBoxes * (input.kitchenRate ?? 0) - (input.priorKitchenAllocated ?? 0)
  );
  const profitCap = Math.max(
    0,
    input.totalBoxes * input.profitRate - (input.priorProfitAllocated ?? 0)
  );

  const productAmount = round2(Math.min(rem, productCap));
  rem = round2(rem - productAmount);

  const deliveryAmount = round2(Math.min(rem, deliveryCap));
  rem = round2(rem - deliveryAmount);

  const kitchenAmount = round2(Math.min(rem, kitchenCap));
  rem = round2(rem - kitchenAmount);

  const profitAmount = round2(Math.min(rem, profitCap));
  rem = round2(rem - profitAmount);

  const foodTotalAmount = round2(Math.max(0, rem));
  const openRatio = Math.max(0, Math.min(100, input.foodOpenPct)) / 100;
  const foodOpenAmount = round2(foodTotalAmount * openRatio);
  const foodReserveAmount = round2(foodTotalAmount - foodOpenAmount);

  const insufficientForFixedCosts =
    productAmount < productCap ||
    deliveryAmount < deliveryCap ||
    kitchenAmount < kitchenCap ||
    profitAmount < profitCap;

  return {
    productAmount,
    deliveryAmount,
    kitchenAmount,
    profitAmount,
    foodTotalAmount,
    foodOpenAmount,
    foodReserveAmount,
    insufficientForFixedCosts,
  };
}

export function rupee(n: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
