import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban,
  Check,
  CheckCircle2,
  Coffee,
  Eye,
  EyeOff,
  Loader2,
  Minus,
  Moon,
  Plus,
  Save,
  Sun,
  Trash2,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  getDisplayIngredients,
  getStandardIngredientPerUnit,
  MEAL_LABEL_MAP,
  type IngredientUnit,
  type MacroRole,
} from "@/lib/master-menu";
import {
  buildManualFixedSixDayMenu,
  formatIngredientQty,
  recalculateEditedMeal,
  removeEditedMealIngredient,
  type ScaledIngredient,
  type ScaledMeal,
} from "@/lib/scaling";
import {
  addDays,
  dayOfWeekForDate,
  ddmmyyyy,
  parseUTCDate,
  todayISO,
  type MealType,
} from "@/lib/schedule";
import {
  catalogItemToMenuIngredient,
  getStickerPublishForDate,
  resolveMasterItemsCatalog,
  saveDailyStickerSlotState,
  updateMultipleClientsTodayMenu,
  type ClientRecord,
  type StickerSlotState,
  type SubscriptionRecord,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card } from "@/components/ui";

const MEAL_META: Record<
  MealType,
  {
    label: string;
    windowLabel: string;
    icon: typeof Sun;
  }
> = {
  breakfast: {
    label: "Breakfast",
    windowLabel: "Visible after 7:00 AM",
    icon: Coffee,
  },
  lunch: {
    label: "Lunch",
    windowLabel: "Visible after 12:30 PM",
    icon: Sun,
  },
  dinner: {
    label: "Dinner",
    windowLabel: "Visible after 7:30 PM",
    icon: Moon,
  },
};

function renderPublishBadge(slotState: StickerSlotState) {
  if (slotState.published) {
    return (
      <Badge variant="green">
        <CheckCircle2 className="h-3 w-3" /> Shown / Published
      </Badge>
    );
  }
  if (slotState.status === "saved") {
    return (
      <Badge variant="blue">
        <Check className="h-3 w-3" /> Saved
      </Badge>
    );
  }
  if (slotState.status === "no_update") {
    return (
      <Badge variant="amber">
        <Ban className="h-3 w-3" /> No Update
      </Badge>
    );
  }
  return (
    <Badge variant="neutral">
      <EyeOff className="h-3 w-3" /> Hidden
    </Badge>
  );
}

