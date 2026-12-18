import { jsPDF } from "jspdf";
import {
  TFB_STICKER_PHONE,
  TFB_STICKER_TAGLINE,
  formatStickerGoalLabel,
  formatStickerIngredientsLine,
  formatStickerSlotLabel,
  isMealNonVeg,
} from "@/components/shared/StickerCard";
import { DAYS_OF_WEEK } from "./master-menu";
import { formatIngredientQty, type ScaledMeal } from "./scaling";
import type { MealSlot } from "./schedule";

export interface ClientQuotationPdfInput {
  customerName: string;
  phone: string;
  goal: string;
  dietPreference?: string;
  planType: "trial" | "package";
  durationDays: number;
  schedule: "mon_to_fri" | "mon_to_sat";
  meals: MealSlot[];
  scaledMenu: ScaledMeal[];
  subtotal: number;
  discountAmount: number;
  discountLabel?: string;
  finalTotalPrice: number;
  dailyTargets: {
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    calories: number;
  };
  weightProjection?: {
    summaryText: string;
    disclaimer: string;
  };
}

/**
 * Generates and downloads `The Fuel Box - [Customer Name] Quotation.pdf`.
 * STRICT RULE: Shows ONLY Overall Price (+ Discount only if > 0) and the 6-Day Menu.
 * NEVER exposes internal Food Cost, Box Cost, Profit, or Delivery Cost.
 */
