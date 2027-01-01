import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { List, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  type IngredientUnit,
  type MacroRole,
  type MasterMeal,
  type MenuIngredient,
} from "@/lib/master-menu";
import {
  catalogItemToMenuIngredient,
  resolveMasterItemsCatalog,
  saveMasterMenuMealOverride,
  type TfbData,
} from "@/lib/supabase-data";
import { Button, Modal } from "@/components/ui";

export function EditBaselineMealModal({
  meal,
  data,
  onClose,
}: {
  meal: MasterMeal;
  data: TfbData;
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
  const [customInputIds, setCustomInputIds] = useState<Record<string, boolean>>(
    {}
  );

  const catalogItems = useMemo(() => resolveMasterItemsCatalog(data), [data]);

  function sumIngredientsCost(list: MenuIngredient[]) {
    return (
      Math.round(list.reduce((s, i) => s + (Number(i.baseCost) || 0), 0) * 100) /
      100
    );
  }

  function recalculateNutritionFromItems(list: MenuIngredient[] = ingredients) {
    let p = 0;
    let c = 0;
    let fib = 0;
    let f = 0;
    let cal = 0;
    for (const ing of list) {
      const qty = ing.unit === "included" ? 1 : Number(ing.qty) || 0;
      p += qty * (Number(ing.proteinPerUnit) || 0);
      c += qty * (Number(ing.carbsPerUnit) || 0);
      fib += qty * (Number(ing.fiberPerUnit) || 0);
      f += qty * (Number(ing.fatPerUnit) || 0);
      cal += qty * (Number(ing.caloriesPerUnit) || 0);
    }
    setProtein(Math.round(p * 10) / 10);
    setCarbs(Math.round(c * 10) / 10);
    setFiber(Math.round(fib * 10) / 10);
    setFat(Math.round(f * 10) / 10);
    setCalories(Math.round(cal));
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

  function handleSelectCatalogItem(idx: number, selectedName: string) {
    const existing = ingredients[idx];
    if (!existing) return;

    if (selectedName === "__custom__") {
      setCustomInputIds((prev) => ({ ...prev, [existing.id]: true }));
      return;
    }

    const found = catalogItems.find(
      (c) => c.name.toLowerCase() === selectedName.trim().toLowerCase()
    );
    if (!found) return;

    setCustomInputIds((prev) => {
      if (!prev[existing.id]) return prev;
      const next = { ...prev };
      delete next[existing.id];
      return next;
    });

    const converted = catalogItemToMenuIngredient(found, existing.id);
    setIngredients((prev) => {
      const next = prev.map((item, i) => (i === idx ? converted : item));
      setBaseCost(sumIngredientsCost(next));
      return next;
    });
  }

  function addIngredientRow() {
    const usedNames = new Set(
      ingredients.map((i) => i.name.trim().toLowerCase())
    );
    const defaultCatalogItem =
      catalogItems.find((c) => !usedNames.has(c.name.trim().toLowerCase())) ??
      catalogItems[0];

    const newId = `${meal.day.toLowerCase().slice(0, 3)}-${meal.meal}-custom-${Date.now()}`;
    const newRow: MenuIngredient = defaultCatalogItem
      ? catalogItemToMenuIngredient(defaultCatalogItem, newId)
      : {
          id: newId,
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
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase text-muted-foreground">
              Baseline Nutrition (Per Meal)
            </span>
            <button
              type="button"
              onClick={() => recalculateNutritionFromItems()}
              className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-1 text-[11px] font-semibold text-primary transition hover:bg-primary/5"
              title="Calculate baseline nutrition totals from the selected ingredient rows below"
            >
              <RefreshCw className="h-3 w-3" /> Recalculate from Ingredients
            </button>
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
            {ingredients.map((ing, idx) => {
              const matchedCatalog = catalogItems.find(
                (c) =>
                  c.name.toLowerCase() === ing.name.trim().toLowerCase()
              );
              const isCustomText = Boolean(customInputIds[ing.id]);

              return (
                <div
                  key={ing.id}
                  className="grid items-end gap-2 rounded-xl border bg-card p-2.5 text-xs sm:grid-cols-12"
                >
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-muted-foreground">
                      Item / Ingredient
                    </label>
                    {isCustomText ? (
                      <div className="mt-0.5 flex items-center gap-1">
                        <input
                          value={ing.name}
                          onChange={(e) =>
                            updateIngredient(idx, { name: e.target.value })
                          }
                          placeholder="Type item name"
                          className="w-full rounded-lg border bg-card px-2 py-1 font-medium"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCustomInputIds((prev) => {
                              const next = { ...prev };
                              delete next[ing.id];
                              return next;
                            })
                          }
                          className="rounded-lg border px-1.5 py-1 text-muted-foreground hover:bg-muted"
                          title="Choose from dropdown"
                        >
                          <List className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <select
                        value={
                          matchedCatalog
                            ? matchedCatalog.name
                            : ing.name
                              ? "__unlisted__"
                              : "__custom__"
                        }
                        onChange={(e) =>
                          handleSelectCatalogItem(idx, e.target.value)
                        }
                        aria-label="Select item or ingredient"
                        className="mt-0.5 w-full rounded-lg border bg-card px-2 py-1 font-medium text-foreground"
                      >
                        {!matchedCatalog && ing.name && (
                          <option value="__unlisted__">{ing.name}</option>
                        )}
                        {catalogItems.map((item) => (
                          <option key={item.name} value={item.name}>
                            {item.name} ({item.unit === "included" ? "flat" : `${item.defaultQty}${item.unit}`})
                          </option>
                        ))}
                        <option value="__custom__">+ Custom Item Name...</option>
                      </select>
                    )}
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
              );
            })}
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
