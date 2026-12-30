import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  normalizeLoginEmail,
  ROLE_BY_EMAIL,
  ROLE_CONFIG,
  type TfbRole,
} from "@/config/auth";
import { isSupabaseConfigured, supabase } from "@/integrations/supabase/client";
import {
  calculatePaymentSplit,
  DEFAULT_ALLOCATION_SETTINGS,
  defaultProfitPerBox,
  resolvePaymentSplit,
  type AllocationSettings,
  type CustomAllocationOverride,
  type FinAccount,
} from "./finance";
import {
  getStandardIngredientPerUnit,
  MASTER_MENU,
  STANDARD_INGREDIENT_NUTRITION,
  sumIngredientsMacros,
  type DayOfWeek,
  type MasterMeal,
  type MealType,
  type MenuIngredient,
} from "./master-menu";
import {
  buildManualFixedSixDayMenu,
  type ScaledMeal,
} from "./scaling";
import {
  buildPlanDays,
  buildSubscriptionPlanDays,
  carryForwardDate,
  computeEndDate,
  dailyPlannedBoxes,
  ddmmyyyy,
  endWithCarry,
  slotBoxCount,
  todayISO,
  type MealLogRecord,
  type MealName,
  type MealSlot,
  type Schedule,
} from "./schedule";

export interface StaffSession {
  userId: string;
  email: string;
  role: TfbRole;
  displayName: string;
  roleLabel: string;
  homePath: string;
}

export interface EnquiryRecord {
  id: string;
  name: string;
  phone: string;
  address: string;
  height_cm: number | null;
  weight_kg: number | null;
  goal: string;
  activity: string;
  lead_source: string;
  lead_source_detail: string;
  target_protein: number;
  target_carbs: number;
  target_fat: number;
  target_fiber: number;
  target_calories: number;
  split_mode: string;
  custom_meal_targets: Record<string, any>;
  plan_type: "trial" | "package";
  duration_days: number;
  schedule: Schedule;
  meals: MealSlot[];
  scaled_menu: ScaledMeal[];
  avg_food_per_box: number;
  product_cost_per_box: number;
  profit_per_box: number;
  delivery_cost_per_box: number;
  discount_type: "none" | "percent" | "flat";
  discount_value: number;
  discount_amount: number;
  final_total_price: number;
  status: "new" | "quoted" | "converted";
  converted_client_id: string | null;
  created_at: string;
}

export interface ClientRecord {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  height_cm: number | null;
  weight_kg: number | null;
  goal: string;
  activity: string;
  lead_source: string;
  lead_source_detail: string;
  diet_preference?: string;
  portal_password_updated_at?: string | null;
  status: "active" | "inactive";
  enquiry_id: string | null;
  created_at: string;
}

export interface SkipRequestRecord {
  id: string;
  client_id: string;
  subscription_id: string;
  skip_date: string;
  meals: string[];
  initiated_by: "client" | "admin";
  status: "pending_admin" | "pending_client" | "confirmed" | "rejected";
  reason: string;
  admin_note: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface SubscriptionRecord {
  id: string;
  client_id: string;
  type: "trial" | "package";
  goal: string;
  meals: MealSlot[];
  schedule: Schedule;
  start_date: string;
  duration_days: number;
  base_end_date: string;
  end_date: string;
  status: "active" | "converted" | "expired";
  converted_from: string | null;
  target_macros: Record<string, any>;
  scaled_menu: ScaledMeal[];
  package_amount: number;
  product_rate: number;
  delivery_rate: number;
  profit_rate: number;
  notes: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  txn_id: string;
  client_id: string;
  subscription_id: string | null;
  kind: "trial" | "package" | "balance";
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  balance_due_date: string | null;
  method: string;
  payment_date: string;
  status: "active" | "removed";
  removed_reason: string | null;
  notes: string;
  created_at: string;
}

export interface PaymentEntryRecord {
  id: string;
  payment_id: string;
  txn_id: string;
  amount: number;
  paid_on: string;
  method: string;
  notes: string;
  created_at: string;
}

export interface PaymentAllocationRecord {
  id: string;
  payment_id: string;
  payment_entry_id: string | null;
  txn_id: string;
  boxes: number;
  product_amount: number;
  delivery_amount: number;
  profit_amount: number;
  food_total_amount: number;
  food_open_amount: number;
  food_reserve_amount: number;
  allocation_date: string;
  active: boolean;
  created_at: string;
}

export interface UnlockRequestRecord {
  id: string;
  requested_by: string;
  amount: number;
  category: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ExpenseRecord {
  id: string;
  txn_id: string;
  account: FinAccount;
  category: string;
  party: string;
  item_name: string;
  description: string;
  quantity: number | null;
  unit: string;
  amount: number;
  expense_date: string;
  notes: string;
  uses_reserve: boolean;
  status: "active" | "removed";
  removed_reason: string | null;
  created_at: string;
}

export interface ManualIncomeRecord {
  id: string;
  kind: "receivable" | "received";
  party: string;
  description: string;
  expected_amount: number;
  received_amount: number;
  entry_date: string;
  notes: string;
  status: "active" | "removed";
  removed_reason: string | null;
  created_at: string;
}

export interface DailyChecklistRecord {
  date: string;
  meals_updated: boolean;
  food_expense_checked: boolean;
  food_no_expense: boolean;
  product_expense_checked: boolean;
  product_no_expense: boolean;
  closed_at: string | null;
  report_snapshot: {
    date: string;
    scheduledTotal: number;
    deliveredBreakfast: number;
    deliveredLunch: number;
    deliveredDinner: number;
    deliveredTotal: number;
    foodExpense: number;
    productExpense: number;
    paymentsCollected: number;
    newEnquiries: number;
    trialConversions: number;
    packageConversions: number;
  } | null;
}

export interface AuditLogRecord {
  id: number;
  client_id: string | null;
  client_code: string | null;
  actor: string;
  action: string;
  entity: string;
  entity_id: string | null;
  details: string;
  created_at: string;
}

export interface TfbData {
  settings: AllocationSettings;
  openingBalances: Record<string, number>;
  foodItems: {
    id: string;
    name: string;
    unit: string;
    cost_per_unit: number;
    cost_label: string;
    macro_role: string;
  }[];
  masterMenu: MasterMeal[];
  enquiries: EnquiryRecord[];
  clients: ClientRecord[];
  subscriptions: SubscriptionRecord[];
  mealLogs: MealLogRecord[];
  payments: PaymentRecord[];
  paymentEntries: PaymentEntryRecord[];
  paymentAllocations: PaymentAllocationRecord[];
  unlockRequests: UnlockRequestRecord[];
  expenses: ExpenseRecord[];
  manualIncome: ManualIncomeRecord[];
  dailyChecklists: DailyChecklistRecord[];
  auditLogs: AuditLogRecord[];
  skipRequests?: SkipRequestRecord[];
  accountSummaries: {
    product: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
    delivery: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
    profit: { opening: number; allocated: number; manualIncome: number; expenses: number; balance: number; purchases: number };
    foodOpen: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
    foodReserve: {
      opening: number;
      allocated: number;
      unlockedTotal: number;
      reserveExpenses: number;
      unlockedAvailable: number;
      lockedBalance: number;
    };
  };
}

// ==================== AUTH & SESSION ====================

export async function loadStaffSession(): Promise<StaffSession | null> {
  if (!isSupabaseConfigured) return null;
  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes.user;
  if (!user) return null;

  const { data: roleRow } = await supabase
    .from("user_roles")
    .select("role, display_name, email")
    .eq("user_id", user.id)
    .maybeSingle();

  const email = (roleRow?.email || user.email || "").toLowerCase();
  const mappedByEmail = ROLE_BY_EMAIL[email];
  const role = (roleRow?.role as TfbRole | undefined) ?? mappedByEmail?.role;
  if (!role || !ROLE_CONFIG[role]) return null;

  const cfg = ROLE_CONFIG[role];
  return {
    userId: user.id,
    email,
    role,
    displayName: roleRow?.display_name || cfg.displayName,
    roleLabel: cfg.roleLabel,
    homePath: cfg.homePath,
  };
}

export async function signInStaff(loginInput: string, password: string): Promise<StaffSession> {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env first."
    );
  }
  const email = normalizeLoginEmail(loginInput);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(error.message);
  }
  const session = await loadStaffSession();
  if (!session) {
    await supabase.auth.signOut();
    throw new Error("No TFB role assigned to this account in user_roles.");
  }
  return session;
}

