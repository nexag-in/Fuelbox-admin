import fontkit from "@pdf-lib/fontkit";
import { jsPDF } from "jspdf";
import fuelboxLogoUrl from "@/assets/sticker-logo.png";
import {
  PDFDocument,
  appendBezierCurve,
  closePath,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingRgbColor,
  type PDFPage,
  type PDFFont,
} from "pdf-lib";
import {
  TFB_STICKER_PHONE,
  TFB_STICKER_TAGLINE,
  expandMenuForPerBoxStickers,
  formatStickerGoalLabel,
  formatStickerIngredientsLine,
  formatStickerSlotLabel,
} from "@/components/shared/StickerCard";
import type { MealType } from "./master-menu";
import type { ScaledMeal, ThreeTierPlanPrices } from "./scaling";
import type { MealSlot, Schedule } from "./schedule";

export interface ClientQuotationPdfInput {
  customerName: string;
  age: number;
  heightCm: number;
  weightKg: number;
  phone: string;
  address: string;
  location: string;
  goal: string;
  dietPreference: string;
  selectedMeals?: MealType[];
  planMatrix: ThreeTierPlanPrices;
}

export interface QuotationPdfTemplateAssets {
  templatePdfBytes: ArrayBuffer | Uint8Array;
  sansRegularBytes: ArrayBuffer | Uint8Array;
  sansBoldBytes: ArrayBuffer | Uint8Array;
  serifBoldBytes: ArrayBuffer | Uint8Array;
}

const P2_SCALE = 0.919629;
const P2_HEIGHT = 842;

const COLOR_FOREST = rgb(0.109804, 0.227451, 0.172549);
const COLOR_GOLD = rgb(0.788235, 0.635294, 0.294118);
const COLOR_CREAM = rgb(0.941176, 0.921569, 0.882353);
const COLOR_WHITE = rgb(1, 1, 1);
const COLOR_INPUT_BG = rgb(0.941, 0.953, 1);
const COLOR_INPUT_TEXT = rgb(0.35, 0.35, 0.38);
const COLOR_ROW_SUB = rgb(0.45, 0.45, 0.4);
const COLOR_DIVIDER = rgb(0.88, 0.9, 0.88);

function drawRoundedRectPdf(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  colorRgb: [number, number, number],
  topOnly = false
) {
  const x0 = x;
  const y0 = y;
  const x1 = x + width;
  const y1 = y + height;
  const r = Math.min(radius, width / 2, height / 2);
  const c = r * 0.55228475;

  if (topOnly) {
    page.pushOperators(
      pushGraphicsState(),
      setFillingRgbColor(colorRgb[0], colorRgb[1], colorRgb[2]),
      moveTo(x0, y0),
      lineTo(x1, y0),
      lineTo(x1, y1 - r),
      appendBezierCurve(x1, y1 - r + c, x1 - r + c, y1, x1 - r, y1),
      lineTo(x0 + r, y1),
      appendBezierCurve(x0 + r - c, y1, x0, y1 - r + c, x0, y1 - r),
      lineTo(x0, y0),
      closePath(),
      fill(),
      popGraphicsState()
    );
    return;
  }

  page.pushOperators(
    pushGraphicsState(),
    setFillingRgbColor(colorRgb[0], colorRgb[1], colorRgb[2]),
    moveTo(x0 + r, y0),
    lineTo(x1 - r, y0),
    appendBezierCurve(x1 - r + c, y0, x1, y0 + r - c, x1, y0 + r),
    lineTo(x1, y1 - r),
    appendBezierCurve(x1, y1 - r + c, x1 - r + c, y1, x1 - r, y1),
    lineTo(x0 + r, y1),
    appendBezierCurve(x0 + r - c, y1, x0, y1 - r + c, x0, y1 - r),
    lineTo(x0, y0 + r),
    appendBezierCurve(x0, y0 + r - c, x0 + r - c, y0, x0 + r, y0),
    closePath(),
    fill(),
    popGraphicsState()
  );
}

