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
  calculateProRataPaymentSplit,
  DEFAULT_ALLOCATION_SETTINGS,
  defaultProfitPerBox,
  resolvePaymentSplit,
  type AllocationSettings,
  type CustomAllocationOverride,
  type FinAccount,
} from "./finance";
import {
  getDisplayIngredients,
  getStandardIngredientPerUnit,
  MASTER_MENU,
  STANDARD_INGREDIENT_NUTRITION,
  sumIngredientsMacros,
  type DayOfWeek,
  type IngredientUnit,
  type MacroRole,
  type MasterMeal,
  type MealType,
  type MenuIngredient,
} from "./master-menu";
import {
  buildManualFixedSixDayMenu,
  type ScaledMeal,
} from "./scaling";
import {
  encodeMealPayTag,
  extractMealPayFromNotes,
  type MealPaidSplit,
  type MealSlotPayMap,
} from "./meal-payment";
import {
  allocateTotalBoxesBySlot,
  buildPlanDays,
  buildSubscriptionPlanDays,
  carryForwardDate,
  computeEndDate,
  dailyPlannedBoxes,
  ddmmyyyy,
  endWithCarry,
  MEAL_ORDER,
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
  kitchen_cost_per_box?: number;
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
  status:
    | "pending_admin"
    | "pending_client"
    | "confirmed"
    | "auto_approved"
    | "rejected"
    | "reverted";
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
  kitchen_rate?: number;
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
  kitchen_amount?: number;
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

export type StickerSlotStatus = "hidden" | "saved" | "no_update";

export interface StickerSlotState {
  status: StickerSlotStatus;
  published: boolean;
}

export interface DailyStickerPublishRecord {
  publish_date: string;
  breakfast: StickerSlotState;
  lunch: StickerSlotState;
  dinner: StickerSlotState;
  updated_at?: string;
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
    stickerPublishes?: {
      breakfast?: StickerSlotState;
      lunch?: StickerSlotState;
      dinner?: StickerSlotState;
    };
  } | null;
}