export function useStaffSession() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    let active = true;
    loadStaffSession()
      .then((s) => {
        if (active) {
          setSession(s);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      loadStaffSession().then((s) => {
        if (active) setSession(s);
        qc.invalidateQueries();
      });
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [qc]);

  return { session, loading };
}

// ==================== DATA FETCHING (SUPABASE ONLY, ZERO DEMO DATA) ====================

export async function fetchAllTfbData(): Promise<TfbData> {
  if (!isSupabaseConfigured) {
    throw new Error("Supabase environment variables are missing.");
  }

  const [
    settingsRes,
    openingRes,
    foodRes,
    menuCustRes,
    enqRes,
    clientsRes,
    subsRes,
    logsRes,
    paysRes,
    entriesRes,
    allocsRes,
    unlocksRes,
    expRes,
    incRes,
    checkRes,
    auditRes,
    skipReqRes,
  ] = await Promise.all([
    supabase.from("allocation_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("opening_balances").select("*"),
    supabase.from("food_items").select("*").order("name"),
    supabase.from("master_menu_custom").select("*"),
    supabase.from("enquiries").select("*").order("created_at", { ascending: false }),
    supabase.from("clients").select("id,code,name,phone,address,height_cm,weight_kg,goal,activity,lead_source,lead_source_detail,status,enquiry_id,created_at,diet_preference,portal_password_updated_at").order("code"),
    supabase.from("subscriptions").select("*").order("created_at", { ascending: false }),
    supabase.from("meal_logs").select("*").order("log_date"),
    supabase.from("payments").select("*").order("created_at", { ascending: false }),
    supabase.from("payment_entries").select("*").order("paid_on", { ascending: false }),
    supabase.from("payment_allocations").select("*").eq("active", true).order("allocation_date", { ascending: false }),
    supabase.from("reserve_unlock_requests").select("*").order("created_at", { ascending: false }),
    supabase.from("account_expenses").select("*").order("expense_date", { ascending: false }),
    supabase.from("manual_income").select("*").order("entry_date", { ascending: false }),
    supabase.from("daily_checklists").select("*").order("date", { ascending: false }),
    supabase.from("audit_logs").select("*").order("id", { ascending: false }).limit(300),
    supabase.from("skip_requests").select("*").order("created_at", { ascending: false }),
  ]);

  let finalClientsRes = clientsRes;
  if (
    finalClientsRes.error &&
    /column .* does not exist|PGRST204/i.test(finalClientsRes.error.message || "")
  ) {
    finalClientsRes = await supabase.from("clients").select("*").order("code");
  }

  const firstErr =
    settingsRes.error ||
    openingRes.error ||
    foodRes.error ||
    enqRes.error ||
    finalClientsRes.error ||
    subsRes.error ||
    logsRes.error ||
    paysRes.error ||
    expRes.error;
  if (firstErr) throw firstErr;

  const sRow = settingsRes.data;
  const settings: AllocationSettings = sRow
    ? {
        productPerBox: Number(sRow.product_per_box),
        deliveryPerBox: Number(sRow.delivery_per_box),
        profitPerBox1Meal: Number(sRow.profit_per_box_1_meal),
        profitPerBox2Meals: Number(sRow.profit_per_box_2_meals),
        profitPerBox3Meals: Number(sRow.profit_per_box_3_meals),
        foodOpenPct: Number(sRow.food_open_pct),
        foodReservePct: Number(sRow.food_reserve_pct),
        autoExpireHours: Number(sRow.auto_expire_hours),
      }
    : DEFAULT_ALLOCATION_SETTINGS;

  const openingBalances: Record<string, number> = {
    food_open: 0,
    food_reserve: 0,
    product: 0,
    delivery: 0,
    profit: 0,
  };
  for (const r of openingRes.data || []) {
    openingBalances[r.account] = Number(r.amount || 0);
  }

  const menuOverrides = menuCustRes.data || [];
  const masterMenu = MASTER_MENU.map((m) => {
    const ov = menuOverrides.find((o) => o.day === m.day && o.meal === m.meal);
    if (!ov) return m;
    const rawIngredients: MenuIngredient[] = Array.isArray(ov.ingredients_json)
      ? ov.ingredients_json
      : m.ingredients;
    const ingredients: MenuIngredient[] = rawIngredients.map((ing) => {
      const norm = (ing.name || "").trim().toLowerCase();
      const isKnownStd = STANDARD_INGREDIENT_NUTRITION.some(
        (s) => s.name.toLowerCase() === norm || s.aliases.includes(norm)
      );
      return isKnownStd
        ? { ...ing, ...getStandardIngredientPerUnit(ing.name, ing.unit) }
        : ing;
    });
    return {
      ...m,
      title: ov.title,
      baseCost: Number(ov.base_cost),
      ingredients,
      macros: sumIngredientsMacros(ingredients),
    };
  });

  const enquiries: EnquiryRecord[] = (enqRes.data || []).map((e: any) => ({
    ...e,
    avg_food_per_box: Number(e.avg_food_per_box),
    product_cost_per_box: Number(e.product_cost_per_box),
    profit_per_box: Number(e.profit_per_box),
    delivery_cost_per_box: Number(e.delivery_cost_per_box),
    discount_value: Number(e.discount_value),
    discount_amount: Number(e.discount_amount),
    final_total_price: Number(e.final_total_price),
  }));

  const clients: ClientRecord[] = (finalClientsRes.data || []).map((c: any) => {
    const { portal_password_hash: _omit, ...rest } = c;
    return rest as ClientRecord;
  });
  const subscriptions: SubscriptionRecord[] = (subsRes.data || []).map((s: any) => ({
    ...s,
    package_amount: Number(s.package_amount),
    product_rate: Number(s.product_rate),
    delivery_rate: Number(s.delivery_rate),
    profit_rate: Number(s.profit_rate),
  }));
  const mealLogs: MealLogRecord[] = logsRes.data || [];
  const payments: PaymentRecord[] = (paysRes.data || []).map((p: any) => ({
    ...p,
    total_amount: Number(p.total_amount),
    paid_amount: Number(p.paid_amount),
    balance_amount: Number(p.balance_amount),
  }));
  const paymentEntries: PaymentEntryRecord[] = (entriesRes.data || []).map((pe: any) => ({
    ...pe,
    amount: Number(pe.amount),
  }));
  const paymentAllocations: PaymentAllocationRecord[] = (allocsRes.data || []).map((a: any) => ({
    ...a,
    product_amount: Number(a.product_amount),
    delivery_amount: Number(a.delivery_amount),
    profit_amount: Number(a.profit_amount),
    food_total_amount: Number(a.food_total_amount),
    food_open_amount: Number(a.food_open_amount),
    food_reserve_amount: Number(a.food_reserve_amount),
  }));
  const unlockRequests: UnlockRequestRecord[] = (unlocksRes.data || []).map((u: any) => ({
    ...u,
    amount: Number(u.amount),
  }));
  const expenses: ExpenseRecord[] = (expRes.data || []).map((x: any) => ({
    ...x,
    quantity: x.quantity != null ? Number(x.quantity) : null,
    amount: Number(x.amount),
  }));
  const manualIncome: ManualIncomeRecord[] = (incRes.data || []).map((m: any) => ({
    ...m,
    expected_amount: Number(m.expected_amount),
    received_amount: Number(m.received_amount),
  }));
  const dailyChecklists: DailyChecklistRecord[] = checkRes.data || [];
  const auditLogs: AuditLogRecord[] = auditRes.data || [];
  const skipRequests: SkipRequestRecord[] = skipReqRes.error
    ? []
    : ((skipReqRes.data || []) as SkipRequestRecord[]);

  // Auto-Expire Check (24h–72h grace period without upgrade -> move client to inactive)
  await runAutoExpireCheck(clients, subscriptions, settings.autoExpireHours);

  const accountSummaries = computeAccountSummaries({
    openingBalances,
    paymentAllocations,
    expenses,
    unlockRequests,
    manualIncome,
  });

  return {
    settings,
    openingBalances,
    foodItems: (foodRes.data || []).map((f: any) => ({
      ...f,
      cost_per_unit: Number(f.cost_per_unit),
    })),
    masterMenu,
    enquiries,
    clients,
    subscriptions,
    mealLogs,
    payments,
    paymentEntries,
    paymentAllocations,
    unlockRequests,
    expenses,
    manualIncome,
    dailyChecklists,
    auditLogs,
    skipRequests,
    accountSummaries,
  };
}

export function useTfbData(enabled = true) {
  return useQuery<TfbData>({
    queryKey: ["tfb-data"],
    queryFn: fetchAllTfbData,
    enabled: enabled && isSupabaseConfigured,
    refetchInterval: 20_000,
  });
}

async function runAutoExpireCheck(
  clients: ClientRecord[],
  subscriptions: SubscriptionRecord[],
  autoExpireHours: number
) {
  const cutoffDate = new Date(Date.now() - autoExpireHours * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  for (const client of clients) {
    if (client.status !== "active") continue;
    const activeSubs = subscriptions.filter(
      (s) => s.client_id === client.id && s.status === "active"
    );
    if (activeSubs.length === 0) continue;

    const expiredIds = activeSubs
      .filter((s) => s.end_date < cutoffDate)
      .map((s) => s.id);
    if (expiredIds.length === 0) continue;

    await supabase
      .from("subscriptions")
      .update({ status: "expired" })
      .in("id", expiredIds);

    if (expiredIds.length === activeSubs.length) {
      await supabase
        .from("clients")
        .update({ status: "inactive" })
        .eq("id", client.id);
      client.status = "inactive";
      await logAudit(
        client.id,
        client.code,
        "Automation",
        "Auto-Moved to Inactive",
        "client",
        client.id,
        `Expired past ${autoExpireHours}h grace period without upgrade`
      );
    }
  }
}

export function computeAccountSummaries(params: {
  openingBalances: Record<string, number>;
  paymentAllocations: PaymentAllocationRecord[];
  expenses: ExpenseRecord[];
  unlockRequests: UnlockRequestRecord[];
  manualIncome: ManualIncomeRecord[];
}) {
  const sum = <T>(arr: T[], fn: (x: T) => number) =>
    round2(arr.reduce((s, x) => s + fn(x), 0));

  const activeAllocs = params.paymentAllocations.filter((a) => a.active);
  const activeExps = params.expenses.filter((e) => e.status === "active");
  const approvedUnlocks = params.unlockRequests.filter(
    (u) => u.status === "approved"
  );
  const activeManualRec = params.manualIncome.filter(
    (m) => m.status === "active" && m.kind === "received"
  );

  const prodExps = activeExps.filter((e) => e.account === "product");
  const prodAlloc = sum(activeAllocs, (a) => a.product_amount);
  const prodExp = sum(prodExps, (e) => e.amount);

  const delExps = activeExps.filter((e) => e.account === "delivery");
  const delAlloc = sum(activeAllocs, (a) => a.delivery_amount);
  const delExp = sum(delExps, (e) => e.amount);

  const profExps = activeExps.filter((e) => e.account === "profit");
  const profAlloc = sum(activeAllocs, (a) => a.profit_amount);
  const manualInc = sum(activeManualRec, (m) => m.received_amount);
  const profExp = sum(profExps, (e) => e.amount);

  const foodOpenExps = activeExps.filter(
    (e) => e.account === "food" && !e.uses_reserve
  );
  const foodOpenAlloc = sum(activeAllocs, (a) => a.food_open_amount);
  const foodOpenExp = sum(foodOpenExps, (e) => e.amount);

  const foodReserveExps = activeExps.filter(
    (e) => e.account === "food" && e.uses_reserve
  );
  const foodReserveAlloc = sum(activeAllocs, (a) => a.food_reserve_amount);
  const unlockedTotal = sum(approvedUnlocks, (u) => u.amount);
  const reserveExp = sum(foodReserveExps, (e) => e.amount);

  const o = params.openingBalances;
  return {
    product: {
      opening: o.product ?? 0,
      allocated: prodAlloc,
      expenses: prodExp,
      balance: round2((o.product ?? 0) + prodAlloc - prodExp),
      purchases: prodExps.length,
    },
    delivery: {
      opening: o.delivery ?? 0,
      allocated: delAlloc,
      expenses: delExp,
      balance: round2((o.delivery ?? 0) + delAlloc - delExp),
      purchases: delExps.length,
    },
    profit: {
      opening: o.profit ?? 0,
      allocated: profAlloc,
      manualIncome: manualInc,
      expenses: profExp,
      balance: round2((o.profit ?? 0) + profAlloc + manualInc - profExp),
      purchases: profExps.length,
    },
    foodOpen: {
      opening: o.food_open ?? 0,
      allocated: foodOpenAlloc,
      expenses: foodOpenExp,
      balance: round2((o.food_open ?? 0) + foodOpenAlloc - foodOpenExp),
      purchases: foodOpenExps.length,
    },
    foodReserve: {
      opening: o.food_reserve ?? 0,
      allocated: foodReserveAlloc,
      unlockedTotal,
      reserveExpenses: reserveExp,
      unlockedAvailable: round2(unlockedTotal - reserveExp),
      lockedBalance: round2((o.food_reserve ?? 0) + foodReserveAlloc - unlockedTotal),
    },
  };
}

// ==================== SUPABASE MUTATIONS ====================

async function logAudit(
  clientId: string | null,
  clientCode: string | null,
  actor: string,
  action: string,
  entity: string,
  entityId: string | null,
  details: string
) {
  await supabase.from("audit_logs").insert({
    client_id: clientId,
    client_code: clientCode,
    actor,
    action,
    entity,
    entity_id: entityId,
    details,
  });
}

export async function createEnquiry(payload: {
  name: string;
  phone: string;
  address: string;
  heightCm: number;
  weightKg: number;
  goal: string;
  activity: string;
  leadSource: string;
  leadSourceDetail: string;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  targetFiber: number;
  targetCalories: number;
  splitMode: string;
  customMealTargets: Record<string, any>;
  planType: "trial" | "package";
  durationDays: number;
  schedule: Schedule;
  meals: MealSlot[];
  scaledMenu: ScaledMeal[];
  avgFoodPerBox: number;
  productCostPerBox: number;
  profitPerBox: number;
  deliveryCostPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  discountAmount: number;
  finalTotalPrice: number;
}) {
  const { data, error } = await supabase
    .from("enquiries")
    .insert({
      name: payload.name,
      phone: payload.phone,
      address: payload.address,
      height_cm: payload.heightCm,
      weight_kg: payload.weightKg,
      goal: payload.goal,
      activity: payload.activity,
      lead_source: payload.leadSource,
      lead_source_detail: payload.leadSourceDetail,
      target_protein: payload.targetProtein,
      target_carbs: payload.targetCarbs,
      target_fat: payload.targetFat,
      target_fiber: payload.targetFiber,
      target_calories: payload.targetCalories,
      split_mode: payload.splitMode,
      custom_meal_targets: payload.customMealTargets,
      plan_type: payload.planType,
      duration_days: payload.durationDays,
      schedule: payload.schedule,
      meals: payload.meals,
      scaled_menu: payload.scaledMenu,
      avg_food_per_box: payload.avgFoodPerBox,
      product_cost_per_box: payload.productCostPerBox,
      profit_per_box: payload.profitPerBox,
      delivery_cost_per_box: payload.deliveryCostPerBox,
      discount_type: payload.discountType,
      discount_value: payload.discountValue,
      discount_amount: payload.discountAmount,
      final_total_price: payload.finalTotalPrice,
      status: "quoted",
    })
    .select()
    .single();
  if (error) throw error;
  await logAudit(
    null,
    null,
    "Sales",
    "Enquiry & Quotation Created",
    "enquiry",
    data.id,
    `${payload.name} (${payload.planType}, ${payload.durationDays}d, ₹${payload.finalTotalPrice})`
  );
  return data;
}

export async function convertEnquiryToClient(params: {
  enquiry: EnquiryRecord;
  settings: AllocationSettings;
  planType: "trial" | "package";
  meals: MealSlot[];
  schedule: Schedule;
  durationDays: number;
  startDate: string;
  address: string;
  totalAmount: number;
  paidAmount: number;
  method: string;
  dueDate: string | null;
  productRate: number;
  deliveryRate: number;
  profitRate: number;
  customAllocation?: CustomAllocationOverride | null;
  totalBoxesOverride?: number;
  notes?: string;
}) {
  const { enquiry: enq, settings } = params;
  const endDate = computeEndDate(params.startDate, params.durationDays, params.schedule);
  const dietPref = String(enq.custom_meal_targets?.dietPreference || "Non-Veg");

  const baseClientPayload = {
    name: enq.name,
    phone: enq.phone,
    address: params.address,
    height_cm: enq.height_cm,
    weight_kg: enq.weight_kg,
    goal: enq.goal,
    activity: enq.activity,
    lead_source: enq.lead_source,
    lead_source_detail: enq.lead_source_detail,
    status: "active",
    enquiry_id: enq.id,
  };

  let { data: client, error: cErr } = await supabase
    .from("clients")
    .insert({ ...baseClientPayload, diet_preference: dietPref })
    .select()
    .single();
  if (cErr && /column .* does not exist|PGRST204/i.test(cErr.message || "")) {
    const retry = await supabase
      .from("clients")
      .insert(baseClientPayload)
      .select()
      .single();
    client = retry.data;
    cErr = retry.error;
  }
  if (cErr) throw cErr;

  const { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({
      client_id: client.id,
      type: params.planType,
      goal: enq.goal,
      meals: params.meals,
      schedule: params.schedule,
      start_date: params.startDate,
      duration_days: params.durationDays,
      base_end_date: endDate,
      end_date: endDate,
      status: "active",
      target_macros: {
        protein: enq.target_protein,
        carbs: enq.target_carbs,
        fat: enq.target_fat,
        fiber: enq.target_fiber,
        calories: enq.target_calories,
        ...(enq.custom_meal_targets?.customerType
          ? { customerType: enq.custom_meal_targets.customerType }
          : {}),
        ...(enq.custom_meal_targets?.proteinPerBox != null
          ? { proteinPerBox: enq.custom_meal_targets.proteinPerBox }
          : {}),
        ...(params.totalBoxesOverride != null
          ? { totalBoxes: params.totalBoxesOverride }
          : enq.custom_meal_targets?.totalBoxes != null
            ? { totalBoxes: enq.custom_meal_targets.totalBoxes }
            : {}),
      },
      scaled_menu: enq.scaled_menu,
      package_amount: params.totalAmount,
      product_rate: params.productRate,
      delivery_rate: params.deliveryRate,
      profit_rate: params.profitRate,
      notes: params.notes || "",
    })
    .select()
    .single();
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = todayISO();
  const { data: pay, error: pErr } = await supabase
    .from("payments")
    .insert({
      client_id: client.id,
      subscription_id: sub.id,
      kind: params.planType,
      total_amount: params.totalAmount,
      paid_amount: params.paidAmount,
      balance_amount: balance,
      balance_due_date: balance > 0 ? params.dueDate : null,
      method: params.method,
      payment_date: payDate,
      status: "active",
      notes: params.notes || "",
    })
    .select()
    .single();
  if (pErr) throw pErr;

  if (params.paidAmount > 0) {
    const { data: entry, error: eErr } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: "Conversion payment",
      })
      .select()
      .single();
    if (eErr) throw eErr;

    const boxes =
      params.totalBoxesOverride ??
      enq.custom_meal_targets?.totalBoxes ??
      params.durationDays * Math.max(1, dailyPlannedBoxes(params.meals));
    const autoSplit = calculatePaymentSplit({
      amountPaid: params.paidAmount,
      totalBoxes: boxes,
      productRate: params.productRate,
      deliveryRate: params.deliveryRate,
      profitRate: params.profitRate,
      foodOpenPct: settings.foodOpenPct,
      foodReservePct: settings.foodReservePct,
    });
    const split = resolvePaymentSplit(autoSplit, params.customAllocation);

    const { error: aErr } = await supabase.from("payment_allocations").insert({
      payment_id: pay.id,
      payment_entry_id: entry.id,
      txn_id: pay.txn_id,
      boxes,
      product_amount: split.productAmount,
      delivery_amount: split.deliveryAmount,
      profit_amount: split.profitAmount,
      food_total_amount: split.foodTotalAmount,
      food_open_amount: split.foodOpenAmount,
      food_reserve_amount: split.foodReserveAmount,
      allocation_date: payDate,
      active: true,
    });
    if (aErr) throw aErr;
  }

  await supabase
    .from("enquiries")
    .update({ status: "converted", converted_client_id: client.id })
    .eq("id", enq.id);

  await logAudit(
    client.id,
    client.code,
    "Sales",
    `Converted Enquiry to ${params.planType}`,
    "client",
    client.id,
    `${enq.name} (${params.meals.map((m) => `${m.meal}${slotBoxCount(m) > 1 ? ` x${slotBoxCount(m)}` : ""}`).join(", ")}) · Paid ₹${params.paidAmount}/₹${params.totalAmount}`
  );

  return client;
}

export async function createDirectClient(params: {
  name: string;
  phone: string;
  address: string;
  heightCm: number | null;
  weightKg: number | null;
  goal: string;
  activity: string;
  leadSource: string;
  leadSourceDetail: string;
  dietPreference: string;
  customerType: "normal" | "box";
  proteinPerBox?: number;
  settings: AllocationSettings;
  planType: "trial" | "package";
  meals: MealSlot[];
  schedule: Schedule;
  durationDays: number;
  startDate: string;
  totalBoxesOverride?: number;
  targetMacros: Record<string, any>;
  scaledMenu: ScaledMeal[];
  totalAmount: number;
  paidAmount: number;
  method: string;
  dueDate: string | null;
  productRate: number;
  deliveryRate: number;
  profitRate: number;
  customAllocation?: CustomAllocationOverride | null;
  notes?: string;
}) {
  const endDate = computeEndDate(
    params.startDate,
    params.durationDays,
    params.schedule
  );

  const baseClientPayload = {
    name: params.name,
    phone: params.phone,
    address: params.address,
    height_cm: params.heightCm,
    weight_kg: params.weightKg,
    goal: params.goal,
    activity: params.activity,
    lead_source: params.leadSource,
    lead_source_detail: params.leadSourceDetail,
    status: "active",
    enquiry_id: null,
  };

  let { data: client, error: cErr } = await supabase
    .from("clients")
    .insert({ ...baseClientPayload, diet_preference: params.dietPreference })
    .select()
    .single();
  if (cErr && /column .* does not exist|PGRST204/i.test(cErr.message || "")) {
    const retry = await supabase
      .from("clients")
      .insert(baseClientPayload)
      .select()
      .single();
    client = retry.data;
    cErr = retry.error;
  }
  if (cErr) throw cErr;

  const totalBoxes =
    params.totalBoxesOverride ??
    params.durationDays * Math.max(1, dailyPlannedBoxes(params.meals));

  const { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({
      client_id: client.id,
      type: params.planType,
      goal: params.goal,
      meals: params.meals,
      schedule: params.schedule,
      start_date: params.startDate,
      duration_days: params.durationDays,
      base_end_date: endDate,
      end_date: endDate,
      status: "active",
      target_macros: {
        ...params.targetMacros,
        customerType: params.customerType,
        ...(params.proteinPerBox != null ? { proteinPerBox: params.proteinPerBox } : {}),
        totalBoxes,
      },
      scaled_menu: params.scaledMenu,
      package_amount: params.totalAmount,
      product_rate: params.productRate,
      delivery_rate: params.deliveryRate,
      profit_rate: params.profitRate,
      notes: params.notes || "",
    })
    .select()
    .single();
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = todayISO();
  const { data: pay, error: pErr } = await supabase
    .from("payments")
    .insert({
      client_id: client.id,
      subscription_id: sub.id,
      kind: params.planType,
      total_amount: params.totalAmount,
      paid_amount: params.paidAmount,
      balance_amount: balance,
      balance_due_date: balance > 0 ? params.dueDate : null,
      method: params.method,
      payment_date: payDate,
      status: "active",
      notes: params.notes || "Direct client entry",
    })
    .select()
    .single();
  if (pErr) throw pErr;

  if (params.paidAmount > 0) {
    const { data: entry, error: eErr } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: "Direct client initial payment",
      })
      .select()
      .single();
    if (eErr) throw eErr;

    const autoSplit = calculatePaymentSplit({
      amountPaid: params.paidAmount,
      totalBoxes,
      productRate: params.productRate,
      deliveryRate: params.deliveryRate,
      profitRate: params.profitRate,
      foodOpenPct: params.settings.foodOpenPct,
      foodReservePct: params.settings.foodReservePct,
    });
    const split = resolvePaymentSplit(autoSplit, params.customAllocation);

    const { error: aErr } = await supabase.from("payment_allocations").insert({
      payment_id: pay.id,
      payment_entry_id: entry.id,
      txn_id: pay.txn_id,
      boxes: totalBoxes,
      product_amount: split.productAmount,
      delivery_amount: split.deliveryAmount,
      profit_amount: split.profitAmount,
      food_total_amount: split.foodTotalAmount,
      food_open_amount: split.foodOpenAmount,
      food_reserve_amount: split.foodReserveAmount,
      allocation_date: payDate,
      active: true,
    });
    if (aErr) throw aErr;
  }

  await logAudit(
    client.id,
    client.code,
    "Sales",
    `Created Direct Client (${params.customerType === "box" ? "Box Type" : "Normal"})`,
    "client",
    client.id,
    `${params.name} (${params.meals.map((m) => `${m.meal}${slotBoxCount(m) > 1 ? ` x${slotBoxCount(m)}` : ""}`).join(", ")}) · Paid ₹${params.paidAmount}/₹${params.totalAmount}`
  );

  return client;
}

export async function upgradeOrRenewSubscription(params: {
  client: ClientRecord;
  oldSub: SubscriptionRecord;
  mode: "convert" | "renew" | "upgrade";
  settings: AllocationSettings;
  meals: MealSlot[];
  schedule: Schedule;
  durationDays: number;
  startDate: string;
  totalAmount: number;
  paidAmount: number;
  method: string;
  dueDate: string | null;
  customAllocation?: CustomAllocationOverride | null;
}) {
  const { client, oldSub, mode, settings } = params;
  const endDate = computeEndDate(params.startDate, params.durationDays, params.schedule);

  if (mode === "convert") {
    await supabase
      .from("subscriptions")
      .update({ status: "converted" })
      .eq("id", oldSub.id);
  }
  await supabase.from("clients").update({ status: "active" }).eq("id", client.id);

  const productRate = settings.productPerBox;
  const deliveryRate = settings.deliveryPerBox;
  const profitRate = defaultProfitPerBox(params.meals.length, settings);

  const { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({
      client_id: client.id,
      type: "package",
      goal: oldSub.goal,
      meals: params.meals,
      schedule: params.schedule,
      start_date: params.startDate,
      duration_days: params.durationDays,
      base_end_date: endDate,
      end_date: endDate,
      status: "active",
      converted_from: mode === "convert" ? oldSub.id : null,
      target_macros: oldSub.target_macros,
      scaled_menu: oldSub.scaled_menu,
      package_amount: params.totalAmount,
      product_rate: productRate,
      delivery_rate: deliveryRate,
      profit_rate: profitRate,
    })
    .select()
    .single();
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = todayISO();
  const { data: pay, error: pErr } = await supabase
    .from("payments")
    .insert({
      client_id: client.id,
      subscription_id: sub.id,
      kind: "package",
      total_amount: params.totalAmount,
      paid_amount: params.paidAmount,
      balance_amount: balance,
      balance_due_date: balance > 0 ? params.dueDate : null,
      method: params.method,
      payment_date: payDate,
      status: "active",
    })
    .select()
    .single();
  if (pErr) throw pErr;

  if (params.paidAmount > 0) {
    const { data: entry } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: `${mode} payment`,
      })
      .select()
      .single();

    const boxes = params.durationDays * Math.max(1, params.meals.length);
    const autoSplit = calculatePaymentSplit({
      amountPaid: params.paidAmount,
      totalBoxes: boxes,
      productRate,
      deliveryRate,
      profitRate,
      foodOpenPct: settings.foodOpenPct,
      foodReservePct: settings.foodReservePct,
    });
    const split = resolvePaymentSplit(autoSplit, params.customAllocation);

    await supabase.from("payment_allocations").insert({
      payment_id: pay.id,
      payment_entry_id: entry?.id ?? null,
      txn_id: pay.txn_id,
      boxes,
      product_amount: split.productAmount,
      delivery_amount: split.deliveryAmount,
      profit_amount: split.profitAmount,
      food_total_amount: split.foodTotalAmount,
      food_open_amount: split.foodOpenAmount,
      food_reserve_amount: split.foodReserveAmount,
      allocation_date: payDate,
      active: true,
    });
  }

  await logAudit(
    client.id,
    client.code,
    "Sales",
    mode === "convert" ? "Converted to Package" : "Upgraded / Renewed Package",
    "subscription",
    sub.id,
    `${params.durationDays}d · Paid ₹${params.paidAmount}/₹${params.totalAmount}`
  );
}

