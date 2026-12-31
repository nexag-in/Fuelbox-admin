import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import type { IngredientUnit, MacroRole } from "@/lib/master-menu";
import {
  deleteMasterCatalogItem,
  resetMasterCatalogDefaults,
  resolveMasterItemsCatalog,
  upsertMasterCatalogItem,
  type MasterCatalogItem,
  type TfbData,
} from "@/lib/supabase-data";
import { SalesPageHeader } from "@/components/sales/SalesShell";
import { Badge, Button, Card, Modal } from "@/components/ui";

export function ItemsIngredientsManager({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<MasterCatalogItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const catalog = useMemo(() => resolveMasterItemsCatalog(data), [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.macroRole.toLowerCase().includes(q) ||
        i.costLabel.toLowerCase().includes(q)
    );
  }, [catalog, search]);

  async function confirmDelete() {
    if (!deletingName || busy) return;
    setBusy(true);
    try {
      await deleteMasterCatalogItem({ data, name: deletingName });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Removed "${deletingName}" from Items & Ingredients.`);
      setDeletingName(null);
    } catch (e: any) {
      toast.error(e.message || "Failed to delete item");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetDefaults() {
    if (busy) return;
    setBusy(true);
    try {
      await resetMasterCatalogDefaults();
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Restored default Items & Ingredients catalog.");
    } catch (e: any) {
      toast.error(e.message || "Failed to reset catalog");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Menu & Catalog"
        title="Items & Ingredients"
        subtitle="Manage all items, default quantities, auto-scale Min–Max ranges, rates, and nutrition used in Customize Menu."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={handleResetDefaults}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restore Defaults
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Add Item / Ingredient
            </Button>
          </div>
        }
      />

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <UtensilsCrossed className="h-4 w-4 text-primary" />
            <span>
              <strong className="text-foreground">{catalog.length}</strong>{" "}
              active items/ingredients available in Quotation &amp; Client Customize Menu dropdowns.
            </span>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item name, role, rate..."
              className="h-9 w-full rounded-xl border bg-background pr-3 pl-9 text-xs"
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/50 uppercase text-muted-foreground">
                <th className="p-3.5">Item / Ingredient</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Default Qty</th>
                <th className="p-3.5">Auto-Scale Range</th>
                <th className="p-3.5">Pricing</th>
                <th className="p-3.5">Nutrition (Default Qty)</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-sm text-muted-foreground"
                  >
                    No items found matching your search.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const p = Math.round(item.defaultQty * item.proteinPerUnit * 10) / 10;
                  const c = Math.round(item.defaultQty * item.carbsPerUnit * 10) / 10;
                  const fib = Math.round(item.defaultQty * item.fiberPerUnit * 10) / 10;
                  const f = Math.round(item.defaultQty * item.fatPerUnit * 10) / 10;
                  const cal = Math.round(item.defaultQty * item.caloriesPerUnit);
                  return (
                    <tr
                      key={item.name}
                      className="border-b last:border-0 hover:bg-muted/20"
                    >
                      <td className="p-3.5 font-bold text-foreground">
                        {item.name}
                      </td>
                      <td className="p-3.5">
                        <Badge
                          variant={
                            item.macroRole === "protein"
                              ? "green"
                              : item.macroRole === "carb"
                                ? "amber"
                                : "neutral"
                          }
                        >
                          {item.macroRole}
                        </Badge>
                      </td>
                      <td className="p-3.5 font-semibold">
                        {item.defaultQty} {item.unit}
                      </td>
                      <td className="p-3.5 font-semibold text-primary">
                        {item.minQty ?? item.defaultQty}–{item.maxQty ?? item.defaultQty}{" "}
                        {item.unit}
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold">{item.costLabel}</div>
                        <div className="text-[11px] capitalize text-muted-foreground">
                          {item.pricingMode === "flat"
                            ? "Flat price"
                            : item.pricingMode === "tiered"
                              ? "Tiered"
                              : `Per ${item.unit}`}
                        </div>
                      </td>
                      <td className="p-3.5 text-muted-foreground">
                        {p}g P · {c}g C · {fib}g Fib · {f}g F ·{" "}
                        <strong className="text-foreground">{cal} kcal</strong>
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditing(item)}
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setDeletingName(item.name)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

      {(creating || editing) && (
        <ItemFormModal
          data={data}
          existing={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={Boolean(deletingName)}
        onClose={() => setDeletingName(null)}
        title={`Delete "${deletingName ?? ""}"?`}
        subtitle="It will be removed from the Items & Ingredients catalog and Customize Menu dropdowns."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setDeletingName(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={confirmDelete}>
            Delete Item
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function ItemFormModal({
  data,
  existing,
  onClose,
}: {
  data: TfbData;
  existing?: MasterCatalogItem;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState(existing?.name ?? "");
  const [unit, setUnit] = useState<IngredientUnit>(existing?.unit ?? "g");
  const [pricingMode, setPricingMode] = useState<"per_unit" | "flat" | "tiered">(
    existing?.pricingMode ?? "per_unit"
  );
  const [defaultQty, setDefaultQty] = useState<number>(
    existing?.defaultQty ?? 100
  );
  const [minQty, setMinQty] = useState<number>(existing?.minQty ?? 100);
  const [maxQty, setMaxQty] = useState<number>(existing?.maxQty ?? 250);
  const [macroRole, setMacroRole] = useState<MacroRole>(
    existing?.macroRole ?? "protein"
  );

  // For g + per_unit, edit price per 100g cleanly; for pcs or flat, edit direct price
  const initialDisplayPrice = existing
    ? existing.pricingMode === "flat"
      ? existing.baseCost
      : existing.unit === "g"
        ? Math.round(existing.unitCost * 100 * 100) / 100
        : existing.unitCost
    : 70;
  const [displayPrice, setDisplayPrice] = useState<number>(initialDisplayPrice);

  const basis = unit === "pcs" ? 1 : 100;
  const [proteinBasis, setProteinBasis] = useState<number>(
    existing
      ? Math.round(existing.proteinPerUnit * basis * 10) / 10
      : 0
  );
  const [carbsBasis, setCarbsBasis] = useState<number>(
    existing ? Math.round(existing.carbsPerUnit * basis * 10) / 10 : 0
  );
  const [fiberBasis, setFiberBasis] = useState<number>(
    existing ? Math.round(existing.fiberPerUnit * basis * 10) / 10 : 0
  );
  const [fatBasis, setFatBasis] = useState<number>(
    existing ? Math.round(existing.fatPerUnit * basis * 10) / 10 : 0
  );
  const [caloriesBasis, setCaloriesBasis] = useState<number>(
    existing ? Math.round(existing.caloriesPerUnit * basis) : 0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Item name is required.");
      return;
    }

    const safeDefaultQty = Math.max(1, Number(defaultQty) || 1);
    const safeMin = Math.max(0, Number(minQty) || 0);
    const safeMax = Math.max(safeMin, Number(maxQty) || safeMin);
    const safePrice = Math.max(0, Number(displayPrice) || 0);

    const computedUnitCost =
      pricingMode === "flat"
        ? Math.round((safePrice / safeDefaultQty) * 10000) / 10000
        : unit === "g"
          ? Math.round((safePrice / 100) * 10000) / 10000
          : safePrice;

    const computedBaseCost =
      pricingMode === "flat"
        ? safePrice
        : Math.round(safeDefaultQty * computedUnitCost * 100) / 100;

    const costLabel =
      pricingMode === "flat"
        ? `₹${safePrice} flat`
        : pricingMode === "tiered"
          ? `₹20 (≤200g) / ₹30 (>200g)`
          : unit === "g"
            ? `₹${safePrice}/100g`
            : `₹${safePrice}/pc`;

    const curBasis = unit === "pcs" ? 1 : 100;
    const item: MasterCatalogItem = {
      id: existing?.id ?? `cat-${Date.now()}`,
      name: name.trim(),
      unit,
      pricingMode,
      unitCost: computedUnitCost,
      baseCost: computedBaseCost,
      costLabel,
      defaultQty: safeDefaultQty,
      minQty: safeMin,
      maxQty: safeMax,
      macroRole,
      proteinPerUnit: proteinBasis / curBasis,
      carbsPerUnit: carbsBasis / curBasis,
      fiberPerUnit: fiberBasis / curBasis,
      fatPerUnit: fatBasis / curBasis,
      caloriesPerUnit: caloriesBasis / curBasis,
      isDefault: existing?.isDefault,
    };

    setBusy(true);
    try {
      await upsertMasterCatalogItem({
        data,
        item,
        previousName: existing?.name,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        existing
          ? `Updated "${item.name}" in Items & Ingredients!`
          : `Added "${item.name}" to Items & Ingredients!`
      );
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to save item");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={
        existing ? `Edit Item: ${existing.name}` : "Add New Item / Ingredient"
      }
      subtitle="Configure rate, default portion, auto-scale range, and nutrition"
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground">
              Item / Ingredient Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chicken, Paneer, Oats (Dry)"
              required
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Role
            </label>
            <select
              value={macroRole}
              onChange={(e) => setMacroRole(e.target.value as MacroRole)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              <option value="protein">Protein</option>
              <option value="carb">Carb</option>
              <option value="fixed">Fixed / Veg</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Unit
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as IngredientUnit)}
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              <option value="g">Grams (g)</option>
              <option value="pcs">Pieces (pcs)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Pricing Mode
            </label>
            <select
              value={pricingMode}
              onChange={(e) =>
                setPricingMode(
                  e.target.value as "per_unit" | "flat" | "tiered"
                )
              }
              className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
            >
              <option value="per_unit">
                {unit === "pcs" ? "Per Piece" : "Per Gram"}
              </option>
              <option value="flat">Flat Price (₹)</option>
              <option value="tiered">Tiered</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              {pricingMode === "flat"
                ? "Flat Price (₹)"
                : unit === "g"
                  ? "Rate per 100g (₹)"
                  : "Rate per 1 pc (₹)"}
            </label>
            <input
              type="number"
              min={0}
              step="0.5"
              value={displayPrice}
              onChange={(e) => setDisplayPrice(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-bold text-primary"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Default Qty ({unit})
            </label>
            <input
              type="number"
              min={1}
              value={defaultQty}
              onChange={(e) => setDefaultQty(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2 font-semibold"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Min Limit ({unit})
            </label>
            <input
              type="number"
              min={0}
              value={minQty}
              onChange={(e) => setMinQty(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              Max Limit ({unit})
            </label>
            <input
              type="number"
              min={0}
              value={maxQty}
              onChange={(e) => setMaxQty(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
            />
          </div>
        </div>

        <div className="rounded-xl border bg-muted/30 p-3.5">
          <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
            Nutrition per {unit === "pcs" ? "1 pc" : "100 g"}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              ["Protein (g)", proteinBasis, setProteinBasis],
              ["Carbs (g)", carbsBasis, setCarbsBasis],
              ["Fibre (g)", fiberBasis, setFiberBasis],
              ["Fat (g)", fatBasis, setFatBasis],
              ["Calories", caloriesBasis, setCaloriesBasis],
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

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {existing ? "Save Changes" : "Add Item"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
