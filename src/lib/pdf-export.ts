import { jsPDF } from "jspdf";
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
  scaledMenu: ScaledMeal[];
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const cardW = 250;
  const cardH = 220;
  const marginX = 36;
  const marginY = 36;
  const gap = 22;

  params.scaledMenu.forEach((meal, idx) => {
    const slot = idx % 6;
    if (idx > 0 && slot === 0) doc.addPage();

    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = marginX + col * (cardW + gap);
    const y = marginY + row * (cardH + gap);

    doc.setDrawColor(45, 106, 79);
    doc.setLineWidth(1.2);
    doc.roundedRect(x, y, cardW, cardH, 8, 8, "S");

    doc.setFillColor(27, 67, 50);
    doc.rect(x, y, cardW, 30, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("THE FUEL BOX", x + 10, y + 19);
    doc.setFontSize(8.5);
    doc.text(`${meal.day} · ${meal.mealLabel}`, x + cardW - 10, y + 19, { align: "right" });

    doc.setTextColor(20, 30, 25);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`${params.customerName} (${params.phone})`, x + 10, y + 46);

    doc.setFontSize(9.5);
    doc.setTextColor(45, 106, 79);
    doc.text(meal.title, x + 10, y + 62);

    doc.setFillColor(240, 247, 243);
    doc.rect(x + 10, y + 70, cardW - 20, 24, "F");
    doc.setTextColor(30, 40, 35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(
      `${meal.scaledMacros.calories} kcal  |  P: ${meal.scaledMacros.protein}g  |  C: ${meal.scaledMacros.carbs}g  |  F: ${meal.scaledMacros.fat}g`,
      x + 15,
      y + 85
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(55, 65, 60);
    let iy = y + 108;
    for (const ing of meal.ingredients) {
      if (iy > y + cardH - 12) break;
      doc.text(
        `• ${ing.name}: ${formatIngredientQty(ing.scaledQty, ing.unit)}`,
        x + 12,
        iy
      );
      iy += 13;
    }
  });

  const safeName = params.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";
  doc.save(`The Fuel Box - ${safeName} Stickers.pdf`);
}