function formatInrAmount(n: number): string {
  return `₹${Math.max(0, Math.round(n)).toLocaleString("en-IN")}`;
}

function drawRightAligned(
  page: ReturnType<PDFDocument["getPage"]>,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>
) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: rightX - w,
    y,
    size,
    font,
    color,
  });
}

function fitFontSize(
  text: string,
  font: PDFFont,
  maxSize: number,
  minSize: number,
  maxWidth: number
): number {
  let size = maxSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 0.5;
  }
  return size;
}

async function fetchPublicAsset(urlPath: string): Promise<ArrayBuffer> {
  const res = await fetch(encodeURI(urlPath));
  if (!res.ok) {
    throw new Error(`Could not load template asset: ${urlPath} (${res.status})`);
  }
  return res.arrayBuffer();
}

/**
 * Loads `FuelBox_Quotation_updated (3).pdf` and modifies ONLY Page 2 & Page 8.
 * Pages 1, 3, 4, 5, 6, 7, 9, 10, 11, and 12 remain 100% untouched.
 */
export async function generateClientQuotationPdfBytes(
  input: ClientQuotationPdfInput,
  providedAssets?: QuotationPdfTemplateAssets
): Promise<Uint8Array> {
  const assets: QuotationPdfTemplateAssets = providedAssets ?? {
    templatePdfBytes: await fetchPublicAsset(
      "/templates/FuelBox_Quotation_updated (3).pdf"
    ),
    sansRegularBytes: await fetchPublicAsset("/fonts/DejaVuSans.ttf"),
    sansBoldBytes: await fetchPublicAsset("/fonts/DejaVuSans-Bold.ttf"),
    serifBoldBytes: await fetchPublicAsset("/fonts/DejaVuSerif-Bold.ttf"),
  };

  const pdfDoc = await PDFDocument.load(assets.templatePdfBytes);
  pdfDoc.registerFontkit(fontkit);

  const sansFont = await pdfDoc.embedFont(assets.sansRegularBytes);
  const sansBoldFont = await pdfDoc.embedFont(assets.sansBoldBytes);
  const serifBoldFont = await pdfDoc.embedFont(assets.serifBoldBytes);

  const clientName = input.customerName.trim() || "Valued Client";
  const ageStr = String(Math.round(input.age || 25));
  const heightStr = String(Math.round(input.heightCm || 170));
  const weightStr = String(Math.round(input.weightKg || 70));
  const phoneStr = input.phone.trim();
  const locationStr = input.location.trim() || "Coimbatore";
  const addressStr = input.address.trim();

  // ==================== PAGE 2: CLIENT DETAILS ====================
  const page2 = pdfDoc.getPage(1);
  const p2x = (px: number) => px * P2_SCALE;
  const p2y = (py: number) => P2_HEIGHT + py * P2_SCALE;

  const maskAndFillP2Box = (
    boxLeft: number,
    boxBottom: number,
    boxWidth: number,
    boxHeight: number,
    textX: number,
    textBaselinePy: number,
    value: string
  ) => {
    page2.drawRectangle({
      x: p2x(boxLeft + 0.5),
      y: p2y(boxBottom + 0.5),
      width: (boxWidth - 1) * P2_SCALE,
      height: (boxHeight - 1) * P2_SCALE,
      color: COLOR_INPUT_BG,
    });
    if (!value) return;
    const maxW = (boxWidth - 10) * P2_SCALE;
    const sz = fitFontSize(value, sansFont, 11.5 * P2_SCALE, 8 * P2_SCALE, maxW);
    page2.drawText(value, {
      x: p2x(textX),
      y: p2y(textBaselinePy),
      size: sz,
      font: sansFont,
      color: COLOR_INPUT_TEXT,
    });
  };

  maskAndFillP2Box(58, -310, 532, 27, 60, -301, clientName);
  maskAndFillP2Box(58, -367, 166, 27, 60, -358, ageStr);
  maskAndFillP2Box(241, -367, 166, 27, 243, -358, heightStr);
  maskAndFillP2Box(424, -367, 166, 27, 426, -358, weightStr);
  maskAndFillP2Box(58, -429, 258, 27, 60, -420, phoneStr);
  maskAndFillP2Box(332, -429, 258, 27, 334, -420, locationStr);
  maskAndFillP2Box(58, -490, 532, 27, 60, -481, addressStr);

  // Clear ALL 4 Goal checkboxes + both Plan Selected checkboxes first
  const goalBoxes = [
    { key: "weight_loss", x: 58, y: -658 },
    { key: "weight_gain", x: 325, y: -658 },
    { key: "muscle_gain", x: 58, y: -691 },
    { key: "maintenance", x: 325, y: -691 },
  ] as const;

  for (const box of [...goalBoxes, { key: "t", x: 58, y: -755 }, { key: "p", x: 236, y: -755 }]) {
    page2.drawRectangle({
      x: p2x(box.x + 1.4),
      y: p2y(box.y + 1.4),
      width: 14.2 * P2_SCALE,
      height: 14.2 * P2_SCALE,
      color: COLOR_INPUT_BG,
    });
  }

  const normGoal = input.goal.trim().toLowerCase();
  const activeGoalKey =
    normGoal === "weight loss"
      ? "weight_loss"
      : normGoal === "weight gain"
        ? "weight_gain"
        : normGoal === "muscle gain"
          ? "muscle_gain"
          : "maintenance";

  const selectedGoalBox = goalBoxes.find((g) => g.key === activeGoalKey);
  if (selectedGoalBox) {
    const gx = selectedGoalBox.x;
    const gy = selectedGoalBox.y;
    page2.drawLine({
      start: { x: p2x(gx + 4), y: p2y(gy + 8) },
      end: { x: p2x(gx + 7), y: p2y(gy + 5) },
      thickness: 2 * P2_SCALE,
      color: COLOR_FOREST,
    });
    page2.drawLine({
      start: { x: p2x(gx + 7), y: p2y(gy + 5) },
      end: { x: p2x(gx + 13), y: p2y(gy + 12) },
      thickness: 2 * P2_SCALE,
      color: COLOR_FOREST,
    });
  }

  // ==================== PAGE 8: YOUR QUOTATION ====================
  const page8 = pdfDoc.getPage(7);

  // 1. Prepared For: [Client Name]
  page8.drawRectangle({
    x: 54,
    y: 642,
    width: 260,
    height: 34,
    color: COLOR_FOREST,
  });
  const nameSize = fitFontSize(clientName, serifBoldFont, 20, 12, 250);
  page8.drawText(clientName, {
    x: 57,
    y: 655,
    size: nameSize,
    font: serifBoldFont,
    color: COLOR_CREAM,
  });

  // 2. Right-aligned Client Metadata Lines
  page8.drawRectangle({
    x: 315,
    y: 626,
    width: 228,
    height: 66,
    color: COLOR_FOREST,
  });
  const displayGoal =
    input.goal === "Healthy Meal" ? "Maintenance Diet" : input.goal;
  drawRightAligned(
    page8,
    `${displayGoal} · Age ${ageStr}`,
    538,
    678,
    sansFont,
    9,
    COLOR_CREAM
  );
  drawRightAligned(
    page8,
    `${heightStr} cm · ${weightStr} kg`,
    538,
    657.3,
    sansFont,
    9,
    COLOR_CREAM
  );
  drawRightAligned(
    page8,
    `${input.dietPreference} · ${locationStr}`,
    538,
    637.6,
    sansFont,
    9,
    COLOR_CREAM
  );

  // 3. Conditional Pricing Table (Show ONLY checked meal slots, shifted cleanly upward)
  const { trialDays, breakfast, lunch, dinner } = input.planMatrix;
  const canonicalOrder: MealType[] = ["breakfast", "lunch", "dinner"];
  const rawSelection =
    input.selectedMeals && input.selectedMeals.length > 0
      ? input.selectedMeals
      : input.planMatrix.selectedMeals && input.planMatrix.selectedMeals.length > 0
        ? input.planMatrix.selectedMeals
        : canonicalOrder;
  const activeMeals = canonicalOrder.filter((m) => rawSelection.includes(m));

  // Update header subtitle below "Your Quotation" when fewer than 3 meals are selected
  if (activeMeals.length < 3) {
    page8.drawRectangle({
      x: 38,
      y: 763,
      width: 320,
      height: 18,
      color: COLOR_FOREST,
    });
    page8.drawText("Selected meals, priced per plan length", {
      x: 40,
      y: 770,
      size: 9,
      font: sansFont,
      color: COLOR_CREAM,
    });
  }

  // Cleanly mask the ENTIRE original pricing table card region (40..555, 251..575) with page cream bg
  page8.drawRectangle({
    x: 38,
    y: 249,
    width: 519,
    height: 328,
    color: COLOR_CREAM,
  });

  const mealMeta: Record<
    MealType,
    { label: string; subtitle: string; vals: { trial: number; days22: number; days26: number } }
  > = {
    breakfast: {
      label: "Breakfast",
      subtitle: "Delivered 8 - 9 AM",
      vals: breakfast,
    },
    lunch: {
      label: "Lunch",
      subtitle: "Delivered 1 - 2 PM",
      vals: lunch,
    },
    dinner: {
      label: "Dinner",
      subtitle: "Delivered 8 - 9 PM",
      vals: dinner,
    },
  };

  const cardTop = 575;
  const headerBottom = 531;
  const lastTitleY = 498 - (activeMeals.length - 1) * 70;
  const pillTop = lastTitleY - 43;
  const pillBottom = pillTop - 58;
  const cardBottom = pillBottom - 6;

  // White rounded outer pricing card sized tightly to visible rows
  drawRoundedRectPdf(
    page8,
    40,
    cardBottom,
    515,
    cardTop - cardBottom,
    14,
    [1, 1, 1],
    false
  );

  // Forest green table header with rounded top corners & square bottom
  drawRoundedRectPdf(
    page8,
    40,
    headerBottom,
    515,
    cardTop - headerBottom,
    14,
    [0.109804, 0.227451, 0.172549],
    true
  );

  // Table header column labels
  page8.drawText("MEAL", {
    x: 58,
    y: 549,
    size: 8.5,
    font: sansBoldFont,
    color: COLOR_GOLD,
  });
  drawRightAligned(
    page8,
    `${trialDays}-DAY TRIAL`,
    300,
    554,
    sansBoldFont,
    8.5,
    COLOR_GOLD
  );
  drawRightAligned(
    page8,
    `${trialDays} ${trialDays === 1 ? "day" : "days"}`,
    300,
    541,
    sansFont,
    7,
    COLOR_CREAM
  );
  drawRightAligned(page8, "22 DAYS", 420, 554, sansBoldFont, 8.5, COLOR_GOLD);
  drawRightAligned(page8, "Mon to Fri", 420, 541, sansFont, 7, COLOR_CREAM);
  drawRightAligned(page8, "26 DAYS", 537, 554, sansBoldFont, 8.5, COLOR_GOLD);
  drawRightAligned(page8, "Mon to Sat", 537, 541, sansFont, 7, COLOR_CREAM);

  // Render ONLY checked meal rows, cleanly stacked upward
  activeMeals.forEach((mealKey, idx) => {
    const info = mealMeta[mealKey];
    const titleY = 498 - idx * 70;
    const subY = titleY - 15;
    const priceY = titleY - 6;

    page8.drawText(info.label, {
      x: 58,
      y: titleY,
      size: 12,
      font: sansBoldFont,
      color: COLOR_FOREST,
    });
    page8.drawText(info.subtitle, {
      x: 58,
      y: subY,
      size: 8,
      font: sansFont,
      color: COLOR_ROW_SUB,
    });
    drawRightAligned(
      page8,
      formatInrAmount(info.vals.trial),
      300,
      priceY,
      serifBoldFont,
      13,
      COLOR_FOREST
    );
    drawRightAligned(
      page8,
      formatInrAmount(info.vals.days22),
      420,
      priceY,
      serifBoldFont,
      13,
      COLOR_FOREST
    );
    drawRightAligned(
      page8,
      formatInrAmount(info.vals.days26),
      537,
      priceY,
      serifBoldFont,
      13,
      COLOR_FOREST
    );

    if (idx < activeMeals.length - 1) {
      const dividerY = titleY - 37;
      page8.drawLine({
        start: { x: 58, y: dividerY },
        end: { x: 537, y: dividerY },
        thickness: 1,
        color: COLOR_DIVIDER,
      });
    }
  });

  // Recalculate Total row across ONLY the selected meal slots
  const totalTrial = activeMeals.reduce((s, m) => s + mealMeta[m].vals.trial, 0);
  const total22 = activeMeals.reduce((s, m) => s + mealMeta[m].vals.days22, 0);
  const total26 = activeMeals.reduce((s, m) => s + mealMeta[m].vals.days26, 0);

  const selectedLabels = activeMeals.map((m) => mealMeta[m].label);
  const totalTitle =
    activeMeals.length === 3
      ? "All 3 Meals"
      : `Total (${selectedLabels.join(" + ")})`;
  const totalSubtitle =
    activeMeals.length === 3
      ? "Breakfast + Lunch + Dinner"
      : `${activeMeals.length} Selected ${activeMeals.length === 1 ? "Meal" : "Meals"}`;

  // Cream rounded summary total pill directly below last visible meal row
  drawRoundedRectPdf(
    page8,
    48,
    pillBottom,
    499,
    pillTop - pillBottom,
    10,
    [0.941176, 0.921569, 0.882353],
    false
  );

  page8.drawText(totalTitle, {
    x: 58,
    y: pillTop - 27,
    size: 12,
    font: sansBoldFont,
    color: COLOR_FOREST,
  });
  page8.drawText(totalSubtitle, {
    x: 58,
    y: pillTop - 42,
    size: 8,
    font: sansFont,
    color: COLOR_ROW_SUB,
  });
  drawRightAligned(
    page8,
    formatInrAmount(totalTrial),
    300,
    pillTop - 33,
    serifBoldFont,
    14,
    COLOR_FOREST
  );
  drawRightAligned(
    page8,
    formatInrAmount(total22),
    420,
    pillTop - 33,
    serifBoldFont,
    14,
    COLOR_FOREST
  );
  drawRightAligned(
    page8,
    formatInrAmount(total26),
    537,
    pillTop - 33,
    serifBoldFont,
    14,
    COLOR_FOREST
  );

  return pdfDoc.save();
}