export async function recordBalancePayment(params: {
  client: ClientRecord;
  payment: PaymentRecord;
  sub: SubscriptionRecord | undefined;
  priorAllocs: PaymentAllocationRecord[];
  settings: AllocationSettings;
  amount: number;
  paidOn: string;
  method: string;
  dueDate?: string | null;
}) {
  const { client, payment, sub, priorAllocs, settings, amount, paidOn, method } = params;
  if (amount <= 0 || amount > payment.balance_amount + 0.01) {
    throw new Error("Invalid balance amount.");
  }

  const newPaid = round2(payment.paid_amount + amount);
  const newBal = Math.max(0, round2(payment.total_amount - newPaid));

  const { data: entry, error: eErr } = await supabase
    .from("payment_entries")
    .insert({
      payment_id: payment.id,
      amount,
      paid_on: paidOn,
      method,
      notes: "Balance payment",
    })
    .select()
    .single();
  if (eErr) throw eErr;

  await supabase
    .from("payments")
    .update({
      paid_amount: newPaid,
      balance_amount: newBal,
      balance_due_date: newBal > 0 ? params.dueDate ?? payment.balance_due_date : null,
    })
    .eq("id", payment.id);

  if (sub) {
    const priorProd = priorAllocs.reduce((s, a) => s + a.product_amount, 0);
    const priorDel = priorAllocs.reduce((s, a) => s + a.delivery_amount, 0);
    const priorProf = priorAllocs.reduce((s, a) => s + a.profit_amount, 0);
    const boxes = sub.duration_days * Math.max(1, sub.meals.length);

    const split = calculatePaymentSplit({
      amountPaid: amount,
      totalBoxes: boxes,
      productRate: sub.product_rate,
      deliveryRate: sub.delivery_rate,
      profitRate: sub.profit_rate,
      foodOpenPct: settings.foodOpenPct,
      foodReservePct: settings.foodReservePct,
      priorProductAllocated: priorProd,
      priorDeliveryAllocated: priorDel,
      priorProfitAllocated: priorProf,
    });

    await supabase.from("payment_allocations").insert({
      payment_id: payment.id,
      payment_entry_id: entry.id,
      txn_id: entry.txn_id,
      boxes,
      product_amount: split.productAmount,
      delivery_amount: split.deliveryAmount,
      profit_amount: split.profitAmount,
      food_total_amount: split.foodTotalAmount,
      food_open_amount: split.foodOpenAmount,
      food_reserve_amount: split.foodReserveAmount,
      allocation_date: paidOn,
      active: true,
    });
  }

  await logAudit(
    client.id,
    client.code,
    "Sales",
    "Balance Payment Recorded",
    "payment",
    payment.id,
    `₹${amount} (${method}) · Remaining ₹${newBal}`
  );
}