export function downloadClientQuotationPdf(input: ClientQuotationPdfInput) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  let y = 48;

  // Header Banner
  doc.setFillColor(27, 67, 50);
  doc.rect(0, 0, pageW, 92, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("THE FUEL BOX", 40, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Personalized High-Protein Meal Subscription · Quotation", 40, 62);
  doc.text(`Generated: ${new Date().toLocaleDateString("en-IN")}`, pageW - 150, 42);

  y = 118;
  doc.setTextColor(25, 35, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Client & Plan Summary", 40, y);

  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Client: ${input.customerName}  |  Phone: ${input.phone}`, 40, y);
  y += 15;
  doc.text(
    `Goal: ${input.goal}${input.dietPreference ? `  |  Diet: ${input.dietPreference}` : ""}  |  Plan: ${input.planType === "trial" ? "Trial Plan" : "Package"} (${input.durationDays} Days · ${input.schedule === "mon_to_sat" ? "Mon–Sat" : "Mon–Fri"})`,
    40,
    y
  );
  y += 15;
  doc.text(
    `Selected Meals: ${input.meals.map((m) => `${m.meal} (${m.time})`).join(", ")}`,
    40,
    y
  );
  y += 15;
  doc.text(
    `Daily Macro Target: ${input.dailyTargets.protein}g Protein · ${input.dailyTargets.carbs}g Carbs · ${input.dailyTargets.fat}g Fat · ${input.dailyTargets.fiber}g Fiber · ${input.dailyTargets.calories} kcal`,
    40,
    y
  );
  if (input.weightProjection) {
    y += 15;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(27, 67, 50);
    doc.text(
      `Estimated 1-Month Projection: ${input.weightProjection.summaryText}`,
      40,
      y
    );
    y += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(95, 105, 100);
    doc.text(`Note: ${input.weightProjection.disclaimer}`, 40, y);
    doc.setFontSize(10);
    doc.setTextColor(25, 35, 30);
  }

  // Price Box (Client-facing ONLY)
  y += 22;
  doc.setFillColor(242, 248, 245);
  doc.setDrawColor(180, 210, 195);
  const priceBoxH = input.discountAmount > 0 ? 74 : 52;
  doc.roundedRect(40, y, pageW - 80, priceBoxH, 6, 6, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(27, 67, 50);
  if (input.discountAmount > 0) {
    doc.text(`Plan Price: Rs. ${input.subtotal.toLocaleString("en-IN")}`, 56, y + 22);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Discount${input.discountLabel ? ` (${input.discountLabel})` : ""}: -Rs. ${input.discountAmount.toLocaleString("en-IN")}`,
      56,
      y + 40
    );
    doc.setTextColor(27, 67, 50);
    doc.setFontSize(14);
    doc.text(
      `Final Quotation Price: Rs. ${input.finalTotalPrice.toLocaleString("en-IN")}`,
      56,
      y + 62
    );
  } else {
    doc.setFontSize(14);
    doc.text(
      `Total Quotation Price: Rs. ${input.finalTotalPrice.toLocaleString("en-IN")}`,
      56,
      y + 32
    );
  }

  y += priceBoxH + 24;
  doc.setTextColor(25, 35, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Your Personalized 6-Day Rotating Menu", 40, y);
  y += 14;

  const activeDays =
    input.schedule === "mon_to_fri" ? DAYS_OF_WEEK.slice(0, 5) : DAYS_OF_WEEK;

  for (const day of activeDays) {
    const dayMeals = input.scaledMenu.filter((m) => m.day === day);
    if (dayMeals.length === 0) continue;

    if (y > 720) {
      doc.addPage();
      y = 48;
    }

    doc.setFillColor(235, 243, 239);
    doc.rect(40, y, pageW - 80, 20, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(27, 67, 50);
    doc.text(day.toUpperCase(), 48, y + 14);
    y += 28;

    for (const m of dayMeals) {
      if (y > 750) {
        doc.addPage();
        y = 48;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(20, 25, 22);
      doc.text(
        `${m.mealLabel}: ${m.title}   (${m.scaledMacros.calories} kcal | P: ${m.scaledMacros.protein}g · C: ${m.scaledMacros.carbs}g · F: ${m.scaledMacros.fat}g)`,
        48,
        y
      );
      y += 13;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(80, 90, 85);
      const ingText = m.ingredients
        .map((i) => `${i.name} (${formatIngredientQty(i.scaledQty, i.unit)})`)
        .join(", ");
      const wrapped = doc.splitTextToSize(ingText, pageW - 104);
      doc.text(wrapped, 56, y);
      y += wrapped.length * 11 + 6;
    }
    y += 4;
  }

  const safeName = input.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";
  doc.save(`The Fuel Box - ${safeName} Quotation.pdf`);
}

export function downloadCustomerStickersPdf(params: {
  customerName: string;
  phone: string;
  goal?: string;
  scaledMenu: ScaledMeal[];
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const cardW = 252;
  const cardH = 252;
  const marginX = 34;
  const marginY = 20;
  const gapX = 23;
  const gapY = 14;

  const clientTitle = (params.customerName || "Customer").trim();
  const goalLabel = formatStickerGoalLabel(params.goal);

  params.scaledMenu.forEach((meal, idx) => {
    const slot = idx % 6;
    if (idx > 0 && slot === 0) doc.addPage();

    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Card white fill
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 6, 6, "F");

    // 1. Dark green brand header
    doc.setFillColor(25, 66, 44);
    doc.rect(x, y, cardW, 44, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.text("THE FUELBOX", x + cardW / 2, y + 15, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(202, 217, 204);
    doc.text(TFB_STICKER_TAGLINE, x + cardW / 2, y + 26, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(TFB_STICKER_PHONE, x + cardW / 2, y + 37, { align: "center" });

    // 2. Client name, goal, slot & FSSAI Veg/Non-Veg mark
    doc.setTextColor(27, 46, 34);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(clientTitle, x + 10, y + 58);

    const slotLabel = formatStickerSlotLabel(meal.meal);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(25, 66, 44);
    doc.text(slotLabel, x + cardW - 25, y + 58, { align: "right" });

    const nonVeg = isMealNonVeg(meal);
    if (nonVeg) {
      doc.setDrawColor(158, 42, 43);
      doc.setFillColor(158, 42, 43);
    } else {
      doc.setDrawColor(25, 107, 59);
      doc.setFillColor(25, 107, 59);
    }
    doc.setLineWidth(1);
    doc.rect(x + cardW - 20, y + 50, 9.5, 9.5, "S");
    doc.circle(x + cardW - 15.25, y + 54.75, 2.5, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(76, 95, 83);
    doc.text(`${goalLabel} · ${meal.day.toUpperCase()}`, x + 10, y + 70);
    if (params.phone && params.phone !== "—") {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(106, 124, 112);
      doc.text(params.phone, x + cardW - 10, y + 70, { align: "right" });
    }

    // 3. Sage Protein Highlight Strip
    doc.setFillColor(229, 238, 227);
    doc.rect(x, y + 76, cardW, 26, "F");
    const proteinStr = String(meal.scaledMacros.protein);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15.5);
    doc.setTextColor(25, 66, 44);
    doc.text(proteinStr, x + 10, y + 94);
    const pW = doc.getTextWidth(proteinStr);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(" g protein", x + 10 + pW + 2, y + 93);
    const unitW = doc.getTextWidth(" g protein");
    doc.setTextColor(156, 178, 161);
    doc.text("  |  ", x + 10 + pW + 2 + unitW, y + 93);
    const sepW = doc.getTextWidth("  |  ");
    doc.setFontSize(7);
    doc.setTextColor(74, 94, 81);
    doc.text("COOKED · PER BOX", x + 10 + pW + 2 + unitW + sepW, y + 93);

    // 4. Nutrition Table
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(25, 66, 44);
    doc.text("NUTRITION · COOKED", x + 10, y + 114);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(106, 124, 112);
    doc.text("per box", x + cardW - 10, y + 114, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(27, 46, 34);
    doc.text("CALORIES", x + 10, y + 130);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(`${meal.scaledMacros.calories} kcal`, x + cardW - 10, y + 130, {
      align: "right",
    });
    doc.setDrawColor(25, 66, 44);
    doc.setLineWidth(1);
    doc.line(x + 10, y + 134, x + cardW - 10, y + 134);

    const macroPairs: [string, string][] = [
      ["Protein", `${meal.scaledMacros.protein} g`],
      ["Carbs", `${meal.scaledMacros.carbs} g`],
      ["Fat", `${meal.scaledMacros.fat} g`],
      ["Fibre", `${meal.scaledMacros.fiber} g`],
    ];
    macroPairs.forEach(([lbl, val], mIdx) => {
      const ry = y + 147 + mIdx * 14.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(27, 46, 34);
      doc.text(lbl, x + 10, ry);
      doc.setFont("helvetica", "bold");
      doc.text(val, x + cardW - 10, ry, { align: "right" });
      if (mIdx < macroPairs.length - 1) {
        doc.setDrawColor(198, 211, 200);
        doc.setLineWidth(0.5);
        doc.setLineDashPattern([1.5, 1.5], 0);
        doc.line(x + 10, ry + 4, x + cardW - 10, ry + 4);
        doc.setLineDashPattern([], 0);
      }
    });

    // 5. Warm Cream Ingredients Footer
    doc.setFillColor(246, 247, 236);
    doc.rect(x, y + 198, cardW, cardH - 198, "F");
    doc.setDrawColor(59, 97, 73);
    doc.setLineWidth(0.8);
    doc.line(x, y + 198, x + cardW, y + 198);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(25, 66, 44);
    doc.text("INGREDIENTS · COOKED WEIGHT", x + 10, y + 209);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(27, 46, 34);
    const ingText = formatStickerIngredientsLine(meal);
    const wrapped = doc.splitTextToSize(ingText, cardW - 20);
    doc.text(wrapped.slice(0, 3), x + 10, y + 220);

    // Outer card border
    doc.setDrawColor(36, 76, 52);
    doc.setLineWidth(0.9);
    doc.roundedRect(x, y, cardW, cardH, 6, 6, "S");
  });

  const safeName =
    params.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";
  doc.save(`The Fuel Box - ${safeName} Stickers.pdf`);
}
