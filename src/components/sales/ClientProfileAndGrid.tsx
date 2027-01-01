import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  ChevronRight,
  CreditCard,
  Download,
  Edit3,
  FileText,
  History,
  KeyRound,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  UserCheck,
  UserX,
  UtensilsCrossed,
  XCircle,
} from "lucide-react";
import {
  calculatePaymentSplit,
  defaultProfitPerBox,
  PAYMENT_METHODS,
  rupee,
  type CustomAllocationOverride,
} from "@/lib/finance";
import {
  EditableAllocationPreview,
  sumAllocation,
} from "@/components/shared/EditableAllocationPreview";
import {
  MealWiseBalanceCollectSection,
  MealWisePaymentSection,
} from "@/components/shared/MealWisePaymentSection";
import {
  calculateSlotPlanDefaults,
  distributePaidAcrossMeals,
  getActiveMealNames,
  resolveInitialMealPaymentPlan,
  sumMealPaymentMap,
  type MealPaidSplit,
  type MealSlotPayMap,
} from "@/lib/meal-payment";
import { TodaysStickersUpdatePanel } from "@/components/shared/TodaysStickersUpdatePanel";
import {
  computeIngredientCost,
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getStandardIngredientPerUnit,
  MEAL_LABEL_MAP,
  type DayOfWeek,
  type IngredientUnit,
  type MacroRole,
} from "@/lib/master-menu";
import {
  downloadClientQuotationPdf,
  downloadCustomerStickersPdf,
} from "@/lib/pdf-export";
import {
  ACTIVITY_OPTIONS,
  adaptMenuForDiet,
  buildManualFixedSixDayMenu,
  calculateScaledPricing,
  calculateThreeTierPlanMatrix,
  formatIngredientQty,
  INGREDIENT_PORTION_CAPS,
  recalculateEditedMeal,
  removeEditedMealIngredient,
  type DietPreference,
  type Goal,
  type ScaledIngredient,
  type ScaledMeal,
} from "@/lib/scaling";
import {
  addDays,
  buildPerMealPlanDays,
  buildSubscriptionPlanDays,
  computeBoxTypeSubscriptionStats,
  computeEndDate,
  dailyPlannedBoxes,
  dayOfWeekForDate,
  daySummary,
  ddmmyyyy,
  DEFAULT_MEAL_SLOTS,
  isBoxTypeSubscription,
  MEAL_ORDER,
  slotBoxCount,
  todayISO,
  type MealName,
  type MealSlot,
  type MealType,
  type PlanDay,
  type Schedule,
} from "@/lib/schedule";
import {
  adminInitiateSkipRequest,
  adminResolveSkipRequest,
  adminRevertSkipRequest,
  adminSetClientPortalPassword,
  catalogItemToMenuIngredient,
  deleteClientPermanently,
  editPaymentEntry,
  encodePaymentEntryNotes,
  getPaymentEntryEditSnapshot,
  getSkipDisplayStatus,
  markMealStatus,
  parsePaymentEntryNotes,
  recordBalancePayment,
  resolveMasterItemsCatalog,
  toggleClientStatus,
  undoOrRevertPaymentEntry,
  unmarkMealStatus,
  updateClientPlanAndPayment,
  updateClientSubscriptionMenu,
  updateMultipleClientsTodayMenu,
  upgradeOrRenewSubscription,
  type ClientRecord,
  type PaymentEntryRecord,
  type PaymentRecord,
  type SkipRequestRecord,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "../ui";

function isClientCompleted(
  client: ClientRecord,
  subscriptions: SubscriptionRecord[],
  mealLogs: TfbData["mealLogs"],
  today: string
): boolean {
  const subs = subscriptions.filter((s) => s.client_id === client.id);
  const latestSub = subs.find((s) => s.status !== "converted") ?? subs[0];
  if (!latestSub) return false;
  if (latestSub.status === "expired") return true;

  const logs = mealLogs.filter((l) => l.subscription_id === latestSub.id);
  if (isBoxTypeSubscription(latestSub)) {
    const bStats = computeBoxTypeSubscriptionStats(latestSub, logs);
    if (bStats.totalBoxes > 0 && bStats.remainingBoxes === 0) return true;
  } else {
    const days = buildSubscriptionPlanDays(latestSub, logs);
    const sum = daySummary(days);
    if (sum.total > 0 && sum.remaining === 0 && sum.delivered > 0) return true;
  }
  return latestSub.end_date < today;
}

function resolveClientDownloadContext(
  client: ClientRecord,
  sub: SubscriptionRecord,
  data: TfbData
) {
  const dietPreference = ((sub.target_macros?.dietPreference ||
    client.diet_preference ||
    "Non-Veg") as DietPreference);
  const goal = (sub.goal as Goal) || (client.goal as Goal) || "Weight Loss";
  const scaledMenu = sub.scaled_menu?.length
    ? sub.scaled_menu
    : buildManualFixedSixDayMenu(
        adaptMenuForDiet(data.masterMenu, dietPreference)
      );

  let mealBoxCounts: Partial<Record<MealType, number>> | undefined;
  if (isBoxTypeSubscription(sub)) {
    mealBoxCounts = {};
    for (const sl of sub.meals || []) {
      const k = sl.meal.toLowerCase() as MealType;
      mealBoxCounts[k] = Math.max(1, slotBoxCount(sl));
    }
  }
  return { dietPreference, goal, scaledMenu, mealBoxCounts };
}

async function downloadClientStickersHelper(
  client: ClientRecord,
  sub: SubscriptionRecord,
  data: TfbData
) {
  try {
    const { scaledMenu, mealBoxCounts } = resolveClientDownloadContext(
      client,
      sub,
      data
    );
    await downloadCustomerStickersPdf({
      customerName: client.name,
      phone: client.phone,
      goal: sub.goal || client.goal,
      meals: sub.meals,
      schedule: sub.schedule,
      scaledMenu,
      mealBoxCounts,
    });
    toast.success(`Downloaded stickers PDF for ${client.name}.`);
  } catch (e: any) {
    toast.error(e.message || "Failed to generate stickers PDF");
  }
}

async function downloadClientQuotationHelper(
  client: ClientRecord,
  sub: SubscriptionRecord,
  data: TfbData
) {
  try {
    const { dietPreference, goal, scaledMenu, mealBoxCounts } =
      resolveClientDownloadContext(client, sub, data);
    const parsedMeals = (sub.meals || []).map(
      (m) => m.meal.toLowerCase() as MealType
    );
    const selectedMeals: MealType[] =
      parsedMeals.length > 0 ? parsedMeals : ["breakfast", "lunch", "dinner"];
    const matrix = calculateThreeTierPlanMatrix({
      scaledMenu,
      selectedMeals,
      trialDays: sub.type === "trial" ? sub.duration_days || 6 : 6,
      productPerBox: sub.product_rate || data.settings.productPerBox,
      kitchenPerBox: sub.kitchen_rate ?? data.settings.kitchenPerBox,
      profitPerBox:
        sub.profit_rate ||
        defaultProfitPerBox(selectedMeals.length, data.settings),
      deliveryPerBox: sub.delivery_rate || data.settings.deliveryPerBox,
      discountType: "none",
      discountValue: 0,
      mealBoxCounts,
    });
    await downloadClientQuotationPdf({
      customerName: client.name,
      age: 25,
      heightCm: client.height_cm ?? 0,
      weightKg: client.weight_kg ?? 0,
      phone: client.phone,
      address: client.address,
      location: String(sub.target_macros?.location || ""),
      goal,
      dietPreference,
      selectedMeals,
      planMatrix: matrix,
    });
    toast.success(`Downloaded quotation PDF for ${client.name}.`);
  } catch (e: any) {
    toast.error(e.message || "Failed to generate quotation PDF");
  }
}

export function ClientListAndProfile({
  data,
  selectedClientId,
  onSelectClient,
}: {
  data: TfbData;
  selectedClientId: string | null;
  onSelectClient: (id: string | null) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<
    "active" | "inactive" | "completed" | "all"
  >("active");
  const [clientTab, setClientTab] = useState<"directory" | "update_menu">(
    "directory"
  );
  const [search, setSearch] = useState("");
  const [upgradeSub, setUpgradeSub] = useState<{
    client: ClientRecord;
    sub: SubscriptionRecord;
    mode: "convert" | "renew" | "upgrade";
  } | null>(null);
  const [payModal, setPayModal] = useState<{
    client: ClientRecord;
    payment: PaymentRecord;
  } | null>(null);
  const [editClientTarget, setEditClientTarget] = useState<ClientRecord | null>(
    null
  );
  const [showPaymentHistory, setShowPaymentHistory] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);
  const [viewMenuTarget, setViewMenuTarget] = useState<{
    client: ClientRecord;
    sub: SubscriptionRecord;
  } | null>(null);
  const [showEditTodayMenu, setShowEditTodayMenu] = useState(false);

  const selectedClient = data.clients.find((c) => c.id === selectedClientId);
  const today = todayISO();

  const completedClientIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of data.clients) {
      if (isClientCompleted(c, data.subscriptions, data.mealLogs, today)) {
        set.add(c.id);
      }
    }
    return set;
  }, [data.clients, data.subscriptions, data.mealLogs, today]);

  const filteredClients = useMemo(() => {
    return data.clients.filter((c) => {
      if (statusFilter === "completed") {
        if (!completedClientIds.has(c.id)) return false;
      } else if (statusFilter === "active") {
        if (c.status !== "active" || completedClientIds.has(c.id)) return false;
      } else if (statusFilter !== "all" && c.status !== statusFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !c.name.toLowerCase().includes(q) &&
          !c.code.toLowerCase().includes(q) &&
          !c.phone.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [data.clients, statusFilter, completedClientIds, search]);

  return (
    <div className="space-y-4">
      {selectedClient && showPaymentHistory ? (
        <ClientPaymentHistoryView
          data={data}
          client={selectedClient}
          onBack={() => setShowPaymentHistory(false)}
          onOpenPay={(payment) => setPayModal({ client: selectedClient, payment })}
        />
      ) : selectedClient ? (
        <ClientProfileView
          data={data}
          client={selectedClient}
          onBack={() => {
            setShowPaymentHistory(false);
            onSelectClient(null);
          }}
          onOpenUpgrade={(sub, mode) =>
            setUpgradeSub({ client: selectedClient, sub, mode })
          }
          onOpenPay={(payment) => setPayModal({ client: selectedClient, payment })}
          onOpenEdit={() => setEditClientTarget(selectedClient)}
          onOpenPaymentHistory={() => setShowPaymentHistory(true)}
          onOpenMenu={(sub) => setViewMenuTarget({ client: selectedClient, sub })}
          onRequestDelete={() => setDeleteTarget(selectedClient)}
        />
      ) : (
        <>
          <div className="inline-flex rounded-xl border border-border bg-muted p-1">
            {(
              [
                ["directory", "Client Directory"],
                ["update_menu", "Update Menu"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setClientTab(k)}
                className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-bold transition-colors ${
                  clientTab === k
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {clientTab === "update_menu" ? (
            <TodaysStickersUpdatePanel data={data} />
          ) : (
            <>
              <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["active", `Active (${data.clients.filter((c) => c.status === "active" && !completedClientIds.has(c.id)).length})`],
                ["inactive", `Inactive (${data.clients.filter((c) => c.status === "inactive").length})`],
                ["completed", `Completed (${completedClientIds.size})`],
                ["all", `All (${data.clients.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => setShowEditTodayMenu(true)}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" /> Edit Today Menu
            </Button>
            <div className="relative w-full sm:w-64">
              <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search TFBC code, name, phone..."
                className="w-full rounded-xl border bg-card py-1.5 pr-3 pl-8 text-xs"
              />
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/60 text-xs uppercase text-muted-foreground">
                <th className="p-3">Client</th>
                <th className="p-3">Plan & Meals</th>
                <th className="p-3">Start → End Date</th>
                <th className="p-3">Paid / Balance</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    No clients yet. Convert an enquiry or add a client to begin.
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => {
                  const subs = data.subscriptions.filter(
                    (s) => s.client_id === client.id
                  );
                  const latestSub = subs[0];
                  const pays = data.payments.filter(
                    (p) => p.client_id === client.id && p.status === "active"
                  );
                  const totalPaid = pays.reduce((s, p) => s + p.paid_amount, 0);
                  const totalBal = pays.reduce((s, p) => s + p.balance_amount, 0);
                  const pendingPay = pays.find((p) => p.balance_amount > 0);

                  return (
                    <tr
                      key={client.id}
                      className={`border-b last:border-0 hover:bg-muted/30 ${
                        client.status === "inactive" ? "opacity-60" : ""
                      }`}
                    >
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => onSelectClient(client.id)}
                          className="text-left font-bold text-primary hover:underline"
                        >
                          {client.name}
                        </button>
                        <div className="text-xs text-muted-foreground">
                          {client.code} · {client.phone}
                        </div>
                      </td>
                      <td className="p-3 text-xs">
                        {latestSub ? (
                          isBoxTypeSubscription(latestSub) ? (
                            (() => {
                              const clientLogs = data.mealLogs.filter(
                                (l) => l.subscription_id === latestSub.id
                              );
                              const bStats = computeBoxTypeSubscriptionStats(
                                latestSub,
                                clientLogs
                              );
                              return (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1 font-semibold">
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                      Box Type
                                    </span>
                                    <span>
                                      {bStats.totalBoxes} total · {bStats.boxesPerDay}/day ·{" "}
                                      {latestSub.duration_days}d
                                    </span>
                                  </div>
                                  <div className="text-muted-foreground">
                                    {(["Breakfast", "Lunch", "Dinner"] as MealName[])
                                      .filter((mn) => bStats.byMeal[mn].boxesPerDay > 0)
                                      .map(
                                        (mn) =>
                                          `${mn}: ${bStats.byMeal[mn].totalBoxes} (${bStats.byMeal[mn].boxesPerDay}/d)`
                                      )
                                      .join(" · ")}
                                  </div>
                                  <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                                    <span className="text-emerald-700">
                                      Got: {bStats.deliveredBoxes}
                                    </span>
                                    <span className="text-primary">
                                      Rem: {bStats.remainingBoxes}
                                    </span>
                                  </div>
                                </div>
                              );
                            })()
                          ) : (
                            <>
                              <div className="font-semibold capitalize">
                                {latestSub.type} · {latestSub.duration_days}d
                              </div>
                              <div className="text-muted-foreground">
                                {latestSub.meals
                                  .map((m) =>
                                    slotBoxCount(m) > 1
                                      ? `${m.meal} x${slotBoxCount(m)}`
                                      : m.meal
                                  )
                                  .join(", ")}
                              </div>
                            </>
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        {latestSub ? (
                          <>
                            <div>
                              {ddmmyyyy(latestSub.start_date)} →{" "}
                              <strong>{ddmmyyyy(latestSub.end_date)}</strong>
                            </div>
                            {latestSub.end_date > latestSub.base_end_date && (
                              <span className="text-[11px] text-amber-700">
                                Extended from {ddmmyyyy(latestSub.base_end_date)}
                              </span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-bold text-emerald-700">
                          {rupee(totalPaid)}
                        </div>
                        {totalBal > 0 ? (
                          <div className="font-semibold text-amber-700">
                            Bal: {rupee(totalBal)}
                          </div>
                        ) : (
                          <div className="text-muted-foreground">Settled</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {completedClientIds.has(client.id) ? (
                            <Badge variant="blue">Completed</Badge>
                          ) : (
                            <Badge
                              variant={
                                client.status === "active" ? "green" : "neutral"
                              }
                            >
                              {client.status === "active" ? "Active" : "Inactive"}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setShowPaymentHistory(false);
                              onSelectClient(client.id);
                            }}
                          >
                            26-Box Profile
                          </Button>
                          {latestSub && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setViewMenuTarget({ client, sub: latestSub })
                                }
                              >
                                <UtensilsCrossed className="h-3.5 w-3.5" /> View Menu
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                title="Download Quotation PDF"
                                onClick={() =>
                                  downloadClientQuotationHelper(client, latestSub, data)
                                }
                              >
                                <FileText className="h-3.5 w-3.5" /> Quotation
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                title="Download Stickers PDF"
                                onClick={() =>
                                  downloadClientStickersHelper(client, latestSub, data)
                                }
                              >
                                <Download className="h-3.5 w-3.5" /> Stickers
                              </Button>
                            </>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditClientTarget(client)}
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setDeleteTarget(client)}
                            title="Permanently Delete Client"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                          {pendingPay && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setPayModal({ client, payment: pendingPay })
                              }
                            >
                              Pay Bal
                            </Button>
                          )}
                          {latestSub &&
                            (client.status === "inactive" ||
                              completedClientIds.has(client.id) ||
                              latestSub.type === "trial") && (
                              <Button
                                size="sm"
                                onClick={() =>
                                  setUpgradeSub({
                                    client,
                                    sub: latestSub,
                                    mode:
                                      latestSub.type === "trial" &&
                                      latestSub.status === "active"
                                        ? "convert"
                                        : "upgrade",
                                  })
                                }
                              >
                                <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade
                              </Button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
            </>
          )}
        </>
      )}

      {upgradeSub && (
        <UpgradeOrRenewModal
          data={data}
          client={upgradeSub.client}
          sub={upgradeSub.sub}
          mode={upgradeSub.mode}
          onClose={() => setUpgradeSub(null)}
        />
      )}

      {payModal && (
        <RecordBalanceModal
          data={data}
          client={payModal.client}
          payment={payModal.payment}
          onClose={() => setPayModal(null)}
        />
      )}

      {editClientTarget && (
        <EditClientPlanAndPaymentModal
          data={data}
          client={editClientTarget}
          onClose={() => setEditClientTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeleteClientModal
          client={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={() => {
            setDeleteTarget(null);
            setShowPaymentHistory(false);
            onSelectClient(null);
          }}
        />
      )}

      {viewMenuTarget && (
        <ClientMenuModal
          data={data}
          client={viewMenuTarget.client}
          sub={viewMenuTarget.sub}
          onClose={() => setViewMenuTarget(null)}
        />
      )}

      {showEditTodayMenu && (
        <EditTodayMenuModal
          data={data}
          onClose={() => setShowEditTodayMenu(false)}
        />
      )}
    </div>
  );
}

export function ClientProfileView({
  data,
  client,
  onBack,
  onOpenUpgrade,
  onOpenPay,
  onOpenEdit,
  onOpenPaymentHistory,
  onOpenMenu,
  onRequestDelete,
}: {
  data: TfbData;
  client: ClientRecord;
  onBack: () => void;
  onOpenUpgrade: (
    sub: SubscriptionRecord,
    mode: "convert" | "renew" | "upgrade"
  ) => void;
  onOpenPay: (payment: PaymentRecord) => void;
  onOpenEdit: () => void;
  onOpenPaymentHistory: () => void;
  onOpenMenu: (sub: SubscriptionRecord) => void;
  onRequestDelete: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [selectedDay, setSelectedDay] = useState<PlanDay | null>(null);
  const [selectedDayFocusMeal, setSelectedDayFocusMeal] =
    useState<MealName | null>(null);
  const [deliveredQtyByMeal, setDeliveredQtyByMeal] = useState<
    Record<string, number>
  >({});
  const [portalPw, setPortalPw] = useState("");
  const [showPwBox, setShowPwBox] = useState(false);

  const subs = data.subscriptions.filter((s) => s.client_id === client.id);
  const activeSub = subs.find((s) => s.status === "active") ?? subs[0];

  const pays = data.payments.filter(
    (p) => p.client_id === client.id && p.status === "active"
  );
  const lifetimePaid = pays.reduce((s, p) => s + p.paid_amount, 0);
  const balance = pays.reduce((s, p) => s + p.balance_amount, 0);
  const pendingPay = pays.find((p) => p.balance_amount > 0);

  const subLogs = activeSub
    ? data.mealLogs.filter((l) => l.subscription_id === activeSub.id)
    : [];
  const mealNames: MealName[] = activeSub
    ? activeSub.meals.map((m) => m.meal)
    : [];
  const days = activeSub
    ? buildSubscriptionPlanDays(activeSub, subLogs)
    : [];

  const summary = daySummary(days);
  const today = todayISO();

  const boxStats = useMemo(
    () =>
      activeSub && isBoxTypeSubscription(activeSub)
        ? computeBoxTypeSubscriptionStats(activeSub, subLogs)
        : null,
    [activeSub, subLogs]
  );

  const perMealCounters = useMemo(() => {
    const counts: Record<
      MealName,
      { total: number; delivered: number; skipped: number; rejected: number; upcoming: number }
    > = {
      Breakfast: { total: 0, delivered: 0, skipped: 0, rejected: 0, upcoming: 0 },
      Lunch: { total: 0, delivered: 0, skipped: 0, rejected: 0, upcoming: 0 },
      Dinner: { total: 0, delivered: 0, skipped: 0, rejected: 0, upcoming: 0 },
    };
    for (const d of days) {
      for (const m of d.meals) {
        counts[m.meal].total++;
        counts[m.meal][m.status]++;
      }
    }
    return counts;
  }, [days]);

  const clientAudit = data.auditLogs.filter((a) => a.client_id === client.id);
  const clientSkipReqs = (data.skipRequests ?? []).filter(
    (r) =>
      r.client_id === client.id &&
      (!activeSub || r.subscription_id === activeSub.id)
  );

  async function handleSavePortalPassword(e: React.FormEvent) {
    e.preventDefault();
    if (portalPw.trim().length < 4) {
      toast.error("Password must be at least 4 characters.");
      return;
    }
    setBusy(true);
    try {
      await adminSetClientPortalPassword({
        clientId: client.id,
        password: portalPw.trim(),
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Portal password updated for ${client.code}.`);
      setPortalPw("");
      setShowPwBox(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to save password (run SQL migration 0002)");
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveSkipReq(requestId: string, approve: boolean) {
    setBusy(true);
    try {
      await adminResolveSkipRequest({ requestId, approve });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        approve
          ? "Skip approved & confirmed (+1 working day carried forward)!"
          : "Skip request declined."
      );
      setSelectedDay(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to resolve skip request");
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminInitiateSkip(date: string, mealType: MealType) {
    if (!activeSub) return;
    setBusy(true);
    try {
      const res = await adminInitiateSkipRequest({
        clientId: client.id,
        subscriptionId: activeSub.id,
        skipDate: date,
        meals: [mealType],
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        res.status === "confirmed"
          ? "Mutually verified — Confirmed (+1d)!"
          : "Skip sent to client — Pending Confirmation (auto-approves after 24h if unconfirmed)."
      );
      setSelectedDay(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to initiate skip request");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevertSkipReq(req: SkipRequestRecord) {
    setBusy(true);
    try {
      await adminRevertSkipRequest({ data, request: req });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        "Skip Reverted / Cancelled — meal restored and End Date recalculated."
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to revert skip");
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusToggle() {
    const next = client.status === "active" ? "inactive" : "active";
    setBusy(true);
    try {
      await toggleClientStatus(client, next);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Client marked ${next}.`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleMealAction(
    date: string,
    mealType: MealType,
    action: "delivered" | "skipped" | "rejected" | "undo",
    deliveredBoxes?: number
  ) {
    if (!activeSub) return;
    setBusy(true);
    try {
      if (action === "undo") {
        await unmarkMealStatus({
          client,
          sub: activeSub,
          logs: subLogs,
          logDate: date,
          mealType,
        });
        toast.success("Meal status undone.");
      } else {
        await markMealStatus({
          client,
          sub: activeSub,
          logs: subLogs,
          logDate: date,
          mealType,
          status: action,
          deliveredBoxes,
        });
        toast.success(
          action === "skipped"
            ? "Skipped — carried forward +1 working day."
            : `Marked ${action}.`
        );
      }
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      setSelectedDay(null);
    } catch (e: any) {
      toast.error(e.message || "Update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Clients
        </Button>
        <div className="flex flex-wrap gap-2">
          {activeSub && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenMenu(activeSub)}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" /> View Menu
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadClientQuotationHelper(client, activeSub, data)
                }
              >
                <FileText className="h-3.5 w-3.5" /> Quotation
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadClientStickersHelper(client, activeSub, data)
                }
              >
                <Download className="h-3.5 w-3.5" /> Stickers
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" onClick={onOpenEdit}>
            <Edit3 className="h-3.5 w-3.5" /> Edit Plan &amp; Amount
          </Button>
          {pendingPay && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenPay(pendingPay)}
            >
              <CreditCard className="h-3.5 w-3.5" /> Record Balance (
              {rupee(pendingPay.balance_amount)})
            </Button>
          )}
          {activeSub && (
            <Button
              size="sm"
              onClick={() =>
                onOpenUpgrade(
                  activeSub,
                  activeSub.type === "trial" && activeSub.status === "active"
                    ? "convert"
                    : "upgrade"
                )
              }
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />{" "}
              {activeSub.type === "trial"
                ? "Convert to Package"
                : "Renew / Upgrade"}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={handleStatusToggle}
            disabled={busy}
          >
            {client.status === "active" ? (
              <>
                <UserX className="h-3.5 w-3.5" /> Mark Inactive
              </>
            ) : (
              <>
                <UserCheck className="h-3.5 w-3.5" /> Reactivate
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={onRequestDelete}
            disabled={busy}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Client
          </Button>
        </div>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="wine">{client.code}</Badge>
              <Badge variant={client.status === "active" ? "green" : "neutral"}>
                {client.status.toUpperCase()}
              </Badge>
              <Badge variant="blue">{client.goal}</Badge>
              {activeSub && isBoxTypeSubscription(activeSub) && (
                <Badge variant="amber">
                  Box Type · {dailyPlannedBoxes(activeSub.meals)} boxes/day
                </Badge>
              )}
            </div>
            <h2 className="mt-2 text-2xl font-bold">{client.name}</h2>
            <p className="text-xs text-muted-foreground">
              {client.phone} · {client.address || "No address"} · Source:{" "}
              {client.lead_source}
              {client.lead_source_detail ? ` (${client.lead_source_detail})` : ""}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-right sm:grid-cols-4">
            <div className="rounded-xl bg-accent/50 px-3 py-2">
              <div className="text-[11px] text-muted-foreground">Lifetime Paid</div>
              <div className="text-base font-bold text-primary">
                {rupee(lifetimePaid)}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 px-3 py-2">
              <div className="text-[11px] text-muted-foreground">Outstanding</div>
              <div className="text-base font-bold text-amber-800">
                {rupee(balance)}
              </div>
            </div>
            <div className="rounded-xl bg-muted px-3 py-2">
              <div className="text-[11px] text-muted-foreground">
                {boxStats ? "Total Boxes Progress" : "Days Progress"}
              </div>
              <div className="text-base font-bold">
                {boxStats
                  ? `${boxStats.deliveredBoxes} / ${boxStats.totalBoxes}`
                  : `${summary.delivered} / ${activeSub?.duration_days ?? 0}`}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {boxStats
                  ? `Rem: ${boxStats.remainingBoxes} boxes (${summary.remaining}d)`
                  : `Rem: ${summary.remaining}`}
              </div>
            </div>
            <div className="rounded-xl bg-muted px-3 py-2">
              <div className="text-[11px] text-muted-foreground">
                Start → Dynamic End
              </div>
              <div className="text-xs font-bold">
                {activeSub ? ddmmyyyy(activeSub.start_date) : "—"}
              </div>
              <div className="text-xs font-bold text-primary">
                → {activeSub ? ddmmyyyy(activeSub.end_date) : "—"}
              </div>
            </div>
          </div>
        </div>

        {activeSub?.target_macros?.mealPaymentPlan && (
          <div className="mt-4 border-t pt-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Meal-Wise Payment Breakdown
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {getActiveMealNames(activeSub.meals).map((mn) => {
                const entry = (activeSub.target_macros?.mealPaymentPlan as MealSlotPayMap)?.[mn];
                const total = Number(entry?.total ?? 0);
                const paid = Number(entry?.paid ?? 0);
                const bal = Math.max(0, Math.round((total - paid) * 100) / 100);
                return (
                  <div
                    key={mn}
                    className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-foreground">
                      <span>{mn}</span>
                      <span className={bal > 0 ? "text-amber-700" : "text-emerald-700"}>
                        Bal: {rupee(bal)}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                      <span>Total: {rupee(total)}</span>
                      <span className="text-emerald-700 font-semibold">
                        Paid: {rupee(paid)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeSub && boxStats ? (
          <div className="mt-4 space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Box Type Plan Breakdown
                </h3>
                <p className="text-xs text-muted-foreground">
                  Overall Total: <strong>{boxStats.totalBoxes} boxes</strong> ·{" "}
                  <strong>{boxStats.boxesPerDay} boxes/day</strong> across{" "}
                  {activeSub.duration_days} days
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="neutral">
                  Total: {boxStats.totalBoxes} boxes
                </Badge>
                <Badge variant="green">
                  Got (Delivered): {boxStats.deliveredBoxes}
                </Badge>
                <Badge variant="blue">
                  Remaining: {boxStats.remainingBoxes}
                </Badge>
                {boxStats.skippedBoxes > 0 && (
                  <Badge variant="amber">
                    Skipped: {boxStats.skippedBoxes}
                  </Badge>
                )}
                {boxStats.rejectedBoxes > 0 && (
                  <Badge variant="red">
                    Rejected: {boxStats.rejectedBoxes}
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {(["Breakfast", "Lunch", "Dinner"] as MealName[]).map((mn) => {
                const mb = boxStats.byMeal[mn];
                const included = mb.boxesPerDay > 0 || mb.totalBoxes > 0;
                return (
                  <div
                    key={mn}
                    className={`rounded-xl border px-3.5 py-3 text-xs ${
                      included ? "bg-card" : "bg-muted/40 opacity-65"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-foreground">
                        {mn}
                      </span>
                      <Badge variant={included ? "amber" : "neutral"}>
                        {included ? `${mb.boxesPerDay} box/day` : "0 / day"}
                      </Badge>
                    </div>
                    {included ? (
                      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-muted/60 px-2 py-1.5">
                          <div className="text-[10px] text-muted-foreground">
                            Total
                          </div>
                          <div className="text-sm font-bold text-foreground">
                            {mb.totalBoxes}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 px-2 py-1.5">
                          <div className="text-[10px] text-emerald-800">Got</div>
                          <div className="text-sm font-bold text-emerald-700">
                            {mb.deliveredBoxes}
                          </div>
                        </div>
                        <div className="rounded-lg bg-primary/10 px-2 py-1.5">
                          <div className="text-[10px] text-primary">
                            Remaining
                          </div>
                          <div className="text-sm font-bold text-primary">
                            {mb.remainingBoxes}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-[11px] text-muted-foreground">
                        Not included in this box plan (0 boxes).
                      </div>
                    )}
                    {included && (mb.skippedBoxes > 0 || mb.rejectedBoxes > 0) && (
                      <div className="mt-2 flex gap-3 text-[11px] font-semibold">
                        {mb.skippedBoxes > 0 && (
                          <span className="text-amber-700">
                            Skipped: {mb.skippedBoxes}
                          </span>
                        )}
                        {mb.rejectedBoxes > 0 && (
                          <span className="text-rose-700">
                            Rejected: {mb.rejectedBoxes}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          activeSub && (
            <div className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-3">
              {mealNames.map((mealName) => {
                const c = perMealCounters[mealName];
                return (
                  <div
                    key={mealName}
                    className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-foreground">{mealName}</div>
                      <div className="text-muted-foreground">
                        Total boxes: {c.total}
                      </div>
                    </div>
                    <div className="flex gap-2 font-semibold">
                      <span className="text-emerald-700">✓ {c.delivered}</span>
                      <span className="text-amber-700">Skip {c.skipped}</span>
                      <span className="text-rose-700">Rej {c.rejected}</span>
                      <span className="text-muted-foreground">Rem {c.upcoming}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </Card>

      {/* Client Website Portal Credentials + Two-Way Mutual Skip Requests */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold">Client Website Login</h3>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Username: <strong className="font-mono text-foreground">{client.code}</strong>{" "}
                ·{" "}
                {client.portal_password_updated_at
                  ? `Password set (${ddmmyyyy(client.portal_password_updated_at.slice(0, 10))})`
                  : "No password set yet"}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={client.status !== "active"}
              onClick={() => setShowPwBox((v) => !v)}
            >
              {client.portal_password_updated_at ? "Change Password" : "Set Password"}
            </Button>
          </div>
          {showPwBox && (
            <form onSubmit={handleSavePortalPassword} className="mt-3 flex gap-2 border-t pt-3">
              <input
                type="text"
                value={portalPw}
                onChange={(e) => setPortalPw(e.target.value)}
                placeholder="Enter new client password (min 4 chars)"
                className="h-9 flex-1 rounded-xl border bg-card px-3 text-sm"
                required
              />
              <Button type="submit" size="sm" disabled={busy}>
                Save Password
              </Button>
            </form>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              Two-Way Skip Approvals ({clientSkipReqs.length})
            </h3>
            {clientSkipReqs.some((r) => r.status === "pending_admin") && (
              <Badge variant="amber">Action Required</Badge>
            )}
          </div>
          {clientSkipReqs.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No mutual skip requests yet. Click any day below to initiate a skip for client confirmation.
            </p>
          ) : (
            <div className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
              {clientSkipReqs.map((sr) => {
                const display = getSkipDisplayStatus(sr);
                const canRevert =
                  sr.status !== "reverted" && sr.status !== "rejected";
                return (
                  <div
                    key={sr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                  >
                    <div>
                      <div className="font-semibold">
                        {ddmmyyyy(sr.skip_date)} ·{" "}
                        {sr.meals
                          .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
                          .join(", ")}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {sr.initiated_by === "client"
                          ? "Requested by Client"
                          : "Initiated by Admin"}
                        {sr.status === "pending_client"
                          ? " · Auto-approves after 24h if unconfirmed"
                          : ""}
                        {sr.reason ? ` · "${sr.reason}"` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sr.status === "pending_admin" ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => handleResolveSkipReq(sr.id, true)}
                          >
                            <Check className="h-3 w-3" /> Allow / Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => handleRevertSkipReq(sr)}
                          >
                            <Undo2 className="h-3 w-3" /> Revert / Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Badge variant={display.variant}>
                            {display.label}
                          </Badge>
                          {canRevert && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => handleRevertSkipReq(sr)}
                            >
                              <Undo2 className="h-3 w-3" /> Revert / Cancel
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Separate Per-Meal Plan Tracker (Breakfast / Lunch / Dinner Individual 1..N Grids) */}
      {activeSub && (
        <Card className="space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">
                Plan Tracker ({activeSub.type.toUpperCase()} · {activeSub.duration_days} Days)
              </h3>
              <p className="text-xs text-muted-foreground">
                Each meal slot is tracked separately with its own day count (1 to N) and carry-forward end date. Click any box to mark Delivered (✓), Skipped (+1d), or Rejected.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-3 rounded border border-day-done bg-day-done" /> Delivered
              </span>
              <span className="flex items-center gap-1">
                <span className="size-3 rounded border border-day-skip bg-day-skip" /> Skipped (+1d)
              </span>
              <span className="flex items-center gap-1">
                <span className="size-3 rounded border border-day-reject bg-day-reject" /> Rejected
              </span>
              <span className="flex items-center gap-1">
                <span className="size-3 rounded border border-primary/20 bg-day-upcoming" /> Pending
              </span>
              <span className="flex items-center gap-1">
                <span className="size-3 rounded border border-dashed border-foreground/50" /> Carried forward
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {mealNames.map((mealName) => {
              const mealTrack = buildPerMealPlanDays(days, subLogs, mealName);
              const deliveredCnt = mealTrack.filter(
                (b) => b.meal.status === "delivered"
              ).length;
              const skippedCnt = mealTrack.filter(
                (b) => b.meal.status === "skipped"
              ).length;
              const rejectedCnt = mealTrack.filter(
                (b) => b.meal.status === "rejected"
              ).length;
              const pendingCnt = mealTrack.filter(
                (b) => b.meal.status === "upcoming"
              ).length;
              const mealEndDate =
                mealTrack[mealTrack.length - 1]?.date ?? activeSub.end_date;

              return (
                <div
                  key={mealName}
                  className="rounded-2xl border border-border/80 bg-muted/15 p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-primary">
                        {mealName}
                      </span>
                      <Badge variant="neutral">
                        1 to {mealTrack.length} Days
                      </Badge>
                      {skippedCnt > 0 && (
                        <Badge variant="amber">
                          +{skippedCnt} Carry Forward
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold">
                      <span className="text-emerald-700">✓ {deliveredCnt}</span>
                      <span className="text-amber-700">Skip {skippedCnt}</span>
                      <span className="text-rose-700">Rej {rejectedCnt}</span>
                      <span className="text-muted-foreground">Rem {pendingCnt}</span>
                      <span className="rounded bg-card px-2 py-0.5 text-primary ring-1 ring-border/70">
                        End: {ddmmyyyy(mealEndDate)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
                    {mealTrack.map((box) => {
                      const st = box.meal.status;
                      const boxCls =
                        st === "delivered"
                          ? "bg-day-done text-primary-foreground border-day-done"
                          : st === "skipped"
                            ? "bg-day-skip text-foreground border-day-skip"
                            : st === "rejected"
                              ? "bg-day-reject text-primary-foreground border-day-reject"
                              : "bg-day-upcoming text-foreground border-primary/20";

                      return (
                        <button
                          key={`${mealName}-${box.date}`}
                          type="button"
                          onClick={() => {
                            setSelectedDay(box.sourceDay);
                            setSelectedDayFocusMeal(mealName);
                          }}
                          className={`flex aspect-square flex-col items-center justify-center rounded-lg border text-[11px] font-semibold leading-none transition hover:scale-[1.03] ${boxCls} ${
                            box.carry ? "border-2 border-dashed border-foreground/50" : ""
                          } ${box.date === today ? "ring-2 ring-ring ring-offset-1" : ""}`}
                        >
                          <span>
                            {st === "delivered" ? (
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            ) : (
                              box.n
                            )}
                          </span>
                          <span className="mt-0.5 text-[9px] font-normal opacity-80">
                            {box.date.slice(8)}/{box.date.slice(5, 7)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <button
        type="button"
        onClick={onOpenPaymentHistory}
        className="block w-full text-left"
      >
        <Card className="cursor-pointer border-primary/20 bg-accent/30 p-5 transition hover:border-primary hover:bg-accent/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-primary/15 p-2.5 text-primary">
                <History className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Payment History
                </h3>
                <p className="text-xs text-muted-foreground">
                  View chronological payment logs, edit past entries, or undo/revert accidental payments ({data.paymentEntries.filter((e) => pays.some((p) => p.id === e.payment_id)).length} recorded entries)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right text-xs">
                <div>
                  Lifetime Paid:{" "}
                  <strong className="text-emerald-700">{rupee(lifetimePaid)}</strong>
                </div>
                <div>
                  Balance:{" "}
                  <strong className="text-amber-700">{rupee(balance)}</strong>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-primary" />
            </div>
          </div>
        </Card>
      </button>

      <Card className="p-5">
        <h3 className="mb-3 text-sm font-bold">Update History</h3>
        <div className="space-y-2 text-xs">
          {clientAudit.length === 0 ? (
            <div className="text-muted-foreground">No updates yet.</div>
          ) : (
            clientAudit.slice(0, 15).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
              >
                <div>
                  <span className="font-bold">{log.action}</span> ·{" "}
                  <span className="text-muted-foreground">{log.details}</span>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {log.created_at.slice(0, 16).replace("T", " ")}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>

      {selectedDay && (
        <Modal
          open
          onClose={() => {
            setSelectedDay(null);
            setSelectedDayFocusMeal(null);
          }}
          title={`${selectedDayFocusMeal ? `${selectedDayFocusMeal} · ` : ""}${ddmmyyyy(selectedDay.date)} (${selectedDay.dayOfWeek})`}
          subtitle={
            selectedDay.carry
              ? "Carried-forward delivery day from an earlier skipped meal"
              : "Scheduled plan day"
          }
        >
          <div className="space-y-3">
            {selectedDay.meals
              .filter((m) => (m.plannedBoxes ?? 1) > 0)
              .slice()
              .sort((a, b) => {
                if (!selectedDayFocusMeal) return 0;
                if (a.meal === selectedDayFocusMeal) return -1;
                if (b.meal === selectedDayFocusMeal) return 1;
                return 0;
              })
              .map((m) => {
              const slot = activeSub?.meals.find((sl) => sl.meal === m.meal);
              const plannedBoxes = m.plannedBoxes ?? slotBoxCount(slot);
              const actualDeliveredBoxes = m.deliveredBoxes ?? 0;
              const qtyKey = `${selectedDay.date}|${m.mealType}`;
              const qtyInput = Math.max(
                1,
                Math.min(plannedBoxes, deliveredQtyByMeal[qtyKey] ?? plannedBoxes)
              );
              const isFocusedMeal = selectedDayFocusMeal === m.meal;
              return (
                <div
                  key={m.meal}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                    isFocusedMeal ? "border-primary bg-accent/25" : ""
                  }`}
                >
                  <div>
                    <div className="font-bold">
                      {m.meal}
                      {isFocusedMeal && (
                        <span className="ml-2 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                          Selected
                        </span>
                      )}
                      {(plannedBoxes > 1 || selectedDay.carry) && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          Planned: {plannedBoxes} box{plannedBoxes > 1 ? "es" : ""}
                        </span>
                      )}
                    </div>
                    <div className="text-xs capitalize text-muted-foreground">
                      Status: <strong>{m.status}</strong>
                      {m.status === "delivered" && plannedBoxes > 1 && (
                        <span>
                          {" "}
                          · Delivered: <strong>{actualDeliveredBoxes}/{plannedBoxes}</strong> boxes
                          {actualDeliveredBoxes < plannedBoxes
                            ? ` (${plannedBoxes - actualDeliveredBoxes} carried fwd)`
                            : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {m.status === "upcoming" ? (
                      <>
                        {plannedBoxes > 1 && (
                          <div className="flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-xs">
                            <span className="text-[11px] text-muted-foreground">
                              Qty:
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={plannedBoxes}
                              value={qtyInput}
                              onChange={(e) =>
                                setDeliveredQtyByMeal((prev) => ({
                                  ...prev,
                                  [qtyKey]: Math.max(
                                    1,
                                    Math.min(
                                      plannedBoxes,
                                      Number(e.target.value) || 1
                                    )
                                  ),
                                }))
                              }
                              className="w-12 text-center font-bold text-primary focus:outline-none"
                            />
                          </div>
                        )}
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            handleMealAction(
                              selectedDay.date,
                              m.mealType,
                              "delivered",
                              plannedBoxes > 1 ? qtyInput : undefined
                            )
                          }
                        >
                          <Check className="h-3.5 w-3.5" /> Delivered
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            handleAdminInitiateSkip(selectedDay.date, m.mealType)
                          }
                        >
                          Request Skip (Client Confirm)
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            handleMealAction(selectedDay.date, m.mealType, "skipped")
                          }
                        >
                          Skip Now (Admin Override)
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() =>
                            handleMealAction(selectedDay.date, m.mealType, "rejected")
                          }
                        >
                          Reject
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          handleMealAction(selectedDay.date, m.mealType, "undo")
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Undo ({m.status})
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}

export function UpgradeOrRenewModal({
  data,
  client,
  sub,
  mode,
  onClose,
}: {
  data: TfbData;
  client: ClientRecord;
  sub: SubscriptionRecord;
  mode: "convert" | "renew" | "upgrade";
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"plan" | "menu">("plan");
  const [editingMeal, setEditingMeal] = useState<ScaledMeal | null>(null);

  const [planType, setPlanType] = useState<"trial" | "package">(
    mode === "convert" ? "package" : sub.type === "trial" ? "trial" : "package"
  );
  const [durationDays, setDurationDays] = useState<number>(
    mode === "convert" ? 26 : sub.duration_days || 26
  );
  const [schedule, setSchedule] = useState<Schedule>(
    mode === "convert" ? "mon_to_sat" : sub.schedule || "mon_to_sat"
  );
  const [startDate, setStartDate] = useState(
    sub.end_date >= todayISO() ? addDays(sub.end_date, 1) : todayISO()
  );
  const [goal, setGoal] = useState<string>(sub.goal || client.goal || "Weight Loss");
  const [dietPreference, setDietPreference] = useState<DietPreference>(
    (client.diet_preference as DietPreference) || "Non-Veg"
  );
  const [meals, setMeals] = useState<MealSlot[]>(() =>
    sub.meals && sub.meals.length > 0
      ? sub.meals.map((m) => ({ ...m }))
      : [{ meal: "Lunch", time: DEFAULT_MEAL_SLOTS.Lunch, boxes: 1 }]
  );
  const isBoxCustomer = isBoxTypeSubscription(sub);
  const [totalBoxesOverride, setTotalBoxesOverride] = useState<number | null>(
    isBoxCustomer && Number(sub.target_macros?.totalBoxes) > 0
      ? Math.round(Number(sub.target_macros?.totalBoxes))
      : null
  );

  // Full 6-day × 3-meal menu state (merges saved client menu with adapted Master Menu so newly enabled slots have valid dishes)
  const [menuItems, setMenuItems] = useState<ScaledMeal[]>(() => {
    const adapted = adaptMenuForDiet(
      data.masterMenu,
      (client.diet_preference as DietPreference) || "Non-Veg"
    );
    const allMeals: MealType[] = ["breakfast", "lunch", "dinner"];
    return DAYS_OF_WEEK.flatMap((day) =>
      allMeals.map((mealKey) => {
        const saved = (sub.scaled_menu || []).find(
          (m) => m.day === day && m.meal === mealKey
        );
        if (saved) return { ...saved, ingredients: saved.ingredients.map((i) => ({ ...i })) };
        const fallback = adapted.find((m) => m.day === day && m.meal === mealKey);
        if (!fallback) return null;
        return {
          day: fallback.day,
          dayIndex: fallback.dayIndex,
          meal: fallback.meal,
          mealLabel: fallback.mealLabel,
          title: fallback.title,
          baseCost: fallback.baseCost,
          scaledCost: fallback.baseCost,
          baseMacros: { ...fallback.macros },
          scaledMacros: { ...fallback.macros },
          ingredients: fallback.ingredients.map((i) => ({
            ...i,
            scaledQty: i.qty,
            scaledCost: i.baseCost,
            isScaled: false,
          })),
        } as ScaledMeal;
      })
    ).filter((x): x is ScaledMeal => Boolean(x));
  });

  const [productRate, setProductRate] = useState<number>(
    sub.product_rate ?? data.settings.productPerBox
  );
  const [kitchenRate, setKitchenRate] = useState<number>(
    sub.kitchen_rate ?? data.settings.kitchenPerBox ?? 5
  );
  const [deliveryRate, setDeliveryRate] = useState<number>(
    sub.delivery_rate ?? data.settings.deliveryPerBox
  );
  const [profitRate, setProfitRate] = useState<number>(
    sub.profit_rate ?? defaultProfitPerBox(Math.max(1, sub.meals.length), data.settings)
  );
  const [discountType, setDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [discountValue, setDiscountValue] = useState<number>(0);

  const selectedMealTypes = useMemo(
    () => meals.map((m) => m.meal.toLowerCase() as MealType),
    [meals]
  );
  const mealBoxCounts = useMemo(
    () =>
      isBoxCustomer
        ? Object.fromEntries(
            meals.map((m) => [m.meal.toLowerCase() as MealType, slotBoxCount(m)])
          )
        : undefined,
    [isBoxCustomer, meals]
  );

  const livePricing = useMemo(
    () =>
      calculateScaledPricing({
        scaledMenu: menuItems,
        selectedMeals: selectedMealTypes,
        durationDays: Math.max(1, durationDays),
        schedule,
        productPerBox: productRate,
        kitchenPerBox: kitchenRate,
        deliveryPerBox: deliveryRate,
        profitPerBox: profitRate,
        discountType,
        discountValue,
        mealBoxCounts,
        totalBoxesOverride: totalBoxesOverride ?? undefined,
      }),
    [
      menuItems,
      selectedMealTypes,
      durationDays,
      schedule,
      productRate,
      kitchenRate,
      deliveryRate,
      profitRate,
      discountType,
      discountValue,
      mealBoxCounts,
      totalBoxesOverride,
    ]
  );

  const calcUpgradeDefaults = useMemo(
    () =>
      calculateSlotPlanDefaults({
        scaledMenu: menuItems,
        meals,
        durationDays,
        schedule,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        discountType,
        discountValue,
        totalBoxesOverride: totalBoxesOverride ?? undefined,
      }),
    [
      menuItems,
      meals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      discountType,
      discountValue,
      totalBoxesOverride,
    ]
  );

  const [mealPaymentPlan, setMealPaymentPlan] = useState<MealSlotPayMap>(() => {
    const active = getActiveMealNames(meals);
    const out: MealSlotPayMap = {};
    for (const mn of active) {
      const t = Number(calcUpgradeDefaults[mn] ?? 0);
      out[mn] = { total: t, paid: t };
    }
    return out;
  });
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [method, setMethod] = useState("UPI");
  const [dueDate, setDueDate] = useState(addDays(todayISO(), 5));
  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(null);

  const activeMealNames = useMemo(() => getActiveMealNames(meals), [meals]);
  const { totalAmount, paidAmount } = useMemo(
    () => sumMealPaymentMap(activeMealNames, mealPaymentPlan),
    [activeMealNames, mealPaymentPlan]
  );

  function applyRecalculatedSlotTotals(
    nextMenu: ScaledMeal[] = menuItems,
    nextMeals: MealSlot[] = meals,
    nextDays: number = durationDays,
    nextSched: Schedule = schedule,
    nextProd: number = productRate,
    nextDel: number = deliveryRate,
    nextKit: number = kitchenRate,
    nextProf: number = profitRate,
    nextDiscType: "none" | "percent" | "flat" = discountType,
    nextDiscVal: number = discountValue,
    nextTotalBoxes: number | null = totalBoxesOverride,
    forceResetPaid = false
  ) {
    const nextCalc = calculateSlotPlanDefaults({
      scaledMenu: nextMenu,
      meals: nextMeals,
      durationDays: nextDays,
      schedule: nextSched,
      productRate: nextProd,
      deliveryRate: nextDel,
      kitchenRate: nextKit,
      profitRate: nextProf,
      discountType: nextDiscType,
      discountValue: nextDiscVal,
      totalBoxesOverride: nextTotalBoxes ?? undefined,
    });
    const nextActive = getActiveMealNames(nextMeals);
    setMealPaymentPlan((prev) => {
      const next: MealSlotPayMap = {};
      for (const mn of nextActive) {
        const t = Number(nextCalc[mn] ?? 0);
        next[mn] = {
          total: t,
          paid: forceResetPaid
            ? t
            : paidManuallyEdited
              ? Number(prev[mn]?.paid ?? 0)
              : t,
        };
      }
      return next;
    });
    setCustomAllocation(null);
  }

  function handlePlanTypeOrPreset(nextType: "trial" | "package", nextDays: number, nextSched: Schedule) {
    setPlanType(nextType);
    setDurationDays(nextDays);
    setSchedule(nextSched);
    const nextBoxTotal = isBoxCustomer
      ? nextDays * Math.max(1, dailyPlannedBoxes(meals))
      : null;
    if (isBoxCustomer) setTotalBoxesOverride(nextBoxTotal);
    applyRecalculatedSlotTotals(
      menuItems,
      meals,
      nextDays,
      nextSched,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      discountType,
      discountValue,
      nextBoxTotal
    );
  }

  function toggleUpgradeMeal(mealName: MealName) {
    const exists = meals.some((m) => m.meal === mealName);
    if (exists && meals.length === 1) {
      toast.error("Select at least 1 meal slot.");
      return;
    }
    const nextMeals = exists
      ? meals.filter((m) => m.meal !== mealName)
      : MEAL_ORDER.map((mn) =>
          mn === mealName
            ? { meal: mn, time: DEFAULT_MEAL_SLOTS[mn], boxes: 1 }
            : meals.find((m) => m.meal === mn)
        ).filter((x): x is MealSlot => Boolean(x));
    setMeals(nextMeals);
    const nextBoxTotal = isBoxCustomer
      ? durationDays * Math.max(1, dailyPlannedBoxes(nextMeals))
      : null;
    if (isBoxCustomer) setTotalBoxesOverride(nextBoxTotal);
    applyRecalculatedSlotTotals(
      menuItems,
      nextMeals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      discountType,
      discountValue,
      nextBoxTotal
    );
  }

  function updateMealBoxCount(mealName: MealName, nextBoxes: number) {
    const safeBoxes = Math.max(1, Math.round(nextBoxes || 1));
    const nextMeals = meals.map((m) =>
      m.meal === mealName ? { ...m, boxes: safeBoxes } : m
    );
    setMeals(nextMeals);
    const nextBoxTotal = durationDays * Math.max(1, dailyPlannedBoxes(nextMeals));
    setTotalBoxesOverride(nextBoxTotal);
    applyRecalculatedSlotTotals(
      menuItems,
      nextMeals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      discountType,
      discountValue,
      nextBoxTotal
    );
  }

  function handleLoadAdaptedMasterMenu(nextDiet: DietPreference = dietPreference) {
    const adapted = adaptMenuForDiet(data.masterMenu, nextDiet);
    const rebuilt: ScaledMeal[] = adapted.map((m) => ({
      day: m.day,
      dayIndex: m.dayIndex,
      meal: m.meal,
      mealLabel: m.mealLabel,
      title: m.title,
      baseCost: m.baseCost,
      scaledCost: m.baseCost,
      baseMacros: { ...m.macros },
      scaledMacros: { ...m.macros },
      ingredients: m.ingredients.map((i) => ({
        ...i,
        scaledQty: i.qty,
        scaledCost: i.baseCost,
        isScaled: false,
      })),
    }));
    setMenuItems(rebuilt);
    applyRecalculatedSlotTotals(rebuilt);
    toast.success(`Loaded ${nextDiet} Master Menu & recalculated total price.`);
  }

  function handleLoadFixedMenu() {
    const fixed = buildManualFixedSixDayMenu(data.masterMenu);
    setMenuItems(fixed);
    applyRecalculatedSlotTotals(fixed);
    toast.success("Loaded Default Fixed Menu & recalculated total price.");
  }

  function handleSaveEditedMenuDish(updated: ScaledMeal) {
    const nextMenu = menuItems.map((m) =>
      m.day === updated.day && m.meal === updated.meal ? updated : m
    );
    setMenuItems(nextMenu);
    setEditingMeal(null);
    applyRecalculatedSlotTotals(nextMenu);
    toast.success(
      `Updated ${updated.day} ${updated.mealLabel} — total price recalculated automatically.`
    );
  }

  async function submit() {
    if (
      paidAmount > 0 &&
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - paidAmount) > 1
    ) {
      toast.error(
        `Allocated total (${rupee(sumAllocation(customAllocation))}) must match Paid Amount (${rupee(paidAmount)}).`
      );
      return;
    }
    setBusy(true);
    try {
      const activeDaySet = new Set(
        schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK
      );
      const activeMealSet = new Set(selectedMealTypes);
      const finalScaledMenu = menuItems.filter(
        (m) => activeDaySet.has(m.day) && activeMealSet.has(m.meal)
      );

      await upgradeOrRenewSubscription({
        client,
        oldSub: sub,
        mode,
        planType,
        goal,
        dietPreference,
        settings: data.settings,
        meals,
        schedule,
        durationDays: Math.max(1, durationDays),
        startDate,
        scaledMenu: finalScaledMenu,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        totalBoxesOverride: totalBoxesOverride ?? undefined,
        totalAmount,
        paidAmount,
        method,
        dueDate: totalAmount - paidAmount > 0 ? dueDate : null,
        customAllocation,
        mealPaymentPlan,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `${client.name} upgraded (${planType === "trial" ? `${durationDays}d Trial` : `${durationDays}d Package`}) — bill queued in Finance → Convert!`
      );
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to upgrade");
    } finally {
      setBusy(false);
    }
  }

  const visibleDays =
    schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={`${mode === "convert" ? "Convert Trial / Upgrade" : "Upgrade / Renew Customer"}: ${client.name} (${client.code})`}
        subtitle="Customize plan, trial/package days, meal slots, full 6-day menu & live recalculated price"
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4 text-sm">
          {/* Top Sub-Tabs + Live Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="inline-flex rounded-xl border border-border bg-muted p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab("plan")}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === "plan"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                1. Plan, Rates &amp; Payment
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("menu")}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  activeTab === "menu"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                2. Edit Menu ({visibleDays.length} Days)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="neutral">{livePricing.totalBoxes} boxes</Badge>
              <Badge variant="green">
                Menu Food: {rupee(livePricing.avgFoodPerBox)}/box
              </Badge>
              <Badge variant="wine">
                Calculated Total: {rupee(livePricing.finalTotal)}
              </Badge>
            </div>
          </div>

          {activeTab === "plan" ? (
            <div className="space-y-4">
              {/* Plan Type, Days, Schedule, Start Date */}
              <div className="rounded-2xl border border-border bg-muted/20 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Plan Type, Days &amp; Schedule
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePlanTypeOrPreset("trial", 6, "mon_to_sat")}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        planType === "trial" && durationDays === 6
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Trial (6d)
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlanTypeOrPreset("package", 22, "mon_to_fri")}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        planType === "package" && durationDays === 22
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      22d (Mon–Fri)
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlanTypeOrPreset("package", 26, "mon_to_sat")}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        planType === "package" && durationDays === 26
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      26d (Mon–Sat)
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Plan Type
                    </label>
                    <select
                      value={planType}
                      onChange={(e) => {
                        const nextT = e.target.value as "trial" | "package";
                        const nextD = nextT === "trial" ? Math.min(durationDays, 6) || 6 : durationDays;
                        handlePlanTypeOrPreset(nextT, nextD, schedule);
                      }}
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold"
                    >
                      <option value="trial">Trial Plan</option>
                      <option value="package">Package Plan</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={durationDays}
                      onChange={(e) => {
                        const nextD = Math.max(1, Math.min(90, Number(e.target.value) || 1));
                        handlePlanTypeOrPreset(planType, nextD, schedule);
                      }}
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Schedule
                    </label>
                    <select
                      value={schedule}
                      onChange={(e) =>
                        handlePlanTypeOrPreset(
                          planType,
                          durationDays,
                          e.target.value as Schedule
                        )
                      }
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs font-semibold"
                    >
                      <option value="mon_to_fri">Mon–Fri</option>
                      <option value="mon_to_sat">Mon–Sat</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Goal
                    </label>
                    <select
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs"
                    >
                      <option value="Weight Loss">Weight Loss</option>
                      <option value="Weight Gain">Weight Gain</option>
                      <option value="Muscle Gain">Muscle Gain</option>
                      <option value="Healthy Meal">Healthy Meal</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Diet Type
                    </label>
                    <select
                      value={dietPreference}
                      onChange={(e) => {
                        const nextDiet = e.target.value as DietPreference;
                        setDietPreference(nextDiet);
                      }}
                      className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-xs"
                    >
                      <option value="Non-Veg">Non-Veg</option>
                      <option value="Pure Veg">Pure Veg</option>
                      <option value="Eggetarian">Eggetarian</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <div className="w-full rounded-xl border bg-card px-3 py-2 text-xs">
                      End Date:{" "}
                      <strong className="text-primary">
                        {ddmmyyyy(computeEndDate(startDate, durationDays, schedule))}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Meal Slots Selection */}
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Meal Slots (Select Breakfast / Lunch / Dinner)
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("menu")}
                      className="text-xs font-bold text-primary hover:underline"
                    >
                      Customize Dishes &amp; Grams in Tab 2 →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {MEAL_ORDER.map((mn) => {
                      const activeSlot = meals.find((m) => m.meal === mn);
                      return (
                        <div key={mn} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleUpgradeMeal(mn)}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              activeSlot
                                ? "border-primary bg-primary text-primary-foreground"
                                : "bg-card text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {mn}
                          </button>
                          {activeSlot && isBoxCustomer && (
                            <input
                              type="number"
                              min={1}
                              value={slotBoxCount(activeSlot)}
                              onChange={(e) =>
                                updateMealBoxCount(mn, Number(e.target.value) || 1)
                              }
                              title={`${mn} boxes/day`}
                              className="w-16 rounded-lg border bg-card px-2 py-1 text-xs font-bold"
                            />
                          )}
                        </div>
                      );
                    })}
                    {isBoxCustomer && (
                      <div className="ml-auto flex items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">Total Boxes:</span>
                        <input
                          type="number"
                          min={1}
                          value={totalBoxesOverride ?? livePricing.totalBoxes}
                          onChange={(e) => {
                            const nextB = Math.max(1, Number(e.target.value) || 1);
                            setTotalBoxesOverride(nextB);
                            applyRecalculatedSlotTotals(
                              menuItems,
                              meals,
                              durationDays,
                              schedule,
                              productRate,
                              deliveryRate,
                              kitchenRate,
                              profitRate,
                              discountType,
                              discountValue,
                              nextB
                            );
                          }}
                          className="w-20 rounded-lg border bg-card px-2 py-1 text-xs font-bold"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Rates & Live Total Recalculation */}
              <div className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Price Recalculation &amp; Per-Box Rates
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={() => applyRecalculatedSlotTotals()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Recalculate Total from Menu
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Box / box (₹)
                    </label>
                    <input
                      type="number"
                      value={productRate}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setProductRate(v);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          v,
                          deliveryRate,
                          kitchenRate,
                          profitRate
                        );
                      }}
                      className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Kitchen / box (₹)
                    </label>
                    <input
                      type="number"
                      value={kitchenRate}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setKitchenRate(v);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          productRate,
                          deliveryRate,
                          v,
                          profitRate
                        );
                      }}
                      className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Delivery / box (₹)
                    </label>
                    <input
                      type="number"
                      value={deliveryRate}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setDeliveryRate(v);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          productRate,
                          v,
                          kitchenRate,
                          profitRate
                        );
                      }}
                      className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Profit / box (₹)
                    </label>
                    <input
                      type="number"
                      value={profitRate}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setProfitRate(v);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          productRate,
                          deliveryRate,
                          kitchenRate,
                          v
                        );
                      }}
                      className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Discount Type
                    </label>
                    <select
                      value={discountType}
                      onChange={(e) => {
                        const dt = e.target.value as "none" | "percent" | "flat";
                        setDiscountType(dt);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          productRate,
                          deliveryRate,
                          kitchenRate,
                          profitRate,
                          dt,
                          discountValue
                        );
                      }}
                      className="mt-1 w-full rounded-xl border bg-card px-2 py-1.5 text-xs"
                    >
                      <option value="none">None</option>
                      <option value="percent">% Off</option>
                      <option value="flat">₹ Off</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Discount Value
                    </label>
                    <input
                      type="number"
                      disabled={discountType === "none"}
                      value={discountValue}
                      onChange={(e) => {
                        const dv = Math.max(0, Number(e.target.value) || 0);
                        setDiscountValue(dv);
                        applyRecalculatedSlotTotals(
                          menuItems,
                          meals,
                          durationDays,
                          schedule,
                          productRate,
                          deliveryRate,
                          kitchenRate,
                          profitRate,
                          discountType,
                          dv
                        );
                      }}
                      className="mt-1 w-full rounded-xl border px-2.5 py-1.5 text-xs disabled:opacity-40"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-xs">
                  <span>
                    Food: <strong>{rupee(livePricing.totalFoodCost)}</strong> · Overhead (Box+Kit+Del+Profit):{" "}
                    <strong>
                      {rupee(
                        livePricing.totalProductCost +
                          livePricing.totalKitchenCost +
                          livePricing.totalDeliveryCost +
                          livePricing.totalProfit
                      )}
                    </strong>
                    {livePricing.discountAmount > 0 && (
                      <>
                        {" "}
                        · Discount:{" "}
                        <strong className="text-amber-700">
                          -{rupee(livePricing.discountAmount)}
                        </strong>
                      </>
                    )}
                  </span>
                  <span className="font-bold text-primary">
                    Recalculated Plan Total: {rupee(livePricing.finalTotal)} ({rupee(livePricing.perBoxPrice)}/box)
                  </span>
                </div>
              </div>

              <MealWisePaymentSection
                meals={meals}
                value={mealPaymentPlan}
                defaultTotals={calcUpgradeDefaults}
                onChange={(next) => {
                  const nextPaidSum = sumMealPaymentMap(activeMealNames, next).paidAmount;
                  if (Math.abs(nextPaidSum - paidAmount) > 0.01) {
                    setPaidManuallyEdited(true);
                  }
                  setMealPaymentPlan(next);
                  setCustomAllocation(null);
                }}
                onResetTotals={() =>
                  applyRecalculatedSlotTotals(
                    menuItems,
                    meals,
                    durationDays,
                    schedule,
                    productRate,
                    deliveryRate,
                    kitchenRate,
                    profitRate,
                    discountType,
                    discountValue,
                    totalBoxesOverride
                  )
                }
                title="Upgrade Total & Paid Now — Breakfast / Lunch / Dinner (or Overall)"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    Payment Method
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                {totalAmount - paidAmount > 0 && (
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Balance Due Date
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border px-3 py-2 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                Paid amount ({rupee(paidAmount)}) will be queued in{" "}
                <span className="font-bold">Finance → Convert</span> so you can inspect Breakfast / Lunch / Dinner amounts and click{" "}
                <span className="font-bold">Convert into Finance</span>.
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 p-3 text-xs">
                <div className="text-muted-foreground">
                  Edit any dish, add/swap ingredients from the dropdown, or adjust grams/pieces. Every save recalculates Food Cost and Total Price automatically.
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={() => handleLoadAdaptedMasterMenu(dietPreference)}
                  >
                    Load {dietPreference} Master Menu
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={handleLoadFixedMenu}
                  >
                    Load Fixed Menu
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => {
                      applyRecalculatedSlotTotals();
                      setActiveTab("plan");
                    }}
                  >
                    Done &amp; Apply Price ({rupee(livePricing.finalTotal)})
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {visibleDays.map((day) => {
                  const activeMealSet = new Set(selectedMealTypes);
                  const dayMeals = menuItems.filter(
                    (m) => m.day === day && activeMealSet.has(m.meal)
                  );
                  const dayCost = Math.round(
                    dayMeals.reduce((s, m) => s + Number(m.scaledCost || 0), 0)
                  );
                  const dayProtein =
                    Math.round(
                      dayMeals.reduce((s, m) => s + Number(m.scaledMacros?.protein || 0), 0) * 10
                    ) / 10;

                  return (
                    <div key={day} className="rounded-xl border bg-card p-3.5">
                      <div className="mb-2 flex items-center justify-between border-b pb-2">
                        <span className="font-bold text-primary">{day}</span>
                        <span className="text-xs text-muted-foreground">
                          <strong>{dayProtein}g P</strong> · Food Cost:{" "}
                          <strong>{rupee(dayCost)}</strong>
                        </span>
                      </div>
                      <div className="space-y-2">
                        {dayMeals.map((m) => (
                          <div
                            key={`${m.day}-${m.meal}`}
                            className="rounded-xl border bg-muted/25 p-2.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-foreground">
                                  {m.mealLabel}:{" "}
                                  <span className="text-primary">{m.title}</span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-muted-foreground">
                                  Food Cost: <strong>{rupee(m.scaledCost)}</strong> · P:{" "}
                                  {m.scaledMacros.protein}g · {m.scaledMacros.calories} kcal
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                type="button"
                                onClick={() => setEditingMeal(m)}
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </Button>
                            </div>
                            <div className="mt-1.5 text-[11px] text-foreground/80">
                              {getDisplayIngredients(m.ingredients)
                                .map(
                                  (i) =>
                                    `${i.name} (${formatIngredientQty(i.qty, i.unit)})`
                                )
                                .join(", ")}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <div className="text-xs text-muted-foreground">
              Total: <strong className="text-foreground">{rupee(totalAmount)}</strong> · Paying Now:{" "}
              <strong className="text-emerald-700">{rupee(paidAmount)}</strong> · Balance:{" "}
              <strong className="text-amber-700">
                {rupee(Math.max(0, totalAmount - paidAmount))}
              </strong>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" onClick={submit} disabled={busy}>
                {busy
                  ? "Upgrading..."
                  : mode === "convert"
                    ? "Convert & Upgrade Customer"
                    : "Upgrade Customer"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {editingMeal && (
        <EditClientMealModal
          data={data}
          clientName={client.name}
          meal={editingMeal}
          busy={busy}
          onClose={() => setEditingMeal(null)}
          onSave={handleSaveEditedMenuDish}
        />
      )}
    </>
  );
}

function RecordBalanceModal({
  data,
  client,
  payment,
  onClose,
}: {
  data: TfbData;
  client: ClientRecord;
  payment: PaymentRecord;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const sub = data.subscriptions.find((s) => s.id === payment.subscription_id);
  const existingPlan = useMemo(() => {
    if (!sub) return {};
    return resolveInitialMealPaymentPlan({
      meals: sub.meals,
      scaledMenu: sub.scaled_menu,
      durationDays: sub.duration_days,
      schedule: sub.schedule,
      productRate: sub.product_rate,
      deliveryRate: sub.delivery_rate,
      kitchenRate: sub.kitchen_rate ?? data.settings.kitchenPerBox ?? 5,
      profitRate: sub.profit_rate,
      storedPlan: sub.target_macros?.mealPaymentPlan,
      overallTotal: payment.total_amount,
      overallPaid: payment.paid_amount,
    });
  }, [sub, payment.total_amount, payment.paid_amount, data.settings.kitchenPerBox]);

  const [payNowByMeal, setPayNowByMeal] = useState<MealPaidSplit>(() => {
    const active = getActiveMealNames(sub?.meals || []);
    if (!sub) return { Breakfast: payment.balance_amount };
    const dues: MealPaidSplit = {};
    for (const mn of active) {
      const t = Number(existingPlan[mn]?.total ?? 0);
      const p = Number(existingPlan[mn]?.paid ?? 0);
      dues[mn] = Math.max(0, Math.round((t - p) * 100) / 100);
    }
    const dueSum = active.reduce((s, mn) => s + Number(dues[mn] ?? 0), 0);
    return dueSum > 0
      ? dues
      : distributePaidAcrossMeals(
          active,
          payment.balance_amount,
          Object.fromEntries(active.map((mn) => [mn, 1]))
        );
  });
  const [paidOn, setPaidOn] = useState(todayISO());
  const [method, setMethod] = useState("UPI");

  const activeMeals = getActiveMealNames(sub?.meals || []);
  const amount =
    Math.round(
      activeMeals.reduce((s, mn) => s + Math.max(0, Number(payNowByMeal[mn] ?? 0)), 0) *
        100
    ) / 100;

  async function submit() {
    if (amount <= 0 || amount > payment.balance_amount + 0.01) {
      toast.error("Invalid balance amount.");
      return;
    }
    setBusy(true);
    try {
      const priorAllocs = data.paymentAllocations.filter(
        (a) => a.payment_id === payment.id && a.active
      );
      await recordBalancePayment({
        client,
        payment,
        sub,
        priorAllocs,
        settings: data.settings,
        amount,
        paidOn,
        method,
        mealPaidNow: sub ? payNowByMeal : undefined,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Recorded ${rupee(amount)} payment — open Finance → Convert to allocate!`);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Payment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Record Balance Payment: ${client.name}`}
      subtitle={`Outstanding Balance: ${rupee(payment.balance_amount)}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-3 text-sm">
        {sub ? (
          <MealWiseBalanceCollectSection
            meals={sub.meals}
            existingPlan={existingPlan}
            payNowByMeal={payNowByMeal}
            onChangePayNow={setPayNowByMeal}
            maxBalance={payment.balance_amount}
          />
        ) : (
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Amount (₹)
            </label>
            <input
              type="number"
              max={payment.balance_amount}
              value={amount}
              onChange={(e) =>
                setPayNowByMeal({ Breakfast: Number(e.target.value) || 0 })
              }
              className="mt-1 w-full rounded-xl border px-3 py-2 font-semibold"
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Paid On
            </label>
            <input
              type="date"
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Method
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            Save Balance Payment
          </Button>
        </div>
      </div>
    </Modal>
  );
}


function EditClientPlanAndPaymentModal({
  data,
  client,
  onClose,
}: {
  data: TfbData;
  client: ClientRecord;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const clientSubs = data.subscriptions.filter((s) => s.client_id === client.id);
  const activeSub = clientSubs.find((s) => s.status === "active") ?? clientSubs[0];
  const clientPays = data.payments.filter(
    (p) => p.client_id === client.id && p.status === "active"
  );
  const activePay =
    (activeSub
      ? clientPays.find((p) => p.subscription_id === activeSub.id)
      : undefined) ?? clientPays[0];

  const activeAllocs = activePay
    ? data.paymentAllocations.filter(
        (a) => a.payment_id === activePay.id && a.active
      )
    : [];

  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone);
  const [address, setAddress] = useState(client.address || "");
  const [heightCm, setHeightCm] = useState<number>(client.height_cm ?? 170);
  const [weightKg, setWeightKg] = useState<number>(client.weight_kg ?? 70);
  const [activity, setActivity] = useState<string>(
    client.activity || ACTIVITY_OPTIONS[2].value
  );
  const [goal, setGoal] = useState(client.goal);
  const [dietPreference, setDietPreference] = useState(
    client.diet_preference || "Non-Veg"
  );
  const [leadSource, setLeadSource] = useState(client.lead_source);
  const [leadSourceDetail, setLeadSourceDetail] = useState(
    client.lead_source_detail || ""
  );
  const [notes, setNotes] = useState(
    activePay?.notes || activeSub?.notes || ""
  );

  const [meals, setMeals] = useState<MealSlot[]>(activeSub?.meals ?? []);
  const [schedule, setSchedule] = useState<Schedule>(
    activeSub?.schedule ?? "mon_to_sat"
  );
  const [startDate, setStartDate] = useState<string>(
    activeSub?.start_date ?? todayISO()
  );
  const [durationDays, setDurationDays] = useState<number>(
    activeSub?.duration_days ?? 26
  );

  const [productRate, setProductRate] = useState<number>(
    activeSub?.product_rate ?? data.settings.productPerBox
  );
  const [kitchenRate, setKitchenRate] = useState<number>(
    activeSub?.kitchen_rate ?? data.settings.kitchenPerBox ?? 5
  );
  const [deliveryRate, setDeliveryRate] = useState<number>(
    activeSub?.delivery_rate ?? data.settings.deliveryPerBox
  );
  const [profitRate, setProfitRate] = useState<number>(
    activeSub?.profit_rate ??
      defaultProfitPerBox(Math.max(1, meals.length), data.settings)
  );

  const calcEditDefaults = useMemo(() => {
    if (!activeSub) return {};
    return calculateSlotPlanDefaults({
      scaledMenu: activeSub.scaled_menu,
      meals,
      durationDays,
      schedule,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      totalBoxesOverride: Number(activeSub.target_macros?.totalBoxes) || undefined,
    });
  }, [activeSub, meals, durationDays, schedule, productRate, deliveryRate, kitchenRate, profitRate]);

  const [mealPaymentPlan, setMealPaymentPlan] = useState<MealSlotPayMap>(() =>
    resolveInitialMealPaymentPlan({
      meals: activeSub?.meals ?? [],
      scaledMenu: activeSub?.scaled_menu,
      durationDays: activeSub?.duration_days ?? 26,
      schedule: activeSub?.schedule ?? "mon_to_sat",
      productRate: activeSub?.product_rate ?? data.settings.productPerBox,
      deliveryRate: activeSub?.delivery_rate ?? data.settings.deliveryPerBox,
      kitchenRate: activeSub?.kitchen_rate ?? data.settings.kitchenPerBox ?? 5,
      profitRate:
        activeSub?.profit_rate ??
        defaultProfitPerBox(Math.max(1, (activeSub?.meals ?? []).length), data.settings),
      storedPlan: activeSub?.target_macros?.mealPaymentPlan,
      overallTotal: activePay?.total_amount ?? activeSub?.package_amount ?? 0,
      overallPaid: activePay?.paid_amount ?? 0,
    })
  );
  const [method, setMethod] = useState<string>(activePay?.method ?? "UPI");
  const [dueDate, setDueDate] = useState<string>(
    activePay?.balance_due_date ?? addDays(todayISO(), 5)
  );

  const [customAllocation, setCustomAllocation] =
    useState<CustomAllocationOverride | null>(() => {
      if (activeAllocs.length === 0) return null;
      return {
        productAmount: activeAllocs.reduce((s, a) => s + a.product_amount, 0),
        deliveryAmount: activeAllocs.reduce((s, a) => s + a.delivery_amount, 0),
        kitchenAmount: activeAllocs.reduce((s, a) => s + Number(a.kitchen_amount ?? 0), 0),
        profitAmount: activeAllocs.reduce((s, a) => s + a.profit_amount, 0),
        foodOpenAmount: activeAllocs.reduce((s, a) => s + a.food_open_amount, 0),
        foodReserveAmount: activeAllocs.reduce(
          (s, a) => s + a.food_reserve_amount,
          0
        ),
      };
    });

  const activeMealNames = useMemo(() => getActiveMealNames(meals), [meals]);
  const { totalAmount, paidAmount, balanceAmount } = useMemo(
    () => sumMealPaymentMap(activeMealNames, mealPaymentPlan),
    [activeMealNames, mealPaymentPlan]
  );

  const boxes = Math.max(1, durationDays) * Math.max(1, meals.length);

  const autoSplit = useMemo(
    () =>
      calculatePaymentSplit({
        amountPaid: paidAmount,
        totalBoxes: boxes,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        foodOpenPct: data.settings.foodOpenPct,
        foodReservePct: data.settings.foodReservePct,
      }),
    [
      paidAmount,
      boxes,
      productRate,
      deliveryRate,
      kitchenRate,
      profitRate,
      data.settings.foodOpenPct,
      data.settings.foodReservePct,
    ]
  );

  function toggleMeal(slot: MealSlot) {
    setMeals((prev) => {
      const exists = prev.some((m) => m.meal === slot.meal);
      if (exists) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m.meal !== slot.meal);
      }
      return [...prev, slot];
    });
    setCustomAllocation(null);
  }

  async function handleSave() {
    if (!name.trim() || !phone.trim()) {
      toast.error("Name and Phone are required.");
      return;
    }
    if (
      activePay &&
      paidAmount > 0 &&
      customAllocation &&
      Math.abs(sumAllocation(customAllocation) - paidAmount) > 1
    ) {
      toast.error(
        `Allocated total (${rupee(sumAllocation(customAllocation))}) must match Paid Amount (${rupee(paidAmount)}). Click "Split Remaining to Food" or reset.`
      );
      return;
    }

    setBusy(true);
    try {
      const subLogs = activeSub
        ? data.mealLogs.filter((l) => l.subscription_id === activeSub.id)
        : [];
      await updateClientPlanAndPayment({
        client,
        sub: activeSub,
        payment: activePay,
        logs: subLogs,
        settings: data.settings,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        heightCm,
        weightKg,
        activity,
        goal,
        dietPreference,
        leadSource,
        leadSourceDetail: leadSourceDetail.trim(),
        notes: notes.trim(),
        meals,
        schedule,
        startDate,
        durationDays,
        totalAmount,
        paidAmount,
        method,
        dueDate: balanceAmount > 0 ? dueDate : null,
        productRate,
        deliveryRate,
        kitchenRate,
        profitRate,
        customAllocation,
        mealPaymentPlan,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Updated ${name.trim()} & synced dashboard allocations!`);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to update client");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Client, Plan & Amount: ${client.name} (${client.code})`}
      subtitle="Modify client details, subscription options, entered amounts & dashboard split anytime"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Client Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Phone *
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Delivery Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Height (cm)
            </label>
            <input
              type="number"
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Weight (kg)
            </label>
            <input
              type="number"
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Activity
            </label>
            <select
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-xs"
            >
              {ACTIVITY_OPTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Goal
            </label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="Weight Loss">Weight Loss</option>
              <option value="Weight Gain">Weight Gain</option>
              <option value="Muscle Gain">Muscle Gain</option>
              <option value="Healthy Meal">Healthy Meal</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Diet Type
            </label>
            <select
              value={dietPreference}
              onChange={(e) => setDietPreference(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              <option value="Non-Veg">Non-Veg</option>
              <option value="Pure Veg">Veg (Pure Veg)</option>
              <option value="Eggetarian">Eggetarian</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Lead Source
            </label>
            <select
              value={
                [
                  "Direct TFB Website",
                  "Google",
                  "Social Media",
                  "Direct Shop Visit",
                  "Gym",
                  "Others",
                ].includes(leadSource)
                  ? leadSource
                  : "Others"
              }
              onChange={(e) => {
                const next = e.target.value;
                setLeadSource(next);
                if (next !== "Social Media" && next !== "Gym" && next !== "Others") {
                  setLeadSourceDetail("");
                }
              }}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5"
            >
              {[
                "Direct TFB Website",
                "Google",
                "Social Media",
                "Direct Shop Visit",
                "Gym",
                "Others",
              ].map((ls) => (
                <option key={ls} value={ls}>
                  {ls}
                </option>
              ))}
            </select>
          </div>
          {(leadSource === "Social Media" ||
            leadSource === "Gym" ||
            leadSource === "Others") && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {leadSource === "Social Media"
                  ? "Platform Name *"
                  : leadSource === "Gym"
                    ? "Gym Name *"
                    : "Custom Source Details *"}
              </label>
              <input
                value={leadSourceDetail}
                onChange={(e) => setLeadSourceDetail(e.target.value)}
                placeholder={
                  leadSource === "Social Media"
                    ? "e.g. Instagram, Facebook, YouTube"
                    : leadSource === "Gym"
                      ? "Enter Gym Name"
                      : "Enter custom source details"
                }
                className="mt-1 w-full rounded-xl border px-3 py-1.5"
              />
            </div>
          )}
        </div>

        {activeSub && (
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
            <div className="text-xs font-bold uppercase text-primary">
              Plan &amp; Meal Options
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="text-xs text-muted-foreground">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">
                  Duration (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={durationDays}
                  onChange={(e) => {
                    setDurationDays(Number(e.target.value) || 1);
                    setCustomAllocation(null);
                  }}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-1.5 font-semibold"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Schedule</label>
                <select
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value as Schedule)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-xs"
                >
                  <option value="mon_to_fri">Mon–Fri</option>
                  <option value="mon_to_sat">Mon–Sat</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Meals</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(["Breakfast", "Lunch", "Dinner"] as const).map((mealName) => {
                    const slot = meals.find((m) => m.meal === mealName) ?? {
                      meal: mealName,
                      time:
                        mealName === "Breakfast"
                          ? "07:30 AM"
                          : mealName === "Lunch"
                            ? "12:30 PM"
                            : "07:30 PM",
                    };
                    const active = meals.some((m) => m.meal === mealName);
                    return (
                      <button
                        key={mealName}
                        type="button"
                        onClick={() => toggleMeal(slot)}
                        className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground"
                        }`}
                      >
                        {mealName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {meals.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-3">
                {meals.map((slot, idx) => (
                  <div key={slot.meal}>
                    <label className="text-[11px] text-muted-foreground">
                      {slot.meal} Delivery Time
                    </label>
                    <input
                      value={slot.time}
                      onChange={(e) =>
                        setMeals((prev) =>
                          prev.map((m, i) =>
                            i === idx ? { ...m, time: e.target.value } : m
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded-lg border bg-card px-2.5 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="text-[11px] text-muted-foreground">
                  Product / Box Rate (₹)
                </label>
                <input
                  type="number"
                  value={productRate}
                  onChange={(e) => {
                    setProductRate(Number(e.target.value) || 0);
                    setCustomAllocation(null);
                  }}
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground">
                  Kitchen / Box Rate (₹)
                </label>
                <input
                  type="number"
                  value={kitchenRate}
                  onChange={(e) => {
                    setKitchenRate(Number(e.target.value) || 0);
                    setCustomAllocation(null);
                  }}
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground">
                  Delivery / Box Rate (₹)
                </label>
                <input
                  type="number"
                  value={deliveryRate}
                  onChange={(e) => {
                    setDeliveryRate(Number(e.target.value) || 0);
                    setCustomAllocation(null);
                  }}
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground">
                  Profit / Box Rate (₹)
                </label>
                <input
                  type="number"
                  value={profitRate}
                  onChange={(e) => {
                    setProfitRate(Number(e.target.value) || 0);
                    setCustomAllocation(null);
                  }}
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold"
                />
              </div>
            </div>
          </div>
        )}

        {activePay && (
          <>
            <MealWisePaymentSection
              meals={meals}
              value={mealPaymentPlan}
              defaultTotals={calcEditDefaults}
              onChange={(next) => {
                setMealPaymentPlan(next);
                setCustomAllocation(null);
              }}
              onResetTotals={() => {
                setMealPaymentPlan((prev) => {
                  const next: MealSlotPayMap = {};
                  for (const mn of activeMealNames) {
                    next[mn] = {
                      total: Number(calcEditDefaults[mn] ?? 0),
                      paid: Number(prev[mn]?.paid ?? 0),
                    };
                  }
                  return next;
                });
              }}
              title="Edit Plan Total & Paid — Breakfast / Lunch / Dinner (or Overall)"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Method
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              {balanceAmount > 0 && (
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    Balance Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>

            {activeAllocs.length > 0 && (
              <EditableAllocationPreview
                boxes={boxes}
                targetAmount={paidAmount}
                autoSplit={autoSplit}
                foodOpenPct={data.settings.foodOpenPct}
                foodReservePct={data.settings.foodReservePct}
                productRate={productRate}
                deliveryRate={deliveryRate}
                kitchenRate={kitchenRate}
                profitRate={profitRate}
                onRatesChange={(nextRates) => {
                  setProductRate(nextRates.productRate);
                  setDeliveryRate(nextRates.deliveryRate);
                  setKitchenRate(nextRates.kitchenRate);
                  setProfitRate(nextRates.profitRate);
                  setCustomAllocation(null);
                }}
                value={customAllocation}
                onChange={setCustomAllocation}
              />
            )}
          </>
        )}

        <div>
          <label className="text-xs font-semibold text-muted-foreground">
            Plan / Payment Notes
          </label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes"
            className="mt-1 w-full rounded-xl border px-3 py-1.5"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={busy}>
            Save Plan &amp; Payment
          </Button>
        </div>
      </div>
    </Modal>
  );
}


function ClientPaymentHistoryView({
  data,
  client,
  onBack,
  onOpenPay,
}: {
  data: TfbData;
  client: ClientRecord;
  onBack: () => void;
  onOpenPay: (payment: PaymentRecord) => void;
}) {
  const qc = useQueryClient();
  const [editingRow, setEditingRow] = useState<{
    entry: PaymentEntryRecord;
    payment: PaymentRecord;
    sub?: SubscriptionRecord;
    fallbackSlot: string;
  } | null>(null);
  const [undoRow, setUndoRow] = useState<{
    entry: PaymentEntryRecord;
    payment: PaymentRecord;
    sub?: SubscriptionRecord;
    hasSnapshot: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const clientPays = data.payments.filter(
    (p) => p.client_id === client.id && p.status === "active"
  );
  const payById = new Map(clientPays.map((p) => [p.id, p]));
  const totalContracted = clientPays.reduce((s, p) => s + p.total_amount, 0);
  const lifetimePaid = clientPays.reduce((s, p) => s + p.paid_amount, 0);
  const balance = clientPays.reduce((s, p) => s + p.balance_amount, 0);
  const pendingPay = clientPays.find((p) => p.balance_amount > 0);

  const clientEntries = useMemo(() => {
    return data.paymentEntries
      .filter((e) => payById.has(e.payment_id))
      .sort((a, b) => {
        const dCmp = b.paid_on.localeCompare(a.paid_on);
        if (dCmp !== 0) return dCmp;
        return b.created_at.localeCompare(a.created_at);
      });
  }, [data.paymentEntries, clientPays]);

  async function confirmUndo() {
    if (!undoRow) return;
    setBusy(true);
    try {
      const outcome = await undoOrRevertPaymentEntry({
        client,
        entry: undoRow.entry,
        payment: undoRow.payment,
        sub: undoRow.sub,
        settings: data.settings,
        auditLogs: data.auditLogs,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        outcome === "reverted_edit"
          ? "Reverted edited payment entry & recalculated all dashboards!"
          : "Reversed payment entry & recalculated balances/allocations!"
      );
      setUndoRow(null);
    } catch (err: any) {
      toast.error(err.message || "Undo failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Client Profile
        </Button>
        {pendingPay && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenPay(pendingPay)}
          >
            <CreditCard className="h-3.5 w-3.5" /> Record Balance (
            {rupee(pendingPay.balance_amount)})
          </Button>
        )}
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="wine">{client.code}</Badge>
              <Badge variant="blue">Payment History</Badge>
            </div>
            <h2 className="mt-1.5 text-xl font-bold">
              {client.name} · Chronological Payment Log
            </h2>
            <p className="text-xs text-muted-foreground">
              Edit or undo any payment entry. Changes automatically recalculate Lifetime Paid, Balance, 70/30 Kitchen, Product, Delivery &amp; Profit splits.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-right text-xs">
            <div className="rounded-xl bg-muted px-3 py-2">
              <div className="text-muted-foreground">Total Plan</div>
              <div className="text-sm font-bold">{rupee(totalContracted)}</div>
            </div>
            <div className="rounded-xl bg-accent/60 px-3 py-2">
              <div className="text-muted-foreground">Lifetime Paid</div>
              <div className="text-sm font-bold text-emerald-700">
                {rupee(lifetimePaid)}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 px-3 py-2">
              <div className="text-muted-foreground">Balance</div>
              <div className="text-sm font-bold text-amber-800">
                {rupee(balance)}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/60 text-xs uppercase text-muted-foreground">
                <th className="p-3">Date</th>
                <th className="p-3">Txn ID</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Plan / Meal Slot</th>
                <th className="p-3">Payment Mode</th>
                <th className="p-3">Notes</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {clientEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-sm text-muted-foreground"
                  >
                    No payment entries logged yet for this client.
                  </td>
                </tr>
              ) : (
                clientEntries.map((entry) => {
                  const payment = payById.get(entry.payment_id)!;
                  const sub = payment.subscription_id
                    ? data.subscriptions.find(
                        (s) => s.id === payment.subscription_id
                      )
                    : undefined;
                  const fallbackSlot = sub
                    ? `${sub.type.toUpperCase()} · ${sub.meals.map((m) => m.meal).join(", ")}`
                    : payment.kind.toUpperCase();
                  const { mealSlot, cleanNotes } = parsePaymentEntryNotes(
                    entry.notes,
                    fallbackSlot
                  );
                  const snapshot = getPaymentEntryEditSnapshot(
                    entry.id,
                    data.auditLogs
                  );

                  return (
                    <tr
                      key={entry.id}
                      className="border-b last:border-0 hover:bg-muted/25"
                    >
                      <td className="p-3 text-xs font-medium">
                        {ddmmyyyy(entry.paid_on)}
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">
                        {entry.txn_id}
                      </td>
                      <td className="p-3 font-bold text-emerald-700">
                        {rupee(entry.amount)}
                      </td>
                      <td className="p-3 text-xs">
                        <span className="font-medium">{mealSlot}</span>
                        {snapshot && (
                          <Badge variant="amber" className="ml-1.5 px-1.5 py-0 text-[10px]">
                            Edited
                          </Badge>
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        <Badge variant="neutral">{entry.method}</Badge>
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {cleanNotes || "—"}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setEditingRow({
                                entry,
                                payment,
                                sub,
                                fallbackSlot,
                              })
                            }
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant={snapshot ? "secondary" : "danger"}
                            onClick={() =>
                              setUndoRow({
                                entry,
                                payment,
                                sub,
                                hasSnapshot: Boolean(snapshot),
                              })
                            }
                          >
                            <Undo2 className="h-3.5 w-3.5" />{" "}
                            {snapshot ? "Undo Edit" : "Undo / Reverse"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {editingRow && (
        <EditPaymentEntryModal
          data={data}
          client={client}
          entry={editingRow.entry}
          payment={editingRow.payment}
          sub={editingRow.sub}
          fallbackSlot={editingRow.fallbackSlot}
          onClose={() => setEditingRow(null)}
        />
      )}

      <Modal
        open={Boolean(undoRow)}
        onClose={() => setUndoRow(null)}
        title={
          undoRow?.hasSnapshot
            ? "Undo Last Edit on Payment?"
            : "Undo / Reverse Payment Entry?"
        }
        subtitle={
          undoRow?.hasSnapshot
            ? `Restores ${undoRow.entry.txn_id} back to its previous recorded amount, date & notes.`
            : `Removes accidental entry ${undoRow?.entry.txn_id} (${rupee(undoRow?.entry.amount ?? 0)}) and recalculates Lifetime Paid, Balance, and 70/30 splits.`
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setUndoRow(null)}>
            Cancel
          </Button>
          <Button
            variant={undoRow?.hasSnapshot ? "primary" : "danger"}
            disabled={busy}
            onClick={confirmUndo}
          >
            {undoRow?.hasSnapshot ? "Confirm Undo Edit" : "Reverse Entry"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function EditPaymentEntryModal({
  data,
  client,
  entry,
  payment,
  sub,
  fallbackSlot,
  onClose,
}: {
  data: TfbData;
  client: ClientRecord;
  entry: PaymentEntryRecord;
  payment: PaymentRecord;
  sub?: SubscriptionRecord;
  fallbackSlot: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const parsed = parsePaymentEntryNotes(entry.notes, fallbackSlot);
  const [amount, setAmount] = useState<number>(entry.amount);
  const [paidOn, setPaidOn] = useState<string>(entry.paid_on);
  const [mealSlot, setMealSlot] = useState<string>(parsed.mealSlot);
  const [method, setMethod] = useState<string>(entry.method);
  const [notes, setNotes] = useState<string>(parsed.cleanNotes);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const encodedNotes = encodePaymentEntryNotes(
        mealSlot,
        notes,
        fallbackSlot
      );
      await editPaymentEntry({
        client,
        entry,
        payment,
        sub,
        settings: data.settings,
        amount,
        paidOn,
        method,
        notes: encodedNotes,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Updated ${entry.txn_id} & recalculated 70/30, Product, Delivery & Profit!`
      );
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to update payment entry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Payment Entry: ${entry.txn_id}`}
      subtitle={`Saving recalculates ${client.name}'s Lifetime Paid, Balance, and all dashboard splits`}
    >
      <form onSubmit={handleSave} className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Amount (₹) *
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold text-emerald-700"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Payment Date *
            </label>
            <input
              type="date"
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Plan / Meal Slot
            </label>
            <input
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value)}
              placeholder="e.g. Package · Breakfast, Lunch, Dinner"
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Payment Mode
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-muted-foreground">
            Notes
          </label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Payment note"
            className="mt-1 w-full rounded-xl border px-3 py-2"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Save &amp; Recalculate Split
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteClientModal({
  client,
  onClose,
  onDeleted,
}: {
  client: ClientRecord;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function handleConfirmDelete() {
    setBusy(true);
    try {
      await deleteClientPermanently(client);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Permanently deleted ${client.name} (${client.code}).`);
      onDeleted();
    } catch (err: any) {
      toast.error(err.message || "Delete client failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete Client: ${client.name} (${client.code})`}
      subtitle="Permanent destructive action — cannot be undone"
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-950">
          <p className="font-semibold">
            Are you sure you want to permanently delete {client.name} and all
            their associated data?
          </p>
          <p className="mt-1 text-xs text-rose-800">
            This will permanently remove the client record, meal schedules,
            26-box tracking history, payment records, and remove them from daily
            Kitchen &amp; Delivery counts.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={handleConfirmDelete}
            disabled={busy}
          >
            <Trash2 className="h-3.5 w-3.5" /> Permanently Delete Client
          </Button>
        </div>
      </div>
    </Modal>
  );
}


function buildClientFallbackMenu(
  data: TfbData,
  sub: SubscriptionRecord
): ScaledMeal[] {
  const activeDays =
    sub.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
  const activeMealTypes = new Set(
    sub.meals.map((m) => m.meal.toLowerCase() as MealType)
  );
  return data.masterMenu
    .filter((m) => activeDays.includes(m.day) && activeMealTypes.has(m.meal))
    .map((m) => ({
      day: m.day,
      dayIndex: m.dayIndex,
      meal: m.meal,
      mealLabel: m.mealLabel,
      title: m.title,
      baseCost: m.baseCost,
      scaledCost: m.baseCost,
      baseMacros: { ...m.macros },
      scaledMacros: { ...m.macros },
      ingredients: m.ingredients.map((i) => ({
        ...i,
        scaledQty: i.qty,
        scaledCost: i.baseCost,
        isScaled: false,
      })),
    }));
}

function ClientMenuModal({
  data,
  client,
  sub,
  onClose,
}: {
  data: TfbData;
  client: ClientRecord;
  sub: SubscriptionRecord;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [menuItems, setMenuItems] = useState<ScaledMeal[]>(() =>
    sub.scaled_menu && sub.scaled_menu.length > 0
      ? sub.scaled_menu
      : buildClientFallbackMenu(data, sub)
  );
  const [editingMeal, setEditingMeal] = useState<ScaledMeal | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleDays =
    sub.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;
  const activeMealTypes = new Set(
    sub.meals.map((m) => m.meal.toLowerCase() as MealType)
  );

  async function handleSaveMeal(updated: ScaledMeal) {
    const nextMenu = menuItems.map((m) =>
      m.day === updated.day && m.meal === updated.meal ? updated : m
    );
    setBusy(true);
    try {
      await updateClientSubscriptionMenu({
        client,
        sub,
        scaledMenu: nextMenu,
      });
      setMenuItems(nextMenu);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Updated ${updated.day} ${updated.mealLabel} menu for ${client.name}! Kitchen prep synced.`
      );
      setEditingMeal(null);
    } catch (e: any) {
      toast.error(e.message || "Failed to save client menu");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={`Client Menu: ${client.name} (${client.code})`}
        subtitle={`${sub.type.toUpperCase()} · ${sub.duration_days} Days (${sub.schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"}) · ${sub.meals.map((m) => m.meal).join(", ")}`}
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 px-3.5 py-2.5 text-xs">
            <div className="text-muted-foreground">
              This is the exact rotating menu &amp; gram quantities synced to Kitchen Prep for{" "}
              <strong className="text-foreground">{client.name}</strong>. Click{" "}
              <strong>Edit</strong> on any dish to customize it for this client.
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCustomerStickersPdf({
                  customerName: client.name,
                  phone: client.phone,
                  goal: sub.goal,
                  meals: sub.meals,
                  schedule: sub.schedule,
                  scaledMenu: menuItems.filter(
                    (m) =>
                      visibleDays.includes(m.day) && activeMealTypes.has(m.meal)
                  ),
                })
              }
            >
              <Download className="h-3.5 w-3.5" /> Download Stickers
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {visibleDays.map((day) => {
              const dayMeals = menuItems.filter(
                (m) => m.day === day && activeMealTypes.has(m.meal)
              );
              const dayProtein = Math.round(
                dayMeals.reduce((s, m) => s + m.scaledMacros.protein, 0) * 10
              ) / 10;
              const dayCalories = Math.round(
                dayMeals.reduce((s, m) => s + m.scaledMacros.calories, 0)
              );
              const dayCost = Math.round(
                dayMeals.reduce((s, m) => s + m.scaledCost, 0)
              );

              return (
                <div key={day} className="rounded-xl border bg-card p-3.5">
                  <div className="mb-2.5 flex items-center justify-between border-b pb-2">
                    <span className="font-bold text-primary">{day}</span>
                    <span className="text-xs text-muted-foreground">
                      <strong>{dayProtein}g P</strong> · {dayCalories} kcal ·{" "}
                      {rupee(dayCost)}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {dayMeals.length === 0 ? (
                      <div className="text-xs text-muted-foreground">
                        No active meals configured for {day}.
                      </div>
                    ) : (
                      dayMeals.map((m) => (
                        <div
                          key={`${m.day}-${m.meal}`}
                          className="rounded-xl border bg-muted/25 p-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-foreground">
                                {m.mealLabel}:{" "}
                                <span className="text-primary">{m.title}</span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-muted-foreground">
                                P: {m.scaledMacros.protein}g · C:{" "}
                                {m.scaledMacros.carbs}g · Fib:{" "}
                                {m.scaledMacros.fiber}g · F:{" "}
                                {m.scaledMacros.fat}g ·{" "}
                                <strong>{m.scaledMacros.calories} kcal</strong> ·{" "}
                                Food: {rupee(m.scaledCost)}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setEditingMeal(m)}
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </Button>
                          </div>

                          <div className="mt-1.5 text-[11px] text-foreground/85">
                            {getDisplayIngredients(m.ingredients)
                              .map(
                                (i) =>
                                  `${i.name} (${formatIngredientQty(i.qty, i.unit)})`
                              )
                              .join(", ")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {editingMeal && (
        <EditClientMealModal
          data={data}
          clientName={client.name}
          meal={editingMeal}
          busy={busy}
          onClose={() => setEditingMeal(null)}
          onSave={handleSaveMeal}
        />
      )}
    </>
  );
}

function EditClientMealModal({
  data,
  clientName,
  meal,
  busy,
  onClose,
  onSave,
}: {
  data: TfbData;
  clientName: string;
  meal: ScaledMeal;
  busy: boolean;
  onClose: () => void;
  onSave: (updated: ScaledMeal) => void;
}) {
  const [title, setTitle] = useState(meal.title);
  const [macros, setMacros] = useState({ ...meal.scaledMacros });
  const [ingredients, setIngredients] = useState<ScaledIngredient[]>(() =>
    meal.ingredients.map((i) => ({ ...i }))
  );
  const [scaledCost, setScaledCost] = useState<number>(meal.scaledCost);

  const catalog = useMemo(
    () =>
      resolveMasterItemsCatalog(data).map((item) => ({
        ...catalogItemToMenuIngredient(item, item.id),
        scaledQty: item.defaultQty,
        scaledCost: item.baseCost,
        isScaled: false,
      })),
    [data]
  );

  const [selectedAddItem, setSelectedAddItem] = useState<string>(
    catalog[0]?.name ?? "Chicken"
  );

  function sumCost(list: ScaledIngredient[]) {
    return (
      Math.round(list.reduce((s, i) => s + (Number(i.scaledCost) || 0), 0) * 100) /
      100
    );
  }

  function updateIngQty(idx: number, nextQty: number) {
    setIngredients((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const oldQty = target.scaledQty;
      const delta = nextQty - oldQty;

      const next = prev.map((ing, i) => {
        if (i !== idx) return ing;
        const effectiveQty = ing.unit === "included" ? 1 : Math.max(0, nextQty);
        const nextCost =
          ing.unit === "included"
            ? ing.scaledCost
            : computeIngredientCost(ing, effectiveQty);
        return {
          ...ing,
          scaledQty: effectiveQty,
          scaledCost: nextCost,
          isScaled: effectiveQty !== ing.qty,
        };
      });

      setScaledCost(sumCost(next));
      if (target.unit !== "included" && Math.abs(delta) > 0) {
        setMacros((m) => ({
          protein: Math.max(
            0,
            Math.round((m.protein + delta * (target.proteinPerUnit || 0)) * 10) /
              10
          ),
          carbs: Math.max(
            0,
            Math.round((m.carbs + delta * (target.carbsPerUnit || 0)) * 10) / 10
          ),
          fiber: Math.max(
            0,
            Math.round((m.fiber + delta * (target.fiberPerUnit || 0)) * 10) / 10
          ),
          fat: Math.max(
            0,
            Math.round((m.fat + delta * (target.fatPerUnit || 0)) * 10) / 10
          ),
          calories: Math.max(
            0,
            Math.round(m.calories + delta * (target.caloriesPerUnit || 0))
          ),
        }));
      }
      return next;
    });
  }

  function updateIngPatch(idx: number, patch: Partial<ScaledIngredient>) {
    setIngredients((prev) => {
      const next = prev.map((ing, i) => (i === idx ? { ...ing, ...patch } : ing));
      setScaledCost(sumCost(next));
      return next;
    });
  }

  function swapIngFromCatalog(idx: number, itemName: string) {
    const found = catalog.find((c) => c.name === itemName);
    if (!found) return;
    const nextList = ingredients.map((ing, i) =>
      i === idx
        ? {
            ...found,
            id: ing.id,
            qty: ing.qty === 0 ? 0 : found.qty,
            scaledQty: found.qty,
            scaledCost: found.baseCost,
            isScaled: true,
          }
        : ing
    );
    setIngredients(nextList);
    setScaledCost(sumCost(nextList));
    setMacros(recalculateEditedMeal(meal, nextList).scaledMacros);
  }

  function addIngredientFromSelection() {
    const tmpl = catalog.find((c) => c.name === selectedAddItem);
    const newIng: ScaledIngredient = tmpl
      ? {
          ...tmpl,
          id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal}-client-${Date.now()}`,
          qty: 0,
          scaledQty: tmpl.qty,
          scaledCost: tmpl.baseCost,
          isScaled: true,
        }
      : {
          id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal}-client-${Date.now()}`,
          name: "Custom Item",
          qty: 50,
          scaledQty: 50,
          unit: "g",
          unitCost: 0.4,
          costLabel: "₹40/100g",
          baseCost: 20,
          scaledCost: 20,
          macroRole: "fixed",
          proteinPerUnit: 0,
          carbsPerUnit: 0,
          fiberPerUnit: 0,
          fatPerUnit: 0,
          caloriesPerUnit: 0,
          isScaled: false,
        };
    const next = [...ingredients, newIng];
    setIngredients(next);
    setScaledCost(sumCost(next));
    setMacros(recalculateEditedMeal(meal, next).scaledMacros);
  }

  function removeIngredientRow(idx: number) {
    setIngredients((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== idx);
      setScaledCost(sumCost(next));
      return next;
    });
  }

  function resetFromMasterBaseline(sourceDayMealKey: string) {
    const [d, mType] = sourceDayMealKey.split(":");
    const found = data.masterMenu.find(
      (mm) => mm.day === d && mm.meal === mType
    );
    if (!found) return;
    setTitle(found.title);
    setMacros({ ...found.macros });
    setScaledCost(found.baseCost);
    setIngredients(
      found.ingredients.map((i) => ({
        ...i,
        scaledQty: i.qty,
        scaledCost: i.baseCost,
        isScaled: false,
      }))
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Dish Title is required.");
      return;
    }
    onSave({
      ...meal,
      title: title.trim(),
      scaledCost,
      scaledMacros: macros,
      ingredients,
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Client Meal: ${clientName} · ${meal.day} ${meal.mealLabel}`}
      subtitle="Customize dish, ingredient quantities, costs, or swap from Master Menu"
      maxWidth="max-w-4xl"
    >
      <form onSubmit={submit} className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Dish Title *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-1.5 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Food Cost (₹)
            </label>
            <input
              type="number"
              step="0.01"
              value={scaledCost}
              onChange={(e) => setScaledCost(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border px-3 py-1.5 font-bold text-primary"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Copy / Reset from Master Menu
            </label>
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) resetFromMasterBaseline(e.target.value);
              }}
              className="mt-1 w-full rounded-xl border bg-card px-2.5 py-1.5 text-xs"
            >
              <option value="">Keep current dish</option>
              {data.masterMenu.map((mm) => (
                <option key={`${mm.day}:${mm.meal}`} value={`${mm.day}:${mm.meal}`}>
                  {mm.day} · {mm.mealLabel}: {mm.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border bg-muted/25 p-3">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Meal Macros
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                ["protein", "Protein (g)"],
                ["carbs", "Carbs (g)"],
                ["fiber", "Fibre (g)"],
                ["fat", "Fat (g)"],
                ["calories", "Calories (kcal)"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="text-[11px] text-muted-foreground">
                  {label}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={macros[key]}
                  onChange={(e) =>
                    setMacros((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-bold"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase text-muted-foreground">
              Client Dish Ingredients &amp; Portions
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={selectedAddItem}
                onChange={(e) => setSelectedAddItem(e.target.value)}
                className="rounded-lg border bg-card px-2.5 py-1 text-xs font-semibold"
              >
                {catalog.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} ({item.costLabel})
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={addIngredientFromSelection}
              >
                <Plus className="h-3.5 w-3.5" /> Add Ingredient
              </Button>
            </div>
          </div>

          <div className="max-h-64 space-y-2 overflow-auto pr-1">
            {getDisplayIngredients(ingredients).map((d, _vIdx, visibleList) => {
              const ing = d.raw;
              const idx = d.sourceIndex;
              return (
              <div
                key={ing.id}
                className="grid items-end gap-2 rounded-xl border bg-card p-2.5 text-xs sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="text-[10px] text-muted-foreground">
                    Item / Ingredient
                  </label>
                  <select
                    value={
                      catalog.some(
                        (c) =>
                          c.name.toLowerCase() ===
                          (d.isIncludedCore ? d.name : ing.name)
                            .trim()
                            .toLowerCase()
                      )
                        ? catalog.find(
                            (c) =>
                              c.name.toLowerCase() ===
                              (d.isIncludedCore ? d.name : ing.name)
                                .trim()
                                .toLowerCase()
                          )!.name
                        : "__custom__"
                    }
                    disabled={d.isIncludedCore}
                    onChange={(e) => swapIngFromCatalog(idx, e.target.value)}
                    className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 font-medium disabled:bg-muted/40"
                  >
                    {catalog.map((item) => (
                      <option key={item.name} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                    {!catalog.some(
                      (c) =>
                        c.name.toLowerCase() ===
                        (d.isIncludedCore ? d.name : ing.name)
                          .trim()
                          .toLowerCase()
                    ) && (
                      <option value="__custom__">
                        {d.isIncludedCore ? d.name : ing.name}
                      </option>
                    )}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">
                    Qty ({d.unit})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    disabled={d.isIncludedCore}
                    value={d.qty}
                    onChange={(e) =>
                      updateIngQty(idx, Number(e.target.value) || 0)
                    }
                    className="mt-0.5 w-full rounded-lg border px-2 py-1 font-bold text-primary disabled:opacity-70"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Unit</label>
                  <select
                    value={d.unit}
                    disabled={d.isIncludedCore}
                    onChange={(e) =>
                      updateIngPatch(idx, {
                        unit: e.target.value as IngredientUnit,
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1 disabled:opacity-70"
                  >
                    <option value="g">g</option>
                    <option value="pcs">pcs</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">
                    Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={ing.scaledCost}
                    onChange={(e) =>
                      updateIngPatch(idx, {
                        scaledCost: Number(e.target.value) || 0,
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border px-2 py-1 font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Role</label>
                  <select
                    value={ing.macroRole}
                    onChange={(e) =>
                      updateIngPatch(idx, {
                        macroRole: e.target.value as MacroRole,
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1"
                  >
                    <option value="protein">protein</option>
                    <option value="carb">carb</option>
                    <option value="fixed">fixed</option>
                  </select>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    disabled={visibleList.length <= 1}
                    onClick={() => removeIngredientRow(idx)}
                    className="rounded-lg border p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    title="Remove ingredient"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Save Client Meal
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function EditTodayMenuModal({
  data,
  onClose,
}: {
  data: TfbData;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const defaultTodayDay: DayOfWeek = dayOfWeekForDate(todayISO());

  const activeTargets = useMemo(() => {
    const out: { client: ClientRecord; sub: SubscriptionRecord }[] = [];
    for (const c of data.clients) {
      if (c.status !== "active") continue;
      const sub = data.subscriptions.find(
        (s) => s.client_id === c.id && s.status === "active"
      );
      if (sub) out.push({ client: c, sub });
    }
    return out;
  }, [data.clients, data.subscriptions]);

  const [applyMode, setApplyMode] = useState<"single" | "multi">("single");
  const [singleClientId, setSingleClientId] = useState<string>(
    activeTargets[0]?.client.id ?? ""
  );
  const [multiClientIds, setMultiClientIds] = useState<string[]>(() =>
    activeTargets.map((t) => t.client.id)
  );
  const [selectedSlotKeys, setSelectedSlotKeys] = useState<MealType[]>([
    "breakfast",
    "lunch",
    "dinner",
  ]);
  const [addingSlot, setAddingSlot] = useState<MealType | null>(null);
  const [newIngName, setNewIngName] = useState<string>("Chicken");

  const manualFixedMenu = useMemo(
    () => buildManualFixedSixDayMenu(data.masterMenu),
    [data.masterMenu]
  );

  function buildTodayMealsSeed(sourceSub?: SubscriptionRecord): Record<MealType, ScaledMeal> {
    const result = {} as Record<MealType, ScaledMeal>;
    for (const mealType of ["breakfast", "lunch", "dinner"] as MealType[]) {
      const fromSub = (sourceSub?.scaled_menu || []).find(
        (m) => m.day === defaultTodayDay && m.meal === mealType
      );
      if (fromSub) {
        result[mealType] = JSON.parse(JSON.stringify(fromSub));
        continue;
      }
      const fromFixed = manualFixedMenu.find(
        (m) => m.day === defaultTodayDay && m.meal === mealType
      );
      if (fromFixed) {
        result[mealType] = JSON.parse(JSON.stringify(fromFixed));
        continue;
      }
      result[mealType] = {
        day: defaultTodayDay,
        dayIndex: (DAYS_OF_WEEK.indexOf(defaultTodayDay) + 1) as 1 | 2 | 3 | 4 | 5 | 6,
        meal: mealType,
        mealLabel: MEAL_LABEL_MAP[mealType],
        title: MEAL_LABEL_MAP[mealType],
        ingredients: [],
        baseCost: 0,
        scaledCost: 0,
        baseMacros: {
          protein: 0,
          carbs: 0,
          fiber: 0,
          fat: 0,
          calories: 0,
        },
        scaledMacros: {
          protein: 0,
          carbs: 0,
          fiber: 0,
          fat: 0,
          calories: 0,
        },
      };
    }
    return result;
  }

  const [todayMealsMap, setTodayMealsMap] = useState<Record<MealType, ScaledMeal>>(
    () => buildTodayMealsSeed(activeTargets[0]?.sub)
  );

  const ingredientCatalogMap = useMemo(() => {
    const map = new Map<string, { unitCost: number; unit: IngredientUnit; costLabel: string }>();
    for (const meal of data.masterMenu) {
      for (const d of getDisplayIngredients(meal.ingredients)) {
        if (!map.has(d.name)) {
          map.set(d.name, {
            unitCost: d.cost / Math.max(1, d.qty),
            unit: d.unit,
            costLabel: d.costLabel,
          });
        }
      }
    }
    return map;
  }, [data.masterMenu]);

  const ingredientCatalog = useMemo(
    () => Array.from(ingredientCatalogMap.keys()).sort((a, b) => a.localeCompare(b)),
    [ingredientCatalogMap]
  );

  function loadClientMenuIntoEditor(clientId: string) {
    const found = activeTargets.find((t) => t.client.id === clientId);
    if (!found) return;
    setTodayMealsMap(buildTodayMealsSeed(found.sub));
    const slots = found.sub.meals.map(
      (m) => m.meal.toLowerCase() as MealType
    );
    if (slots.length > 0) setSelectedSlotKeys(slots);
  }

  function handleAddIngredientToTodayMeal(slot: MealType) {
    const mealObj = todayMealsMap[slot];
    const catalogMeta = ingredientCatalogMap.get(newIngName);
    const unit: IngredientUnit =
      catalogMeta?.unit ?? (newIngName.toLowerCase().includes("egg") ? "pcs" : "g");
    const unitCost = catalogMeta?.unitCost ?? 0.4;
    const perUnit = getStandardIngredientPerUnit(newIngName, unit);
    const newIng: ScaledIngredient = {
      id: `${defaultTodayDay.toLowerCase().slice(0, 3)}-${slot}-today-${Date.now()}`,
      name: newIngName,
      qty: 0,
      scaledQty: unit === "pcs" ? 2 : 50,
      unit,
      unitCost,
      costLabel:
        catalogMeta?.costLabel ??
        (unit === "pcs" ? `₹${unitCost}/pc` : `₹${Math.round(unitCost * 100)}/100g`),
      baseCost: 0,
      scaledCost: 0,
      macroRole: "fixed" as MacroRole,
      proteinPerUnit: perUnit.proteinPerUnit,
      carbsPerUnit: perUnit.carbsPerUnit,
      fiberPerUnit: perUnit.fiberPerUnit,
      fatPerUnit: perUnit.fatPerUnit,
      caloriesPerUnit: perUnit.caloriesPerUnit,
      isScaled: true,
    };
    setTodayMealsMap((prev) => ({
      ...prev,
      [slot]: recalculateEditedMeal(mealObj, [...mealObj.ingredients, newIng]),
    }));
    setAddingSlot(null);
  }

  async function handleSaveTodayMenus() {
    const targets =
      applyMode === "single"
        ? activeTargets.filter((t) => t.client.id === singleClientId)
        : activeTargets.filter((t) => multiClientIds.includes(t.client.id));

    if (targets.length === 0) {
      toast.error("Select at least one active client to update.");
      return;
    }
    if (selectedSlotKeys.length === 0) {
      toast.error("Select at least one meal slot (Breakfast / Lunch / Dinner) to update.");
      return;
    }

    const updatedMealsForToday: Partial<Record<MealType, ScaledMeal>> = {};
    for (const slot of selectedSlotKeys) {
      updatedMealsForToday[slot] = todayMealsMap[slot];
    }

    setBusy(true);
    try {
      await updateMultipleClientsTodayMenu({
        targets,
        todayDay: defaultTodayDay,
        updatedMealsForToday,
        allMasterMenu: data.masterMenu,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Updated today's menu (${defaultTodayDay}) for ${targets.length} client${targets.length > 1 ? "s" : ""} — synced immediately to Clients Website!`
      );
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to update today's menu");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Today Menu (${defaultTodayDay} · ${ddmmyyyy(todayISO())})`}
      subtitle="Updates ONLY today's weekday in Supabase & syncs live to Clients Website stickers (other days remain untouched)"
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 p-3">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setApplyMode("single")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                applyMode === "single"
                  ? "bg-primary text-primary-foreground"
                  : "border bg-card text-muted-foreground"
              }`}
            >
              Single Client
            </button>
            <button
              type="button"
              onClick={() => setApplyMode("multi")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                applyMode === "multi"
                  ? "bg-primary text-primary-foreground"
                  : "border bg-card text-muted-foreground"
              }`}
            >
              Multiple Clients ({multiClientIds.length} selected)
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-muted-foreground">
              Meals to sync:
            </span>
            {(["breakfast", "lunch", "dinner"] as MealType[]).map((slot) => {
              const checked = selectedSlotKeys.includes(slot);
              return (
                <label
                  key={slot}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${
                    checked
                      ? "border-primary bg-primary/10 text-primary"
                      : "bg-card text-muted-foreground"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedSlotKeys((prev) =>
                        prev.includes(slot)
                          ? prev.filter((x) => x !== slot)
                          : [...prev, slot]
                      )
                    }
                  />
                  {MEAL_LABEL_MAP[slot]}
                </label>
              );
            })}
          </div>
        </div>

        {activeTargets.length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-muted-foreground">
            No active clients with active subscriptions found.
          </div>
        ) : (
          <>
            {applyMode === "single" ? (
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Select Client (auto-loads today&apos;s menu)
                </label>
                <select
                  value={singleClientId}
                  onChange={(e) => {
                    setSingleClientId(e.target.value);
                    loadClientMenuIntoEditor(e.target.value);
                  }}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm font-semibold"
                >
                  {activeTargets.map(({ client, sub }) => (
                    <option key={client.id} value={client.id}>
                      {client.code} — {client.name} ({sub.meals.map((m) => m.meal).join(", ")})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="rounded-xl border bg-card p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    Apply To Active Clients ({multiClientIds.length} / {activeTargets.length})
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setMultiClientIds(activeTargets.map((t) => t.client.id))
                      }
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setMultiClientIds([])}
                      className="text-xs font-semibold text-muted-foreground hover:underline"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
                <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                  {activeTargets.map(({ client, sub }) => {
                    const checked = multiClientIds.includes(client.id);
                    return (
                      <label
                        key={client.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                          checked ? "border-primary bg-primary/5" : "bg-background"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate font-semibold">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setMultiClientIds((prev) =>
                                prev.includes(client.id)
                                  ? prev.filter((id) => id !== client.id)
                                  : [...prev, client.id]
                              )
                            }
                          />
                          {client.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {sub.meals.map((m) => m.meal[0]).join("/")}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-3">
              {selectedSlotKeys.map((slot) => {
                const mealObj = todayMealsMap[slot];
                const visibleIngs = getDisplayIngredients(mealObj.ingredients);
                return (
                  <div
                    key={slot}
                    className="space-y-2.5 rounded-xl border bg-muted/20 p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                        {MEAL_LABEL_MAP[slot]}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {mealObj.scaledMacros.protein}g P ·{" "}
                        {mealObj.scaledMacros.calories} kcal
                      </span>
                    </div>

                    <input
                      value={mealObj.title}
                      onChange={(e) =>
                        setTodayMealsMap((prev) => ({
                          ...prev,
                          [slot]: recalculateEditedMeal(
                            mealObj,
                            mealObj.ingredients,
                            e.target.value
                          ),
                        }))
                      }
                      placeholder="Dish title"
                      className="w-full rounded-lg border bg-card px-2.5 py-1.5 text-xs font-bold"
                    />

                    <div className="space-y-1.5">
                      {visibleIngs.map((d) => {
                        const ing = d.raw;
                        const idx = d.sourceIndex;
                        return (
                          <div
                            key={ing.id}
                            className="flex items-center justify-between gap-1.5 rounded-lg border bg-card px-2 py-1 text-xs"
                          >
                            <input
                              value={d.isIncludedCore ? d.name : ing.name}
                              disabled={d.isIncludedCore}
                              onChange={(e) => {
                                const next = mealObj.ingredients.map((it, i) =>
                                  i === idx ? { ...it, name: e.target.value } : it
                                );
                                setTodayMealsMap((prev) => ({
                                  ...prev,
                                  [slot]: recalculateEditedMeal(mealObj, next),
                                }));
                              }}
                              className="min-w-0 flex-1 bg-transparent font-medium focus:outline-none"
                            />
                            {!d.isIncludedCore ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={ing.scaledQty}
                                  onChange={(e) => {
                                    const next = mealObj.ingredients.map(
                                      (it, i) =>
                                        i === idx
                                          ? {
                                              ...it,
                                              scaledQty: Math.max(
                                                0,
                                                Number(e.target.value) || 0
                                              ),
                                            }
                                          : it
                                    );
                                    setTodayMealsMap((prev) => ({
                                      ...prev,
                                      [slot]: recalculateEditedMeal(
                                        mealObj,
                                        next
                                      ),
                                    }));
                                  }}
                                  className="w-14 rounded border px-1 py-0.5 text-center font-bold text-primary"
                                />
                                <span className="text-[10px] text-muted-foreground">
                                  {d.unit}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] font-semibold">
                                {formatIngredientQty(d.qty, d.unit)}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={visibleIngs.length <= 1}
                              onClick={() =>
                                setTodayMealsMap((prev) => ({
                                  ...prev,
                                  [slot]: removeEditedMealIngredient(
                                    mealObj,
                                    idx
                                  ),
                                }))
                              }
                              className="text-rose-500 hover:text-rose-700 disabled:opacity-30"
                              title="Remove ingredient"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {addingSlot === slot ? (
                      <div className="flex items-center gap-1 pt-1">
                        <select
                          value={newIngName}
                          onChange={(e) => setNewIngName(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border bg-card px-2 py-1 text-xs"
                        >
                          {ingredientCatalog.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          type="button"
                          onClick={() => handleAddIngredientToTodayMeal(slot)}
                        >
                          Add
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          onClick={() => setAddingSlot(null)}
                        >
                          X
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingSlot(slot)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <Plus className="h-3 w-3" /> Add Ingredient
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy || activeTargets.length === 0}
            onClick={handleSaveTodayMenus}
          >
            <Check className="h-4 w-4" /> Save &amp; Sync Today Menu
          </Button>
        </div>
      </div>
    </Modal>
  );
}