export async function toggleClientStatus(client: ClientRecord, status: "active" | "inactive") {
  const { error } = await supabase
    .from("clients")
    .update({ status })
    .eq("id", client.id);
  if (error) throw error;
  await logAudit(
    client.id,
    client.code,
    "Staff",
    status === "inactive" ? "Marked Inactive" : "Reactivated",
    "client",
    client.id,
    client.name
  );
}

export async function markMealStatus(params: {
  client: ClientRecord;
  sub: SubscriptionRecord;
  logs: MealLogRecord[];
  logDate: string;
  mealType: MealType;
  status: "delivered" | "skipped" | "rejected";
  deliveredBoxes?: number;
}) {
  const { client, sub, logs, logDate, mealType, status } = params;
  const days = buildSubscriptionPlanDays(sub, logs);
  const day = days.find((d) => d.date === logDate);
  const meal = day?.meals.find((m) => m.mealType === mealType);
  if (!meal || meal.plannedBoxes <= 0 || meal.status !== "upcoming") {
    throw new Error("Meal is not in pending/upcoming state on this date.");
  }

  const cfPlaceholder = logs.find(
    (l) =>
      l.is_carry_forward &&
      l.log_date === logDate &&
      l.meal_type === mealType &&
      l.status === "scheduled"
  );

  const planned = meal.plannedBoxes;

  if (status === "delivered") {
    if (cfPlaceholder) {
      await supabase
        .from("meal_logs")
        .update({ status: "delivered" })
        .eq("id", cfPlaceholder.id);
    } else {
      await supabase.from("meal_logs").insert({
        subscription_id: sub.id,
        client_id: client.id,
        log_date: logDate,
        meal_type: mealType,
        status: "delivered",
        action_type: null,
        is_carry_forward: false,
      });
    }

    const actualDelivered =
      typeof params.deliveredBoxes === "number"
        ? Math.max(1, Math.min(planned, Math.round(params.deliveredBoxes)))
        : planned;
    const remainder = Math.max(0, planned - actualDelivered);

    const nextCounts = {
      ...((sub.target_macros?.deliveredCounts as Record<string, number>) || {}),
    };
    const nextCfBoxes = {
      ...((sub.target_macros?.carryForwardBoxes as Record<string, number>) || {}),
    };
    const nextCfLinks = {
      ...((sub.target_macros?.carryForwardLinks as Record<string, string>) || {}),
    };

    if (actualDelivered < planned) {
      nextCounts[`${logDate}|${mealType}`] = actualDelivered;
    } else {
      delete nextCounts[`${logDate}|${mealType}`];
    }

    let nextEndDate = sub.end_date;
    let carriedCfDate: string | null = null;
    if (remainder > 0) {
      const existingCfCount = logs.filter(
        (l) => l.is_carry_forward && l.meal_type === mealType
      ).length;
      const cfDate = carryForwardDate(
        sub.base_end_date,
        sub.schedule,
        existingCfCount
      );
      carriedCfDate = cfDate;
      const { data: cfRow } = await supabase
        .from("meal_logs")
        .insert({
          subscription_id: sub.id,
          client_id: client.id,
          log_date: cfDate,
          meal_type: mealType,
          status: "scheduled",
          action_type: "skip",
          is_carry_forward: true,
        })
        .select()
        .single();

      nextCfBoxes[`${cfDate}|${mealType}`] = remainder;
      nextCfLinks[`${logDate}|${mealType}`] = cfDate;
      const updatedLogs = cfRow ? [...logs, cfRow as MealLogRecord] : logs;
      nextEndDate = endWithCarry(sub.base_end_date, updatedLogs);
    }

    if (
      typeof params.deliveredBoxes === "number" ||
      remainder > 0 ||
      `${logDate}|${mealType}` in
        ((sub.target_macros?.deliveredCounts as Record<string, number>) || {})
    ) {
      await supabase
        .from("subscriptions")
        .update({
          end_date: nextEndDate,
          target_macros: {
            ...(sub.target_macros || {}),
            deliveredCounts: nextCounts,
            carryForwardBoxes: nextCfBoxes,
            carryForwardLinks: nextCfLinks,
          },
        })
        .eq("id", sub.id);
    }

    await logAudit(
      client.id,
      client.code,
      "Operations",
      "Meal Delivered",
      "meal_log",
      sub.id,
      `${logDate} · ${mealType}${
        planned > 1 || remainder > 0
          ? ` (${actualDelivered}/${planned} boxes${
              remainder > 0 && carriedCfDate
                ? ` · ${remainder} carried fwd to ${ddmmyyyy(carriedCfDate)}`
                : ""
            })`
          : ""
      }`
    );
  } else if (status === "rejected") {
    if (cfPlaceholder) {
      await supabase
        .from("meal_logs")
        .update({ status: "rejected", action_type: "reject" })
        .eq("id", cfPlaceholder.id);
    } else {
      await supabase.from("meal_logs").insert({
        subscription_id: sub.id,
        client_id: client.id,
        log_date: logDate,
        meal_type: mealType,
        status: "rejected",
        action_type: "reject",
        is_carry_forward: false,
      });
    }
    await logAudit(
      client.id,
      client.code,
      "Operations",
      "Meal Rejected",
      "meal_log",
      sub.id,
      `${logDate} · ${mealType} (${planned} boxes, no extension)`
    );
  } else if (status === "skipped") {
    if (cfPlaceholder) {
      await supabase
        .from("meal_logs")
        .update({ status: "skipped", action_type: "skip" })
        .eq("id", cfPlaceholder.id);
    } else {
      await supabase.from("meal_logs").insert({
        subscription_id: sub.id,
        client_id: client.id,
        log_date: logDate,
        meal_type: mealType,
        status: "skipped",
        action_type: "skip",
        is_carry_forward: false,
      });
    }

    const existingCfCount = logs.filter(
      (l) => l.is_carry_forward && l.meal_type === mealType
    ).length;
    const cfDate = carryForwardDate(
      sub.base_end_date,
      sub.schedule,
      existingCfCount
    );
    const { data: cfRow } = await supabase
      .from("meal_logs")
      .insert({
        subscription_id: sub.id,
        client_id: client.id,
        log_date: cfDate,
        meal_type: mealType,
        status: "scheduled",
        action_type: "skip",
        is_carry_forward: true,
      })
      .select()
      .single();

    const nextCfBoxes = {
      ...((sub.target_macros?.carryForwardBoxes as Record<string, number>) || {}),
      [`${cfDate}|${mealType}`]: planned,
    };
    const nextCfLinks = {
      ...((sub.target_macros?.carryForwardLinks as Record<string, string>) || {}),
      [`${logDate}|${mealType}`]: cfDate,
    };

    const updatedLogs = cfRow ? [...logs, cfRow as MealLogRecord] : logs;
    const newEnd = endWithCarry(sub.base_end_date, updatedLogs);
    await supabase
      .from("subscriptions")
      .update({
        end_date: newEnd,
        target_macros: {
          ...(sub.target_macros || {}),
          carryForwardBoxes: nextCfBoxes,
          carryForwardLinks: nextCfLinks,
        },
      })
      .eq("id", sub.id);
    await logAudit(
      client.id,
      client.code,
      "Operations",
      "Meal Skipped",
      "meal_log",
      sub.id,
      `${logDate} · ${mealType} (${planned} box${planned > 1 ? "es" : ""}) -> ${cfDate}`
    );
  }
}

