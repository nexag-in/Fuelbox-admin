import React from "react";
import fuelboxLogo from "@/assets/sticker-logo.png";
import { getDisplayIngredients, type MealType } from "@/lib/master-menu";
import type { ScaledMeal } from "@/lib/scaling";
import { slotBoxCount, type MealSlot, type Schedule } from "@/lib/schedule";

export const TFB_STICKER_PHONE = "+91 78100 29931";
export const TFB_STICKER_TAGLINE = "FUEL YOUR DECISION";

export function formatStickerSlotLabel(meal: MealType): string {
  switch (meal) {
    case "breakfast":
      return "MORNING";
    case "lunch":
      return "LUNCH";
    case "dinner":
      return "DINNER";
  }
}

export function formatStickerGoalLabel(goal?: string): string {
  if (!goal) return "BALANCED FUEL";
  const g = goal.trim().toUpperCase();
  if (g === "WEIGHT GAIN") return "MUSCLE GAIN";
  return g;
}

export function isMealNonVeg(meal: ScaledMeal): boolean {
  return meal.ingredients.some(
    (ing) =>
      ing.rawMaterialKey === "Chicken" ||
      ing.rawMaterialKey === "Egg" ||
      /\b(chicken|egg|eggs|mutton|fish|prawn)\b/i.test(ing.name)
  );
}

export function formatStickerIngredientsLine(meal: ScaledMeal): string {
  return getDisplayIngredients(meal.ingredients)
    .map((i) => {
      const label = i.stickerName || i.raw.stickerName || i.name;
      if (
        i.hideWeightOnSticker ||
        i.raw.hideWeightOnSticker ||
        label.toLowerCase() === "fruits" ||
        label.toLowerCase() === "fresh fruits"
      ) {
        return label;
      }
      if (i.unit === "pcs") return `${label} ${i.qty}`;
      return `${label} ${i.qty}g`;
    })
    .join(" · ");
}

export function expandMenuForPerBoxStickers(
  scaledMenu: ScaledMeal[],
  meals?: MealSlot[] | null,
  mealBoxCounts?: Partial<Record<MealType, number>>,
  schedule?: Schedule
): { meal: ScaledMeal; boxNumber?: number; boxTotal?: number }[] {
  const out: { meal: ScaledMeal; boxNumber?: number; boxTotal?: number }[] = [];
  const filteredMenu =
    schedule === "mon_to_fri"
      ? scaledMenu.filter((m) => m.day !== "Saturday")
      : scaledMenu;
  for (const m of filteredMenu) {
    const fromSlot = meals?.find((s) => s.meal.toLowerCase() === m.meal);
    const count =
      mealBoxCounts?.[m.meal] != null
        ? Math.max(1, Math.round(Number(mealBoxCounts[m.meal])))
        : slotBoxCount(fromSlot);
    if (count <= 1) {
      out.push({ meal: m });
    } else {
      for (let i = 1; i <= count; i++) {
        out.push({ meal: m, boxNumber: i, boxTotal: count });
      }
    }
  }
  return out;
}

export function StickerCard({
  customerName,
  goal,
  meal,
  boxNumber,
  boxTotal,
}: {
  customerName: string;
  phone?: string;
  goal?: string;
  meal: ScaledMeal;
  boxNumber?: number;
  boxTotal?: number;
}) {
  const slotLabel = formatStickerSlotLabel(meal.meal);
  const slotDisplay =
    boxTotal && boxTotal > 1 && boxNumber
      ? `${slotLabel} · BOX ${boxNumber}/${boxTotal}`
      : slotLabel;
  const goalLabel = formatStickerGoalLabel(goal);
  const ingredientsLine = formatStickerIngredientsLine(meal);

  return (
    <div className="overflow-hidden rounded-xl border border-[#244c34]/35 bg-white font-sans shadow-sm">
      {/* Top Dark Green Brand Banner with Top-Left Logo */}
      <div className="bg-[#19422c] px-3.5 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#efebe0] p-0.5 shadow-xs">
            <img
              src={fuelboxLogo}
              alt="The FuelBox"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1 pr-8 text-center">
            <div className="text-base font-bold tracking-[0.2em]">
              THE FUELBOX
            </div>
            <div className="mt-0.5 text-[9.5px] font-medium tracking-[0.22em] text-[#cad9cc]">
              {TFB_STICKER_TAGLINE}
            </div>
            <div className="mt-1 text-xs font-bold tracking-[0.08em]">
              {TFB_STICKER_PHONE}
            </div>
          </div>
        </div>
      </div>

      {/* Client Name, Goal, Meal Time & Green Indicator */}
      <div className="px-4 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate text-base font-bold text-[#1b2e22]">
            {customerName || "Customer"}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[11px] font-semibold tracking-[0.18em] text-[#19422c]">
              {slotDisplay}
            </span>
            <span
              title="The FuelBox Meal"
              className="flex h-4 w-4 items-center justify-center rounded-[2px] border-[1.5px] border-[#196b3b]"
            >
              <span className="h-2 w-2 rounded-full bg-[#196b3b]" />
            </span>
          </div>
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] font-semibold tracking-[0.14em] text-[#4c5f53]">
          <span>
            {goalLabel} · {meal.day.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Protein Highlight Strip */}
      <div className="flex flex-wrap items-baseline gap-2 bg-[#e5eee3] px-4 py-2">
        <span className="text-2xl font-bold leading-none text-[#19422c]">
          {meal.scaledMacros.protein}
        </span>
        <span className="text-xs font-medium text-[#19422c]">g protein</span>
        <span className="text-[#9cb2a1]">|</span>
        <span className="text-[10px] font-medium tracking-[0.12em] text-[#4a5e51]">
          COOKED · PER BOX
        </span>
      </div>

      {/* Nutrition Table */}
      <div className="px-4 py-2.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-bold tracking-[0.14em] text-[#19422c]">
            NUTRITION · COOKED
          </span>
          <span className="text-[#6a7c70]">per box</span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between border-b-[1.5px] border-[#19422c] pb-1.5">
          <span className="text-[11px] font-medium tracking-[0.14em] text-[#1b2e22]">
            CALORIES
          </span>
          <span className="text-base font-bold text-[#1b2e22]">
            {meal.scaledMacros.calories} kcal
          </span>
        </div>

        <div className="divide-y divide-dotted divide-[#c6d3c8] text-xs">
          {[
            ["Protein", `${meal.scaledMacros.protein} g`],
            ["Carbs", `${meal.scaledMacros.carbs} g`],
            ["Fat", `${meal.scaledMacros.fat} g`],
            ["Fibre", `${meal.scaledMacros.fiber} g`],
          ].map(([label, val]) => (
            <div
              key={label}
              className="flex items-center justify-between py-1 text-[#1b2e22]"
            >
              <span className="font-normal">{label}</span>
              <span className="font-bold">{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Ingredients Strip */}
      <div className="border-t border-[#3b6149] bg-[#f6f7ec] px-4 py-2.5">
        <div className="text-[10px] font-bold tracking-[0.14em] text-[#19422c]">
          INGREDIENTS · COOKED WEIGHT
        </div>
        <div className="mt-1 text-xs font-normal leading-relaxed text-[#1b2e22]">
          {ingredientsLine}
        </div>
      </div>
    </div>
  );
}
