import React from "react";
import type { MealType } from "@/lib/master-menu";
import type { ScaledMeal } from "@/lib/scaling";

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
  return meal.ingredients
    .filter((i) => i.unit === "included" || i.scaledQty > 0)
    .map((i) => {
      if (i.unit === "included") return i.name;
      if (i.unit === "pcs") return `${i.name} ${i.scaledQty}`;
      return `${i.name} ${i.scaledQty} g`;
    })
    .join(" · ");
}

export function StickerCard({
  customerName,
  phone,
  goal,
  meal,
}: {
  customerName: string;
  phone?: string;
  goal?: string;
  meal: ScaledMeal;
}) {
  const nonVeg = isMealNonVeg(meal);
  const slotLabel = formatStickerSlotLabel(meal.meal);
  const goalLabel = formatStickerGoalLabel(goal);
  const ingredientsLine = formatStickerIngredientsLine(meal);

  return (
    <div className="overflow-hidden rounded-xl border border-[#244c34]/35 bg-white font-serif shadow-sm">
      {/* Top Dark Green Brand Banner */}
      <div className="bg-[#19422c] px-4 py-3 text-center text-white">
        <div className="font-sans text-base font-medium tracking-[0.2em]">
          THE FUELBOX
        </div>
        <div className="mt-0.5 text-[9.5px] italic tracking-[0.22em] text-[#cad9cc]">
          {TFB_STICKER_TAGLINE}
        </div>
        <div className="mt-1 font-sans text-xs font-bold tracking-[0.08em]">
          {TFB_STICKER_PHONE}
        </div>
      </div>

      {/* Client Name, Goal, Meal Time & Veg/Non-Veg Symbol */}
      <div className="px-4 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate font-sans text-base font-bold text-[#1b2e22]">
            {customerName || "Customer"}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[11px] font-medium italic tracking-[0.18em] text-[#19422c]">
              {slotLabel}
            </span>
            <span
              title={nonVeg ? "Non-Veg / Egg" : "Pure Veg"}
              className={`flex h-4 w-4 items-center justify-center rounded-[2px] border-[1.5px] ${
                nonVeg ? "border-[#9e2a2b]" : "border-[#196b3b]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  nonVeg ? "bg-[#9e2a2b]" : "bg-[#196b3b]"
                }`}
              />
            </span>
          </div>
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] font-semibold italic tracking-[0.16em] text-[#4c5f53]">
          <span>
            {goalLabel} · {meal.day.toUpperCase()}
          </span>
          {phone && phone !== "—" && (
            <span className="font-sans not-italic tracking-normal text-[#6a7c70]">
              {phone}
            </span>
          )}
        </div>
      </div>

      {/* Protein Highlight Strip */}
      <div className="flex flex-wrap items-baseline gap-2 bg-[#e5eee3] px-4 py-2">
        <span className="text-2xl font-bold leading-none text-[#19422c]">
          {meal.scaledMacros.protein}
        </span>
        <span className="text-xs italic text-[#19422c]">g protein</span>
        <span className="text-[#9cb2a1]">|</span>
        <span className="text-[10px] italic tracking-[0.14em] text-[#4a5e51]">
          COOKED · PER BOX
        </span>
      </div>

      {/* Nutrition Table */}
      <div className="px-4 py-2.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-bold italic tracking-[0.14em] text-[#19422c]">
            NUTRITION · COOKED
          </span>
          <span className="italic text-[#6a7c70]">per box</span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between border-b-[1.5px] border-[#19422c] pb-1.5">
          <span className="font-sans text-[11px] font-medium tracking-[0.14em] text-[#1b2e22]">
            CALORIES
          </span>
          <span className="text-base font-bold italic text-[#1b2e22]">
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
              <span className="italic">{label}</span>
              <span className="font-sans font-bold italic">{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Ingredients Strip */}
      <div className="border-t border-[#3b6149] bg-[#f6f7ec] px-4 py-2.5">
        <div className="text-[10px] font-bold italic tracking-[0.14em] text-[#19422c]">
          INGREDIENTS · COOKED WEIGHT
        </div>
        <div className="mt-1 text-xs font-medium italic leading-relaxed text-[#1b2e22]">
          {ingredientsLine}
        </div>
      </div>
    </div>
  );
}