export async function unmarkMealStatus(params: {
  client: ClientRecord;
  sub: SubscriptionRecord;
  logs: MealLogRecord[];
  logDate: string;
  mealType: MealType;
}) {
  const { client, sub, logs, logDate, mealType } = params;
  const target = logs.find(
    (l) => l.log_date === logDate && l.meal_type === mealType && l.status !== "scheduled"
  );
  if (!target) throw new Error("No tracked meal status found to undo.");

  const existingLinks =
    (sub.target_macros?.carryForwardLinks as Record<string, string> | undefined) ||
    {};
  const existingCfBoxes =
    (sub.target_macros?.carryForwardBoxes as Record<string, number> | undefined) ||
    {};
  const existingCounts =
    (sub.target_macros?.deliveredCounts as Record<string, number> | undefined) ||
    {};

  const linkedCfDate = existingLinks[`${logDate}|${mealType}`];
  let removedCfRow: MealLogRecord | null = null;

  if (linkedCfDate) {
    removedCfRow =
      logs.find(
        (l) =>
          l.is_carry_forward &&
          l.log_date === linkedCfDate &&
          l.meal_type === mealType
      ) ?? null;
  } else if (target.status === "skipped") {
    const cfRows = logs
      .filter((l) => l.is_carry_forward && l.meal_type === mealType)
      .sort((a, b) => b.log_date.localeCompare(a.log_date));
    removedCfRow = cfRows[0] ?? null;
  }

  if (removedCfRow && removedCfRow.status !== "scheduled") {
    throw new Error(
      `Undo the carried-forward meal on ${ddmmyyyy(removedCfRow.log_date)} first before undoing this entry.`
    );
  }

  if (removedCfRow) {
    await supabase.from("meal_logs").delete().eq("id", removedCfRow.id);
  }

  if (target.is_carry_forward) {
    await supabase
      .from("meal_logs")
      .update({ status: "scheduled", action_type: "skip" })
      .eq("id", target.id);
  } else {
    await supabase.from("meal_logs").delete().eq("id", target.id);
  }

  const remaining = logs.filter(
    (l) => l.id !== target.id && l.id !== removedCfRow?.id
  );
  const newEnd = endWithCarry(sub.base_end_date, remaining);

  const nextCounts = { ...existingCounts };
  delete nextCounts[`${logDate}|${mealType}`];
  const nextCfBoxes = { ...existingCfBoxes };
  if (removedCfRow) {
    delete nextCfBoxes[`${removedCfRow.log_date}|${mealType}`];
  }
  const nextCfLinks = { ...existingLinks };
  delete nextCfLinks[`${logDate}|${mealType}`];

  await supabase
    .from("subscriptions")
    .update({
      end_date: newEnd,
      target_macros: {
        ...(sub.target_macros || {}),
        deliveredCounts: nextCounts,
        carryForwardBoxes: nextCfBoxes,
        carryForwardLinks: nextCfLinks,
      },
    })
    .eq("id", sub.id);
  await logAudit(client.id, client.code, "Operations", "Meal Mark Undone", "meal_log", sub.id, `${logDate} · ${mealType}`);
}

export type UnifiedFoodFundingDecision =
  | { kind: "direct_food" }
  | { kind: "needs_profit_confirm"; fromFood70: number; fromProfit: number }
  | { kind: "blocked"; message: string };

export function evaluateUnifiedFoodExpenseFunding(params: {
  amount: number;
  foodOpenBalance: number;
  profitBalance: number;
}): UnifiedFoodFundingDecision {
  const amt = round2(params.amount);
  const avail70 = Math.max(0, round2(params.foodOpenBalance));
  const availProfit = Math.max(0, round2(params.profitBalance));

  if (amt <= 0) {
    return { kind: "blocked", message: "Amount must be greater than 0." };
  }
  if (amt <= avail70 + 0.01) {
    return { kind: "direct_food" };
  }
  const shortfall = round2(amt - avail70);
  if (availProfit + 0.01 < shortfall) {
    return { kind: "blocked", message: "Insufficient amount to add this expense." };
  }
  return {
    kind: "needs_profit_confirm",
    fromFood70: avail70,
    fromProfit: shortfall,
  };
}

export async function addExpense(params: {
  data: TfbData;
  account: FinAccount;
  category: string;
  party: string;
  itemName: string;
  description?: string;
  quantity: number | null;
  unit: string;
  amount: number;
  expenseDate: string;
  notes: string;
  usesReserve: boolean;
  allowProfitFallback?: boolean;
}) {
  if (params.amount <= 0) throw new Error("Amount must be greater than 0.");

  if (params.account === "product" || params.account === "profit") {
    const avail = Math.max(
      0,
      params.account === "product"
        ? params.data.accountSummaries.product.balance
        : params.data.accountSummaries.profit.balance
    );
    if (params.amount > avail + 0.01) {
      throw new Error("Insufficient balance. Cannot add this expense.");
    }
  }

  if (params.account === "food") {
    const { foodOpen, foodReserve } = params.data.accountSummaries;
    const availableFood = params.usesReserve
      ? Math.max(0, foodReserve.unlockedAvailable)
      : Math.max(0, foodOpen.balance);
    if (params.amount > availableFood + 0.01) {
      throw new Error("You don't have the balance.");
    }
  }

  const { data: row, error } = await supabase
    .from("account_expenses")
    .insert({
      account: params.account,
      category: params.category,
      party: params.party,
      item_name: params.itemName,
      description: params.description || "",
      quantity: params.quantity,
      unit: params.unit,
      amount: params.amount,
      expense_date: params.expenseDate,
      notes: params.notes,
      uses_reserve: params.account === "food" ? params.usesReserve : false,
      status: "active",
    })
    .select()
    .single();
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Operations",
    `Added ${params.account} expense`,
    "expense",
    row.id,
    `${row.txn_id} · ${params.category} · ₹${params.amount}`
  );
  return row;
}

