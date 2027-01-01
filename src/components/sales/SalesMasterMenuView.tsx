import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Edit3, RotateCcw } from "lucide-react";
import { exportAccountWorkbook, exportClientsWorkbook } from "@/lib/excel-export";
import { rupee } from "@/lib/finance";
import {
  getDisplayIngredients,
  MASTER_MENU,
  type MasterMeal,
} from "@/lib/master-menu";
import {
  resetMasterMenuMealOverride,
  type TfbData,
} from "@/lib/supabase-data";
import { EditBaselineMealModal } from "@/components/shared/EditBaselineMealModal";
import { Badge, Button, Card } from "@/components/ui";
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
        <EditBaselineMealModal
          meal={editingMeal}
          data={data}
          onClose={() => setEditingMeal(null)}
        />
      )}
    </div>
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
