import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Ban, CheckCircle2, Download, Edit3, LockOpen, Plus, RotateCcw, Trash2 } from "lucide-react";
import { exportAccountWorkbook } from "@/lib/excel-export";
import {
  DELIVERY_CATEGORIES,
  FOOD_CATEGORIES,
  isProfitLinkedExpenseFor,
  PRODUCT_CATEGORIES,
  PROFIT_CATEGORIES,
  rupee,
  type FinAccount,
} from "@/lib/finance";
import { ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  addExpense,
  evaluateUnifiedFoodExpenseFunding,
  removeExpense,
  requestReserveUnlock,
  setFoodNoExpenseForDate,
  updateExpense,
  type ExpenseRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "../ui";

export function AccountExpensePanel({
  data,
  account,
  title,
}: {
  data: TfbData;
  account: FinAccount;
  title: string;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const categories =
    account === "food"
      ? FOOD_CATEGORIES
      : account === "product"
        ? PRODUCT_CATEGORIES
        : account === "delivery"
          ? DELIVERY_CATEGORIES
          : PROFIT_CATEGORIES;

  const [category, setCategory] = useState<string>(categories[0]);
  const [materialSubCategory, setMaterialSubCategory] = useState<string>(
    FOOD_CATEGORIES[0]
  );
  const [party, setParty] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState<string>("");
  const [unit, setUnit] = useState(account === "food" ? "kg" : "Nos");
  const [amount, setAmount] = useState<string>("");
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [usesReserve, setUsesReserve] = useState(false);

  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockAmount, setUnlockAmount] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [profitFallbackPrompt, setProfitFallbackPrompt] = useState<{
    fromFood70: number;
    fromProfit: number;
    payload: {
      category: string;
      party: string;
      itemName: string;
      quantity: number | null;
      unit: string;
      amount: number;
      expenseDate: string;
      notes: string;
    };
  } | null>(null);

  const isProfitFood = account === "profit" && category === "Food Material";
  const isProfitProduct =
    account === "profit" && category === "Product Material";

  const accountExpenses = data.expenses.filter(
    (e) =>
      e.status === "active" &&
      (e.account === account ||
        ((account === "food" || account === "product") &&
          isProfitLinkedExpenseFor(e, account)))
  );
  const foodExpsForDate =
    account === "food"
      ? accountExpenses.filter((e) => e.expense_date === expenseDate)
      : [];
  const checklistForDate =
    account === "food"
      ? data.dailyChecklists.find((c) => c.date === expenseDate)
      : undefined;
  const foodNoExpenseFlag = Boolean(checklistForDate?.food_no_expense);

  async function handleToggleFoodNoExpense(nextVal: boolean) {
    setBusy(true);
    try {
      await setFoodNoExpenseForDate({
        date: expenseDate,
        foodNoExpense: nextVal,
        existingChecklist: checklistForDate,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        nextVal
          ? `Marked "No Expense Today / Nothing Bought" for ${ddmmyyyy(expenseDate)}`
          : `Cleared "No Expense Today" for ${ddmmyyyy(expenseDate)}`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to update daily expense status");
    } finally {
      setBusy(false);
    }
  }

  function handleCategoryChange(nextCat: string) {
    setCategory(nextCat);
    if (account === "profit" && nextCat === "Food Material") {
      setMaterialSubCategory(FOOD_CATEGORIES[0]);
      setUnit("kg");
    } else if (account === "profit" && nextCat === "Product Material") {
      setMaterialSubCategory(PRODUCT_CATEGORIES[0]);
      setUnit("Nos");
    }
  }

  async function confirmProfitFallback() {
    if (!profitFallbackPrompt || busy) return;
    setBusy(true);
    try {
      const p = profitFallbackPrompt.payload;
      await addExpense({
        data,
        account: "food",
        category: p.category,
        party: p.party,
        itemName: p.itemName,
        quantity: p.quantity,
        unit: p.unit,
        amount: p.amount,
        expenseDate: p.expenseDate,
        notes: p.notes,
        usesReserve: false,
        allowProfitFallback: true,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Saved Food expense: ${rupee(profitFallbackPrompt.fromFood70)} from 70% Food + ${rupee(profitFallbackPrompt.fromProfit)} from 30% Profit.`
      );
      setProfitFallbackPrompt(null);
      setParty("");
      setItemName("");
      setQuantity("");
      setAmount("");
      setNotes("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }

    const resolvedItemName =
      itemName.trim() ||
      (isProfitFood || isProfitProduct ? materialSubCategory : category);
    const resolvedDescription =
      isProfitFood || isProfitProduct ? materialSubCategory : "";

    if (account === "product") {
      if (numAmt > Math.max(0, data.accountSummaries.product.balance) + 0.01) {
        toast.error("Insufficient balance. Cannot add this expense.");
        return;
      }
    } else if (account === "profit") {
      if (numAmt > Math.max(0, data.accountSummaries.profit.balance) + 0.01) {
        toast.error("Insufficient balance. Cannot add this expense.");
        return;
      }
    } else if (account === "food" && !usesReserve) {
      const plan = evaluateUnifiedFoodExpenseFunding({
        amount: numAmt,
        foodOpenBalance: data.accountSummaries.foodOpen.balance,
        profitBalance: data.accountSummaries.profit.balance,
      });
      if (plan.kind === "blocked") {
        toast.error(plan.message);
        return;
      }
      if (plan.kind === "needs_profit_confirm") {
        setProfitFallbackPrompt({
          fromFood70: plan.fromFood70,
          fromProfit: plan.fromProfit,
          payload: {
            category,
            party,
            itemName: resolvedItemName,
            quantity: quantity ? Number(quantity) : null,
            unit: quantity ? unit : "",
            amount: numAmt,
            expenseDate,
            notes,
          },
        });
        return;
      }
    }

    setBusy(true);
    try {
      await addExpense({
        data,
        account,
        category,
        party,
        itemName: resolvedItemName,
        description: resolvedDescription,
        quantity: quantity ? Number(quantity) : null,
        unit: quantity ? unit : "",
        amount: numAmt,
        expenseDate,
        notes,
        usesReserve: account === "food" ? usesReserve : false,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Logged ${title} expense of ${rupee(numAmt)}.`);
      setParty("");
      setItemName("");
      setQuantity("");
      setAmount("");
      setNotes("");
    } catch (err: any) {
      if (err.code === "FOOD_70_EXCEEDED") {
        setProfitFallbackPrompt({
          fromFood70: Number(err.fromFood70 ?? 0),
          fromProfit: Number(err.fromProfit ?? numAmt),
          payload: {
            category,
            party,
            itemName: resolvedItemName,
            quantity: quantity ? Number(quantity) : null,
            unit: quantity ? unit : "",
            amount: numAmt,
            expenseDate,
            notes,
          },
        });
        return;
      }
      if (err.code === "OPEN_BUDGET_EXCEEDED") {
        setUnlockAmount(
          String(
            Math.max(
              100,
              Math.ceil(numAmt - data.accountSummaries.foodOpen.balance)
            )
          )
        );
        setUnlockModalOpen(true);
      }
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestUnlock(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(unlockAmount);
    if (!amt || amt <= 0 || !unlockReason.trim()) {
      toast.error("Enter valid unlock amount and reason.");
      return;
    }
    setBusy(true);
    try {
      await requestReserveUnlock({
        requestedBy: "Kitchen / Food Manager",
        amount: amt,
        category,
        reason: unlockReason.trim(),
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("30% Reserve unlock request sent to Admin!");
      setUnlockModalOpen(false);
      setUnlockAmount("");
      setUnlockReason("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!removeId || !removeReason.trim()) {
      toast.error("Enter removal reason.");
      return;
    }
    setBusy(true);
    try {
      await removeExpense(removeId, removeReason.trim());
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Expense removed and balance restored.");
      setRemoveId(null);
      setRemoveReason("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {account === "food" && (
        <Card
          className={`p-4 shadow-card ${
            foodExpsForDate.length > 0 || foodNoExpenseFlag
              ? "border-emerald-300 bg-emerald-50/60"
              : "border-amber-300 bg-amber-50/60"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm">
              {foodExpsForDate.length > 0 || foodNoExpenseFlag ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              )}
              <div>
                <div className="font-bold text-foreground">
                  Daily Kitchen Expense Check · {ddmmyyyy(expenseDate)} (Unlocks EOD)
                </div>
                <div className="text-xs text-muted-foreground">
                  {foodExpsForDate.length > 0
                    ? `${foodExpsForDate.length} purchase(s) logged (${rupee(foodExpsForDate.reduce((s, e) => s + e.amount, 0))}). EOD Kitchen gate completed.`
                    : foodNoExpenseFlag
                      ? "Marked as No Expense Today / Nothing Bought. EOD Kitchen gate completed."
                      : "Required daily: Log today's Food purchase below OR click No Expense Today / Nothing Bought."}
                </div>
              </div>
            </div>

            {foodExpsForDate.length === 0 && (
              <div className="flex items-center gap-2">
                {foodNoExpenseFlag ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleToggleFoodNoExpense(false)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Undo No Expense
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => handleToggleFoodNoExpense(true)}
                  >
                    <Ban className="h-3.5 w-3.5" /> No Expense Today / Nothing Bought
                  </Button>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 shadow-card lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold">Add {title} Expense</h3>
            {account === "food" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setUnlockModalOpen(true)}
              >
                <LockOpen className="h-3.5 w-3.5" /> Request 30% Unlock
              </Button>
            )}
          </div>

          <form onSubmit={handleAddExpense} className="space-y-3 text-sm">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {(isProfitFood || isProfitProduct) && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {isProfitFood ? "Food Material Category" : "Product Material Category"}
                </label>
                <select
                  value={materialSubCategory}
                  onChange={(e) => setMaterialSubCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                >
                  {(isProfitFood ? FOOD_CATEGORIES : PRODUCT_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Item / Details
                </label>
                <input
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Item or reason"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {account === "profit" ? "Paid To" : "Supplier"}
                </label>
                <input
                  value={party}
                  onChange={(e) => setParty(e.target.value)}
                  placeholder="Supplier / Staff"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Qty
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Unit
                </label>
                <input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border bg-card px-2.5 py-2 text-sm font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Date
                </label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Notes
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2 text-sm"
                />
              </div>
            </div>

            {account === "food" && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={usesReserve}
                  onChange={(e) => setUsesReserve(e.target.checked)}
                />
                Spend from Approved 30% Unlocked Reserve (Available:{" "}
                {rupee(data.accountSummaries.foodReserve.unlockedAvailable)})
              </label>
            )}

            <Button type="submit" className="w-full" disabled={busy}>
              <Plus className="h-4 w-4" /> Record {title} Expense
            </Button>
          </form>
        </Card>

        <Card className="overflow-hidden shadow-card lg:col-span-7">
          <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-3">
            <h3 className="text-sm font-bold">
              {title} – Expense History ({accountExpenses.length})
            </h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() => exportAccountWorkbook(data, account)}
            >
              <Download className="h-3.5 w-3.5" /> Excel Download
            </Button>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground">
                  <th className="p-2.5">Txn ID</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5">Category & Item</th>
                  <th className="p-2.5">Qty</th>
                  <th className="p-2.5 text-right">Amount</th>
                  <th className="p-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {accountExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-muted-foreground">
                      No expenses recorded yet.
                    </td>
                  </tr>
                ) : (
                  accountExpenses.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="p-2.5 font-mono">{e.txn_id}</td>
                      <td className="p-2.5 text-muted-foreground">
                        {ddmmyyyy(e.expense_date)}
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold">
                          {e.category}
                          {e.item_name ? ` · ${e.item_name}` : ""}
                          {account !== "profit" &&
                            (account === "food" || account === "product") &&
                            isProfitLinkedExpenseFor(e, account) && (
                              <span className="ml-1.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                Paid from Profit
                              </span>
                            )}
                        </div>
                        <div className="text-muted-foreground">
                          {e.party || "—"}{" "}
                          {e.uses_reserve && (
                            <Badge variant="amber">30% Reserve</Badge>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5">
                        {e.quantity ? `${e.quantity} ${e.unit}` : "—"}
                      </td>
                      <td className="p-2.5 text-right font-bold text-destructive">
                        {rupee(e.amount)}
                      </td>
                      <td className="p-2.5 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingExpense(e)}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-primary"
                            title="Edit expense"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRemoveId(e.id)}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-rose-50 hover:text-destructive"
                            title="Remove expense"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Modal
        open={unlockModalOpen}
        onClose={() => setUnlockModalOpen(false)}
        title="Request 30% Locked Food Reserve Unlock"
        subtitle={`Locked Reserve Balance: ${rupee(data.accountSummaries.foodReserve.lockedBalance)} · Requires Admin approval`}
      >
        <form onSubmit={handleRequestUnlock} className="space-y-3 text-sm">
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Daily kitchen spending is capped at {data.settings.foodOpenPct}% Open
              Budget. Submit this request to unlock from the{" "}
              {data.settings.foodReservePct}% Locked Reserve.
            </span>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Amount to Unlock (₹)
            </label>
            <input
              type="number"
              value={unlockAmount}
              onChange={(e) => setUnlockAmount(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Reason (e.g. Bulk Dry Channa & Oats purchase)
            </label>
            <input
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnlockModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Submit Approval Request
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(removeId)}
        onClose={() => setRemoveId(null)}
        title="Remove this expense?"
        subtitle="The amount is added back to the balance. The original record stays in the audit history."
      >
        <div className="space-y-3 text-sm">
          <input
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            placeholder="Reason for removal (required)"
            className="w-full rounded-xl border px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoveId(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={handleRemove}>
              Remove
            </Button>
          </div>
        </div>
      </Modal>

      {editingExpense && (
        <EditExpenseModal
          data={data}
          expense={editingExpense}
          categories={
            editingExpense.account === "food"
              ? FOOD_CATEGORIES
              : editingExpense.account === "product"
                ? PRODUCT_CATEGORIES
                : editingExpense.account === "delivery"
                  ? DELIVERY_CATEGORIES
                  : PROFIT_CATEGORIES
          }
          onClose={() => setEditingExpense(null)}
        />
      )}

      <Modal
        open={Boolean(profitFallbackPrompt)}
        onClose={() => {
          setProfitFallbackPrompt(null);
          toast.error("Insufficient amount to add this expense.");
        }}
        title="Use 30% Profit Balance?"
        subtitle="Insufficient balance in 70%. Do you want to use 30% (Profit) balance?"
      >
        {profitFallbackPrompt && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border bg-muted/40 p-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span>70% Food Material used</span>
                <span className="font-semibold">
                  {rupee(profitFallbackPrompt.fromFood70)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>30% Profit balance needed</span>
                <span className="font-semibold text-primary">
                  {rupee(profitFallbackPrompt.fromProfit)}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setProfitFallbackPrompt(null);
                  toast.error("Insufficient amount to add this expense.");
                }}
              >
                No / Cancel
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={confirmProfitFallback}
              >
                Yes, Use 30% Profit
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function EditExpenseModal({
  data,
  expense,
  categories,
  onClose,
}: {
  data: TfbData;
  expense: ExpenseRecord;
  categories: readonly string[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState(expense.category);
  const [party, setParty] = useState(expense.party);
  const [itemName, setItemName] = useState(expense.item_name);
  const [quantity, setQuantity] = useState(
    expense.quantity != null ? String(expense.quantity) : ""
  );
  const [unit, setUnit] = useState(expense.unit || "kg");
  const [amount, setAmount] = useState(String(expense.amount));
  const [expenseDate, setExpenseDate] = useState(expense.expense_date);
  const [notes, setNotes] = useState(expense.notes);
  const [usesReserve, setUsesReserve] = useState(expense.uses_reserve);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!numAmt || numAmt <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    setBusy(true);
    try {
      await updateExpense({
        data,
        expense,
        category,
        party,
        itemName: itemName || category,
        quantity: quantity ? Number(quantity) : null,
        unit: quantity ? unit : "",
        amount: numAmt,
        expenseDate,
        notes,
        usesReserve,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Updated expense ${expense.txn_id}!`);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Expense: ${expense.txn_id}`}
      subtitle="Modify category, vendor, quantity, amount, date, or notes"
    >
      <form onSubmit={submit} className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Date
            </label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Vendor / Party
            </label>
            <input
              value={party}
              onChange={(e) => setParty(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Item Name
            </label>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Qty
            </label>
            <input
              type="number"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Unit
            </label>
            <input
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="mt-1 w-full rounded-xl border px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Amount (₹) *
            </label>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border px-3 py-2 font-bold text-primary"
            />
          </div>
        </div>
        {expense.account === "food" && (
          <label className="flex items-center gap-2 rounded-xl border bg-amber-50/70 px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={usesReserve}
              onChange={(e) => setUsesReserve(e.target.checked)}
              className="accent-primary"
            />
            Uses {data.settings.foodReservePct}% Unlocked Reserve
          </label>
        )}
        <div>
          <label className="text-xs font-semibold text-muted-foreground">
            Notes
          </label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 w-full rounded-xl border px-3 py-2"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Save Expense Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