/**
 * Generates and downloads `The Fuel Box - [Client Name] Quotation.pdf` from the 12-page master template.
 */
export async function downloadClientQuotationPdf(
  input: ClientQuotationPdfInput
) {
  const bytes = await generateClientQuotationPdfBytes(input);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const safeName =
    input.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";

  const link = document.createElement("a");
  link.href = url;
  link.download = `The Fuel Box - ${safeName} Quotation.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateCustomerStickersPdfBytes(params: {
  customerName: string;
  phone?: string;
  goal?: string;
  scaledMenu: ScaledMeal[];
  meals?: MealSlot[];
  mealBoxCounts?: Partial<Record<MealType, number>>;
  schedule?: Schedule;
}): Promise<Uint8Array> {
  const logoImg = await loadHtmlImage(fuelboxLogoUrl);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const cardW = 252;
  const cardH = 252;
  const marginX = 34;
  const marginY = 20;
  const gapX = 23;
  const gapY = 14;

  const clientTitle = (params.customerName || "Customer").trim();
  const goalLabel = formatStickerGoalLabel(params.goal);
  const expanded = expandMenuForPerBoxStickers(
    params.scaledMenu,
    params.meals,
    params.mealBoxCounts,
    params.schedule
  );

  expanded.forEach(({ meal, boxNumber, boxTotal }, idx) => {
    const slot = idx % 6;
    if (idx > 0 && slot === 0) doc.addPage();

    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Card white fill
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 6, 6, "F");

    // 1. Dark green brand header with top-left FuelBox logo
    doc.setFillColor(25, 66, 44);
    doc.rect(x, y, cardW, 44, "F");

    if (logoImg) {
      doc.setFillColor(239, 235, 224);
      doc.roundedRect(x + 8, y + 7, 30, 30, 3, 3, "F");
      doc.addImage(logoImg, "PNG", x + 9, y + 8, 28, 28);
    }

    const headerCenterX = logoImg ? x + cardW / 2 + 12 : x + cardW / 2;
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.text("THE FUELBOX", headerCenterX, y + 15, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(202, 217, 204);
    doc.text(TFB_STICKER_TAGLINE, headerCenterX, y + 26, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(TFB_STICKER_PHONE, headerCenterX, y + 37, { align: "center" });

    // 2. Client name, goal, slot & Green dot/box indicator (customer phone removed)
    doc.setTextColor(27, 46, 34);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(clientTitle, x + 10, y + 58);

    const slotLabel = formatStickerSlotLabel(meal.meal);
    const slotText =
      boxTotal && boxTotal > 1 && boxNumber
        ? `${slotLabel} · BOX ${boxNumber}/${boxTotal}`
        : slotLabel;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(boxTotal && boxTotal > 1 ? 7 : 8);
    doc.setTextColor(25, 66, 44);
    doc.text(slotText, x + cardW - 25, y + 58, { align: "right" });

    doc.setDrawColor(25, 107, 59);
    doc.setFillColor(25, 107, 59);
    doc.setLineWidth(1);
    doc.rect(x + cardW - 20, y + 50, 9.5, 9.5, "S");
    doc.circle(x + cardW - 15.25, y + 54.75, 2.5, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(76, 95, 83);
    doc.text(`${goalLabel} · ${meal.day.toUpperCase()}`, x + 10, y + 70);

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

  return new Uint8Array(doc.output("arraybuffer"));
}

export async function downloadCustomerStickersPdf(params: {
  customerName: string;
  phone?: string;
  goal?: string;
  scaledMenu: ScaledMeal[];
  meals?: MealSlot[];
  mealBoxCounts?: Partial<Record<MealType, number>>;
  schedule?: Schedule;
}) {
  const bytes = await generateCustomerStickersPdfBytes(params);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const safeName =
    params.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";
  const link = document.createElement("a");
  link.href = url;
  link.download = `The Fuel Box - ${safeName} Stickers.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Combines the 12-page Client Quotation PDF AND the client's Meal Stickers into ONE single PDF download.
 */
export async function downloadClientQuotationWithStickersPdf(
  params: ClientQuotationPdfInput & {
    scaledMenu: ScaledMeal[];
    meals?: MealSlot[];
    mealBoxCounts?: Partial<Record<MealType, number>>;
    schedule?: Schedule;
  }
) {
  const [quotationBytes, stickersBytes] = await Promise.all([
    generateClientQuotationPdfBytes(params),
    generateCustomerStickersPdfBytes({
      customerName: params.customerName,
      phone: params.phone,
      goal: params.goal,
      scaledMenu: params.scaledMenu,
      meals: params.meals,
      mealBoxCounts: params.mealBoxCounts,
      schedule: params.schedule,
    }),
  ]);

  const mergedPdf = await PDFDocument.load(quotationBytes);
  const stickersPdf = await PDFDocument.load(stickersBytes);
  const stickerPages = await mergedPdf.copyPages(
    stickersPdf,
    stickersPdf.getPageIndices()
  );
  for (const page of stickerPages) {
    mergedPdf.addPage(page);
  }

  const finalBytes = await mergedPdf.save();
  const copy = new Uint8Array(finalBytes.byteLength);
  copy.set(finalBytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const safeName =
    params.customerName.trim().replace(/[\\/:*?"<>|]/g, "") || "Customer";

  const link = document.createElement("a");
  link.href = url;
  link.download = `The Fuel Box - ${safeName} Quotation & Stickers.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
