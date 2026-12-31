import React from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  resolvePaymentSplit,
  rupee,
  type CustomAllocationOverride,
  type PaymentSplitResult,
} from "@/lib/finance";
import { Badge } from "@/components/ui";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sumAllocation(split: PaymentSplitResult | CustomAllocationOverride): number {
  return round2(
    split.productAmount +
      split.deliveryAmount +
      (split.kitchenAmount ?? 0) +
      split.profitAmount +
      split.foodOpenAmount +
      split.foodReserveAmount
  );
}

export function EditableAllocationPreview({
  boxes,
  targetAmount,
  autoSplit,
  foodOpenPct,
  foodReservePct,
  productRate,
  deliveryRate,
  kitchenRate,
  profitRate,
  onRatesChange,
  value,
  onChange,
  compact = false,
  children,
}: {
  boxes: number;
  targetAmount: number;
  autoSplit: PaymentSplitResult;
  foodOpenPct: number;
  foodReservePct: number;
  productRate?: number;
  deliveryRate?: number;
  kitchenRate?: number;
  profitRate?: number;
  onRatesChange?: (next: {
    productRate: number;
    deliveryRate: number;
    kitchenRate: number;
    profitRate: number;
  }) => void;
  value: CustomAllocationOverride | null;
  onChange: (next: CustomAllocationOverride | null) => void;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const effective = resolvePaymentSplit(autoSplit, value);
  const allocatedTotal = sumAllocation(effective);
  const diff = round2(targetAmount - allocatedTotal);
  const isMatched = Math.abs(diff) <= 1;

  const currentProdRate =
    productRate ?? (boxes > 0 ? round2(effective.productAmount / boxes) : 0);
  const currentDelRate =
    deliveryRate ?? (boxes > 0 ? round2(effective.deliveryAmount / boxes) : 0);
  const currentKitchenRate =
    kitchenRate ?? (boxes > 0 ? round2(effective.kitchenAmount / boxes) : 0);
  const currentProfitRate =
    profitRate ?? (boxes > 0 ? round2(effective.profitAmount / boxes) : 0);

  function handleRateEdit(
    rateKey: "productRate" | "deliveryRate" | "kitchenRate" | "profitRate",
    rawVal: string
  ) {
    if (!onRatesChange) return;
    const nextRate = Math.max(0, Number(rawVal) || 0);
    onRatesChange({
      productRate: rateKey === "productRate" ? nextRate : currentProdRate,
      deliveryRate: rateKey === "deliveryRate" ? nextRate : currentDelRate,
      kitchenRate: rateKey === "kitchenRate" ? nextRate : currentKitchenRate,
      profitRate: rateKey === "profitRate" ? nextRate : currentProfitRate,
    });
    if (value !== null) {
      onChange(null);
    }
  }

  function updateField(field: keyof CustomAllocationOverride, rawVal: string) {
    const num = Math.max(0, Number(rawVal) || 0);
    const base: CustomAllocationOverride = value ?? {
      productAmount: autoSplit.productAmount,
      deliveryAmount: autoSplit.deliveryAmount,
      kitchenAmount: autoSplit.kitchenAmount,
      profitAmount: autoSplit.profitAmount,
      foodOpenAmount: autoSplit.foodOpenAmount,
      foodReserveAmount: autoSplit.foodReserveAmount,
    };
    onChange({ ...base, [field]: num });
  }

  function splitRemainingToFood() {
    const base: CustomAllocationOverride = value ?? {
      productAmount: autoSplit.productAmount,
      deliveryAmount: autoSplit.deliveryAmount,
      kitchenAmount: autoSplit.kitchenAmount,
      profitAmount: autoSplit.profitAmount,
      foodOpenAmount: autoSplit.foodOpenAmount,
      foodReserveAmount: autoSplit.foodReserveAmount,
    };
    const rem = Math.max(
      0,
      round2(
        targetAmount -
          base.productAmount -
          base.deliveryAmount -
          (base.kitchenAmount ?? autoSplit.kitchenAmount) -
          base.profitAmount
      )
    );
    const openRatio = Math.max(0, Math.min(100, foodOpenPct)) / 100;
    const foodOpenAmount = round2(rem * openRatio);
    const foodReserveAmount = round2(rem - foodOpenAmount);
    onChange({
      ...base,
      foodOpenAmount,
      foodReserveAmount,
    });
  }

  const fields: {
    key: keyof CustomAllocationOverride;
    label: string;
    valueCls?: string;
    rateKey?: "productRate" | "deliveryRate" | "kitchenRate" | "profitRate";
    rateVal?: number;
  }[] = [
    {
      key: "productAmount",
      label: "Product / Pkg",
      rateKey: "productRate",
      rateVal: currentProdRate,
    },
    {
      key: "deliveryAmount",
      label: "Delivery",
      rateKey: "deliveryRate",
      rateVal: currentDelRate,
    },
    {
      key: "kitchenAmount",
      label: "Kitchen Cost",
      rateKey: "kitchenRate",
      rateVal: currentKitchenRate,
    },
    {
      key: "profitAmount",
      label: "Profit",
      valueCls: "text-emerald-700",
      rateKey: "profitRate",
      rateVal: currentProfitRate,
    },
    {
      key: "foodOpenAmount",
      label: `Food ${foodOpenPct}% Open`,
      valueCls: "text-primary",
    },
    {
      key: "foodReserveAmount",
      label: `Food ${foodReservePct}% Locked`,
      valueCls: "text-amber-700",
    },
  ];

  return (
    <div className="rounded-2xl border border-primary/20 bg-accent/40 p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Automatic Dashboard Allocation Preview ({boxes} boxes)</span>
          {value !== null && (
            <Badge variant="amber" className="px-1.5 py-0 text-[10px] normal-case">
              Custom
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {value !== null && (
            <>
              {!isMatched && (
                <button
                  type="button"
                  onClick={splitRemainingToFood}
                  className="rounded-lg border border-primary/30 bg-card px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10"
                >
                  Split Remaining to Food
                </button>
              )}
              <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:bg-muted"
              >
                <RotateCcw className="h-3 w-3" /> Reset Auto
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className={`grid gap-2 text-xs ${
          compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-6"
        }`}
      >
        {fields.map((f) => (
          <div key={f.key} className="rounded-xl border border-border/60 bg-card p-2">
            <label className="block text-[11px] text-muted-foreground">
              {f.label} (₹)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={effective[f.key] ?? 0}
              onChange={(e) => updateField(f.key, e.target.value)}
              className={`mt-1 w-full rounded-lg border bg-background px-2 py-1 text-xs font-bold outline-none focus:ring-2 focus:ring-primary/30 ${
                f.valueCls ?? ""
              }`}
            />
            {f.rateKey && (
              <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-border/50 pt-1 text-[10px] text-muted-foreground">
                <span className="shrink-0">{boxes} × ₹</span>
                {onRatesChange ? (
                  <input
                    type="number"
                    min={0}
                    step="1"
                    aria-label={`${f.label} per box rate`}
                    value={f.rateVal}
                    onChange={(e) => handleRateEdit(f.rateKey!, e.target.value)}
                    className="w-14 rounded border bg-background px-1.5 py-0.5 text-right text-[11px] font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
                  />
                ) : (
                  <strong className="text-foreground">{f.rateVal}</strong>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-muted-foreground">
          Allocated Total:{" "}
          <strong className={isMatched ? "text-emerald-700" : "text-amber-700"}>
            {rupee(allocatedTotal)}
          </strong>{" "}
          / {rupee(targetAmount)}
        </span>
        {!isMatched && (
          <span className="font-semibold text-amber-700">
            {diff > 0
              ? `Unallocated: ${rupee(diff)} — click "Split Remaining to Food" or adjust`
              : `Over-allocated by ${rupee(Math.abs(diff))} — adjust amounts`}
          </span>
        )}
      </div>

      {children && (
        <div className="mt-2.5 border-t border-primary/15 pt-2 text-xs">
          {children}
        </div>
      )}
    </div>
  );
}
