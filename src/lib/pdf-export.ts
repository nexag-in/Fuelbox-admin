import fontkit from "@pdf-lib/fontkit";
import { jsPDF } from "jspdf";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import {
  TFB_STICKER_PHONE,
  TFB_STICKER_TAGLINE,
  formatStickerGoalLabel,
  formatStickerIngredientsLine,
  formatStickerSlotLabel,
  isMealNonVeg,
} from "@/components/shared/StickerCard";
import type { ScaledMeal, ThreeTierPlanPrices } from "./scaling";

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

  // 3. Pricing Table Trial Column Header (22 DAYS & 26 DAYS stay fixed)
  const { trialDays, breakfast, lunch, dinner, all3Meals } = input.planMatrix;
  page8.drawRectangle({
    x: 215,
    y: 535,
    width: 98,
    height: 34,
    color: COLOR_FOREST,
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

  // 4. Pricing Table Values
  const priceRows: {
    y: number;
    maskY: number;
    maskH: number;
    maskW: number;
    bgColor: ReturnType<typeof rgb>;
    fontSize: number;
    vals: { trial: number; days22: number; days26: number };
  }[] = [
    {
      y: 492,
      maskY: 475,
      maskH: 42,
      maskW: 335,
      bgColor: COLOR_WHITE,
      fontSize: 13,
      vals: breakfast,
    },
    {
      y: 422,
      maskY: 405,
      maskH: 42,
      maskW: 335,
      bgColor: COLOR_WHITE,
      fontSize: 13,
      vals: lunch,
    },
    {
      y: 352,
      maskY: 335,
      maskH: 42,
      maskW: 335,
      bgColor: COLOR_WHITE,
      fontSize: 13,
      vals: dinner,
    },
    {
      y: 282,
      maskY: 267,
      maskH: 38,
      maskW: 332,
      bgColor: COLOR_CREAM,
      fontSize: 14,
      vals: all3Meals,
    },
  ];

  for (const r of priceRows) {
    page8.drawRectangle({
      x: 210,
      y: r.maskY,
      width: r.maskW,
      height: r.maskH,
      color: r.bgColor,
    });
    drawRightAligned(
      page8,
      formatInrAmount(r.vals.trial),
      300,
      r.y,
      serifBoldFont,
      r.fontSize,
      COLOR_FOREST
    );
    drawRightAligned(
      page8,
      formatInrAmount(r.vals.days22),
      420,
      r.y,
      serifBoldFont,
      r.fontSize,
      COLOR_FOREST
    );
    drawRightAligned(
      page8,
      formatInrAmount(r.vals.days26),
      537,
      r.y,
      serifBoldFont,
      r.fontSize,
      COLOR_FOREST
    );
  }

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
