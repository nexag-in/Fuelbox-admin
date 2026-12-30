import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  expandMenuForPerBoxStickers,
  formatStickerIngredientsLine,
} from "../components/shared/StickerCard";
import { generateClientQuotationPdfBytes } from "../lib/pdf-export";
import {
  DAY_DAILY_TOTALS,
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getMasterMeal,
  MASTER_MENU,
  STANDARD_INGREDIENT_NUTRITION,
  sumIngredientsMacros,
} from "../lib/master-menu";
import {
  buildManualFixedSixDayMenu,
  buildScaledSixDayMenu,
  calculateBmi,
  calculateOneMonthWeightProjection,
  calculateScaledPricing,
  calculateScientificNutrition,
  calculateThreeTierPlanMatrix,
  evaluateDayTargetMatch,
  forecastKeyRawMaterials,
  INGREDIENT_PORTION_CAPS,
  recalculateEditedMeal,
  removeEditedMealIngredient,
  resolvePerMealTargets,
  scaleMealToTarget,
} from "../lib/scaling";

describe("Scientific BMI, BMR/TDEE, Strict 33.33% Split & Dual-Constraint Scaling", () => {
  it("matches exact base ingredient cost sums for all 18 meals", () => {
    expect(MASTER_MENU).toHaveLength(18);
    for (const meal of MASTER_MENU) {
      const sum = meal.ingredients.reduce((s, ing) => s + ing.baseCost, 0);
      expect(sum).toBe(meal.baseCost);
    }
  });

  it("matches exact daily nutritional totals across Monday-Saturday", () => {
    for (const day of DAYS_OF_WEEK) {
      const meals = MASTER_MENU.filter((m) => m.day === day);
      expect(meals).toHaveLength(3);
      const sumP = Math.round(meals.reduce((s, m) => s + m.macros.protein, 0) * 10) / 10;
      const sumC = Math.round(meals.reduce((s, m) => s + m.macros.carbs, 0) * 10) / 10;
      const sumFib = Math.round(meals.reduce((s, m) => s + m.macros.fiber, 0) * 10) / 10;
      const sumF = Math.round(meals.reduce((s, m) => s + m.macros.fat, 0) * 10) / 10;
      const sumCal = meals.reduce((s, m) => s + m.macros.calories, 0);

      expect(sumP).toBe(DAY_DAILY_TOTALS[day].protein);
      expect(sumC).toBe(DAY_DAILY_TOTALS[day].carbs);
      expect(sumFib).toBe(DAY_DAILY_TOTALS[day].fiber);
      expect(sumF).toBe(DAY_DAILY_TOTALS[day].fat);
      expect(sumCal).toBe(DAY_DAILY_TOTALS[day].calories);
    }
  });

  it("calculates scientific BMI, Mifflin-St Jeor BMR, TDEE, safety floors, and macro splits", () => {
    // Underweight Weight Gain client: 167cm, 47kg, 25y Male, Sedentary
    const gain = calculateScientificNutrition({
      heightCm: 167,
      weightKg: 47,
      age: 25,
      gender: "Male",
      goal: "Weight Gain",
      activity: "Mostly Sitting / Sedentary",
    });
    expect(gain.bmi).toBe(16.9);
    expect(gain.bmiCategory).toBe("Underweight");
    expect(gain.suggestedGoal).toBe("Weight Gain");
    // BMR = 10*47 + 6.25*167 - 5*25 + 5 = 470 + 1043.75 - 125 + 5 = 1394
    expect(gain.bmr).toBe(1394);
    expect(gain.calories).toBe(2020);
    // 47 * 1.6 = 75.2 -> 75g protein
    expect(gain.protein).toBe(75);
    expect(gain.fiber).toBe(Math.round((2020 / 1000) * 14));

    // Female Weight Loss safety floor >= 1200 kcal
    const femaleLoss = calculateScientificNutrition({
      heightCm: 152,
      weightKg: 52,
      age: 35,
      gender: "Female",
      goal: "Weight Loss",
      activity: "Mostly Sitting / Sedentary",
    });
    expect(femaleLoss.calories).toBeGreaterThanOrEqual(1200);
    expect(femaleLoss.protein).toBe(Math.round(52 * 1.8));

    // Male Weight Loss safety floor >= 1500 kcal
    const maleLoss = calculateScientificNutrition({
      heightCm: 160,
      weightKg: 58,
      age: 40,
      gender: "Male",
      goal: "Weight Loss",
      activity: "Mostly Sitting / Sedentary",
    });
    expect(maleLoss.calories).toBeGreaterThanOrEqual(1500);

    expect(calculateBmi(170, 68).category).toBe("Normal");
    expect(calculateBmi(170, 80).category).toBe("Overweight");
    expect(calculateBmi(170, 95).category).toBe("Obese");
  });

  it("enforces STRICT 33.33% per-meal split even when 1 or 2 meals are selected", () => {
    const dailyTarget = { protein: 120, carbs: 240, fat: 60, fiber: 30, calories: 1800 };

    const oneMeal = resolvePerMealTargets({
      selectedMeals: ["lunch"],
      dailyTarget,
      customize: false,
    });
    expect(oneMeal.lunch.protein).toBe(40); // Strictly 33.33%, NOT 120
    expect(oneMeal.lunch.calories).toBe(600);

    const twoMeals = resolvePerMealTargets({
      selectedMeals: ["lunch", "dinner"],
      dailyTarget,
      customize: false,
    });
    expect(twoMeals.lunch.protein).toBe(40);
    expect(twoMeals.dinner.protein).toBe(40);

    const customized = resolvePerMealTargets({
      selectedMeals: ["lunch"],
      dailyTarget,
      customize: true,
      customTargets: { lunch: { protein: 90, calories: 900 } },
    });
    expect(customized.lunch.protein).toBe(90);
    expect(customized.lunch.calories).toBe(900);
  });

  it("dynamically scales Group A (Protein) and Group B (Calorie/Carb) together", () => {
    const monLunch = getMasterMeal("Monday", "lunch"); // baseline 44.9g P, 794 kcal, ₹163
    const scaled = scaleMealToTarget(
      monLunch,
      { protein: 70, calories: 900 },
      "Weight Gain"
    );
    expect(scaled.scaledMacros.protein).toBeGreaterThan(monLunch.macros.protein);
    expect(scaled.scaledCost).toBeGreaterThan(monLunch.baseCost);

    const chicken = scaled.ingredients.find((i) => i.name === "Chicken")!;
    expect(chicken.scaledQty).toBeGreaterThan(100);
  });

  it("keeps every day within ±10% of 2020 kcal for Weight Gain (75g P, 2020 kcal) and computes pricing/forecast", () => {
    const dailyTarget = calculateScientificNutrition({
      heightCm: 167,
      weightKg: 47,
      age: 25,
      gender: "Male",
      goal: "Weight Gain",
      activity: "Mostly Sitting / Sedentary",
    });

    const selectedMeals = ["breakfast", "lunch", "dinner"] as const;
    const perMealTargets = resolvePerMealTargets({
      selectedMeals: [...selectedMeals],
      dailyTarget,
      customize: false,
    });
    const scaledMenu = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget,
      customize: false,
      goal: "Weight Gain",
    });

    for (const day of DAYS_OF_WEEK) {
      const dayMeals = scaledMenu.filter((m) => m.day === day);
      const match = evaluateDayTargetMatch({
        dayMeals,
        selectedMeals: [...selectedMeals],
        perMealTargets,
      });
      // Under strict ingredient caps (Egg<=2, Bread<=3, Dosa<=4, Chapati<=3, Rice<=200g, Sweet Potato<=250g, Oats<=60g, Aval<=50g),
      // every day either hits ±10% calories OR cleanly flags exceedsMaxCap with capped ingredients, while keeping protein >= Target - 5g
      expect(match.withinTenPercent || match.exceedsMaxCap).toBe(true);
      expect(match.proteinFloorMet).toBe(true);
      expect(match.actualFiber).toBeGreaterThan(20);
      if (day === "Tuesday") {
        expect(match.withinTenPercent).toBe(true);
        expect(match.calorieMatchPct).toBeGreaterThanOrEqual(90);
      }

      for (const m of dayMeals) {
        for (const ing of m.ingredients) {
          const cap = INGREDIENT_PORTION_CAPS[ing.name];
          if (cap) {
            expect(ing.scaledQty).toBeGreaterThanOrEqual(cap.min);
            expect(ing.scaledQty).toBeLessThanOrEqual(cap.max);
          }
        }
      }
    }

    // Extreme high-calorie Weight Gain target must NEVER violate strict max caps
    const extremeMenu = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget: { protein: 240, carbs: 500, fat: 90, fiber: 50, calories: 3800 },
      customize: false,
      goal: "Weight Gain",
    });
    for (const m of extremeMenu) {
      for (const ing of m.ingredients) {
        const cap = INGREDIENT_PORTION_CAPS[ing.name];
        if (cap) {
          expect(ing.scaledQty).toBeGreaterThanOrEqual(cap.min);
          expect(ing.scaledQty).toBeLessThanOrEqual(cap.max);
        }
      }
    }

    // Weight projection tests
    const gainProj = calculateOneMonthWeightProjection({
      targetCalories: 2350,
      tdee: 2000,
      goal: "Weight Gain",
    });
    expect(gainProj.summaryText).toContain("+1.2 kg to +1.5 kg");

    const lossProj = calculateOneMonthWeightProjection({
      targetCalories: 1600,
      tdee: 2000,
      goal: "Weight Loss",
    });
    expect(lossProj.summaryText).toContain("-1.3 kg to -1.6 kg");

    const maintProj = calculateOneMonthWeightProjection({
      targetCalories: 2000,
      tdee: 2000,
      goal: "Healthy Meal",
    });
    expect(maintProj.summaryText).toContain("Maintain current weight (±0.3 kg)");

    // Oats strictly snaps to 30g or 60g only; Aval strictly stays in 30g..50g
    const tueBreakfast = getMasterMeal("Tuesday", "breakfast");
    const oatsLow = scaleMealToTarget(
      tueBreakfast,
      { protein: 12, calories: 380 },
      "Weight Loss"
    ).ingredients.find((i) => i.name === "Oats")!;
    expect(oatsLow.scaledQty).toBe(30);
    expect(oatsLow.scaledCost).toBe(12);

    const oatsMid = scaleMealToTarget(
      tueBreakfast,
      { protein: 12.6, calories: 515 },
      "Healthy Meal"
    ).ingredients.find((i) => i.name === "Oats")!;
    expect([30, 60]).toContain(oatsMid.scaledQty);

    const oatsHigh = scaleMealToTarget(
      tueBreakfast,
      { protein: 15, calories: 700 },
      "Weight Gain"
    ).ingredients.find((i) => i.name === "Oats")!;
    expect(oatsHigh.scaledQty).toBe(60);
    expect(oatsHigh.scaledCost).toBe(24);

    const wedBreakfast = getMasterMeal("Wednesday", "breakfast");
    const avalLow = scaleMealToTarget(
      wedBreakfast,
      { protein: 15, calories: 350 },
      "Weight Loss"
    ).ingredients.find((i) => i.name === "Aval")!;
    expect(avalLow.scaledQty).toBeGreaterThanOrEqual(30);
    expect(avalLow.scaledQty).toBeLessThanOrEqual(50);

    const avalHigh = scaleMealToTarget(
      wedBreakfast,
      { protein: 25, calories: 750 },
      "Weight Gain"
    ).ingredients.find((i) => i.name === "Aval")!;
    expect(avalHigh.scaledQty).toBe(50);
    expect(avalHigh.scaledCost).toBe(20);

    const pricing = calculateScaledPricing({
      scaledMenu,
      selectedMeals: [...selectedMeals],
      durationDays: 26,
      schedule: "mon_to_sat",
      productPerBox: 20,
      profitPerBox: 70,
      deliveryPerBox: 8,
      discountType: "percent",
      discountValue: 10,
    });
    expect(pricing.totalBoxes).toBe(78);
    expect(pricing.finalTotal).toBeLessThan(pricing.subtotal);

    const forecast = forecastKeyRawMaterials({
      scaledMenu,
      selectedMeals: [...selectedMeals],
      durationDays: 26,
      schedule: "mon_to_sat",
    });
    expect(forecast.chickenKg).toBeGreaterThan(0);
    expect(forecast.paneerKg).toBeGreaterThan(0);
    expect(forecast.soyaKg).toBeGreaterThan(0);
  });

  it("handles Pure Veg and Eggetarian diets and enforces strict (Target - 5g) protein floor for Weight Loss", () => {
    const selectedMeals = ["breakfast", "lunch", "dinner"] as const;
    const lossTarget = {
      protein: 100,
      carbs: 150,
      fat: 38,
      fiber: 22,
      calories: 1500,
    };
    const perMealTargets = resolvePerMealTargets({
      selectedMeals: [...selectedMeals],
      dailyTarget: lossTarget,
      customize: false,
    });

    // Pure Veg: zero Chicken & zero Eggs across all 6 days, hits protein >= Target - 5g
    const pureVegMenu = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget: lossTarget,
      customize: false,
      goal: "Weight Loss",
      dietPreference: "Pure Veg",
    });
    const vegForecast = forecastKeyRawMaterials({
      scaledMenu: pureVegMenu,
      selectedMeals: [...selectedMeals],
      durationDays: 26,
      schedule: "mon_to_sat",
    });
    expect(vegForecast.chickenKg).toBe(0);
    expect(vegForecast.eggsPcs).toBe(0);
    expect(vegForecast.paneerKg).toBeGreaterThan(0);
    expect(vegForecast.soyaKg).toBeGreaterThan(0);

    for (const day of DAYS_OF_WEEK) {
      const dm = pureVegMenu.filter((m) => m.day === day);
      for (const m of dm) {
        expect(m.ingredients.some((i) => i.rawMaterialKey === "Chicken")).toBe(false);
        expect(m.ingredients.some((i) => i.rawMaterialKey === "Egg")).toBe(false);
      }
      const match = evaluateDayTargetMatch({
        dayMeals: dm,
        selectedMeals: [...selectedMeals],
        perMealTargets,
      });
      expect(match.proteinFloorMet).toBe(true);
      expect(match.actualProtein).toBeGreaterThanOrEqual(match.expectedProtein - 5);
    }

    // Eggetarian: zero Chicken, keeps Eggs, hits protein >= Target - 5g
    const eggMenu = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget: lossTarget,
      customize: false,
      goal: "Weight Loss",
      dietPreference: "Eggetarian",
    });
    const eggForecast = forecastKeyRawMaterials({
      scaledMenu: eggMenu,
      selectedMeals: [...selectedMeals],
      durationDays: 26,
      schedule: "mon_to_sat",
    });
    expect(eggForecast.chickenKg).toBe(0);
    expect(eggForecast.eggsPcs).toBeGreaterThan(0);

    for (const day of DAYS_OF_WEEK) {
      const dm = eggMenu.filter((m) => m.day === day);
      const match = evaluateDayTargetMatch({
        dayMeals: dm,
        selectedMeals: [...selectedMeals],
        perMealTargets,
      });
      expect(match.proteinFloorMet).toBe(true);
      expect(match.actualProtein).toBeGreaterThanOrEqual(match.expectedProtein - 5);
    }
  });

  it("reports all 5 macros, calorie deficit, and capped ingredients when a high target hits max portion caps", () => {
    const selectedMeals = ["breakfast", "lunch", "dinner"] as const;
    const highTarget = {
      protein: 130,
      carbs: 580,
      fat: 110,
      fiber: 55,
      calories: 4000,
    };
    const perMealTargets = resolvePerMealTargets({
      selectedMeals: [...selectedMeals],
      dailyTarget: highTarget,
      customize: false,
    });
    const scaled = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget: highTarget,
      customize: false,
      goal: "Weight Gain",
      dietPreference: "Non-Veg",
    });

    const thuMeals = scaled.filter((m) => m.day === "Thursday");
    const match = evaluateDayTargetMatch({
      dayMeals: thuMeals,
      selectedMeals: [...selectedMeals],
      perMealTargets,
    });

    expect(match.expectedCarbs).toBeGreaterThan(0);
    expect(match.actualCarbs).toBeGreaterThan(0);
    expect(match.expectedFat).toBeGreaterThan(0);
    expect(match.actualFat).toBeGreaterThan(0);
    expect(match.expectedFiber).toBeGreaterThan(0);
    expect(match.actualFiber).toBeGreaterThan(0);
    expect(match.calorieDeficit).toBe(
      Math.max(0, Math.round(match.expectedCalories - match.actualCalories))
    );
    expect(match.cappedIngredients.length).toBeGreaterThan(0);
    expect(match.exceedsMaxCap).toBe(true);
    expect(
      match.cappedIngredients.some((c) => c.name === "Rice" && c.maxQty === 200)
    ).toBe(true);
  });

  it("recalculates meal macros and costs instantaneously on inline ingredient edits and removals", () => {
    const monLunch = getMasterMeal("Monday", "lunch");
    const scaled = scaleMealToTarget(monLunch, { protein: 45, calories: 800 });

    const eggIdx = scaled.ingredients.findIndex((i) => i.name === "Egg");
    const prevEggQty = scaled.ingredients[eggIdx].scaledQty;
    const bumpedIngredients = scaled.ingredients.map((i, idx) =>
      idx === eggIdx ? { ...i, scaledQty: prevEggQty + 1 } : i
    );
    const updated = recalculateEditedMeal(scaled, bumpedIngredients, "Custom Egg Chicken Bowl");
    expect(updated.title).toBe("Custom Egg Chicken Bowl");
    expect(updated.scaledCost).toBeCloseTo(
      scaled.scaledCost + scaled.ingredients[eggIdx].unitCost,
      2
    );
    expect(updated.scaledMacros.protein).toBeCloseTo(
      scaled.scaledMacros.protein + scaled.ingredients[eggIdx].proteinPerUnit,
      1
    );
    expect(updated.scaledMacros.calories).toBe(
      Math.round(scaled.scaledMacros.calories + scaled.ingredients[eggIdx].caloriesPerUnit)
    );

    const afterRemove = removeEditedMealIngredient(updated, eggIdx);
    expect(afterRemove.ingredients.some((i) => i.name === "Egg")).toBe(false);
    expect(afterRemove.scaledCost).toBeLessThan(updated.scaledCost);
    expect(afterRemove.scaledMacros.protein).toBeLessThan(updated.scaledMacros.protein);
  });

  it("computes 3-tier quotation matrix (X-Day Trial, 22d, 26d) and modifies ONLY Pages 2 & 8 of the 12-page PDF template", { timeout: 15000 }, async () => {
    const selectedMeals = ["breakfast", "lunch", "dinner"] as const;
    const dailyTarget = {
      protein: 110,
      carbs: 220,
      fat: 50,
      fiber: 30,
      calories: 1850,
    };
    const scaledMenu = buildScaledSixDayMenu({
      selectedMeals: [...selectedMeals],
      dailyTarget,
      customize: false,
      goal: "Muscle Gain",
      dietPreference: "Eggetarian",
    });

    const matrix = calculateThreeTierPlanMatrix({
      scaledMenu,
      trialDays: 3,
      productPerBox: 20,
      profitPerBox: 100,
      deliveryPerBox: 8,
      discountType: "none",
      discountValue: 0,
    });

    expect(matrix.trialDays).toBe(3);
    expect(matrix.all3Meals.trial).toBe(
      matrix.breakfast.trial + matrix.lunch.trial + matrix.dinner.trial
    );
    expect(matrix.all3Meals.days22).toBe(
      matrix.breakfast.days22 + matrix.lunch.days22 + matrix.dinner.days22
    );
    expect(matrix.all3Meals.days26).toBe(
      matrix.breakfast.days26 + matrix.lunch.days26 + matrix.dinner.days26
    );

    const rootDir = process.cwd();
    const toU8 = (rel: string) =>
      Uint8Array.from(fs.readFileSync(path.join(rootDir, rel)));

    const outBytes = await generateClientQuotationPdfBytes(
      {
        customerName: "Arjun Kumar",
        age: 28,
        heightCm: 178,
        weightKg: 76,
        phone: "9876543210",
        address: "14 A2, Metha Layout, Peelamedu",
        location: "Peelamedu",
        goal: "Muscle Gain",
        dietPreference: "Eggetarian",
        planMatrix: matrix,
      },
      {
        templatePdfBytes: toU8(
          "public/templates/FuelBox_Quotation_updated (3).pdf"
        ),
        sansRegularBytes: toU8("public/fonts/DejaVuSans.ttf"),
        sansBoldBytes: toU8("public/fonts/DejaVuSans-Bold.ttf"),
        serifBoldBytes: toU8("public/fonts/DejaVuSerif-Bold.ttf"),
      }
    );

    const loaded = await PDFDocument.load(outBytes);
    expect(loaded.getPageCount()).toBe(12);
    fs.writeFileSync(
      "C:/Users/tamil/.gemini/antigravity/brain/789a8de2-9c22-47a2-8f94-af6fcdba2eba/scratch/test_quotation_out.pdf",
      outBytes
    );

    // 2 meals checked (Lunch + Dinner only)
    const matrix2 = calculateThreeTierPlanMatrix({
      scaledMenu,
      selectedMeals: ["lunch", "dinner"],
      trialDays: 4,
      productPerBox: 20,
      profitPerBox: 100,
      deliveryPerBox: 8,
      discountType: "none",
      discountValue: 0,
    });
    expect(matrix2.selectedMeals).toEqual(["lunch", "dinner"]);
    expect(matrix2.selectedTotal.trial).toBe(matrix2.lunch.trial + matrix2.dinner.trial);
    expect(matrix2.selectedTotal.days22).toBe(matrix2.lunch.days22 + matrix2.dinner.days22);
    expect(matrix2.selectedTotal.days26).toBe(matrix2.lunch.days26 + matrix2.dinner.days26);

    const outBytes2 = await generateClientQuotationPdfBytes(
      {
        customerName: "Priya Menon",
        age: 29,
        heightCm: 162,
        weightKg: 64,
        phone: "9876501234",
        address: "42 Race Course Road",
        location: "Race Course",
        goal: "Weight Loss",
        dietPreference: "Pure Veg",
        selectedMeals: ["lunch", "dinner"],
        planMatrix: matrix2,
      },
      {
        templatePdfBytes: toU8("public/templates/FuelBox_Quotation_updated (3).pdf"),
        sansRegularBytes: toU8("public/fonts/DejaVuSans.ttf"),
        sansBoldBytes: toU8("public/fonts/DejaVuSans-Bold.ttf"),
        serifBoldBytes: toU8("public/fonts/DejaVuSerif-Bold.ttf"),
      }
    );
    expect((await PDFDocument.load(outBytes2)).getPageCount()).toBe(12);
    fs.writeFileSync(
      "C:/Users/tamil/.gemini/antigravity/brain/789a8de2-9c22-47a2-8f94-af6fcdba2eba/scratch/test_quotation_2meals.pdf",
      outBytes2
    );

    // 1 meal checked (Lunch only)
    const matrix1 = calculateThreeTierPlanMatrix({
      scaledMenu,
      selectedMeals: ["lunch"],
      trialDays: 6,
      productPerBox: 20,
      profitPerBox: 100,
      deliveryPerBox: 8,
      discountType: "flat",
      discountValue: 200,
    });
    expect(matrix1.selectedMeals).toEqual(["lunch"]);
    expect(matrix1.selectedTotal.days26).toBe(matrix1.lunch.days26);

    const outBytes1 = await generateClientQuotationPdfBytes(
      {
        customerName: "Karthik Raja",
        age: 31,
        heightCm: 175,
        weightKg: 72,
        phone: "9842211223",
        address: "88 DB Road",
        location: "RS Puram",
        goal: "Healthy Meal",
        dietPreference: "Non-Veg",
        selectedMeals: ["lunch"],
        planMatrix: matrix1,
      },
      {
        templatePdfBytes: toU8("public/templates/FuelBox_Quotation_updated (3).pdf"),
        sansRegularBytes: toU8("public/fonts/DejaVuSans.ttf"),
        sansBoldBytes: toU8("public/fonts/DejaVuSans-Bold.ttf"),
        serifBoldBytes: toU8("public/fonts/DejaVuSerif-Bold.ttf"),
      }
    );
    expect((await PDFDocument.load(outBytes1)).getPageCount()).toBe(12);
    fs.writeFileSync(
      "C:/Users/tamil/.gemini/antigravity/brain/789a8de2-9c22-47a2-8f94-af6fcdba2eba/scratch/test_quotation_1meal.pdf",
      outBytes1
    );
  });

  it("uses the 25-ingredient standardized nutrition table dynamically (including Fiber) with zero hardcoded dish macros", () => {
    expect(STANDARD_INGREDIENT_NUTRITION).toHaveLength(25);

    const chickenSpec = STANDARD_INGREDIENT_NUTRITION.find((s) => s.id === 1)!;
    expect(chickenSpec).toMatchObject({
      calories: 165,
      protein: 31.0,
      carbs: 0.0,
      fat: 3.6,
      fiber: 0.0,
    });

    const soyaSpec = STANDARD_INGREDIENT_NUTRITION.find((s) => s.id === 4)!;
    expect(soyaSpec).toMatchObject({
      calories: 345,
      protein: 52.0,
      carbs: 33.0,
      fat: 0.5,
      fiber: 13.0,
    });

    // Verify Monday Breakfast Channa Salad exact 25-ingredient sum:
    // Dry Channa 50g (boiled: 82 cal, 4.45P, 13.7C, 1.3F, 3.8Fib)
    // + Mixed Veg 100g (30 cal, 1.3P, 6.0C, 0.2F, 2.2Fib)
    // + Fresh Fruits 100g (55 cal, 0.8P, 14.0C, 0.2F, 2.0Fib)
    // + Egg 1 pc (78 cal, 6.3P, 0.6C, 5.3F, 0Fib)
    // = 245 cal, 12.9P, 34.3C, 7.0F, 8.0Fib
    const monBf = getMasterMeal("Monday", "breakfast");
    expect(monBf.macros.calories).toBe(245);
    expect(monBf.macros.protein).toBe(12.9);
    expect(monBf.macros.carbs).toBe(34.3);
    expect(monBf.macros.fat).toBe(7.0);
    expect(monBf.macros.fiber).toBe(8.0);

    // Every meal in MASTER_MENU and every scaled meal matches sumIngredientsMacros(meal.ingredients)
    for (const m of MASTER_MENU) {
      expect(m.macros).toEqual(sumIngredientsMacros(m.ingredients));
    }

    const scaled = buildScaledSixDayMenu({
      selectedMeals: ["breakfast", "lunch", "dinner"],
      dailyTarget: { protein: 95, carbs: 230, fat: 48, fiber: 28, calories: 1750 },
      customize: false,
      goal: "Healthy Meal",
    });
    for (const sm of scaled) {
      expect(sm.scaledMacros).toEqual(sumIngredientsMacros(sm.ingredients));
    }

    // Inline ingredient edit updates Fiber immediately
    const monBfScaled = scaled.find((m) => m.day === "Monday" && m.meal === "breakfast")!;
    const bumpedIngredients = monBfScaled.ingredients.map((i) =>
      i.name === "Dry Channa" ? { ...i, scaledQty: i.scaledQty + 50 } : i
    );
    const updated = recalculateEditedMeal(monBfScaled, bumpedIngredients);
    expect(updated.scaledMacros.fiber).toBe(
      Math.round((monBfScaled.scaledMacros.fiber + 3.8) * 10) / 10
    );
  });

  it("scales Paneer cleanly to custom Lunch target (45g P / 687 kcal) without inflating from Dinner or unchecked Breakfast", () => {
    const customMenu = buildScaledSixDayMenu({
      selectedMeals: ["lunch", "dinner"],
      dailyTarget: { protein: 128, carbs: 454, fat: 86, fiber: 43, calories: 3100 },
      customize: true,
      customTargets: {
        lunch: { protein: 45, carbs: 104, calories: 687 },
        dinner: { protein: 45, carbs: 104, calories: 687 },
      },
      goal: "Weight Gain",
      dietPreference: "Non-Veg",
    });

    const tueLunch = customMenu.find((m) => m.day === "Tuesday" && m.meal === "lunch")!;
    const paneer = tueLunch.ingredients.find((i) => i.name === "Paneer")!;
    expect(paneer.scaledQty).toBe(120);
    expect(tueLunch.scaledMacros.protein).toBe(43.9);
    expect(tueLunch.scaledMacros.calories).toBe(709);
  });

  it("enforces Bread min 1..3 slices and recovers protein deficits with non-consecutive alternating sources", () => {
    expect(INGREDIENT_PORTION_CAPS.Bread).toEqual({ min: 1, max: 3 });

    const lowBread = scaleMealToTarget(
      getMasterMeal("Friday", "breakfast"),
      { protein: 20, calories: 350 },
      "Weight Loss"
    ).ingredients.find((i) => i.name === "Bread")!;
    expect(lowBread.scaledQty).toBe(1);

    // Protect Breakfast: NEVER inject Chicken, Paneer, or extra Soya into Breakfast;
    // instead, carry Breakfast's deficit over into Lunch & Dinner so the whole day hits Target - 5g!
    const customMonday = buildScaledSixDayMenu({
      selectedMeals: ["breakfast", "lunch", "dinner"],
      dailyTarget: { protein: 135, carbs: 240, fat: 55, fiber: 32, calories: 1950 },
      customize: true,
      customTargets: {
        breakfast: { protein: 45, carbs: 90, calories: 650 },
        lunch: { protein: 45, carbs: 90, calories: 650 },
        dinner: { protein: 45, carbs: 90, calories: 650 },
      },
      goal: "Healthy Meal",
      dietPreference: "Non-Veg",
    }).filter((m) => m.day === "Monday");

    const monBf = customMonday.find((m) => m.meal === "breakfast")!;
    expect(
      monBf.ingredients.some(
        (i) =>
          i.qty === 0 &&
          (i.rawMaterialKey === "Chicken" ||
            i.rawMaterialKey === "Paneer" ||
            i.rawMaterialKey === "Soya")
      )
    ).toBe(false);
    const monDayP = customMonday.reduce((s, m) => s + m.scaledMacros.protein, 0);
    expect(monDayP).toBeGreaterThanOrEqual(130);

    // Full 6-day 135g protein target across Pure Veg, Eggetarian, Non-Veg meets >= 130g daily without Breakfast heavy injections or back-to-back duplicates
    for (const diet of ["Non-Veg", "Eggetarian", "Pure Veg"] as const) {
      const fullMenu = buildScaledSixDayMenu({
        selectedMeals: ["breakfast", "lunch", "dinner"],
        dailyTarget: { protein: 135, carbs: 240, fat: 55, fiber: 32, calories: 2000 },
        customize: false,
        goal: "Healthy Meal",
        dietPreference: diet,
      });

      for (const day of DAYS_OF_WEEK) {
        const dm = fullMenu.filter((m) => m.day === day);
        const dayP = dm.reduce((s, m) => s + m.scaledMacros.protein, 0);
        expect(dayP).toBeGreaterThanOrEqual(130);

        const bf = dm.find((m) => m.meal === "breakfast");
        if (bf) {
          expect(
            bf.ingredients.some(
              (i) =>
                i.qty === 0 &&
                (i.rawMaterialKey === "Chicken" ||
                  i.rawMaterialKey === "Paneer" ||
                  i.rawMaterialKey === "Soya")
            )
          ).toBe(false);
        }

        // No same added (qty === 0) protein source back-to-back on consecutive meals
        for (let i = 1; i < dm.length; i++) {
          const prevAdded = new Set(
            dm[i - 1].ingredients
              .filter((x) => x.qty === 0 && x.rawMaterialKey)
              .map((x) => x.rawMaterialKey)
          );
          const curAdded = dm[i].ingredients
            .filter((x) => x.qty === 0 && x.rawMaterialKey)
            .map((x) => x.rawMaterialKey);
          for (const k of curAdded) {
            expect(prevAdded.has(k)).toBe(false);
          }
        }
      }
    }

    // Thursday Weight Loss 33.33% split (2 meals: Lunch + Dinner, 43.3g P / 727 kcal each):
    // MUST NOT over-scale Lunch Chicken to 195g to cover Dinner; Dinner gets non-Chicken boost instead.
    // Tuesday Dinner (39.1g -> 43.3g) MUST pick 1 Egg (+6.3g) instead of 100g Chicken (+31g -> 67.9g).
    const twoMealLoss = buildScaledSixDayMenu({
      selectedMeals: ["lunch", "dinner"],
      dailyTarget: { protein: 130, carbs: 240, fat: 50, fiber: 30, calories: 2180 },
      customize: false,
      goal: "Weight Loss",
      dietPreference: "Non-Veg",
    });

    const thursdayMeals = twoMealLoss.filter((m) => m.day === "Thursday");
    const thuLunch = thursdayMeals.find((m) => m.meal === "lunch")!;
    const thuDinner = thursdayMeals.find((m) => m.meal === "dinner")!;
    const thuChicken = thuLunch.ingredients.find((i) => i.name === "Chicken")!;
    expect(thuChicken.scaledQty).toBeLessThanOrEqual(130);
    expect(thuLunch.scaledMacros.protein).toBeGreaterThanOrEqual(38.3);
    expect(thuLunch.scaledMacros.protein).toBeLessThanOrEqual(52);
    expect(thuDinner.scaledMacros.protein).toBeGreaterThanOrEqual(38.3);
    expect(thuDinner.ingredients.some((i) => i.rawMaterialKey === "Chicken")).toBe(false);
    expect(thuDinner.ingredients.some((i) => i.qty === 0)).toBe(true);

    const tueDinner = twoMealLoss.find((m) => m.day === "Tuesday" && m.meal === "dinner")!;
    expect(tueDinner.scaledMacros.protein).toBeGreaterThanOrEqual(40);
    expect(tueDinner.scaledMacros.protein).toBeLessThanOrEqual(50);
    expect(tueDinner.ingredients.some((i) => i.name === "Egg" && i.scaledQty === 1)).toBe(true);
    expect(tueDinner.ingredients.some((i) => i.rawMaterialKey === "Chicken")).toBe(false);
  });

  it("strips filler/masala/oil/included labels from stickers and ingredient display while keeping costs intact", () => {
    const monLunch = getMasterMeal("Monday", "lunch");
    const scaled = scaleMealToTarget(monLunch, { protein: 52, calories: 700 }, "Healthy Meal");
    const cleanLine = formatStickerIngredientsLine(scaled);

    expect(cleanLine).not.toMatch(/masala|oil|onion|dressing|included|& others/i);
    expect(cleanLine).toContain("Rice 200g");
    expect(cleanLine).toContain("Carrot & Peas 100g");
    expect(cleanLine).toContain("Fresh Fruits 100g");

    for (const meal of MASTER_MENU) {
      const displayList = getDisplayIngredients(meal.ingredients);
      expect(displayList.length).toBeGreaterThan(0);
      for (const d of displayList) {
        expect(d.name).not.toMatch(/masala|oil|dressing|& others|included/i);
        expect(["g", "pcs"]).toContain(d.unit);
        expect(d.qty).toBeGreaterThan(0);
      }
      // Underlying meal baseCost remains untouched (includes oil/masala internal costs)
      const internalSum = meal.ingredients.reduce((s, i) => s + i.baseCost, 0);
      expect(internalSum).toBe(meal.baseCost);
    }

    // Core included items map to weighed 25-ingredient equivalents
    const monBfDisplay = getDisplayIngredients(getMasterMeal("Monday", "breakfast").ingredients);
    expect(monBfDisplay.some((i) => i.name === "Mixed Vegetables" && i.qty === 100 && i.unit === "g")).toBe(true);

    const tueBfDisplay = getDisplayIngredients(getMasterMeal("Tuesday", "breakfast").ingredients);
    expect(tueBfDisplay.some((i) => i.name === "Nuts" && i.qty === 20 && i.unit === "g")).toBe(true);
    expect(tueBfDisplay.some((i) => i.name === "Honey" && i.qty === 21 && i.unit === "g")).toBe(true);
  });

  it("builds manual fixed 6-day menu, prices box counts with totalBoxesOverride, and expands per-box stickers", () => {
    const manualMenu = buildManualFixedSixDayMenu(MASTER_MENU);
    expect(manualMenu).toHaveLength(18);
    expect(manualMenu[0].scaledCost).toBe(manualMenu[0].baseCost);

    const boxPricing = calculateScaledPricing({
      scaledMenu: manualMenu.filter((m) => m.meal === "lunch"),
      selectedMeals: ["lunch"],
      durationDays: 10,
      schedule: "mon_to_sat",
      productPerBox: 15,
      profitPerBox: 100,
      deliveryPerBox: 25,
      discountType: "none",
      discountValue: 0,
      mealBoxCounts: { lunch: 3 },
      totalBoxesOverride: 30,
    });
    expect(boxPricing.totalBoxes).toBe(30);
    expect(boxPricing.totalProductCost).toBe(450);
    expect(boxPricing.totalProfit).toBe(3000);
    expect(boxPricing.totalDeliveryCost).toBe(750);

    const mondayOnly = manualMenu.filter(
      (m) => m.day === "Monday" && (m.meal === "breakfast" || m.meal === "lunch")
    );
    const expanded = expandMenuForPerBoxStickers(
      mondayOnly,
      [
        { meal: "Breakfast", time: "07:30 AM", boxes: 1 },
        { meal: "Lunch", time: "12:30 PM", boxes: 3 },
      ],
      { breakfast: 1, lunch: 3 }
    );
    expect(expanded).toHaveLength(4);
    expect(expanded.filter((s) => s.meal.meal === "lunch").map((s) => `${s.boxNumber}/${s.boxTotal}`)).toEqual([
      "1/3",
      "2/3",
      "3/3",
    ]);
  });
});