export async function removeExpense(id: string, reason: string) {
  const { error } = await supabase
    .from("account_expenses")
    .update({ status: "removed", removed_reason: reason })
    .eq("id", id);
  if (error) throw error;
  await logAudit(null, null, "Admin", "Removed expense", "expense", id, reason);
}

export async function updateExpense(params: {
  data: TfbData;
  expense: ExpenseRecord;
  category: string;
  party: string;
  itemName: string;
  quantity: number | null;
  unit: string;
  amount: number;
  expenseDate: string;
  notes: string;
  usesReserve: boolean;
}) {
  const { expense } = params;
  if (expense.account === "product" || expense.account === "profit") {
    const avail = Math.max(
      0,
      expense.account === "product"
        ? params.data.accountSummaries.product.balance
        : params.data.accountSummaries.profit.balance
    );
    if (params.amount > round2(avail + expense.amount) + 0.01) {
      throw new Error("Insufficient balance. Cannot add this expense.");
    }
  }
  if (expense.account === "food") {
    const { foodOpen, foodReserve } = params.data.accountSummaries;
    const prevOpen = !expense.uses_reserve ? expense.amount : 0;
    const prevReserve = expense.uses_reserve ? expense.amount : 0;
    if (!params.usesReserve && params.amount > foodOpen.balance + prevOpen + 0.01) {
      throw new Error(
        `Open Kitchen Budget limit exceeded (available ₹${round2(foodOpen.balance + prevOpen)}).`
      );
    }
    if (
      params.usesReserve &&
      params.amount > foodReserve.unlockedAvailable + prevReserve + 0.01
    ) {
      throw new Error(
        `Unlocked Reserve limit exceeded (available ₹${round2(foodReserve.unlockedAvailable + prevReserve)}).`
      );
    }
  }

  const { error } = await supabase
    .from("account_expenses")
    .update({
      category: params.category,
      party: params.party,
      item_name: params.itemName,
      quantity: params.quantity,
      unit: params.unit,
      amount: params.amount,
      expense_date: params.expenseDate,
      notes: params.notes,
      uses_reserve: expense.account === "food" ? params.usesReserve : false,
    })
    .eq("id", expense.id);
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Operations",
    `Edited ${expense.account} expense`,
    "expense",
    expense.id,
    `${expense.txn_id} · ${params.category} · ₹${expense.amount} -> ₹${params.amount}`
  );
}

export async function requestReserveUnlock(params: {
  requestedBy: string;
  amount: number;
  category: string;
  reason: string;
}) {
  const { data, error } = await supabase
    .from("reserve_unlock_requests")
    .insert({
      requested_by: params.requestedBy,
      amount: params.amount,
      category: params.category,
      reason: params.reason,
      status: "pending",
    })
    .select()
    .single();
  if (error) throw error;
  await logAudit(null, null, params.requestedBy, "Requested 30% Reserve Unlock", "unlock_request", data.id, `₹${params.amount} · ${params.reason}`);
}