export function TodaysStickersUpdatePanel({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const selectedWeekday = dayOfWeekForDate(selectedDate);
  const isSundaySelected = parseUTCDate(selectedDate).getUTCDay() === 0;
  const publishRecord = useMemo(
    () => getStickerPublishForDate(data, selectedDate),
    [data, selectedDate]
  );

  const manualFixedMenu = useMemo(
    () => buildManualFixedSixDayMenu(data.masterMenu),
    [data.masterMenu]
  );

  const activeClientSubs = useMemo(() => {
    const out: { client: ClientRecord; sub: SubscriptionRecord }[] = [];
    for (const c of data.clients) {
      if (c.status !== "active") continue;
      const sub = data.subscriptions.find(
        (s) => s.client_id === c.id && s.status === "active"
      );
      if (sub) out.push({ client: c, sub });
    }
    return out;
  }, [data.clients, data.subscriptions]);

  const targetsBySlot = useMemo(() => {
    const map: Record<MealType, { client: ClientRecord; sub: SubscriptionRecord }[]> =
      {
        breakfast: [],
        lunch: [],
        dinner: [],
      };
    for (const entry of activeClientSubs) {
      const slots = entry.sub.meals.map((m) => m.meal.toLowerCase() as MealType);
      for (const s of ["breakfast", "lunch", "dinner"] as MealType[]) {
        if (slots.includes(s)) map[s].push(entry);
      }
    }
    return map;
  }, [activeClientSubs]);

  const catalogItems = useMemo(() => resolveMasterItemsCatalog(data), [data]);

  const ingredientCatalog = useMemo(
    () => catalogItems.map((c) => c.name),
    [catalogItems]
  );

  const [activeMeal, setActiveMeal] = useState<MealType | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [applyScope, setApplyScope] = useState<"single" | "selected" | "all">(
    "single"
  );
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [draftMeal, setDraftMeal] = useState<ScaledMeal | null>(null);
  const [addingIng, setAddingIng] = useState(false);
  const [newIngName, setNewIngName] = useState("Chicken");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function seedMealForClient(
    slot: MealType,
    sub?: SubscriptionRecord,
    dayOverride: ReturnType<typeof dayOfWeekForDate> = selectedWeekday
  ): ScaledMeal {
    const fromSub = (sub?.scaled_menu || []).find(
      (m) => m.day === dayOverride && m.meal === slot
    );
    if (fromSub) return JSON.parse(JSON.stringify(fromSub));

    const fromFixed = manualFixedMenu.find(
      (m) => m.day === dayOverride && m.meal === slot
    );
    if (fromFixed) return JSON.parse(JSON.stringify(fromFixed));

    return {
      day: dayOverride,
      dayIndex: (DAYS_OF_WEEK.indexOf(dayOverride) + 1) as 1 | 2 | 3 | 4 | 5 | 6,
      meal: slot,
      mealLabel: MEAL_LABEL_MAP[slot],
      title: MEAL_LABEL_MAP[slot],
      ingredients: [],
      baseCost: 0,
      scaledCost: 0,
      baseMacros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
      scaledMacros: { protein: 0, carbs: 0, fiber: 0, fat: 0, calories: 0 },
    };
  }

  function handleDateChange(nextDate: string) {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setAddingIng(false);
    if (activeMeal) {
      const nextDay = dayOfWeekForDate(nextDate);
      const pool =
        targetsBySlot[activeMeal].length > 0
          ? targetsBySlot[activeMeal]
          : activeClientSubs;
      const found = pool.find((t) => t.client.id === selectedClientId) ?? pool[0];
      if (found) {
        setSelectedClientId(found.client.id);
        setDraftMeal(seedMealForClient(activeMeal, found.sub, nextDay));
      } else {
        setDraftMeal(seedMealForClient(activeMeal, undefined, nextDay));
      }
    }
  }

  function openMealEditor(slot: MealType) {
    const slotTargets = targetsBySlot[slot];
    const pool = slotTargets.length > 0 ? slotTargets : activeClientSubs;
    const first = pool[0];
    setActiveMeal(slot);
    setAddingIng(false);
    if (first) {
      setSelectedClientId(first.client.id);
      setApplyScope("single");
      setSelectedTargetIds([first.client.id]);
      setDraftMeal(seedMealForClient(slot, first.sub));
    } else {
      setSelectedClientId("");
      setApplyScope("single");
      setSelectedTargetIds([]);
      setDraftMeal(seedMealForClient(slot, undefined));
    }
  }

  function handleSwitchCustomer(clientId: string) {
    if (!activeMeal) return;
    setSelectedClientId(clientId);
    const pool =
      targetsBySlot[activeMeal].length > 0
        ? targetsBySlot[activeMeal]
        : activeClientSubs;
    const found = pool.find((t) => t.client.id === clientId);
    setDraftMeal(seedMealForClient(activeMeal, found?.sub));
    if (applyScope === "single") {
      setSelectedTargetIds(clientId ? [clientId] : []);
    }
  }

  function handleAddIngredient() {
    if (!draftMeal || !activeMeal) return;
    const found = catalogItems.find((c) => c.name === newIngName);
    const newIng: ScaledIngredient = found
      ? {
          ...catalogItemToMenuIngredient(
            found,
            `${selectedWeekday.toLowerCase().slice(0, 3)}-${activeMeal}-upd-${Date.now()}`
          ),
          qty: 0,
          scaledQty: found.defaultQty,
          scaledCost: found.baseCost,
          isScaled: true,
        }
      : {
          id: `${selectedWeekday.toLowerCase().slice(0, 3)}-${activeMeal}-upd-${Date.now()}`,
          name: newIngName,
          qty: 0,
          scaledQty: 50,
          unit: "g",
          unitCost: 0.4,
          costLabel: "₹40/100g",
          baseCost: 0,
          scaledCost: 20,
          macroRole: "fixed" as MacroRole,
          proteinPerUnit: 0,
          carbsPerUnit: 0,
          fiberPerUnit: 0,
          fatPerUnit: 0,
          caloriesPerUnit: 0,
          isScaled: true,
        };
    setDraftMeal(
      recalculateEditedMeal(draftMeal, [...draftMeal.ingredients, newIng])
    );
    setAddingIng(false);
  }

  async function handleSaveMealUpdate() {
    if (!activeMeal || !draftMeal) return;
    const slotTargets = targetsBySlot[activeMeal];
    const resolvedTargets =
      applyScope === "all"
        ? slotTargets
        : applyScope === "selected"
          ? slotTargets.filter((t) => selectedTargetIds.includes(t.client.id))
          : slotTargets.filter((t) => t.client.id === selectedClientId);

    if (resolvedTargets.length === 0) {
      toast.error(
        `No active customer receiving ${MEAL_META[activeMeal].label} is selected.`
      );
      return;
    }

    setBusyKey(`save:${activeMeal}`);
    try {
      await updateMultipleClientsTodayMenu({
        targets: resolvedTargets,
        todayDay: selectedWeekday,
        updatedMealsForToday: { [activeMeal]: draftMeal },
        allMasterMenu: data.masterMenu,
      });
      await saveDailyStickerSlotState({
        data,
        date: selectedDate,
        meal: activeMeal,
        status: "saved",
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `Saved ${selectedWeekday} (${ddmmyyyy(selectedDate)}) ${MEAL_META[activeMeal].label} menu for ${resolvedTargets.length} client${resolvedTargets.length > 1 ? "s" : ""}. Click Show to publish!`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to save menu update");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleNoUpdate(slot: MealType) {
    setBusyKey(`noupdate:${slot}`);
    try {
      await saveDailyStickerSlotState({
        data,
        date: selectedDate,
        meal: slot,
        status: "no_update",
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        `${MEAL_META[slot].label} (${ddmmyyyy(selectedDate)}) marked as No Update. Click Show when ready to publish.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to mark No Update");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleShow(slot: MealType, publish: boolean) {
    const cur = publishRecord[slot];
    setBusyKey(`show:${slot}`);
    try {
      await saveDailyStickerSlotState({
        data,
        date: selectedDate,
        meal: slot,
        status:
          publish && cur.status === "hidden" ? "no_update" : cur.status,
        published: publish,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        publish
          ? `${MEAL_META[slot].label} (${ddmmyyyy(selectedDate)}) published to Clients Website (${MEAL_META[slot].windowLabel})!`
          : `${MEAL_META[slot].label} (${ddmmyyyy(selectedDate)}) hidden from Clients Website.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to update publish status");
    } finally {
      setBusyKey(null);
    }
  }

  const slotTargetsForEditor = activeMeal ? targetsBySlot[activeMeal] : [];

  return (
    <Card className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
            Live Client Portal Sync ·{" "}
            {isSundaySelected ? "Sunday (Non-Delivery)" : selectedWeekday} (
            {ddmmyyyy(selectedDate)})
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-bold text-foreground">
            Today&apos;s Stickers Update
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Select a date/day and click Breakfast, Lunch, or Dinner to edit menus or mark No Update, then click{" "}
            <strong className="text-foreground">Show</strong> to publish to Clients Website.
          </p>
        </div>

        {/* Select Different Days / Dates Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-border bg-muted/50 p-1">
            {[
              { lbl: "Today", d: today },
              { lbl: "Tomorrow", d: tomorrow },
            ].map((q) => (
              <button
                key={q.lbl}
                type="button"
                onClick={() => handleDateChange(q.d)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selectedDate === q.d
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {q.lbl}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => handleDateChange(e.target.value)}
            className="h-9 rounded-xl border bg-background px-3 text-xs font-semibold"
            aria-label="Select sticker update date"
          />
        </div>
      </div>

      {isSundaySelected && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          Sunday is a weekly off day. Edits here preview Monday&apos;s menu — pick any Monday–Saturday date to update or publish a delivery day.
        </div>
      )}

      {/* Three Separate Meal Controls */}
      <div className="grid gap-4 md:grid-cols-3">
        {(["breakfast", "lunch", "dinner"] as MealType[]).map((slot) => {
          const meta = MEAL_META[slot];
          const Icon = meta.icon;
          const slotState = publishRecord[slot];
          const slotCount = targetsBySlot[slot].length;
          const isSelected = activeMeal === slot;

          return (
            <div
              key={slot}
              className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition ${
                isSelected
                  ? "border-primary bg-primary/[0.04] ring-1 ring-primary/30"
                  : "bg-background hover:border-primary/40"
              }`}
            >
              <button
                type="button"
                onClick={() => openMealEditor(slot)}
                className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
              >
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-base font-bold text-foreground">
                      {meta.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {slotCount} active client{slotCount === 1 ? "" : "s"} ·{" "}
                      {meta.windowLabel}
                    </div>
                  </div>
                </div>
                {renderPublishBadge(slotState)}
              </button>

              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant={isSelected ? "primary" : "outline"}
                  onClick={() => openMealEditor(slot)}
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  {isSelected ? "Editing" : "Edit Menu"}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => handleNoUpdate(slot)}
                >
                  {busyKey === `noupdate:${slot}` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Ban className="h-3.5 w-3.5" />
                  )}
                  No Update
                </Button>

                {slotState.published ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyKey !== null}
                    onClick={() => handleToggleShow(slot, false)}
                  >
                    <EyeOff className="h-3.5 w-3.5" /> Hide
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={busyKey !== null}
                    onClick={() => handleToggleShow(slot, true)}
                  >
                    {busyKey === `show:${slot}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    Show
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Meal Slot Editor */}
      {activeMeal && draftMeal && (
        <div className="space-y-4 rounded-2xl border bg-muted/25 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-primary">
                {MEAL_META[activeMeal].label} · {selectedWeekday} (
                {ddmmyyyy(selectedDate)}) Sticker Menu
              </div>
              <div className="text-xs text-muted-foreground">
                {draftMeal.scaledMacros.protein}g Protein ·{" "}
                {draftMeal.scaledMacros.calories} kcal · {draftMeal.scaledMacros.carbs}g C ·{" "}
                {draftMeal.scaledMacros.fat}g F · {draftMeal.scaledMacros.fiber}g Fib
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {renderPublishBadge(publishRecord[activeMeal])}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setActiveMeal(null)}
              >
                Close Editor
              </Button>
            </div>
          </div>

          {slotTargetsForEditor.length === 0 ? (
            <div className="rounded-xl border bg-card p-5 text-center text-sm text-muted-foreground">
              No active customers currently subscribed to{" "}
              <strong>{MEAL_META[activeMeal].label}</strong>. You can still click{" "}
              <strong>No Update</strong> or <strong>Show</strong> above.
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Customer Switcher + Apply To Controls */}
              <div className="space-y-4 lg:col-span-5">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    Switch Customer (Loads Their Current {MEAL_META[activeMeal].label} Menu)
                  </label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => handleSwitchCustomer(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border bg-card px-3 text-sm font-semibold"
                  >
                    {slotTargetsForEditor.map(({ client }) => (
                      <option key={client.id} value={client.id}>
                        {client.code} — {client.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5 rounded-xl border bg-card p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Users className="h-3.5 w-3.5 text-primary" /> Apply To
                    </span>
                    <div className="flex gap-1">
                      {(
                        [
                          ["single", "Selected Client"],
                          ["selected", "Pick Multiple"],
                          ["all", `All (${slotTargetsForEditor.length})`],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setApplyScope(mode);
                            if (mode === "single" && selectedClientId) {
                              setSelectedTargetIds([selectedClientId]);
                            } else if (mode === "all") {
                              setSelectedTargetIds(
                                slotTargetsForEditor.map((t) => t.client.id)
                              );
                            }
                          }}
                          className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            applyScope === mode
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {applyScope === "selected" && (
                    <div className="grid max-h-40 gap-1.5 overflow-y-auto pt-1 sm:grid-cols-2">
                      {slotTargetsForEditor.map(({ client }) => {
                        const checked = selectedTargetIds.includes(client.id);
                        return (
                          <label
                            key={client.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                              checked
                                ? "border-primary bg-primary/5 font-semibold"
                                : "bg-background"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedTargetIds((prev) =>
                                  prev.includes(client.id)
                                    ? prev.filter((id) => id !== client.id)
                                    : [...prev, client.id]
                                )
                              }
                            />
                            <span className="truncate">{client.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {applyScope === "single" && (
                    <p className="text-[11px] text-muted-foreground">
                      Saving will update today&apos;s {MEAL_META[activeMeal].label} only for{" "}
                      <strong>
                        {slotTargetsForEditor.find(
                          (t) => t.client.id === selectedClientId
                        )?.client.name ?? "selected client"}
                      </strong>
                      .
                    </p>
                  )}
                  {applyScope === "all" && (
                    <p className="text-[11px] text-muted-foreground">
                      Saving will update today&apos;s {MEAL_META[activeMeal].label} for all{" "}
                      <strong>{slotTargetsForEditor.length}</strong> active{" "}
                      {MEAL_META[activeMeal].label} customers.
                    </p>
                  )}
                </div>
              </div>

              {/* Dish & Ingredients Editor */}
              <div className="space-y-3 rounded-xl border bg-card p-4 lg:col-span-7">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground">
                    Dish Title
                  </label>
                  <input
                    value={draftMeal.title}
                    onChange={(e) =>
                      setDraftMeal(
                        recalculateEditedMeal(
                          draftMeal,
                          draftMeal.ingredients,
                          e.target.value
                        )
                      )
                    }
                    className="mt-1 h-9 w-full rounded-lg border bg-background px-3 text-sm font-bold"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Items &amp; Quantities
                    </span>
                    {!addingIng && (
                      <button
                        type="button"
                        onClick={() => setAddingIng(true)}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Ingredient
                      </button>
                    )}
                  </div>

                  {addingIng && (
                    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
                      <select
                        value={newIngName}
                        onChange={(e) => setNewIngName(e.target.value)}
                        className="h-8 flex-1 rounded-lg border bg-card px-2 text-xs"
                      >
                        {ingredientCatalog.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                      <Button size="sm" type="button" onClick={handleAddIngredient}>
                        Add
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        onClick={() => setAddingIng(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {getDisplayIngredients(draftMeal.ingredients).map((d) => {
                      const ing = d.raw;
                      const idx = d.sourceIndex;
                      const step = d.unit === "pcs" ? 1 : 5;
                      return (
                        <div
                          key={ing.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-xs"
                        >
                          <select
                            value={
                              catalogItems.some(
                                (c) =>
                                  c.name.toLowerCase() ===
                                  (d.isIncludedCore ? d.name : ing.name)
                                    .trim()
                                    .toLowerCase()
                              )
                                ? catalogItems.find(
                                    (c) =>
                                      c.name.toLowerCase() ===
                                      (d.isIncludedCore ? d.name : ing.name)
                                        .trim()
                                        .toLowerCase()
                                  )!.name
                                : "__custom__"
                            }
                            disabled={d.isIncludedCore}
                            onChange={(e) => {
                              const found = catalogItems.find(
                                (c) => c.name === e.target.value
                              );
                              if (!found) return;
                              const next = draftMeal.ingredients.map((it, i) =>
                                i === idx
                                  ? {
                                      ...catalogItemToMenuIngredient(
                                        found,
                                        it.id
                                      ),
                                      qty: it.qty === 0 ? 0 : found.defaultQty,
                                      scaledQty: found.defaultQty,
                                      scaledCost: found.baseCost,
                                      isScaled: true,
                                    }
                                  : it
                              );
                              setDraftMeal(recalculateEditedMeal(draftMeal, next));
                            }}
                            aria-label="Select item or ingredient"
                            className="min-w-[130px] flex-1 rounded-lg border bg-card px-2 py-1 text-xs font-semibold text-foreground disabled:opacity-70"
                          >
                            {catalogItems.map((item) => (
                              <option key={item.name} value={item.name}>
                                {item.name}
                              </option>
                            ))}
                            {!catalogItems.some(
                              (c) =>
                                c.name.toLowerCase() ===
                                (d.isIncludedCore ? d.name : ing.name)
                                  .trim()
                                  .toLowerCase()
                            ) && (
                              <option value="__custom__">
                                {d.isIncludedCore ? d.name : ing.name}
                              </option>
                            )}
                          </select>
                          {!d.isIncludedCore ? (
                            <div className="flex items-center gap-1 rounded-lg border bg-card px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = draftMeal.ingredients.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          scaledQty: Math.max(0, it.scaledQty - step),
                                        }
                                      : it
                                  );
                                  setDraftMeal(recalculateEditedMeal(draftMeal, next));
                                }}
                                className="rounded p-1 text-muted-foreground hover:bg-muted"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                step={step}
                                value={ing.scaledQty}
                                onChange={(e) => {
                                  const next = draftMeal.ingredients.map((it, i) =>
                                    i === idx
                                      ? {
                                          ...it,
                                          scaledQty: Math.max(
                                            0,
                                            Number(e.target.value) || 0
                                          ),
                                        }
                                      : it
                                  );
                                  setDraftMeal(recalculateEditedMeal(draftMeal, next));
                                }}
                                className="w-14 bg-transparent text-center font-bold text-primary focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = draftMeal.ingredients.map((it, i) =>
                                    i === idx
                                      ? { ...it, scaledQty: it.scaledQty + step }
                                      : it
                                  );
                                  setDraftMeal(recalculateEditedMeal(draftMeal, next));
                                }}
                                className="rounded p-1 text-muted-foreground hover:bg-muted"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                              <span className="border-l px-1.5 text-[10px] text-muted-foreground">
                                {d.unit}
                              </span>
                            </div>
                          ) : (
                            <span className="rounded bg-muted px-2 py-0.5 font-semibold">
                              {formatIngredientQty(d.qty, d.unit)}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={draftMeal.ingredients.length <= 1}
                            onClick={() =>
                              setDraftMeal(
                                removeEditedMealIngredient(draftMeal, idx)
                              )
                            }
                            className="p-1 text-rose-500 hover:text-rose-700 disabled:opacity-30"
                            title="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busyKey !== null}
                    onClick={() => handleNoUpdate(activeMeal)}
                  >
                    <Ban className="h-3.5 w-3.5" /> No Update
                  </Button>
                  <Button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={handleSaveMealUpdate}
                  >
                    {busyKey === `save:${activeMeal}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save Menu Update
                  </Button>
                  {!publishRecord[activeMeal].published && (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyKey !== null}
                      onClick={() => handleToggleShow(activeMeal, true)}
                    >
                      <Eye className="h-4 w-4" /> Show (Publish)
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
