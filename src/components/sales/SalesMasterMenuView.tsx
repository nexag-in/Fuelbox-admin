import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Edit3, Plus, RotateCcw, Trash2 } from "lucide-react";
import { exportAccountWorkbook, exportClientsWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import {
  getDisplayIngredients,
  MASTER_MENU,
  type IngredientUnit,
  type MacroRole,
  type MasterMeal,
  type MenuIngredient,
} from "@/lib/master-menu";
import {
  resetMasterMenuMealOverride,
  saveMasterMenuMealOverride,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "@/components/ui";
import { SalesPageHeader } from "./SalesShell";

/**
 * Sales Master Menu view matching Admin's Master Menu capability
 * styled strictly with thefuelbox-clients design tokens and layout.
 */
export function SalesMasterMenuView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [editingMeal, setEditingMeal] = useState<MasterMeal | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function isCustomized(meal: MasterMeal) {
    const def = MASTER_MENU.find(
      (d) => d.day === meal.day && d.meal === meal.meal
    );
    if (!def) return false;
    return (
      def.title !== meal.title ||
      def.baseCost !== meal.baseCost ||
      JSON.stringify(def.macros) !== JSON.stringify(meal.macros) ||
      JSON.stringify(def.ingredients) !== JSON.stringify(meal.ingredients)
    );
  }

  async function handleReset(meal: MasterMeal) {
    const key = `${meal.day}-${meal.meal}`;
    setBusyKey(key);
    try {
      await resetMasterMenuMealOverride(meal.day, meal.meal);
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Reset ${meal.day} ${meal.mealLabel} to baseline default.`);
    } catch (e: any) {
      toast.error(e.message || "Reset failed");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Menu & Nutrition"
        title="Master Menu"
        subtitle="Master 6-day baseline menu, unit costs, and nutrition (Monday – Saturday)."
      />

      <Card className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-secondary/50 px-4 py-3">
          <div>
            <h2 className="font-serif text-lg font-bold">
              Master 6-Day Baseline Menu, Unit Costs &amp; Nutrition
            </h2>
            <p className="text-xs text-muted-foreground">
              Edit dish titles, baseline macros, ingredients, or unit costs. Changes immediately apply to new quotations &amp; scaling.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/50 text-muted-foreground">
                <th className="p-3">Day &amp; Meal</th>
                <th className="p-3">Dish Title</th>
                <th className="p-3">Base Total</th>
                <th className="p-3">P / C / Fib / F / Cal</th>
                <th className="p-3">Baseline Ingredients &amp; Unit Costs</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.masterMenu.map((m) => {
                const custom = isCustomized(m);
                const key = `${m.day}-${m.meal}`;
                return (
                  <tr key={key} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="p-3 font-bold">
                      <div>
                        {m.day} · {m.mealLabel}
                      </div>
                      {custom && (
                        <Badge variant="amber" className="mt-1 px-1.5 py-0 text-[10px]">
                          Custom
                        </Badge>
                      )}
                    </td>
                    <td className="p-3 font-semibold text-primary">{m.title}</td>
                    <td className="p-3 font-bold">{rupee(m.baseCost)}</td>
                    <td className="p-3">
                      {m.macros.protein}g / {m.macros.carbs}g / {m.macros.fiber}g /{" "}
                      {m.macros.fat}g / <strong>{m.macros.calories}</strong>
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {getDisplayIngredients(m.ingredients)
                        .map(
                          (i) =>
                            `${i.name} ${i.qty}${i.unit === "pcs" ? " pcs" : i.unit} (${i.costLabel} = ₹${i.cost})`
                        )
                        .join(", ")}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingMeal(m)}
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </Button>
                        {custom && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyKey === key}
                            onClick={() => handleReset(m)}
                            title="Reset to default baseline"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {editingMeal && (
        <SalesEditMasterMenuModal
          meal={editingMeal}
          onClose={() => setEditingMeal(null)}
        />
      )}
    </div>
  );
}

function SalesEditMasterMenuModal({
  meal,
  onClose,
}: {
  meal: MasterMeal;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState(meal.title);
  const [protein, setProtein] = useState(meal.macros.protein);
  const [carbs, setCarbs] = useState(meal.macros.carbs);
  const [fiber, setFiber] = useState(meal.macros.fiber);
  const [fat, setFat] = useState(meal.macros.fat);
  const [calories, setCalories] = useState(meal.macros.calories);
  const [ingredients, setIngredients] = useState<MenuIngredient[]>(() =>
    meal.ingredients.map((i) => ({ ...i }))
  );
  const [baseCost, setBaseCost] = useState<number>(meal.baseCost);

  function sumIngredientsCost(list: MenuIngredient[]) {
    return (
      Math.round(list.reduce((s, i) => s + (Number(i.baseCost) || 0), 0) * 100) /
      100
    );
  }

  function updateIngredient(
    idx: number,
    patch: Partial<MenuIngredient>,
    syncFrom: "qty_or_rate" | "base_cost" | "other" = "other"
  ) {
    setIngredients((prev) => {
      const next = prev.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        if (syncFrom === "qty_or_rate") {
          const effectiveQty = merged.unit === "included" ? 1 : merged.qty;
          merged.baseCost =
            Math.round(effectiveQty * merged.unitCost * 100) / 100;
          if (merged.unit === "g") {
            merged.costLabel = `₹${Math.round(merged.unitCost * 100 * 100) / 100}/100g`;
          } else if (merged.unit === "pcs") {
            merged.costLabel = `₹${merged.unitCost}/pc`;
          } else {
            merged.costLabel = "Included";
          }
        } else if (syncFrom === "base_cost") {
          const effectiveQty =
            merged.unit === "included" ? 1 : Math.max(0.01, merged.qty);
          merged.unitCost =
            Math.round((merged.baseCost / effectiveQty) * 10000) / 10000;
        }
        return merged;
      });
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  function addIngredientRow() {
    const newRow: MenuIngredient = {
      id: `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal}-custom-${Date.now()}`,
      name: "New Item",
      qty: 50,
      unit: "g",
      unitCost: 0.4,
      costLabel: "₹40/100g",
      baseCost: 20,
      macroRole: "fixed",
      proteinPerUnit: 0,
      carbsPerUnit: 0,
      fiberPerUnit: 0,
      fatPerUnit: 0,
      caloriesPerUnit: 0,
    };
    setIngredients((prev) => {
      const next = [...prev, newRow];
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  function removeIngredientRow(idx: number) {
    setIngredients((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== idx);
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  async function handleSave() {
    if (!title.trim()) {
      toast.error("Dish Title is required.");
      return;
    }
    setBusy(true);
    try {
      await saveMasterMenuMealOverride({
        ...meal,
        title: title.trim(),
        baseCost,
        macros: { protein, carbs, fiber, fat, calories },
        ingredients,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Saved ${meal.day} ${meal.mealLabel} to Supabase!`);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to save menu baseline");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit Baseline Meal: ${meal.day} · ${meal.mealLabel}`}
      subtitle="Update dish name, baseline nutrition, ingredients, and unit costs"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground">
              Dish Title *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-1.5 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Base Total (₹)
            </label>
            <input
              type="number"
              step="0.01"
              value={baseCost}
              onChange={(e) => setBaseCost(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-1.5 font-bold text-primary"
            />
          </div>
        </div>

        <div className="rounded-xl border bg-muted/40 p-3">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Baseline Nutrition (Per Meal)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Protein (g)", protein, setProtein],
              ["Carbs (g)", carbs, setCarbs],
              ["Fibre (g)", fiber, setFiber],
              ["Fat (g)", fat, setFat],
              ["Calories (kcal)", calories, setCalories],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="text-[11px] text-muted-foreground">
                  {lbl as string}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={val as number}
                  onChange={(e) =>
                    (setter as React.Dispatch<React.SetStateAction<number>>)(
                      Number(e.target.value) || 0
                    )
                  }
                  className="mt-1 w-full rounded-lg border bg-card px-2.5 py-1 text-xs font-bold"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-muted-foreground">
              Baseline Ingredients &amp; Unit Costs
            </span>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={addIngredientRow}
            >
              <Plus className="h-3.5 w-3.5" /> Add Ingredient
            </Button>
          </div>

          <div className="max-h-72 space-y-2 overflow-auto pr-1">
            {ingredients.map((ing, idx) => (
              <div
                key={ing.id}
                className="grid items-end gap-2 rounded-xl border bg-card p-2.5 text-xs sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="text-[10px] text-muted-foreground">Name</label>
                  <input
                    value={ing.name}
                    onChange={(e) =>
                      updateIngredient(idx, { name: e.target.value })
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 font-medium"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] text-muted-foreground">Qty</label>
                  <input
                    type="number"
                    step="1"
                    disabled={ing.unit === "included"}
                    value={ing.qty}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { qty: Number(e.target.value) || 0 },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1 disabled:opacity-40"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Unit</label>
                  <select
                    value={ing.unit}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { unit: e.target.value as IngredientUnit },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1"
                  >
                    <option value="g">g</option>
                    <option value="pcs">pcs</option>
                    <option value="included">included</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">
                    Unit ₹ (per 1{ing.unit === "included" ? " flat" : ing.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={ing.unitCost}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { unitCost: Number(e.target.value) || 0 },
                        "qty_or_rate"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] text-muted-foreground">Cost ₹</label>
                  <input
                    type="number"
                    step="0.5"
                    value={ing.baseCost}
                    onChange={(e) =>
                      updateIngredient(
                        idx,
                        { baseCost: Number(e.target.value) || 0 },
                        "base_cost"
                      )
                    }
                    className="mt-0.5 w-full rounded-lg border bg-card px-1.5 py-1 font-bold text-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] text-muted-foreground">Role</label>
                  <select
                    value={ing.macroRole}
                    onChange={(e) =>
                      updateIngredient(idx, {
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
                    disabled={ingredients.length <= 1}
                    onClick={() => removeIngredientRow(idx)}
                    className="rounded-lg border p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-30"
                    title="Remove ingredient"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={busy}>
            Save Baseline Meal
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function SalesExcelView({ data }: { data: TfbData }) {
  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Reports"
        title="Excel Exports"
        subtitle="Download structured .xlsx workbooks matching Admin Excel Reports."
      />
      <Card className="max-w-xl rounded-2xl border bg-card p-6 shadow-sm">
        <h2 className="mb-4 font-serif text-lg font-bold">
          Excel Report Exports (.xlsx)
        </h2>
        <div className="grid gap-2.5">
          <Button variant="outline" onClick={() => exportClientsWorkbook(data)}>
            <Download className="h-4 w-4" /> Clients &amp; Payments (.xlsx)
          </Button>
          <Button
            variant="outline"
            onClick={() => exportAccountWorkbook(data, "food")}
          >
            <Download className="h-4 w-4" /> Food Material 70/30 (.xlsx)
          </Button>
          <Button
            variant="outline"
            onClick={() => exportAccountWorkbook(data, "product")}
          >
            <Download className="h-4 w-4" /> Product Material (.xlsx)
          </Button>
          <Button
            variant="outline"
            onClick={() => exportAccountWorkbook(data, "delivery")}
          >
            <Download className="h-4 w-4" /> Delivery Payouts (.xlsx)
          </Button>
          <Button
            variant="outline"
            onClick={() => exportAccountWorkbook(data, "profit")}
          >
            <Download className="h-4 w-4" /> Profit &amp; Expenses (.xlsx)
          </Button>
        </div>
      </Card>
    </div>
  );
}