export async function reviewReserveUnlock(params: {
  req: UnlockRequestRecord;
  decision: "approved" | "rejected";
  reviewedBy: string;
  lockedBalance: number;
}) {
  if (params.decision === "approved" && params.req.amount > params.lockedBalance + 0.01) {
    throw new Error(
      `Requested ₹${params.req.amount} exceeds Locked Reserve balance (₹${params.lockedBalance}).`
    );
  }
  const { error } = await supabase
    .from("reserve_unlock_requests")
    .update({
      status: params.decision,
      reviewed_by: params.reviewedBy,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", params.req.id);
  if (error) throw error;
  await logAudit(
    null,
    null,
    params.reviewedBy,
    `${params.decision === "approved" ? "Approved" : "Rejected"} 30% Reserve Unlock`,
    "unlock_request",
    params.req.id,
    `₹${params.req.amount} · ${params.req.reason}`
  );
}

export async function addManualIncome(params: {
  kind: "receivable" | "received";
  party: string;
  description: string;
  expectedAmount: number;
  receivedAmount: number;
  entryDate: string;
}) {
  const { error } = await supabase.from("manual_income").insert({
    kind: params.kind,
    party: params.party,
    description: params.description,
    expected_amount: params.expectedAmount,
    received_amount: params.receivedAmount,
    entry_date: params.entryDate,
    status: "active",
  });
  if (error) throw error;
}

export async function markManualIncomeReceived(item: ManualIncomeRecord) {
  const { error } = await supabase
    .from("manual_income")
    .update({ kind: "received", received_amount: item.expected_amount })
    .eq("id", item.id);
  if (error) throw error;
}

export async function saveAllocationSettingsAndBalances(params: {
  settings: AllocationSettings;
  openingBalances: Record<string, number>;
}) {
  const { settings, openingBalances } = params;
  const { error: sErr } = await supabase
    .from("allocation_settings")
    .upsert({
      id: 1,
      product_per_box: settings.productPerBox,
      delivery_per_box: settings.deliveryPerBox,
      profit_per_box_1_meal: settings.profitPerBox1Meal,
      profit_per_box_2_meals: settings.profitPerBox2Meals,
      profit_per_box_3_meals: settings.profitPerBox3Meals,
      food_open_pct: settings.foodOpenPct,
      food_reserve_pct: settings.foodReservePct,
      auto_expire_hours: settings.autoExpireHours,
      updated_at: new Date().toISOString(),
    });
  if (sErr) throw sErr;

  for (const [account, amount] of Object.entries(openingBalances)) {
    await supabase.from("opening_balances").upsert({
      account,
      amount: Number(amount || 0),
      updated_at: new Date().toISOString(),
    });
  }

  await logAudit(null, null, "Admin", "Updated Settings & Opening Balances", "settings", "1", `70/30: ${settings.foodOpenPct}/${settings.foodReservePct}`);
}

export async function saveDailyChecklist(params: {
  date: string;
  mealsUpdated: boolean;
  foodExpenseChecked: boolean;
  foodNoExpense: boolean;
  productExpenseChecked: boolean;
  productNoExpense: boolean;
  reportSnapshot: DailyChecklistRecord["report_snapshot"];
}) {
  const allDone =
    params.mealsUpdated &&
    (params.foodExpenseChecked || params.foodNoExpense) &&
    (params.productExpenseChecked || params.productNoExpense);

  const { error } = await supabase.from("daily_checklists").upsert({
    date: params.date,
    meals_updated: params.mealsUpdated,
    food_expense_checked: params.foodExpenseChecked,
    food_no_expense: params.foodNoExpense,
    product_expense_checked: params.productExpenseChecked,
    product_no_expense: params.productNoExpense,
    closed_at: allDone ? new Date().toISOString() : null,
    report_snapshot: params.reportSnapshot,
  });
  if (error) throw error;
  await logAudit(null, null, "Sales", "Saved Daily EOD Checklist", "daily_checklist", params.date, `Delivered: ${params.reportSnapshot?.deliveredTotal ?? 0}`);
}

export async function setFoodNoExpenseForDate(params: {
  date: string;
  foodNoExpense: boolean;
  existingChecklist?: DailyChecklistRecord;
}) {
  const { error } = await supabase.from("daily_checklists").upsert({
    date: params.date,
    meals_updated: params.existingChecklist?.meals_updated ?? false,
    food_expense_checked: false,
    food_no_expense: params.foodNoExpense,
    product_expense_checked:
      params.existingChecklist?.product_expense_checked ?? false,
    product_no_expense: params.existingChecklist?.product_no_expense ?? false,
    closed_at: params.existingChecklist?.closed_at ?? null,
    report_snapshot: params.existingChecklist?.report_snapshot ?? null,
  });
  if (error) throw error;
  await logAudit(
    null,
    null,
    "Kitchen",
    params.foodNoExpense
      ? "Marked No Food Expense Today"
      : "Cleared No Food Expense Today",
    "daily_checklist",
    params.date,
    `Date: ${params.date}`
  );
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export async function updateEnquiry(params: {
  enquiryId: string;
  name: string;
  phone: string;
  address: string;
  heightCm: number | null;
  weightKg: number | null;
  goal: string;
  activity: string;
  leadSource: string;
  leadSourceDetail: string;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  targetFiber: number;
  targetCalories: number;
  splitMode: string;
  customMealTargets: Record<string, any>;
  planType: "trial" | "package";
  durationDays: number;
  schedule: Schedule;
  meals: MealSlot[];
  scaledMenu: ScaledMeal[];
  avgFoodPerBox: number;
  productCostPerBox: number;
  profitPerBox: number;
  deliveryCostPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  discountAmount: number;
  finalTotalPrice: number;
}) {
  const { error } = await supabase
    .from("enquiries")
    .update({
      name: params.name,
      phone: params.phone,
      address: params.address,
      height_cm: params.heightCm,
      weight_kg: params.weightKg,
      goal: params.goal,
      activity: params.activity,
      lead_source: params.leadSource,
      lead_source_detail: params.leadSourceDetail,
      target_protein: params.targetProtein,
      target_carbs: params.targetCarbs,
      target_fat: params.targetFat,
      target_fiber: params.targetFiber,
      target_calories: params.targetCalories,
      split_mode: params.splitMode,
      custom_meal_targets: params.customMealTargets,
      plan_type: params.planType,
      duration_days: params.durationDays,
      schedule: params.schedule,
      meals: params.meals,
      scaled_menu: params.scaledMenu,
      avg_food_per_box: params.avgFoodPerBox,
      product_cost_per_box: params.productCostPerBox,
      profit_per_box: params.profitPerBox,
      delivery_cost_per_box: params.deliveryCostPerBox,
      discount_type: params.discountType,
      discount_value: params.discountValue,
      discount_amount: params.discountAmount,
      final_total_price: params.finalTotalPrice,
    })
    .eq("id", params.enquiryId);
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Sales/Admin",
    "Edited Enquiry & Amounts",
    "enquiry",
    params.enquiryId,
    `${params.name} (${params.planType}, ${params.durationDays}d, ₹${params.finalTotalPrice})`
  );
}

export async function updateClientPlanAndPayment(params: {
  client: ClientRecord;
  sub?: SubscriptionRecord;
  payment?: PaymentRecord;
  logs?: MealLogRecord[];
  settings: AllocationSettings;
  name: string;
  phone: string;
  address: string;
  heightCm?: number | null;
  weightKg?: number | null;
  goal: string;
  activity?: string;
  leadSource: string;
  leadSourceDetail: string;
  dietPreference?: string;
  notes?: string;
  meals?: MealSlot[];
  schedule?: Schedule;
  startDate?: string;
  durationDays?: number;
  totalAmount?: number;
  paidAmount?: number;
  method?: string;
  dueDate?: string | null;
  productRate?: number;
  deliveryRate?: number;
  profitRate?: number;
  customAllocation?: CustomAllocationOverride | null;
}) {
  const { client, sub, payment, settings } = params;

  let { error: cErr } = await supabase
    .from("clients")
    .update({
      name: params.name,
      phone: params.phone,
      address: params.address,
      height_cm: params.heightCm ?? client.height_cm,
      weight_kg: params.weightKg ?? client.weight_kg,
      goal: params.goal,
      activity: params.activity ?? client.activity,
      lead_source: params.leadSource,
      lead_source_detail: params.leadSourceDetail,
      ...(params.dietPreference ? { diet_preference: params.dietPreference } : {}),
    })
    .eq("id", client.id);
  if (cErr && /diet_preference|PGRST204/i.test(cErr.message || "")) {
    const retry = await supabase
      .from("clients")
      .update({
        name: params.name,
        phone: params.phone,
        address: params.address,
        height_cm: params.heightCm ?? client.height_cm,
        weight_kg: params.weightKg ?? client.weight_kg,
        goal: params.goal,
        activity: params.activity ?? client.activity,
        lead_source: params.leadSource,
        lead_source_detail: params.leadSourceDetail,
      })
      .eq("id", client.id);
    cErr = retry.error;
  }
  if (cErr) throw cErr;

  const effectiveMeals = params.meals ?? sub?.meals ?? [];
  const effectiveSchedule = params.schedule ?? sub?.schedule ?? "mon_to_sat";
  const effectiveStart = params.startDate ?? sub?.start_date ?? todayISO();
  const effectiveDuration = params.durationDays ?? sub?.duration_days ?? 26;
  const effectiveProductRate =
    params.productRate ?? sub?.product_rate ?? settings.productPerBox;
  const effectiveDeliveryRate =
    params.deliveryRate ?? sub?.delivery_rate ?? settings.deliveryPerBox;
  const effectiveProfitRate =
    params.profitRate ??
    sub?.profit_rate ??
    defaultProfitPerBox(Math.max(1, effectiveMeals.length), settings);

  if (sub) {
    const newBaseEnd = computeEndDate(
      effectiveStart,
      effectiveDuration,
      effectiveSchedule
    );
    const newEnd = endWithCarry(newBaseEnd, params.logs ?? []);
    const { error: sErr } = await supabase
      .from("subscriptions")
      .update({
        goal: params.goal,
        meals: effectiveMeals,
        schedule: effectiveSchedule,
        start_date: effectiveStart,
        duration_days: effectiveDuration,
        base_end_date: newBaseEnd,
        end_date: newEnd,
        package_amount: params.totalAmount ?? sub.package_amount,
        product_rate: effectiveProductRate,
        delivery_rate: effectiveDeliveryRate,
        profit_rate: effectiveProfitRate,
        notes: params.notes ?? sub.notes,
      })
      .eq("id", sub.id);
    if (sErr) throw sErr;
  }

  if (
    payment &&
    params.totalAmount !== undefined &&
    params.paidAmount !== undefined
  ) {
    const totalAmount = Math.max(0, round2(params.totalAmount));
    const paidAmount = Math.max(0, round2(params.paidAmount));
    const balance = Math.max(0, round2(totalAmount - paidAmount));

    const { error: pErr } = await supabase
      .from("payments")
      .update({
        total_amount: totalAmount,
        paid_amount: paidAmount,
        balance_amount: balance,
        balance_due_date: balance > 0 ? params.dueDate ?? payment.balance_due_date : null,
        method: params.method ?? payment.method,
        notes: params.notes ?? payment.notes,
      })
      .eq("id", payment.id);
    if (pErr) throw pErr;

    // Keep payment_entries aligned with edited paidAmount when 0 or 1 entry exists
    const { data: existingEntries } = await supabase
      .from("payment_entries")
      .select("*")
      .eq("payment_id", payment.id)
      .order("created_at", { ascending: true });
    let primaryEntryId: string | null = existingEntries?.[0]?.id ?? null;

    if (paidAmount > 0) {
      if (!existingEntries || existingEntries.length === 0) {
        const { data: insertedEntry } = await supabase
          .from("payment_entries")
          .insert({
            payment_id: payment.id,
            txn_id: payment.txn_id,
            amount: paidAmount,
            paid_on: payment.payment_date || todayISO(),
            method: params.method ?? payment.method,
            notes: params.notes || "Plan payment",
          })
          .select()
          .single();
        primaryEntryId = insertedEntry?.id ?? null;
      } else if (existingEntries.length === 1) {
        await supabase
          .from("payment_entries")
          .update({
            amount: paidAmount,
            method: params.method ?? payment.method,
          })
          .eq("id", existingEntries[0].id);
      } else {
        const currentSum = existingEntries.reduce(
          (s: number, e: any) => s + Number(e.amount),
          0
        );
        const delta = round2(paidAmount - currentSum);
        if (Math.abs(delta) > 0.01) {
          const last = existingEntries[existingEntries.length - 1];
          const adjustedLast = Math.max(0, round2(Number(last.amount) + delta));
          await supabase
            .from("payment_entries")
            .update({ amount: adjustedLast })
            .eq("id", last.id);
        }
      }
    }

    await supabase
      .from("payment_allocations")
      .update({ active: false })
      .eq("payment_id", payment.id)
      .eq("active", true);

    if (paidAmount > 0) {
      const boxes = effectiveDuration * Math.max(1, effectiveMeals.length);
      const autoSplit = calculatePaymentSplit({
        amountPaid: paidAmount,
        totalBoxes: boxes,
        productRate: effectiveProductRate,
        deliveryRate: effectiveDeliveryRate,
        profitRate: effectiveProfitRate,
        foodOpenPct: settings.foodOpenPct,
        foodReservePct: settings.foodReservePct,
      });
      const split = resolvePaymentSplit(autoSplit, params.customAllocation);

      const { error: aErr } = await supabase.from("payment_allocations").insert({
        payment_id: payment.id,
        payment_entry_id: primaryEntryId,
        txn_id: payment.txn_id,
        boxes,
        product_amount: split.productAmount,
        delivery_amount: split.deliveryAmount,
        profit_amount: split.profitAmount,
        food_total_amount: split.foodTotalAmount,
        food_open_amount: split.foodOpenAmount,
        food_reserve_amount: split.foodReserveAmount,
        allocation_date: payment.payment_date || todayISO(),
        active: true,
      });
      if (aErr) throw aErr;
    }
  }

  await logAudit(
    client.id,
    client.code,
    "Sales/Admin",
    "Edited Client Plan, Amount & Allocation",
    "client",
    client.id,
    `${params.name} · Paid ₹${params.paidAmount ?? 0}/₹${params.totalAmount ?? 0}`
  );
}

export async function saveMasterMenuMealOverride(meal: MasterMeal) {
  const { error } = await supabase.from("master_menu_custom").upsert(
    {
      day: meal.day,
      meal: meal.meal,
      title: meal.title,
      ingredients_json: meal.ingredients,
      base_cost: round2(meal.baseCost),
      macros_json: meal.macros,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "day,meal" }
  );
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Admin",
    "Updated Master Menu Baseline",
    "master_menu_custom",
    `${meal.day}:${meal.meal}`,
    `${meal.day} ${meal.mealLabel}: ${meal.title} (₹${round2(meal.baseCost)}, ${meal.macros.protein}g P / ${meal.macros.calories} kcal)`
  );
}

export async function resetMasterMenuMealOverride(day: DayOfWeek, meal: MealType) {
  const { error } = await supabase
    .from("master_menu_custom")
    .delete()
    .eq("day", day)
    .eq("meal", meal);
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Admin",
    "Reset Master Menu Baseline",
    "master_menu_custom",
    `${day}:${meal}`,
    `Restored ${day} ${meal} to default baseline`
  );
}


const MEAL_SLOT_TAG_RE = /^\[Slot:\s*([^\]]+)\]\s*/i;

export function parsePaymentEntryNotes(
  notes: string,
  fallbackSlot: string
): { mealSlot: string; cleanNotes: string } {
  const raw = (notes || "").trim();
  const match = raw.match(MEAL_SLOT_TAG_RE);
  if (!match) {
    return { mealSlot: fallbackSlot, cleanNotes: raw };
  }
  return {
    mealSlot: match[1].trim() || fallbackSlot,
    cleanNotes: raw.replace(MEAL_SLOT_TAG_RE, "").trim(),
  };
}

export function encodePaymentEntryNotes(
  mealSlot: string,
  cleanNotes: string,
  fallbackSlot: string
): string {
  const trimmedSlot = mealSlot.trim();
  const trimmedNotes = cleanNotes.trim();
  if (!trimmedSlot || trimmedSlot === fallbackSlot) {
    return trimmedNotes;
  }
  return trimmedNotes ? `[Slot: ${trimmedSlot}] ${trimmedNotes}` : `[Slot: ${trimmedSlot}]`;
}

export interface PaymentEntrySnapshot {
  prevAmount: number;
  prevPaidOn: string;
  prevMethod: string;
  prevNotes: string;
}

export function getPaymentEntryEditSnapshot(
  entryId: string,
  auditLogs: AuditLogRecord[]
): PaymentEntrySnapshot | null {
  const latest = auditLogs.find(
    (a) =>
      a.entity_id === entryId &&
      (a.entity === "payment_entry_snapshot" || a.entity === "payment_entry_reverted")
  );
  if (!latest || latest.entity !== "payment_entry_snapshot") return null;
  try {
    const parsed = JSON.parse(latest.details);
    if (typeof parsed?.prevAmount === "number") {
      return parsed as PaymentEntrySnapshot;
    }
  } catch {
    return null;
  }
  return null;
}