export interface MasterCatalogItem {
  id: string;
  name: string;
  unit: IngredientUnit;
  pricingMode: "per_unit" | "flat" | "tiered";
  unitCost: number;
  baseCost: number;
  costLabel: string;
  defaultQty: number;
  minQty?: number;
  maxQty?: number;
  macroRole: MacroRole;
  proteinPerUnit: number;
  carbsPerUnit: number;
  fiberPerUnit: number;
  fatPerUnit: number;
  caloriesPerUnit: number;
  isDefault?: boolean;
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
  catalogConfig?: {
    customItems: MasterCatalogItem[];
    deletedNames: string[];
  };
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
  dailyStickerPublishes?: DailyStickerPublishRecord[];
  auditLogs: AuditLogRecord[];
  skipRequests?: SkipRequestRecord[];
  accountSummaries: {
    product: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
    delivery: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
    kitchen: { opening: number; allocated: number; expenses: number; balance: number; purchases: number };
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
    stickerPubRes,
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
    supabase
      .from("daily_sticker_publishes")
      .select("*")
      .order("publish_date", { ascending: false })
      .limit(14),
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
        kitchenPerBox:
          sRow.kitchen_per_box != null ? Number(sRow.kitchen_per_box) : 5,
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
    kitchen: 0,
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

  const catalogRow = menuOverrides.find(
    (o) => o.day === "__catalog__" && o.meal === "__items__"
  );
  const catalogConfig = catalogRow
    ? {
        customItems: Array.isArray(catalogRow.ingredients_json)
          ? (catalogRow.ingredients_json as MasterCatalogItem[])
          : [],
        deletedNames: Array.isArray((catalogRow.macros_json as any)?.deletedNames)
          ? ((catalogRow.macros_json as any).deletedNames as string[])
          : [],
      }
    : undefined;

  const enquiries: EnquiryRecord[] = (enqRes.data || []).map((e: any) => ({
    ...e,
    avg_food_per_box: Number(e.avg_food_per_box),
    product_cost_per_box: Number(e.product_cost_per_box),
    kitchen_cost_per_box:
      e.kitchen_cost_per_box != null
        ? Number(e.kitchen_cost_per_box)
        : Number(e.custom_meal_targets?.kitchenPerBox ?? 5),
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
    kitchen_rate:
      s.kitchen_rate != null
        ? Number(s.kitchen_rate)
        : Number(s.target_macros?.kitchenRate ?? 5),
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
    kitchen_amount: Number(a.kitchen_amount ?? 0),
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
  const dailyStickerPublishes: DailyStickerPublishRecord[] = stickerPubRes.error
    ? dailyChecklists
        .filter((c) => Boolean(c.report_snapshot?.stickerPublishes))
        .map((c) => {
          const sp = c.report_snapshot?.stickerPublishes;
          return {
            publish_date: c.date.slice(0, 10),
            breakfast: sp?.breakfast ?? { status: "hidden", published: false },
            lunch: sp?.lunch ?? { status: "hidden", published: false },
            dinner: sp?.dinner ?? { status: "hidden", published: false },
          };
        })
    : (stickerPubRes.data || []).map((row: any) => ({
        publish_date: String(row.publish_date).slice(0, 10),
        breakfast: {
          status: (row.breakfast_status || "hidden") as StickerSlotStatus,
          published: Boolean(row.breakfast_published),
        },
        lunch: {
          status: (row.lunch_status || "hidden") as StickerSlotStatus,
          published: Boolean(row.lunch_published),
        },
        dinner: {
          status: (row.dinner_status || "hidden") as StickerSlotStatus,
          published: Boolean(row.dinner_published),
        },
        updated_at: row.updated_at,
      }));
  let auditLogs: AuditLogRecord[] = auditRes.data || [];
  let skipRequests: SkipRequestRecord[] = skipReqRes.error
    ? []
    : ((skipReqRes.data || []) as SkipRequestRecord[]);

  // Auto-Expire Check (24h–72h grace period without upgrade -> move client to inactive)
  await runAutoExpireCheck(clients, subscriptions, settings.autoExpireHours);

  // 24-Hour Auto-Approve sweep for unconfirmed admin-initiated skips
  const autoApprovedCount = await runAutoApproveExpiredAdminSkips(
    clients,
    subscriptions,
    mealLogs,
    skipRequests
  );
  if (autoApprovedCount > 0) {
    const [freshSubRes, freshLogRes, freshSkipRes, freshAuditRes] =
      await Promise.all([
        supabase
          .from("subscriptions")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("meal_logs")
          .select("*")
          .order("log_date", { ascending: true }),
        supabase
          .from("skip_requests")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("audit_logs")
          .select("*")
          .order("id", { ascending: false })
          .limit(300),
      ]);
    if (freshSubRes.data) {
      subscriptions.splice(
        0,
        subscriptions.length,
        ...((freshSubRes.data as any[]) || []).map((s: any) => ({
          ...s,
          package_amount: Number(s.package_amount),
          product_rate: Number(s.product_rate),
          delivery_rate: Number(s.delivery_rate),
          kitchen_rate:
            s.kitchen_rate != null
              ? Number(s.kitchen_rate)
              : Number(s.target_macros?.kitchenRate ?? settings.kitchenPerBox ?? 5),
          profit_rate: Number(s.profit_rate),
          meals: s.meals || [],
          scaled_menu: s.scaled_menu || [],
        }))
      );
    }
    if (freshLogRes.data) {
      mealLogs.splice(0, mealLogs.length, ...((freshLogRes.data as MealLogRecord[]) || []));
    }
    if (freshSkipRes.data) {
      skipRequests = freshSkipRes.data as SkipRequestRecord[];
    }
    if (freshAuditRes.data) {
      auditLogs = freshAuditRes.data as AuditLogRecord[];
    }
  }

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
    catalogConfig,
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
    dailyStickerPublishes,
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

  const kitExps = activeExps.filter((e) => e.account === "kitchen");
  const kitAlloc = sum(activeAllocs, (a) => Number(a.kitchen_amount ?? 0));
  const kitExp = sum(kitExps, (e) => e.amount);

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
    kitchen: {
      opening: o.kitchen ?? 0,
      allocated: kitAlloc,
      expenses: kitExp,
      balance: round2((o.kitchen ?? 0) + kitAlloc - kitExp),
      purchases: kitExps.length,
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
  kitchenCostPerBox?: number;
  profitPerBox: number;
  deliveryCostPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  discountAmount: number;
  finalTotalPrice: number;
}) {
  const kitchenCost = payload.kitchenCostPerBox ?? 5;
  const baseEnqPayload = {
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
    custom_meal_targets: {
      ...payload.customMealTargets,
      kitchenPerBox: kitchenCost,
    },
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
  };
  let { data, error } = await supabase
    .from("enquiries")
    .insert({ ...baseEnqPayload, kitchen_cost_per_box: kitchenCost })
    .select()
    .single();
  if (error && /kitchen_cost_per_box|PGRST204/i.test(error.message || "")) {
    const retry = await supabase
      .from("enquiries")
      .insert(baseEnqPayload)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }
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
  kitchenRate?: number;
  profitRate: number;
  customAllocation?: CustomAllocationOverride | null;
  totalBoxesOverride?: number;
  notes?: string;
  mealPaymentPlan?: MealSlotPayMap;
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

  const kitchenRate =
    params.kitchenRate ??
    enq.kitchen_cost_per_box ??
    enq.custom_meal_targets?.kitchenPerBox ??
    settings.kitchenPerBox ??
    5;
  const baseSubPayload = {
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
      kitchenRate,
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
      ...(params.mealPaymentPlan ? { mealPaymentPlan: params.mealPaymentPlan } : {}),
    },
    scaled_menu: enq.scaled_menu,
    package_amount: params.totalAmount,
    product_rate: params.productRate,
    delivery_rate: params.deliveryRate,
    profit_rate: params.profitRate,
    notes: params.notes || "",
  };
  let { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({ ...baseSubPayload, kitchen_rate: kitchenRate })
    .select()
    .single();
  if (sErr && /kitchen_rate|PGRST204/i.test(sErr.message || "")) {
    const retry = await supabase
      .from("subscriptions")
      .insert(baseSubPayload)
      .select()
      .single();
    sub = retry.data;
    sErr = retry.error;
  }
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = params.startDate || todayISO();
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
    const mealPaidOnly = params.mealPaymentPlan
      ? Object.fromEntries(
          Object.entries(params.mealPaymentPlan).map(([k, v]) => [k, v?.paid ?? 0])
        )
      : undefined;
    const { error: eErr } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: encodeMealPayTag(mealPaidOnly, "Conversion payment"),
      });
    if (eErr) throw eErr;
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
  kitchenRate?: number;
  profitRate: number;
  customAllocation?: CustomAllocationOverride | null;
  notes?: string;
  mealPaymentPlan?: MealSlotPayMap;
}) {
  const kitchenRate = params.kitchenRate ?? params.settings.kitchenPerBox ?? 5;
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

  const baseDirectSub = {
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
      kitchenRate,
      customerType: params.customerType,
      ...(params.proteinPerBox != null ? { proteinPerBox: params.proteinPerBox } : {}),
      totalBoxes,
      ...(params.mealPaymentPlan ? { mealPaymentPlan: params.mealPaymentPlan } : {}),
    },
    scaled_menu: params.scaledMenu,
    package_amount: params.totalAmount,
    product_rate: params.productRate,
    delivery_rate: params.deliveryRate,
    profit_rate: params.profitRate,
    notes: params.notes || "",
  };
  let { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({ ...baseDirectSub, kitchen_rate: kitchenRate })
    .select()
    .single();
  if (sErr && /kitchen_rate|PGRST204/i.test(sErr.message || "")) {
    const retry = await supabase
      .from("subscriptions")
      .insert(baseDirectSub)
      .select()
      .single();
    sub = retry.data;
    sErr = retry.error;
  }
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = params.startDate || todayISO();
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
    const mealPaidOnly = params.mealPaymentPlan
      ? Object.fromEntries(
          Object.entries(params.mealPaymentPlan).map(([k, v]) => [k, v?.paid ?? 0])
        )
      : undefined;
    const { error: eErr } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: encodeMealPayTag(mealPaidOnly, "Direct client initial payment"),
      });
    if (eErr) throw eErr;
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
  planType?: "trial" | "package";
  goal?: string;
  dietPreference?: string;
  settings: AllocationSettings;
  meals: MealSlot[];
  schedule: Schedule;
  durationDays: number;
  startDate: string;
  scaledMenu?: ScaledMeal[];
  productRate?: number;
  deliveryRate?: number;
  kitchenRate?: number;
  profitRate?: number;
  totalBoxesOverride?: number;
  notes?: string;
  totalAmount: number;
  paidAmount: number;
  method: string;
  dueDate: string | null;
  customAllocation?: CustomAllocationOverride | null;
  mealPaymentPlan?: MealSlotPayMap;
}) {
  const { client, oldSub, mode, settings } = params;
  const planType = params.planType ?? "package";
  const endDate = computeEndDate(params.startDate, params.durationDays, params.schedule);

  // Mark superseded subscription as converted so only the new upgraded plan stays active
  await supabase
    .from("subscriptions")
    .update({ status: "converted" })
    .eq("id", oldSub.id);

  const clientUpdate: Record<string, any> = {
    status: "active",
    ...(params.goal ? { goal: params.goal } : {}),
  };
  let { error: cuErr } = await supabase
    .from("clients")
    .update({
      ...clientUpdate,
      ...(params.dietPreference ? { diet_preference: params.dietPreference } : {}),
    })
    .eq("id", client.id);
  if (cuErr && /diet_preference|PGRST204/i.test(cuErr.message || "")) {
    const retry = await supabase
      .from("clients")
      .update(clientUpdate)
      .eq("id", client.id);
    cuErr = retry.error;
  }
  if (cuErr) throw cuErr;

  const productRate = params.productRate ?? oldSub.product_rate ?? settings.productPerBox;
  const deliveryRate = params.deliveryRate ?? oldSub.delivery_rate ?? settings.deliveryPerBox;
  const kitchenRate = params.kitchenRate ?? oldSub.kitchen_rate ?? settings.kitchenPerBox ?? 5;
  const profitRate =
    params.profitRate ?? defaultProfitPerBox(params.meals.length, settings);

  const prevTargetMacros = { ...(oldSub.target_macros || {}) };
  if (params.totalBoxesOverride && params.totalBoxesOverride > 0) {
    prevTargetMacros.totalBoxes = Math.round(params.totalBoxesOverride);
  } else if (prevTargetMacros.customerType === "box") {
    prevTargetMacros.totalBoxes =
      Math.max(1, params.durationDays) * Math.max(1, dailyPlannedBoxes(params.meals));
  } else {
    delete prevTargetMacros.totalBoxes;
  }
  if (params.mealPaymentPlan) {
    prevTargetMacros.mealPaymentPlan = params.mealPaymentPlan;
  }
  prevTargetMacros.kitchenRate = kitchenRate;

  const baseUpgradeSub = {
    client_id: client.id,
    type: planType,
    goal: params.goal ?? oldSub.goal,
    meals: params.meals,
    schedule: params.schedule,
    start_date: params.startDate,
    duration_days: params.durationDays,
    base_end_date: endDate,
    end_date: endDate,
    status: "active",
    converted_from: oldSub.id,
    target_macros: prevTargetMacros,
    scaled_menu: params.scaledMenu ?? oldSub.scaled_menu,
    package_amount: params.totalAmount,
    product_rate: productRate,
    delivery_rate: deliveryRate,
    profit_rate: profitRate,
    notes: params.notes ?? oldSub.notes ?? "",
  };
  let { data: sub, error: sErr } = await supabase
    .from("subscriptions")
    .insert({ ...baseUpgradeSub, kitchen_rate: kitchenRate })
    .select()
    .single();
  if (sErr && /kitchen_rate|PGRST204/i.test(sErr.message || "")) {
    const retry = await supabase
      .from("subscriptions")
      .insert(baseUpgradeSub)
      .select()
      .single();
    sub = retry.data;
    sErr = retry.error;
  }
  if (sErr) throw sErr;

  const balance = Math.max(0, round2(params.totalAmount - params.paidAmount));
  const payDate = params.startDate || todayISO();
  const { data: pay, error: pErr } = await supabase
    .from("payments")
    .insert({
      client_id: client.id,
      subscription_id: sub.id,
      kind: planType,
      total_amount: params.totalAmount,
      paid_amount: params.paidAmount,
      balance_amount: balance,
      balance_due_date: balance > 0 ? params.dueDate : null,
      method: params.method,
      payment_date: payDate,
      status: "active",
      notes: params.notes || `${mode} plan`,
    })
    .select()
    .single();
  if (pErr) throw pErr;

  if (params.paidAmount > 0) {
    const mealPaidOnly = params.mealPaymentPlan
      ? Object.fromEntries(
          Object.entries(params.mealPaymentPlan).map(([k, v]) => [k, v?.paid ?? 0])
        )
      : undefined;
    const { error: eErr } = await supabase
      .from("payment_entries")
      .insert({
        payment_id: pay.id,
        txn_id: pay.txn_id,
        amount: params.paidAmount,
        paid_on: payDate,
        method: params.method,
        notes: encodeMealPayTag(mealPaidOnly, `${mode} payment`),
      });
    if (eErr) throw eErr;
  }

  await logAudit(
    client.id,
    client.code,
    "Sales",
    mode === "convert"
      ? `Converted to ${planType === "trial" ? "Trial" : "Package"}`
      : `Upgraded / Renewed (${planType === "trial" ? "Trial" : "Package"})`,
    "subscription",
    sub.id,
    `${params.durationDays}d (${params.meals.map((m) => m.meal).join(", ")}) · Paid ₹${params.paidAmount}/₹${params.totalAmount}`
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
  mealPaidNow?: MealPaidSplit;
}) {
  const { client, payment, sub, amount, paidOn, method } = params;
  if (amount <= 0 || amount > payment.balance_amount + 0.01) {
    throw new Error("Invalid balance amount.");
  }

  const newPaid = round2(payment.paid_amount + amount);
  const newBal = Math.max(0, round2(payment.total_amount - newPaid));

  const { error: eErr } = await supabase
    .from("payment_entries")
    .insert({
      payment_id: payment.id,
      amount,
      paid_on: paidOn,
      method,
      notes: encodeMealPayTag(params.mealPaidNow, "Balance payment"),
    });
  if (eErr) throw eErr;

  await supabase
    .from("payments")
    .update({
      paid_amount: newPaid,
      balance_amount: newBal,
      balance_due_date: newBal > 0 ? params.dueDate ?? payment.balance_due_date : null,
    })
    .eq("id", payment.id);

  if (sub && params.mealPaidNow) {
    const existingPlan = (sub.target_macros?.mealPaymentPlan || {}) as MealSlotPayMap;
    const nextPlan: MealSlotPayMap = { ...existingPlan };
    for (const sl of sub.meals || []) {
      const prev = nextPlan[sl.meal] ?? { total: 0, paid: 0 };
      const added = Math.max(0, Number(params.mealPaidNow[sl.meal] ?? 0));
      nextPlan[sl.meal] = {
        total: Number(prev.total ?? 0),
        paid: round2(Number(prev.paid ?? 0) + added),
      };
    }
    await supabase
      .from("subscriptions")
      .update({
        target_macros: {
          ...(sub.target_macros || {}),
          mealPaymentPlan: nextPlan,
        },
      })
      .eq("id", sub.id);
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

  if (
    params.account === "product" ||
    params.account === "profit" ||
    params.account === "kitchen"
  ) {
    const avail = Math.max(
      0,
      params.account === "product"
        ? params.data.accountSummaries.product.balance
        : params.account === "kitchen"
          ? params.data.accountSummaries.kitchen.balance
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
  if (error) {
    if (
      params.account === "kitchen" &&
      /account_expenses_account_check|check constraint/i.test(error.message || "")
    ) {
      throw new Error(
        "Run supabase/migrations/0003_kitchen_finance_account.sql in Supabase SQL Editor to enable Kitchen expenses."
      );
    }
    throw error;
  }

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
  if (
    expense.account === "product" ||
    expense.account === "profit" ||
    expense.account === "kitchen"
  ) {
    const avail = Math.max(
      0,
      expense.account === "product"
        ? params.data.accountSummaries.product.balance
        : expense.account === "kitchen"
          ? params.data.accountSummaries.kitchen.balance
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
  const settingsPayload = {
    id: 1,
    product_per_box: settings.productPerBox,
    delivery_per_box: settings.deliveryPerBox,
    kitchen_per_box: settings.kitchenPerBox ?? 5,
    profit_per_box_1_meal: settings.profitPerBox1Meal,
    profit_per_box_2_meals: settings.profitPerBox2Meals,
    profit_per_box_3_meals: settings.profitPerBox3Meals,
    food_open_pct: settings.foodOpenPct,
    food_reserve_pct: settings.foodReservePct,
    auto_expire_hours: settings.autoExpireHours,
    updated_at: new Date().toISOString(),
  };
  let { error: sErr } = await supabase.from("allocation_settings").upsert(settingsPayload);
  if (sErr && /kitchen_per_box|PGRST204/i.test(sErr.message || "")) {
    const { kitchen_per_box: _omit, ...fallbackSettings } = settingsPayload;
    const retry = await supabase.from("allocation_settings").upsert(fallbackSettings);
    sErr = retry.error;
  }
  if (sErr) throw sErr;

  for (const [account, amount] of Object.entries(openingBalances)) {
    const numericAmt = Number(amount || 0);
    const { error: obErr } = await supabase.from("opening_balances").upsert({
      account,
      amount: numericAmt,
      updated_at: new Date().toISOString(),
    });
    if (obErr) {
      if (account === "kitchen" && numericAmt === 0) {
        continue;
      }
      if (account === "kitchen") {
        throw new Error(
          "Run supabase/migrations/0003_kitchen_finance_account.sql in Supabase SQL Editor to save a Kitchen opening balance."
        );
      }
      throw obErr;
    }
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
  kitchenCostPerBox?: number;
  profitPerBox: number;
  deliveryCostPerBox: number;
  discountType: "none" | "percent" | "flat";
  discountValue: number;
  discountAmount: number;
  finalTotalPrice: number;
}) {
  const customTargets = {
    ...(params.customMealTargets || {}),
    kitchenPerBox: params.kitchenCostPerBox ?? 5,
  };
  const enquiryPayload = {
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
    custom_meal_targets: customTargets,
    plan_type: params.planType,
    duration_days: params.durationDays,
    schedule: params.schedule,
    meals: params.meals,
    scaled_menu: params.scaledMenu,
    avg_food_per_box: params.avgFoodPerBox,
    product_cost_per_box: params.productCostPerBox,
    kitchen_cost_per_box: params.kitchenCostPerBox ?? 5,
    profit_per_box: params.profitPerBox,
    delivery_cost_per_box: params.deliveryCostPerBox,
    discount_type: params.discountType,
    discount_value: params.discountValue,
    discount_amount: params.discountAmount,
    final_total_price: params.finalTotalPrice,
  };
  let { error } = await supabase
    .from("enquiries")
    .update(enquiryPayload)
    .eq("id", params.enquiryId);
  if (error && /kitchen_cost_per_box|PGRST204/i.test(error.message || "")) {
    const { kitchen_cost_per_box: _omit, ...fallbackPayload } = enquiryPayload;
    const retry = await supabase
      .from("enquiries")
      .update(fallbackPayload)
      .eq("id", params.enquiryId);
    error = retry.error;
  }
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
  kitchenRate?: number;
  profitRate?: number;
  customAllocation?: CustomAllocationOverride | null;
  mealPaymentPlan?: MealSlotPayMap;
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
  const effectiveKitchenRate =
    params.kitchenRate ?? sub?.kitchen_rate ?? settings.kitchenPerBox ?? 5;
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
    const subUpdatePayload = {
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
      kitchen_rate: effectiveKitchenRate,
      profit_rate: effectiveProfitRate,
      notes: params.notes ?? sub.notes,
      ...(params.mealPaymentPlan
        ? {
            target_macros: {
              ...(sub.target_macros || {}),
              mealPaymentPlan: params.mealPaymentPlan,
            },
          }
        : {}),
    };
    let { error: sErr } = await supabase
      .from("subscriptions")
      .update(subUpdatePayload)
      .eq("id", sub.id);
    if (sErr && /kitchen_rate|PGRST204/i.test(sErr.message || "")) {
      const { kitchen_rate: _omit, ...fallbackSub } = subUpdatePayload;
      const retry = await supabase
        .from("subscriptions")
        .update(fallbackSub)
        .eq("id", sub.id);
      sErr = retry.error;
    }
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

    const { data: existingActiveAllocs } = await supabase
      .from("payment_allocations")
      .select("*")
      .eq("payment_id", payment.id)
      .eq("active", true);

    if (existingActiveAllocs && existingActiveAllocs.length > 0 && paidAmount > 0) {
      await supabase
        .from("payment_allocations")
        .update({ active: false })
        .eq("payment_id", payment.id)
        .eq("active", true);

      const boxes =
        Number(sub?.target_macros?.totalBoxes) ||
        effectiveDuration * Math.max(1, dailyPlannedBoxes(effectiveMeals));
      const autoSplit = calculatePaymentSplit({
        amountPaid: paidAmount,
        totalBoxes: boxes,
        productRate: effectiveProductRate,
        deliveryRate: effectiveDeliveryRate,
        kitchenRate: effectiveKitchenRate,
        profitRate: effectiveProfitRate,
        foodOpenPct: settings.foodOpenPct,
        foodReservePct: settings.foodReservePct,
      });
      const split = resolvePaymentSplit(autoSplit, params.customAllocation);

      const allocPayload = {
        payment_id: payment.id,
        payment_entry_id: primaryEntryId,
        txn_id: payment.txn_id,
        boxes,
        product_amount: split.productAmount,
        delivery_amount: split.deliveryAmount,
        kitchen_amount: split.kitchenAmount,
        profit_amount: split.profitAmount,
        food_total_amount: split.foodTotalAmount,
        food_open_amount: split.foodOpenAmount,
        food_reserve_amount: split.foodReserveAmount,
        allocation_date: payment.payment_date || todayISO(),
        active: true,
      };
      let { error: aErr } = await supabase
        .from("payment_allocations")
        .insert(allocPayload);
      if (aErr && /kitchen_amount|PGRST204/i.test(aErr.message || "")) {
        const { kitchen_amount: _omit, ...fallbackAlloc } = allocPayload;
        const retry = await supabase
          .from("payment_allocations")
          .insert(fallbackAlloc);
        aErr = retry.error;
      }
      if (aErr) throw aErr;
    } else if (paidAmount <= 0) {
      await supabase
        .from("payment_allocations")
        .update({ active: false })
        .eq("payment_id", payment.id)
        .eq("active", true);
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
  const raw = extractMealPayFromNotes(notes || "").cleanNotes;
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

  const { data: priorActiveAllocs } = await supabase
    .from("payment_allocations")
    .select("*")
    .eq("payment_id", payment.id)
    .eq("active", true);

  const convertedEntryIds = new Set(
    (priorActiveAllocs || [])
      .map((a: any) => a.payment_entry_id)
      .filter((id): id is string => Boolean(id))
  );
  const legacyConvertedCount = (priorActiveAllocs || []).filter(
    (a: any) => !a.payment_entry_id
  ).length;

  await supabase
    .from("payment_allocations")
    .update({ active: false })
    .eq("payment_id", payment.id)
    .eq("active", true);

  if (sub && entries.length > 0 && (convertedEntryIds.size > 0 || legacyConvertedCount > 0)) {
    const storedTotal = Number(sub.target_macros?.totalBoxes);
    const boxes =
      Number.isFinite(storedTotal) && storedTotal > 0
        ? Math.round(storedTotal)
        : sub.duration_days * Math.max(1, dailyPlannedBoxes(sub.meals));
    const kitchenRate = sub.kitchen_rate ?? settings.kitchenPerBox ?? 5;
    let runProd = 0;
    let runDel = 0;
    let runKit = 0;
    let runProf = 0;

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const wasConverted =
        convertedEntryIds.has(entry.id) ||
        (legacyConvertedCount > 0 && idx < legacyConvertedCount);
      if (!wasConverted) continue;
      const amt = Number(entry.amount || 0);
      if (amt <= 0) continue;
      const split = calculatePaymentSplit({
        amountPaid: amt,
        totalBoxes: boxes,
        productRate: sub.product_rate,
        deliveryRate: sub.delivery_rate,
        kitchenRate,
        profitRate: sub.profit_rate,
        foodOpenPct: settings.foodOpenPct,
        foodReservePct: settings.foodReservePct,
        priorProductAllocated: runProd,
        priorDeliveryAllocated: runDel,
        priorKitchenAllocated: runKit,
        priorProfitAllocated: runProf,
      });
      runProd = round2(runProd + split.productAmount);
      runDel = round2(runDel + split.deliveryAmount);
      runKit = round2(runKit + split.kitchenAmount);
      runProf = round2(runProf + split.profitAmount);

      const allocPayload = {
        payment_id: payment.id,
        payment_entry_id: entry.id,
        txn_id: entry.txn_id,
        boxes,
        product_amount: split.productAmount,
        delivery_amount: split.deliveryAmount,
        kitchen_amount: split.kitchenAmount,
        profit_amount: split.profitAmount,
        food_total_amount: split.foodTotalAmount,
        food_open_amount: split.foodOpenAmount,
        food_reserve_amount: split.foodReserveAmount,
        allocation_date: entry.paid_on,
        active: true,
      };
      let { error: aErr } = await supabase
        .from("payment_allocations")
        .insert(allocPayload);
      if (aErr && /kitchen_amount|PGRST204/i.test(aErr.message || "")) {
        const { kitchen_amount: _omit, ...fallbackAlloc } = allocPayload;
        const retry = await supabase
          .from("payment_allocations")
          .insert(fallbackAlloc);
        aErr = retry.error;
      }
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

export const SKIP_AUTO_APPROVE_HOURS = 24;

export function isSkipAutoApproveDue(
  req: Pick<SkipRequestRecord, "initiated_by" | "status" | "created_at">,
  nowMs: number = Date.now()
): boolean {
  if (req.initiated_by !== "admin" || req.status !== "pending_client") {
    return false;
  }
  const createdMs = Date.parse(req.created_at);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs >= SKIP_AUTO_APPROVE_HOURS * 60 * 60 * 1000;
}

export function getSkipDisplayStatus(
  req: Pick<SkipRequestRecord, "initiated_by" | "status" | "created_at" | "admin_note">,
  nowMs: number = Date.now()
): {
  statusKey:
    | "pending_confirmation"
    | "pending_admin"
    | "confirmed"
    | "auto_approved"
    | "reverted";
  label: string;
  variant: "amber" | "green" | "blue" | "red" | "neutral";
} {
  if (req.status === "reverted") {
    return {
      statusKey: "reverted",
      label: "Reverted / Cancelled",
      variant: "red",
    };
  }
  if (req.status === "rejected") {
    if (/revert|cancel/i.test(req.admin_note || "")) {
      return {
        statusKey: "reverted",
        label: "Reverted / Cancelled",
        variant: "red",
      };
    }
    return {
      statusKey: "reverted",
      label: "Reverted / Cancelled",
      variant: "red",
    };
  }
  if (req.status === "auto_approved") {
    return {
      statusKey: "auto_approved",
      label: "Auto-Approved",
      variant: "blue",
    };
  }
  if (req.status === "confirmed") {
    if (/auto.?approved/i.test(req.admin_note || "")) {
      return {
        statusKey: "auto_approved",
        label: "Auto-Approved",
        variant: "blue",
      };
    }
    return {
      statusKey: "confirmed",
      label: "Confirmed",
      variant: "green",
    };
  }
  if (req.status === "pending_client") {
    if (isSkipAutoApproveDue(req, nowMs)) {
      return {
        statusKey: "auto_approved",
        label: "Auto-Approved",
        variant: "blue",
      };
    }
    return {
      statusKey: "pending_confirmation",
      label: "Pending Confirmation",
      variant: "amber",
    };
  }
  return {
    statusKey: "pending_admin",
    label: "Pending Confirmation",
    variant: "amber",
  };
}

async function runAutoApproveExpiredAdminSkips(
  clients: ClientRecord[],
  subscriptions: SubscriptionRecord[],
  mealLogs: MealLogRecord[],
  skipRequests: SkipRequestRecord[]
): Promise<number> {
  const due = skipRequests.filter((sr) => isSkipAutoApproveDue(sr));
  if (due.length === 0) return 0;

  try {
    const rpcRes = await supabase.rpc("admin_auto_approve_expired_skips");
    if (!rpcRes.error && typeof rpcRes.data === "number") {
      return rpcRes.data;
    }
  } catch {
    // Fallback to client-side update if migration 0005 RPC is not yet installed
  }

  let updated = 0;
  for (const sr of due) {
    const client = clients.find((c) => c.id === sr.client_id);
    const sub = subscriptions.find((s) => s.id === sr.subscription_id);
    const nextNote = sr.admin_note?.trim()
      ? `${sr.admin_note.trim()} · Auto-Approved after 24h`
      : "Auto-Approved after 24h";
    const nowIso = new Date().toISOString();

    let { error } = await supabase
      .from("skip_requests")
      .update({
        status: "auto_approved",
        admin_note: nextNote,
        updated_at: nowIso,
        resolved_at: nowIso,
      })
      .eq("id", sr.id);
    if (error && /check constraint|violates|status/i.test(error.message || "")) {
      const retry = await supabase
        .from("skip_requests")
        .update({
          status: "confirmed",
          admin_note: nextNote,
          updated_at: nowIso,
          resolved_at: nowIso,
        })
        .eq("id", sr.id);
      error = retry.error;
    }
    if (error) continue;

    if (client && sub) {
      let currentLogs = mealLogs.filter((l) => l.subscription_id === sub.id);
      let currentSub = { ...sub };
      for (const m of sr.meals) {
        const mt = m.toLowerCase() as MealType;
        const already = currentLogs.some(
          (l) =>
            l.log_date === sr.skip_date &&
            l.meal_type === mt &&
            l.status === "skipped"
        );
        if (!already) {
          await markMealStatus({
            client,
            sub: currentSub,
            logs: currentLogs,
            logDate: sr.skip_date,
            mealType: mt,
            status: "skipped",
          });
          const cfDate = carryForwardDate(
            currentSub.base_end_date,
            currentSub.schedule,
            currentLogs.filter((l) => l.is_carry_forward && l.meal_type === mt).length
          );
          currentLogs = [
            ...currentLogs,
            {
              id: `local-${sr.id}-${mt}`,
              subscription_id: currentSub.id,
              client_id: client.id,
              log_date: sr.skip_date,
              meal_type: mt,
              status: "skipped",
              action_type: "skip",
              is_carry_forward: false,
            },
            {
              id: `local-cf-${sr.id}-${mt}`,
              subscription_id: currentSub.id,
              client_id: client.id,
              log_date: cfDate,
              meal_type: mt,
              status: "scheduled",
              action_type: "skip",
              is_carry_forward: true,
            },
          ];
          currentSub = {
            ...currentSub,
            end_date: endWithCarry(currentSub.base_end_date, currentLogs),
          };
        }
      }
    }

    await logAudit(
      sr.client_id,
      client?.code ?? null,
      "System (24h Timer)",
      "Auto-Approved Skip after 24h",
      "skip_request",
      sr.id,
      `${sr.skip_date} · ${sr.meals.join(", ")}`
    );
    updated++;
  }
  return updated;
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

export async function adminRevertSkipRequest(params: {
  data: TfbData;
  request: SkipRequestRecord;
  note?: string;
}) {
  const { request, note } = params;
  const reasonNote = note?.trim() || "Reverted / Cancelled by Admin";

  try {
    const rpcRes = await supabase.rpc("admin_revert_skip_request", {
      p_request_id: request.id,
      p_note: reasonNote,
    });
    if (!rpcRes.error && rpcRes.data) {
      return rpcRes.data as SkipRequestRecord;
    }
  } catch {
    // Fallback if migration 0005 RPC is not installed yet
  }

  const client = params.data.clients.find((c) => c.id === request.client_id);
  const sub = params.data.subscriptions.find(
    (s) => s.id === request.subscription_id
  );
  const wasApplied =
    request.status === "confirmed" ||
    request.status === "auto_approved" ||
    isSkipAutoApproveDue(request);

  if (wasApplied && client && sub) {
    let subLogs = params.data.mealLogs.filter((l) => l.subscription_id === sub.id);
    let currentSub = { ...sub };
    for (const m of request.meals) {
      const mt = m.toLowerCase() as MealType;
      const hasSkipLog = subLogs.some(
        (l) =>
          l.log_date === request.skip_date &&
          l.meal_type === mt &&
          l.status === "skipped"
      );
      if (hasSkipLog) {
        await unmarkMealStatus({
          client,
          sub: currentSub,
          logs: subLogs,
          logDate: request.skip_date,
          mealType: mt,
        });
        subLogs = subLogs.filter(
          (l) => !(l.log_date === request.skip_date && l.meal_type === mt && l.status === "skipped")
        );
        const lastCf = [...subLogs]
          .filter(
            (l) =>
              l.meal_type === mt &&
              l.is_carry_forward &&
              l.status === "scheduled"
          )
          .pop();
        if (lastCf) {
          subLogs = subLogs.filter((l) => l.id !== lastCf.id);
        }
        currentSub = {
          ...currentSub,
          end_date: endWithCarry(currentSub.base_end_date, subLogs),
        };
      }
    }
  }

  const nowIso = new Date().toISOString();
  let { data: row, error } = await supabase
    .from("skip_requests")
    .update({
      status: "reverted",
      admin_note: reasonNote,
      updated_at: nowIso,
      resolved_at: nowIso,
    })
    .eq("id", request.id)
    .select()
    .single();
  if (error && /check constraint|violates|status/i.test(error.message || "")) {
    const retry = await supabase
      .from("skip_requests")
      .update({
        status: "rejected",
        admin_note: reasonNote,
        updated_at: nowIso,
        resolved_at: nowIso,
      })
      .eq("id", request.id)
      .select()
      .single();
    row = retry.data;
    error = retry.error;
  }
  if (error) throw error;

  await logAudit(
    request.client_id,
    client?.code ?? null,
    "Admin",
    "Reverted / Cancelled Skip",
    "skip_request",
    request.id,
    `${request.skip_date} · ${request.meals.join(", ")}`
  );

  return row as SkipRequestRecord;
}

const DEFAULT_SLOT_STATE: StickerSlotState = {
  status: "hidden",
  published: false,
};

export function getStickerPublishForDate(
  data: TfbData,
  date: string = todayISO()
): DailyStickerPublishRecord {
  const fromTable = (data.dailyStickerPublishes ?? []).find(
    (p) => p.publish_date === date
  );
  if (fromTable) return fromTable;

  const chk = data.dailyChecklists.find((c) => c.date.slice(0, 10) === date);
  const sp = chk?.report_snapshot?.stickerPublishes;
  return {
    publish_date: date,
    breakfast: sp?.breakfast ?? { ...DEFAULT_SLOT_STATE },
    lunch: sp?.lunch ?? { ...DEFAULT_SLOT_STATE },
    dinner: sp?.dinner ?? { ...DEFAULT_SLOT_STATE },
  };
}

export async function saveDailyStickerSlotState(params: {
  data: TfbData;
  date: string;
  meal: MealType;
  status?: StickerSlotStatus;
  published?: boolean;
}) {
  const current = getStickerPublishForDate(params.data, params.date);
  const nextSlot: StickerSlotState = {
    status: params.status ?? current[params.meal].status,
    published:
      params.published !== undefined
        ? params.published
        : current[params.meal].published,
  };
  const nextRecord: DailyStickerPublishRecord = {
    ...current,
    [params.meal]: nextSlot,
  };

  // 1. Primary write to daily_sticker_publishes
  const { error: pubErr } = await supabase
    .from("daily_sticker_publishes")
    .upsert({
      publish_date: params.date,
      breakfast_status: nextRecord.breakfast.status,
      lunch_status: nextRecord.lunch.status,
      dinner_status: nextRecord.dinner.status,
      breakfast_published: nextRecord.breakfast.published,
      lunch_published: nextRecord.lunch.published,
      dinner_published: nextRecord.dinner.published,
      updated_at: new Date().toISOString(),
    });

  // 2. Mirror into daily_checklists.report_snapshot.stickerPublishes (works even before SQL runs)
  const existingChk = params.data.dailyChecklists.find(
    (c) => c.date.slice(0, 10) === params.date
  );
  const existingSnap = existingChk?.report_snapshot ?? {
    date: params.date,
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
  };
  const { error: chkErr } = await supabase.from("daily_checklists").upsert({
    date: params.date,
    meals_updated: existingChk?.meals_updated ?? false,
    food_expense_checked: existingChk?.food_expense_checked ?? false,
    food_no_expense: existingChk?.food_no_expense ?? false,
    product_expense_checked: existingChk?.product_expense_checked ?? false,
    product_no_expense: existingChk?.product_no_expense ?? false,
    closed_at: existingChk?.closed_at ?? null,
    report_snapshot: {
      ...existingSnap,
      stickerPublishes: {
        breakfast: nextRecord.breakfast,
        lunch: nextRecord.lunch,
        dinner: nextRecord.dinner,
      },
    },
  });
  if (pubErr && !/daily_sticker_publishes|42P01|PGRST205/i.test(pubErr.message || "")) {
    throw pubErr;
  }
  if (chkErr) throw chkErr;

  await logAudit(
    null,
    null,
    "Operations",
    "Updated Today Sticker Status",
    "daily_sticker_publishes",
    params.date,
    `${params.date} · ${params.meal}: status=${nextSlot.status}, published=${nextSlot.published}`
  );
  return nextRecord;
}

const DEFAULT_CAT_BOUNDS: Record<string, { min: number; max: number }> = {
  Chicken: { min: 100, max: 250 },
  "Low Fat Paneer": { min: 100, max: 250 },
  Paneer: { min: 100, max: 250 },
  Rice: { min: 75, max: 350 },
  "Sweet Potato": { min: 100, max: 250 },
  "Millet Noodles": { min: 75, max: 200 },
  "Oats (Dry)": { min: 30, max: 60 },
  "Black Channa (Dry)": { min: 30, max: 60 },
  "White Channa (Dry)": { min: 40, max: 60 },
  "Green Grams (Dry)": { min: 40, max: 60 },
  Aval: { min: 40, max: 60 },
  Channa: { min: 40, max: 50 },
  Soya: { min: 50, max: 60 },
  "Whole Egg": { min: 1, max: 2 },
  "Egg Chapathi": { min: 2, max: 3 },
  "Plain Chapathi": { min: 2, max: 3 },
  "Bread Omelette": { min: 2, max: 3 },
};

export function resolveMasterItemsCatalog(
  data: TfbData
): MasterCatalogItem[] {
  const deletedSet = new Set(
    (data.catalogConfig?.deletedNames ?? []).map((n) => n.trim().toLowerCase())
  );
  const customItems = data.catalogConfig?.customItems ?? [];
  const map = new Map<string, MasterCatalogItem>();

  for (const meal of data.masterMenu) {
    for (const d of getDisplayIngredients(meal.ingredients)) {
      const key = d.name.trim().toLowerCase();
      if (deletedSet.has(key) || map.has(key)) continue;
      const raw = d.raw;
      const perUnit = d.isIncludedCore
        ? getStandardIngredientPerUnit(d.name, d.unit)
        : {
            proteinPerUnit: raw.proteinPerUnit,
            carbsPerUnit: raw.carbsPerUnit,
            fiberPerUnit: raw.fiberPerUnit,
            fatPerUnit: raw.fatPerUnit,
            caloriesPerUnit: raw.caloriesPerUnit,
          };
      const bounds = DEFAULT_CAT_BOUNDS[d.name];
      const minQty = raw.minQty ?? bounds?.min ?? d.qty;
      const maxQty = raw.maxQty ?? bounds?.max ?? d.qty;
      map.set(key, {
        id: raw.id || `cat-${key}`,
        name: d.name,
        unit: d.unit,
        pricingMode:
          raw.pricingMode ?? (d.isIncludedCore ? "flat" : "per_unit"),
        unitCost:
          raw.unitCost > 0 ? raw.unitCost : d.cost / Math.max(1, d.qty),
        baseCost: raw.baseCost > 0 ? raw.baseCost : d.cost,
        costLabel: d.costLabel,
        defaultQty: d.qty,
        minQty,
        maxQty,
        macroRole: raw.macroRole ?? "fixed",
        ...perUnit,
        isDefault: true,
      });
    }
  }

  for (const ci of customItems) {
    const key = ci.name.trim().toLowerCase();
    if (!key || deletedSet.has(key)) continue;
    map.set(key, { ...ci, isDefault: map.has(key) });
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function catalogItemToMenuIngredient(
  item: MasterCatalogItem,
  id: string
): MenuIngredient {
  return {
    id,
    name: item.name,
    qty: item.defaultQty,
    unit: item.unit,
    pricingMode: item.pricingMode,
    unitCost: item.unitCost,
    costLabel: item.costLabel,
    baseCost: item.baseCost,
    minQty: item.minQty,
    maxQty: item.maxQty,
    macroRole: item.macroRole,
    proteinPerUnit: item.proteinPerUnit,
    carbsPerUnit: item.carbsPerUnit,
    fiberPerUnit: item.fiberPerUnit,
    fatPerUnit: item.fatPerUnit,
    caloriesPerUnit: item.caloriesPerUnit,
    rawMaterialKey:
      item.name === "Chicken"
        ? "Chicken"
        : item.name === "Low Fat Paneer" || item.name === "Paneer"
          ? "Paneer"
          : item.name === "Soya"
            ? "Soya"
            : item.name === "Whole Egg" || item.name === "Egg"
              ? "Egg"
              : item.name === "Rice"
                ? "Rice"
                : undefined,
  };
}

export async function upsertMasterCatalogItem(params: {
  data: TfbData;
  item: MasterCatalogItem;
  previousName?: string;
}) {
  const { data, item, previousName } = params;
  const cleanName = item.name.trim();
  if (!cleanName) throw new Error("Item name is required.");

  const curCustom = [...(data.catalogConfig?.customItems ?? [])];
  const prevKey = (previousName || cleanName).trim().toLowerCase();
  const nextKey = cleanName.toLowerCase();

  const filteredCustom = curCustom.filter((c) => {
    const k = c.name.trim().toLowerCase();
    return k !== prevKey && k !== nextKey;
  });
  filteredCustom.push({ ...item, name: cleanName });

  const nextDeleted = (data.catalogConfig?.deletedNames ?? []).filter((n) => {
    const k = n.trim().toLowerCase();
    return k !== prevKey && k !== nextKey;
  });

  const { error: catErr } = await supabase.from("master_menu_custom").upsert(
    {
      day: "__catalog__",
      meal: "__items__",
      title: "Master Items Catalog",
      ingredients_json: filteredCustom,
      base_cost: filteredCustom.length,
      macros_json: { deletedNames: nextDeleted },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "day,meal" }
  );
  if (catErr) throw catErr;

  if (previousName && previousName.trim() !== cleanName) {
    await supabase.from("food_items").delete().eq("name", previousName.trim());
  }
  await supabase.from("food_items").upsert(
    {
      name: cleanName,
      unit: item.unit,
      cost_per_unit: item.unitCost,
      cost_label: item.costLabel,
      macro_role: item.macroRole,
    },
    { onConflict: "name" }
  );

  await logAudit(
    null,
    null,
    "Admin/Sales",
    previousName ? "Updated Master Item" : "Added Master Item",
    "food_items",
    cleanName,
    `${cleanName} · ${item.defaultQty}${item.unit} (${item.costLabel}, range ${item.minQty ?? 0}-${item.maxQty ?? item.defaultQty}${item.unit})`
  );
}

export async function deleteMasterCatalogItem(params: {
  data: TfbData;
  name: string;
}) {
  const cleanName = params.name.trim();
  const key = cleanName.toLowerCase();
  const nextCustom = (params.data.catalogConfig?.customItems ?? []).filter(
    (c) => c.name.trim().toLowerCase() !== key
  );
  const nextDeleted = Array.from(
    new Set([
      ...(params.data.catalogConfig?.deletedNames ?? []).map((n) =>
        n.trim().toLowerCase()
      ),
      key,
    ])
  );

  const { error: catErr } = await supabase.from("master_menu_custom").upsert(
    {
      day: "__catalog__",
      meal: "__items__",
      title: "Master Items Catalog",
      ingredients_json: nextCustom,
      base_cost: nextCustom.length,
      macros_json: { deletedNames: nextDeleted },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "day,meal" }
  );
  if (catErr) throw catErr;

  await supabase.from("food_items").delete().eq("name", cleanName);
  await logAudit(
    null,
    null,
    "Admin/Sales",
    "Deleted Master Item",
    "food_items",
    cleanName,
    `Removed ${cleanName} from Items & Ingredients catalog`
  );
}

export async function resetMasterCatalogDefaults() {
  const { error } = await supabase
    .from("master_menu_custom")
    .delete()
    .eq("day", "__catalog__")
    .eq("meal", "__items__");
  if (error) throw error;

  await logAudit(
    null,
    null,
    "Admin/Sales",
    "Reset Items Catalog",
    "food_items",
    "defaults",
    "Restored default Master Items & Ingredients catalog"
  );
}

// ==================== FINANCE CONVERT QUEUE & MEAL BREAKDOWN ====================

export function isPaymentEntryConverted(
  entry: PaymentEntryRecord,
  allEntriesForPayment: PaymentEntryRecord[],
  allocations: PaymentAllocationRecord[]
): boolean {
  const activeForPayment = allocations.filter(
    (a) => a.active && a.payment_id === entry.payment_id
  );
  if (activeForPayment.some((a) => a.payment_entry_id === entry.id)) {
    return true;
  }
  // Backward compatibility: legacy allocations inserted with null payment_entry_id
  const legacyAllocs = activeForPayment.filter((a) => !a.payment_entry_id);
  if (legacyAllocs.length === 0) return false;
  const legacyTotal = round2(
    legacyAllocs.reduce(
      (s, a) =>
        s +
        Number(a.product_amount || 0) +
        Number(a.delivery_amount || 0) +
        Number(a.kitchen_amount || 0) +
        Number(a.profit_amount || 0) +
        Number(a.food_total_amount || 0),
      0
    )
  );
  const ordered = [...allEntriesForPayment].sort((a, b) =>
    a.paid_on !== b.paid_on
      ? a.paid_on.localeCompare(b.paid_on)
      : a.created_at.localeCompare(b.created_at)
  );
  let cumulative = 0;
  for (const item of ordered) {
    cumulative = round2(cumulative + Number(item.amount || 0));
    if (item.id === entry.id) {
      return cumulative <= legacyTotal + 0.5;
    }
  }
  return false;
}

export interface PendingFinanceEntryItem {
  entry: PaymentEntryRecord;
  payment: PaymentRecord;
  client?: ClientRecord;
  sub?: SubscriptionRecord;
  converted: boolean;
  allocation?: PaymentAllocationRecord;
}

export function getFinanceConvertBills(data: TfbData): PendingFinanceEntryItem[] {
  const entriesByPayment = new Map<string, PaymentEntryRecord[]>();
  for (const e of data.paymentEntries) {
    const arr = entriesByPayment.get(e.payment_id) || [];
    arr.push(e);
    entriesByPayment.set(e.payment_id, arr);
  }
  const activePayMap = new Map(
    data.payments.filter((p) => p.status === "active").map((p) => [p.id, p])
  );
  const clientMap = new Map(data.clients.map((c) => [c.id, c]));
  const subMap = new Map(data.subscriptions.map((s) => [s.id, s]));

  const out: PendingFinanceEntryItem[] = [];
  for (const entry of data.paymentEntries) {
    if (Number(entry.amount) <= 0) continue;
    const payment = activePayMap.get(entry.payment_id);
    if (!payment) continue;
    const client = clientMap.get(payment.client_id);
    const sub = payment.subscription_id ? subMap.get(payment.subscription_id) : undefined;
    const group = entriesByPayment.get(payment.id) || [];
    const directAlloc = data.paymentAllocations.find(
      (a) => a.active && a.payment_entry_id === entry.id
    );
    const converted = isPaymentEntryConverted(entry, group, data.paymentAllocations);
    out.push({
      entry,
      payment,
      client,
      sub,
      converted,
      allocation: directAlloc,
    });
  }
  return out.sort((a, b) =>
    b.entry.paid_on !== a.entry.paid_on
      ? b.entry.paid_on.localeCompare(a.entry.paid_on)
      : b.entry.created_at.localeCompare(a.entry.created_at)
  );
}

export function getPendingFinanceEntries(data: TfbData): PendingFinanceEntryItem[] {
  return getFinanceConvertBills(data).filter((item) => !item.converted);
}

export interface MealSlotBillBreakdownItem {
  meal: MealName;
  boxes: number;
  foodPerBox: number;
  unitRatePerBox: number;
  slotPlanAmount: number;
  paidShare: number;
}

export interface MealSlotBillBreakdownResult {
  slots: MealSlotBillBreakdownItem[];
  totalBoxes: number;
  totalPlanEstimate: number;
}

export function computeMealSlotBillBreakdown(params: {
  sub?: SubscriptionRecord;
  amountPaid: number;
  paymentTotalAmount: number;
  productRate: number;
  deliveryRate: number;
  kitchenRate: number;
  profitRate: number;
  entryNotes?: string;
}): MealSlotBillBreakdownResult {
  const {
    sub,
    amountPaid,
    paymentTotalAmount,
    productRate,
    deliveryRate,
    kitchenRate,
    profitRate,
    entryNotes,
  } = params;
  if (!sub || !sub.meals || sub.meals.length === 0) {
    return {
      slots: [],
      totalBoxes: 1,
      totalPlanEstimate: Math.max(0, round2(paymentTotalAmount || amountPaid)),
    };
  }

  const storedTotalBoxes = Number(sub.target_macros?.totalBoxes);
  const totalBoxes =
    Number.isFinite(storedTotalBoxes) && storedTotalBoxes > 0
      ? Math.round(storedTotalBoxes)
      : Math.max(1, sub.duration_days) * Math.max(1, dailyPlannedBoxes(sub.meals));

  const perMealBoxes = allocateTotalBoxesBySlot(
    sub.meals,
    totalBoxes,
    sub.duration_days
  );

  const activeDaysSet = new Set<DayOfWeek>(
    sub.schedule === "mon_to_fri"
      ? ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  );

  const storedPlanMap = sub.target_macros?.mealPaymentPlan as
    | MealSlotPayMap
    | undefined;
  const entryMealPaid = entryNotes
    ? extractMealPayFromNotes(entryNotes).mealPaid
    : null;

  const rawSlots = MEAL_ORDER.filter((mn) =>
    sub.meals.some((m) => m.meal === mn)
  ).map((mealName) => {
    const mealKey = mealName.toLowerCase() as MealType;
    const boxes = Math.max(0, perMealBoxes[mealName] || 0);
    const matchingScaled = (sub.scaled_menu || []).filter(
      (sm) => sm.meal === mealKey && activeDaysSet.has(sm.day)
    );
    const avgFoodCost =
      matchingScaled.length > 0
        ? round2(
            matchingScaled.reduce(
              (s, sm) => s + Number(sm.scaledCost ?? sm.baseCost ?? 0),
              0
            ) / matchingScaled.length
          )
        : 0;
    const overhead = round2(productRate + deliveryRate + kitchenRate + profitRate);
    const unitRatePerBox = round2(avgFoodCost + overhead);
    const slotPlanAmount = round2(unitRatePerBox * boxes);
    return {
      meal: mealName,
      boxes,
      foodPerBox: avgFoodCost,
      unitRatePerBox,
      slotPlanAmount,
    };
  });

  const storedTotalsSum = storedPlanMap
    ? round2(
        rawSlots.reduce(
          (s, sl) => s + Math.max(0, Number(storedPlanMap[sl.meal]?.total ?? 0)),
          0
        )
      )
    : 0;

  const rawSum = round2(rawSlots.reduce((s, sl) => s + sl.slotPlanAmount, 0));
  const referencePlanTotal =
    paymentTotalAmount > 0 ? round2(paymentTotalAmount) : rawSum;

  const scaledSlots = rawSlots.map((sl) => {
    const storedSlotTotal = Number(storedPlanMap?.[sl.meal]?.total ?? 0);
    const adjustedPlanAmount =
      storedTotalsSum > 0
        ? referencePlanTotal > 0 && Math.abs(storedTotalsSum - referencePlanTotal) > 1
          ? round2((storedSlotTotal / storedTotalsSum) * referencePlanTotal)
          : round2(storedSlotTotal)
        : rawSum > 0 && referencePlanTotal > 0
          ? round2((sl.slotPlanAmount / rawSum) * referencePlanTotal)
          : totalBoxes > 0
            ? round2((sl.boxes / totalBoxes) * referencePlanTotal)
            : 0;
    return {
      ...sl,
      unitRatePerBox:
        sl.boxes > 0 ? round2(adjustedPlanAmount / sl.boxes) : sl.unitRatePerBox,
      slotPlanAmount: adjustedPlanAmount,
    };
  });

  const explicitPaidSum = entryMealPaid
    ? round2(
        scaledSlots.reduce(
          (s, sl) => s + Math.max(0, Number(entryMealPaid[sl.meal] ?? 0)),
          0
        )
      )
    : 0;

  const denom = scaledSlots.reduce((s, sl) => s + sl.slotPlanAmount, 0);
  let assignedPaid = 0;
  const slots: MealSlotBillBreakdownItem[] = scaledSlots.map((sl, idx) => {
    let paidShare = 0;
    if (entryMealPaid && explicitPaidSum > 0) {
      if (Math.abs(explicitPaidSum - amountPaid) <= 1) {
        paidShare = round2(Math.max(0, Number(entryMealPaid[sl.meal] ?? 0)));
      } else if (idx === scaledSlots.length - 1) {
        paidShare = Math.max(0, round2(amountPaid - assignedPaid));
      } else {
        paidShare = round2(
          (Math.max(0, Number(entryMealPaid[sl.meal] ?? 0)) / explicitPaidSum) *
            amountPaid
        );
        assignedPaid = round2(assignedPaid + paidShare);
      }
    } else if (idx === scaledSlots.length - 1) {
      paidShare = Math.max(0, round2(amountPaid - assignedPaid));
    } else if (denom > 0) {
      paidShare = round2((sl.slotPlanAmount / denom) * amountPaid);
      assignedPaid = round2(assignedPaid + paidShare);
    } else if (totalBoxes > 0) {
      paidShare = round2((sl.boxes / totalBoxes) * amountPaid);
      assignedPaid = round2(assignedPaid + paidShare);
    }
    return {
      ...sl,
      paidShare,
    };
  });

  return {
    slots,
    totalBoxes,
    totalPlanEstimate: referencePlanTotal || round2(amountPaid),
  };
}

export async function convertPaymentEntryToFinance(params: {
  client?: ClientRecord;
  entry: PaymentEntryRecord;
  payment: PaymentRecord;
  priorAllocs: PaymentAllocationRecord[];
  settings: AllocationSettings;
  boxes: number;
  totalPlanDays?: number;
  paidOnOverride?: string;
  productRate: number;
  deliveryRate: number;
  kitchenRate: number;
  profitRate: number;
  customAllocation?: CustomAllocationOverride | null;
}) {
  const {
    client,
    entry,
    payment,
    priorAllocs,
    settings,
    boxes,
    totalPlanDays,
    paidOnOverride,
    productRate,
    deliveryRate,
    kitchenRate,
    profitRate,
  } = params;

  const otherPrior = priorAllocs.filter(
    (a) => a.active && a.payment_id === payment.id && a.payment_entry_id !== entry.id
  );
  const priorProductAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.product_amount || 0),
    0
  );
  const priorDeliveryAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.delivery_amount || 0),
    0
  );
  const priorKitchenAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.kitchen_amount ?? 0),
    0
  );
  const priorProfitAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.profit_amount || 0),
    0
  );
  const priorFoodOpenAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.food_open_amount || 0),
    0
  );
  const priorFoodReserveAllocated = otherPrior.reduce(
    (s, a) => s + Number(a.food_reserve_amount || 0),
    0
  );

  const autoSplit = calculateProRataPaymentSplit({
    amountPaid: Number(entry.amount || 0),
    fullBillAmount: Number(payment.total_amount || entry.amount || 0),
    totalPlanDays: totalPlanDays ?? 1,
    totalBoxes: Math.max(1, boxes),
    productRate,
    deliveryRate,
    kitchenRate,
    profitRate,
    foodOpenPct: settings.foodOpenPct,
    foodReservePct: settings.foodReservePct,
    priorProductAllocated,
    priorDeliveryAllocated,
    priorKitchenAllocated,
    priorProfitAllocated,
    priorFoodOpenAllocated,
    priorFoodReserveAllocated,
  });

  const split = resolvePaymentSplit(autoSplit, params.customAllocation);
  const effectivePaidDate =
    paidOnOverride?.trim() || entry.paid_on || payment.payment_date || todayISO();

  if (paidOnOverride && paidOnOverride.trim() && paidOnOverride !== entry.paid_on) {
    const { error: peErr } = await supabase
      .from("payment_entries")
      .update({ paid_on: effectivePaidDate })
      .eq("id", entry.id);
    if (peErr) throw peErr;

    if (payment.payment_date === entry.paid_on || otherPrior.length === 0) {
      const { error: pErr } = await supabase
        .from("payments")
        .update({ payment_date: effectivePaidDate })
        .eq("id", payment.id);
      if (pErr) throw pErr;
    }
  }

  // Deactivate any previous active allocation tied directly to this entry
  await supabase
    .from("payment_allocations")
    .update({ active: false })
    .eq("payment_entry_id", entry.id)
    .eq("active", true);

  const baseAlloc = {
    payment_id: payment.id,
    payment_entry_id: entry.id,
    txn_id: entry.txn_id || payment.txn_id,
    boxes: Math.max(1, boxes),
    product_amount: split.productAmount,
    delivery_amount: split.deliveryAmount,
    profit_amount: split.profitAmount,
    food_total_amount: split.foodTotalAmount,
    food_open_amount: split.foodOpenAmount,
    food_reserve_amount: split.foodReserveAmount,
    allocation_date: effectivePaidDate,
    active: true,
  };

  let { error: aErr } = await supabase
    .from("payment_allocations")
    .insert({ ...baseAlloc, kitchen_amount: split.kitchenAmount });
  if (aErr && /kitchen_amount|PGRST204/i.test(aErr.message || "")) {
    const retry = await supabase.from("payment_allocations").insert(baseAlloc);
    aErr = retry.error;
  }
  if (aErr) throw aErr;

  await logAudit(
    client?.id ?? payment.client_id,
    client?.code ?? null,
    "Finance",
    "Converted Bill into Finance",
    "payment_entry",
    entry.id,
    `${client?.name || "Client"} · ₹${round2(entry.amount)} -> Product ₹${split.productAmount}, Delivery ₹${split.deliveryAmount}, Kitchen ₹${split.kitchenAmount}, Profit ₹${split.profitAmount}, Food ₹${split.foodTotalAmount}`
  );
}
