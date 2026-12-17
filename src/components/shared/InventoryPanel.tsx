import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, PackagePlus, Plus } from "lucide-react";
import { rupee } from "@/lib/finance";
import { forecastKeyRawMaterials } from "@/lib/scaling";
import {
  addInventoryItem,
  adjustInventoryItem,
  type InventoryItemRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card, Modal } from "../ui";

export function InventoryPanel({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const [adjustItem, setAdjustItem] = useState<InventoryItemRecord | null>(null);
  const [adjustType, setAdjustType] = useState<"restock" | "consume" | "adjust">(
    "restock"
  );
  const [adjustQty, setAdjustQty] = useState("5");
  const [adjustNote, setAdjustNote] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const [newName, setNewName] = useState("");
  const [newCat, setNewCat] = useState<"raw_material" | "packaging">("raw_material");
  const [newUnit, setNewUnit] = useState("kg");
  const [newStock, setNewStock] = useState("0");
  const [newMin, setNewMin] = useState("3");
  const [newCost, setNewCost] = useState("0");

  const activeDemand = useMemo(() => {
    const demand: Record<string, number> = {
      Chicken: 0,
      Paneer: 0,
      Soya: 0,
      "Dry Channa": 0,
      Egg: 0,
      "Meal Boxes": 0,
      Stickers: 0,
    };

    for (const c of data.clients) {
      if (c.status !== "active") continue;
      const subs = data.subscriptions.filter(
        (s) => s.client_id === c.id && s.status === "active"
      );
      for (const s of subs) {
        const forecast = forecastKeyRawMaterials({
          scaledMenu: s.scaled_menu,
          selectedMeals: s.meals.map(
            (m) => m.meal.toLowerCase() as "breakfast" | "lunch" | "dinner"
          ),
          durationDays: s.duration_days,
          schedule: s.schedule,
        });
        demand.Chicken += forecast.chickenKg;
        demand.Paneer += forecast.paneerKg;
        demand.Soya += forecast.soyaKg;
        demand["Dry Channa"] += forecast.dryChannaKg;
        demand.Egg += forecast.eggsPcs;
        const boxes = s.duration_days * s.meals.length;
        demand["Meal Boxes"] += boxes;
        demand.Stickers += boxes;
      }
    }
    return demand;
  }, [data.clients, data.subscriptions]);

  const lowStockItems = data.inventoryItems.filter(
    (i) => i.current_stock <= i.min_threshold
  );

  async function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    setBusy(true);
    try {
      await adjustInventoryItem({
        item: adjustItem,
        type: adjustType,
        quantity: Number(adjustQty) || 0,
        note: adjustNote,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Updated stock for ${adjustItem.name}`);
      setAdjustItem(null);
      setAdjustNote("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      await addInventoryItem({
        name: newName.trim(),
        category: newCat,
        unit: newUnit,
        currentStock: Number(newStock) || 0,
        minThreshold: Number(newMin) || 0,
        unitCost: Number(newCost) || 0,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(`Added ${newName} to Supabase Inventory.`);
      setAddOpen(false);
      setNewName("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {lowStockItems.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <strong>Low Stock Alert ({lowStockItems.length}):</strong>{" "}
            {lowStockItems
              .map((i) => `${i.name} (${i.current_stock} ${i.unit})`)
              .join(", ")}
          </div>
        </div>
      )}

      <Card className="overflow-hidden shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold">
              Inventory & Stock Management
            </h3>
            <p className="text-xs text-muted-foreground">
              Add your real stock items (Chicken, Paneer, Soya, Oats, Dry Channa, Boxes, Stickers) to monitor live consumption
            </p>
          </div>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Stock Item
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3">Material / Item</th>
                <th className="p-3">Category</th>
                <th className="p-3">Current Stock</th>
                <th className="p-3">Alert Threshold</th>
                <th className="p-3">Active Plan Need</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.inventoryItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    No stock items added yet. Click &ldquo;Add Stock Item&rdquo; to enter real inventory.
                  </td>
                </tr>
              ) : (
                data.inventoryItems.map((item) => {
                  const need = activeDemand[item.name] ?? 0;
                  const isLow = item.current_stock <= item.min_threshold;
                  const isShortForPlans = need > item.current_stock;
                  return (
                    <tr key={item.id} className="border-b last:border-0">
                      <td className="p-3 font-bold">{item.name}</td>
                      <td className="p-3 capitalize text-muted-foreground">
                        {item.category.replace("_", " ")}
                      </td>
                      <td className="p-3 text-sm font-bold">
                        {item.current_stock} {item.unit}
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {item.min_threshold} {item.unit}
                      </td>
                      <td className="p-3 font-semibold text-primary">
                        {need > 0 ? `${Math.round(need * 100) / 100} ${item.unit}` : "—"}
                      </td>
                      <td className="p-3">
                        {isLow ? (
                          <Badge variant="red">Low Stock</Badge>
                        ) : isShortForPlans ? (
                          <Badge variant="amber">Reorder for Plans</Badge>
                        ) : (
                          <Badge variant="green">Healthy</Badge>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustItem(item);
                            setAdjustType("restock");
                            setAdjustQty("5");
                          }}
                        >
                          <PackagePlus className="h-3.5 w-3.5" /> Update Stock
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {adjustItem && (
        <Modal
          open
          onClose={() => setAdjustItem(null)}
          title={`Update Stock: ${adjustItem.name}`}
          subtitle={`Current: ${adjustItem.current_stock} ${adjustItem.unit} (Unit Cost: ${rupee(adjustItem.unit_cost)})`}
        >
          <form onSubmit={submitAdjust} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Operation
                </label>
                <select
                  value={adjustType}
                  onChange={(e) =>
                    setAdjustType(
                      e.target.value as "restock" | "consume" | "adjust"
                    )
                  }
                  className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
                >
                  <option value="restock">Restock (+ Add)</option>
                  <option value="consume">Consume (- Deduct)</option>
                  <option value="adjust">Set Exact Stock (=)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Quantity ({adjustItem.unit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 font-bold"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Note
              </label>
              <input
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="e.g. Morning market purchase"
                className="mt-1 w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdjustItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Stock Update
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Inventory Item"
      >
        <form onSubmit={submitAdd} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Item Name *
              </label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Chicken, Paneer, Meal Boxes"
                required
                className="mt-1 w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Category
              </label>
              <select
                value={newCat}
                onChange={(e) =>
                  setNewCat(e.target.value as "raw_material" | "packaging")
                }
                className="mt-1 w-full rounded-xl border bg-card px-3 py-2"
              >
                <option value="raw_material">Raw Material</option>
                <option value="packaging">Packaging</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Unit
              </label>
              <input
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="mt-1 w-full rounded-xl border px-2.5 py-2"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Stock
              </label>
              <input
                type="number"
                step="0.1"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                className="mt-1 w-full rounded-xl border px-2.5 py-2"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Min Alert
              </label>
              <input
                type="number"
                step="0.1"
                value={newMin}
                onChange={(e) => setNewMin(e.target.value)}
                className="mt-1 w-full rounded-xl border px-2.5 py-2"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                Cost (₹)
              </label>
              <input
                type="number"
                value={newCost}
                onChange={(e) => setNewCost(e.target.value)}
                className="mt-1 w-full rounded-xl border px-2.5 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Add Item
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