async function recalculatePaymentAndAllocations(params: {
  payment: PaymentRecord;
  sub?: SubscriptionRecord;
  settings: AllocationSettings;
}) {
  const { payment, sub, settings } = params;
  const { data: rows, error: eErr } = await supabase
    .from("payment_entries")
    .select("*")
    .eq("payment_id", payment.id)
    .order("paid_on", { ascending: true })
    .order("created_at", { ascending: true });
  if (eErr) throw eErr;

  const entries = rows || [];
  const newPaid = round2(entries.reduce((s, r) => s + Number(r.amount || 0), 0));
  const newBalance = Math.max(0, round2(payment.total_amount - newPaid));
  const latestEntry = entries[entries.length - 1];

  const { error: pErr } = await supabase
    .from("payments")
    .update({
      paid_amount: newPaid,
      balance_amount: newBalance,
      balance_due_date: newBalance > 0 ? payment.balance_due_date : null,
      method: latestEntry?.method ?? payment.method,
      payment_date: latestEntry?.paid_on ?? payment.payment_date,
    })
    .eq("id", payment.id);
  if (pErr) throw pErr;

  await supabase
    .from("payment_allocations")
    .update({ active: false })
    .eq("payment_id", payment.id)
    .eq("active", true);

  if (sub && entries.length > 0) {
    const boxes = sub.duration_days * Math.max(1, sub.meals.length);
    let runProd = 0;
    let runDel = 0;
    let runProf = 0;

    for (const entry of entries) {
      const amt = Number(entry.amount || 0);
      if (amt <= 0) continue;
      const split = calculatePaymentSplit({
        amountPaid: amt,
        totalBoxes: boxes,
        productRate: sub.product_rate,
        deliveryRate: sub.delivery_rate,
        profitRate: sub.profit_rate,
        foodOpenPct: settings.foodOpenPct,
        foodReservePct: settings.foodReservePct,
        priorProductAllocated: runProd,
        priorDeliveryAllocated: runDel,
        priorProfitAllocated: runProf,
      });
      runProd = round2(runProd + split.productAmount);
      runDel = round2(runDel + split.deliveryAmount);
      runProf = round2(runProf + split.profitAmount);

      const { error: aErr } = await supabase.from("payment_allocations").insert({
        payment_id: payment.id,
        payment_entry_id: entry.id,
        txn_id: entry.txn_id,
        boxes,
        product_amount: split.productAmount,
        delivery_amount: split.deliveryAmount,
        profit_amount: split.profitAmount,
        food_total_amount: split.foodTotalAmount,
        food_open_amount: split.foodOpenAmount,
        food_reserve_amount: split.foodReserveAmount,
        allocation_date: entry.paid_on,
        active: true,
      });
      if (aErr) throw aErr;
    }
  }
}

export async function editPaymentEntry(params: {
  client: ClientRecord;
  entry: PaymentEntryRecord;
  payment: PaymentRecord;
  sub?: SubscriptionRecord;
  settings: AllocationSettings;
  amount: number;
  paidOn: string;
  method: string;
  notes: string;
}) {
  const { client, entry, payment, sub, settings } = params;
  if (params.amount < 0) {
    throw new Error("Payment amount cannot be negative.");
  }

  const snapshot: PaymentEntrySnapshot = {
    prevAmount: entry.amount,
    prevPaidOn: entry.paid_on,
    prevMethod: entry.method,
    prevNotes: entry.notes || "",
  };

  const { error } = await supabase
    .from("payment_entries")
    .update({
      amount: round2(params.amount),
      paid_on: params.paidOn,
      method: params.method,
      notes: params.notes,
    })
    .eq("id", entry.id);
  if (error) throw error;

  await recalculatePaymentAndAllocations({ payment, sub, settings });

  await logAudit(
    client.id,
    client.code,
    "Sales/Admin",
    "Payment Entry Snapshot",
    "payment_entry_snapshot",
    entry.id,
    JSON.stringify(snapshot)
  );
  await logAudit(
    client.id,
    client.code,
    "Sales/Admin",
    "Edited Payment History Entry",
    "payment_entry",
    entry.id,
    `${entry.txn_id}: ₹${entry.amount} (${entry.paid_on}) -> ₹${round2(params.amount)} (${params.paidOn})`
  );
}

export async function undoOrRevertPaymentEntry(params: {
  client: ClientRecord;
  entry: PaymentEntryRecord;
  payment: PaymentRecord;
  sub?: SubscriptionRecord;
  settings: AllocationSettings;
  auditLogs: AuditLogRecord[];
}): Promise<"reverted_edit" | "reversed_entry"> {
  const { client, entry, payment, sub, settings, auditLogs } = params;
  const snapshot = getPaymentEntryEditSnapshot(entry.id, auditLogs);

  if (snapshot) {
    const { error } = await supabase
      .from("payment_entries")
      .update({
        amount: snapshot.prevAmount,
        paid_on: snapshot.prevPaidOn,
        method: snapshot.prevMethod,
        notes: snapshot.prevNotes,
      })
      .eq("id", entry.id);
    if (error) throw error;

    await recalculatePaymentAndAllocations({ payment, sub, settings });
    await logAudit(
      client.id,
      client.code,
      "Sales/Admin",
      "Reverted Edited Payment Entry",
      "payment_entry_reverted",
      entry.id,
      `${entry.txn_id} restored to ₹${snapshot.prevAmount} (${snapshot.prevPaidOn})`
    );
    return "reverted_edit";
  }

  await supabase
    .from("payment_allocations")
    .delete()
    .eq("payment_entry_id", entry.id);

  const { error } = await supabase
    .from("payment_entries")
    .delete()
    .eq("id", entry.id);
  if (error) throw error;

  await recalculatePaymentAndAllocations({ payment, sub, settings });
  await logAudit(
    client.id,
    client.code,
    "Sales/Admin",
    "Reversed Accidental Payment Entry",
    "payment_entry",
    entry.id,
    `${entry.txn_id}: ₹${entry.amount} (${entry.paid_on}, ${entry.method}) removed & balances recalculated`
  );
  return "reversed_entry";
}

export async function deleteClientPermanently(client: ClientRecord) {
  const { data: pays } = await supabase
    .from("payments")
    .select("id")
    .eq("client_id", client.id);
  const payIds = (pays || []).map((p: any) => p.id);

  if (payIds.length > 0) {
    await supabase.from("payment_allocations").delete().in("payment_id", payIds);
    await supabase.from("payment_entries").delete().in("payment_id", payIds);
  }
  await supabase.from("payments").delete().eq("client_id", client.id);
  await supabase.from("meal_logs").delete().eq("client_id", client.id);
  await supabase.from("subscriptions").delete().eq("client_id", client.id);
  await supabase
    .from("enquiries")
    .update({ converted_client_id: null, status: "quoted" })
    .eq("converted_client_id", client.id);

  const { error } = await supabase.from("clients").delete().eq("id", client.id);
  if (error) throw error;

  await logAudit(
    null,
    client.code,
    "Admin/Sales",
    "Permanently Deleted Client",
    "client",
    client.id,
    `${client.name} (${client.code}) and all schedules, logs & payment records permanently removed`
  );
}


export async function deleteEnquiry(enquiry: EnquiryRecord) {
  const { error } = await supabase
    .from("enquiries")
    .delete()
    .eq("id", enquiry.id);
  if (error) throw error;

  await logAudit(
    enquiry.converted_client_id ?? null,
    null,
    "Admin/Sales",
    "Deleted Enquiry",
    "enquiry",
    enquiry.id,
    `${enquiry.name} (${enquiry.phone} · ${enquiry.plan_type}, ₹${enquiry.final_total_price}) deleted`
  );
}


export async function updateClientSubscriptionMenu(params: {
  client: ClientRecord;
  sub: SubscriptionRecord;
  scaledMenu: ScaledMeal[];
}) {
  const { client, sub, scaledMenu } = params;
  const { error } = await supabase
    .from("subscriptions")
    .update({ scaled_menu: scaledMenu })
    .eq("id", sub.id);
  if (error) throw error;

  await logAudit(
    client.id,
    client.code,
    "Sales/Admin",
    "Edited Client Menu",
    "subscription",
    sub.id,
    `Updated ${scaledMenu.length} meal items in client menu (${client.name})`
  );
}

export async function updateMultipleClientsTodayMenu(params: {
  targets: { client: ClientRecord; sub: SubscriptionRecord }[];
  todayDay: DayOfWeek;
  updatedMealsForToday: Partial<Record<MealType, ScaledMeal>>;
  allMasterMenu: MasterMeal[];
}) {
  const { targets, todayDay, updatedMealsForToday, allMasterMenu } = params;
  const mealTypesToApply = Object.keys(updatedMealsForToday) as MealType[];
  if (mealTypesToApply.length === 0) {
    throw new Error("No meals modified to update.");
  }

  let updatedCount = 0;
  for (const { client, sub } of targets) {
    const subMealTypes = new Set(
      sub.meals.map((m) => m.meal.toLowerCase() as MealType)
    );
    const applicableTypes = mealTypesToApply.filter((mt) =>
      subMealTypes.has(mt)
    );
    if (applicableTypes.length === 0) continue;

    const baseMenu =
      sub.scaled_menu && sub.scaled_menu.length > 0
        ? sub.scaled_menu.map((m) => ({ ...m }))
        : buildManualFixedSixDayMenu(allMasterMenu);

    let nextMenu = [...baseMenu];
    for (const mt of applicableTypes) {
      const replacement = updatedMealsForToday[mt];
      if (!replacement) continue;
      const stamped: ScaledMeal = {
        ...replacement,
        day: todayDay,
        meal: mt,
        mealLabel: replacement.mealLabel,
      };
      const idx = nextMenu.findIndex(
        (m) => m.day === todayDay && m.meal === mt
      );
      if (idx >= 0) {
        nextMenu[idx] = stamped;
      } else {
        nextMenu.push(stamped);
      }
    }

    const { error } = await supabase
      .from("subscriptions")
      .update({ scaled_menu: nextMenu })
      .eq("id", sub.id);
    if (error) throw error;

    await logAudit(
      client.id,
      client.code,
      "Sales/Admin",
      "Edited Today Menu",
      "subscription",
      sub.id,
      `Updated ${todayDay} (${applicableTypes.join(", ")}) menu for ${client.name}`
    );
    updatedCount++;
  }
  return updatedCount;
}

export async function adminSetClientPortalPassword(params: {
  clientId: string;
  password: string;
}) {
  const { error } = await supabase.rpc("admin_set_client_portal_password", {
    p_client_id: params.clientId,
    p_password: params.password,
  });
  if (error) throw error;
}

export async function adminInitiateSkipRequest(params: {
  clientId: string;
  subscriptionId: string;
  skipDate: string;
  meals: string[];
  reason?: string;
}) {
  const { data, error } = await supabase.rpc("admin_initiate_skip_request", {
    p_client_id: params.clientId,
    p_subscription_id: params.subscriptionId,
    p_skip_date: params.skipDate,
    p_meals: params.meals,
    p_reason: params.reason ?? "",
  });
  if (error) throw error;
  return data as SkipRequestRecord;
}

export async function adminResolveSkipRequest(params: {
  requestId: string;
  approve: boolean;
  note?: string;
}) {
  const { data, error } = await supabase.rpc("admin_resolve_skip_request", {
    p_request_id: params.requestId,
    p_approve: params.approve,
    p_note: params.note ?? "",
  });
  if (error) throw error;
  return data as SkipRequestRecord;
}
