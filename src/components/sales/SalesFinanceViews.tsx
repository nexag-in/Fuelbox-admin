import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Banknote,
  Box,
  CheckCircle2,
  ChefHat,
  Layers,
  Package,
  PiggyBank,
  Plus,
  Receipt,
  Search,
  ShoppingBasket,
  Truck,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { isProfitLinkedExpenseFor, rupee } from "@/lib/finance";
import { addDays, ddmmyyyy, todayISO } from "@/lib/schedule";
import {
  addManualIncome,
  markManualIncomeReceived,
  reviewReserveUnlock,
  type TfbData,
} from "@/lib/supabase-data";
import { Badge, Button, Card } from "@/components/ui";
import { SalesPageHeader } from "./SalesShell";

type FilterMode = "all" | "today" | "month" | "range";

function inBounds(d: string, from: string | null, to: string | null) {
  const s = d.slice(0, 10);
  return (!from || s >= from) && (!to || s <= to);
}

/**
 * Finance Overview dashboard inside Sales Dashboard matching thefuelbox-clients/src/routes/finance.index.tsx
 * and AdminOverview totals, wired read-only to TfbData.
 */
export function SalesFinanceOverview({ data }: { data: TfbData }) {
  const today = todayISO();
  const [mode, setMode] = useState<FilterMode>("all");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  const bounds: [string | null, string | null] =
    mode === "today"
      ? [today, today]
      : mode === "month"
        ? [`${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-31`]
        : mode === "range"
          ? [from || null, to || null]
          : [null, null];

  const activeAllocs = useMemo(
    () =>
      data.paymentAllocations.filter(
        (a) => a.active && inBounds(a.allocation_date, bounds[0], bounds[1])
      ),
    [data.paymentAllocations, bounds[0], bounds[1]]
  );

  const activeExps = useMemo(
    () =>
      data.expenses.filter(
        (e) =>
          e.status === "active" &&
          inBounds(e.expense_date, bounds[0], bounds[1])
      ),
    [data.expenses, bounds[0], bounds[1]]
  );

  const activePays = useMemo(
    () =>
      data.payments.filter(
        (p) =>
          p.status === "active" &&
          inBounds(p.payment_date, bounds[0], bounds[1])
      ),
    [data.payments, bounds[0], bounds[1]]
  );

  const { foodOpen, foodReserve, kitchen, product, delivery, profit } =
    data.accountSummaries;

  const totalReceived = activePays.reduce((s, p) => s + p.paid_amount, 0);
  const trialPaid = activePays
    .filter((p) => p.kind === "trial")
    .reduce((s, p) => s + p.paid_amount, 0);
  const pkgPaid = activePays
    .filter((p) => p.kind === "package")
    .reduce((s, p) => s + p.paid_amount, 0);
  const totalBoxes = activeAllocs.reduce((s, a) => s + a.boxes, 0);
  const totalExpenses = activeExps.reduce((s, e) => s + e.amount, 0);
  const activeClientsCount = data.clients.filter(
    (c) => c.status === "active"
  ).length;

  const combinedCurrentBalance =
    profit.balance +
    foodOpen.balance +
    foodReserve.lockedBalance +
    product.balance +
    delivery.balance +
    kitchen.balance;

  // Compute period Received/Allocated & Spent respecting active date filter
  const periodCards = useMemo(() => {
    const isAll = mode === "all";
    const profitAlloc = isAll
      ? profit.opening + profit.allocated + profit.manualIncome
      : activeAllocs.reduce((s, a) => s + Number(a.profit_amount || 0), 0);
    const profitExp = isAll
      ? profit.expenses
      : activeExps
          .filter((e) => e.account === "profit")
          .reduce((s, e) => s + Number(e.amount || 0), 0);

    const foodAlloc = isAll
      ? foodOpen.opening + foodOpen.allocated + foodReserve.opening + foodReserve.allocated
      : activeAllocs.reduce(
          (s, a) =>
            s +
            Number(a.food_open_amount || 0) +
            Number(a.food_reserve_amount || 0),
          0
        );
    const foodExp = isAll
      ? foodOpen.expenses + foodReserve.reserveExpenses
      : activeExps
          .filter(
            (e) =>
              e.account === "food" && !isProfitLinkedExpenseFor(e, "food")
          )
          .reduce((s, e) => s + Number(e.amount || 0), 0);

    const prodAlloc = isAll
      ? product.opening + product.allocated
      : activeAllocs.reduce((s, a) => s + Number(a.product_amount || 0), 0);
    const prodExp = isAll
      ? product.expenses
      : activeExps
          .filter(
            (e) =>
              e.account === "product" && !isProfitLinkedExpenseFor(e, "product")
          )
          .reduce((s, e) => s + Number(e.amount || 0), 0);

    const delAlloc = isAll
      ? delivery.opening + delivery.allocated
      : activeAllocs.reduce((s, a) => s + Number(a.delivery_amount || 0), 0);
    const delExp = isAll
      ? delivery.expenses
      : activeExps
          .filter((e) => e.account === "delivery")
          .reduce((s, e) => s + Number(e.amount || 0), 0);

    const kitAlloc = isAll
      ? kitchen.opening + kitchen.allocated
      : activeAllocs.reduce((s, a) => s + Number(a.kitchen_amount ?? 0), 0);
    const kitExp = isAll
      ? kitchen.expenses
      : activeExps
          .filter((e) => e.account === "kitchen")
          .reduce((s, e) => s + Number(e.amount || 0), 0);

    return [
      {
        key: "overall",
        title: "Overall Payment",
        subtitle: `Trial: ${rupee(trialPaid)} · Package: ${rupee(pkgPaid)} · Active Clients: ${activeClientsCount} · Meal Boxes: ${totalBoxes}`,
        received: totalReceived,
        spent: totalExpenses,
        balance: combinedCurrentBalance,
        icon: Banknote,
        highlight: true,
      },
      {
        key: "profit",
        title: "Profit",
        subtitle: isAll
          ? `Allocated: ${rupee(profit.allocated)} · Manual Income: ${rupee(profit.manualIncome)}`
          : "Selected period profit allocation & expenses",
        received: profitAlloc,
        spent: profitExp,
        balance: profit.balance,
        icon: PiggyBank,
      },
      {
        key: "food",
        title: "Food Material",
        subtitle: `Open Balance: ${rupee(foodOpen.balance)} · 30% Reserve Balance: ${rupee(foodReserve.lockedBalance)}`,
        received: foodAlloc,
        spent: foodExp,
        balance: foodOpen.balance + foodReserve.lockedBalance,
        icon: ShoppingBasket,
      },
      {
        key: "product",
        title: "Product Material",
        subtitle: "Meal boxes, stickers, labels & packaging materials",
        received: prodAlloc,
        spent: prodExp,
        balance: product.balance,
        icon: Package,
      },
      {
        key: "delivery",
        title: "Delivery",
        subtitle: "Petrol & delivery service expenses",
        received: delAlloc,
        spent: delExp,
        balance: delivery.balance,
        icon: Truck,
      },
      {
        key: "cooking",
        title: "Cooking (Kitchen)",
        subtitle: "Gas, utensils, electricity & kitchen operations",
        received: kitAlloc,
        spent: kitExp,
        balance: kitchen.balance,
        icon: ChefHat,
      },
    ];
  }, [
    mode,
    profit,
    foodOpen,
    foodReserve,
    product,
    delivery,
    kitchen,
    activeAllocs,
    activeExps,
    totalReceived,
    totalExpenses,
    combinedCurrentBalance,
    trialPaid,
    pkgPaid,
    activeClientsCount,
    totalBoxes,
  ]);

  const paymentClientMap = useMemo(() => {
    const payToClient = new Map<string, string>();
    for (const p of data.payments) {
      const c = data.clients.find((cl) => cl.id === p.client_id);
      if (c) payToClient.set(p.id, c.name);
    }
    return payToClient;
  }, [data.payments, data.clients]);

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Finance Dashboard"
        subtitle="Live totals across Food 70/30, Product, Delivery, Profit, and client split allocations."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-border bg-card p-1">
              {(
                [
                  ["all", "All"],
                  ["today", "Today"],
                  ["month", "Month"],
                  ["range", "From – To"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setMode(k);
                    if (k === "range" && !from) {
                      setFrom(addDays(today, -6));
                      setTo(today);
                    }
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    mode === k
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {mode === "range" && (
              <div className="flex items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="rounded-lg border bg-card px-2 py-1"
                />
                <span>to</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="rounded-lg border bg-card px-2 py-1"
                />
              </div>
            )}
          </div>
        }
      />

      <FinanceVerticalSummaryStack cards={periodCards} />

      <Card className="rounded-2xl border bg-card p-5 shadow-sm">
        <h3 className="mb-3 font-serif text-lg font-bold">
          Recent Finance Split Entries
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/50 uppercase text-muted-foreground">
                <th className="p-3">Date</th>
                <th className="p-3">Txn ID</th>
                <th className="p-3">Client</th>
                <th className="p-3 text-right">Boxes</th>
                <th className="p-3 text-right">Product</th>
                <th className="p-3 text-right">Kitchen</th>
                <th className="p-3 text-right">Delivery</th>
                <th className="p-3 text-right">Profit</th>
                <th className="p-3 text-right">Food 70%</th>
                <th className="p-3 text-right">Food 30%</th>
              </tr>
            </thead>
            <tbody>
              {activeAllocs.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="p-6 text-center text-sm text-muted-foreground"
                  >
                    No finance split entries in this period.
                  </td>
                </tr>
              ) : (
                activeAllocs.slice(0, 15).map((a) => (
                  <tr
                    key={a.id}
                    className="border-b last:border-0 hover:bg-muted/20"
                  >
                    <td className="p-3">{ddmmyyyy(a.allocation_date)}</td>
                    <td className="p-3 font-mono">{a.txn_id}</td>
                    <td className="p-3 font-medium">
                      {paymentClientMap.get(a.payment_id) ?? "—"}
                    </td>
                    <td className="p-3 text-right">{a.boxes}</td>
                    <td className="p-3 text-right">
                      {rupee(a.product_amount)}
                    </td>
                    <td className="p-3 text-right">
                      {rupee(a.kitchen_amount ?? 0)}
                    </td>
                    <td className="p-3 text-right">
                      {rupee(a.delivery_amount)}
                    </td>
                    <td className="p-3 text-right font-semibold text-primary">
                      {rupee(a.profit_amount)}
                    </td>
                    <td className="p-3 text-right">
                      {rupee(a.food_open_amount)}
                    </td>
                    <td className="p-3 text-right">
                      {rupee(a.food_reserve_amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SalesApprovalsView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function decide(
    req: TfbData["unlockRequests"][number],
    decision: "approved" | "rejected"
  ) {
    setBusy(true);
    try {
      await reviewReserveUnlock({
        req,
        decision,
        reviewedBy: "Sales / Admin",
        lockedBalance: data.accountSummaries.foodReserve.lockedBalance,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success(
        decision === "approved"
          ? `Unlocked ${rupee(req.amount)} from 30% Reserve!`
          : "Unlock request rejected."
      );
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="30% Reserve Approvals"
        subtitle="Review and approve Food Material 30% locked reserve unlock requests."
      />
      <Card className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b bg-secondary/50 px-4 py-3">
          <h3 className="font-serif text-base font-bold">
            30% Locked Food Reserve Unlock Requests ({data.unlockRequests.length})
          </h3>
          <Badge variant="amber">
            Locked Balance: {rupee(data.accountSummaries.foodReserve.lockedBalance)}
          </Badge>
        </div>
        <div className="divide-y">
          {data.unlockRequests.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No reserve unlock requests yet.
            </div>
          ) : (
            data.unlockRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div>
                  <div className="font-bold">
                    {rupee(req.amount)} · {req.category}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {req.reason} · By {req.requested_by}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      req.status === "approved"
                        ? "green"
                        : req.status === "rejected"
                          ? "red"
                          : "amber"
                    }
                  >
                    {req.status.toUpperCase()}
                  </Badge>
                  {req.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => decide(req, "approved")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => decide(req, "rejected")}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

export function SalesPaymentHistoryView({ data }: { data: TfbData }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.payments
      .map((p) => {
        const client = data.clients.find((c) => c.id === p.client_id);
        return { p, client };
      })
      .filter(({ p, client }) => {
        if (kind !== "all" && p.kind !== kind) return false;
        if (!s) return true;
        return [
          p.txn_id,
          client?.name ?? "",
          client?.code ?? "",
          client?.phone ?? "",
          p.method,
        ]
          .join(" ")
          .toLowerCase()
          .includes(s);
      });
  }, [data.payments, data.clients, q, kind]);

  const totalPaid = rows
    .filter(({ p }) => p.status === "active")
    .reduce((sum, { p }) => sum + p.paid_amount, 0);
  const totalBalance = rows
    .filter(({ p }) => p.status === "active")
    .reduce((sum, { p }) => sum + p.balance_amount, 0);

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Payment History"
        subtitle={`${rows.length} entries · Paid ${rupee(totalPaid)} · Outstanding ${rupee(totalBalance)}`}
      />

      <Card className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative max-w-xs flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input
              placeholder="Search txn, client, phone..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="h-9 w-full rounded-xl border bg-card pr-3 pl-9 text-sm"
            />
          </div>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="h-9 rounded-xl border bg-card px-3 text-sm"
          >
            <option value="all">All payment types</option>
            <option value="trial">Trial Payments</option>
            <option value="package">Package Payments</option>
            <option value="balance">Balance Payments</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/50 uppercase text-muted-foreground">
                <th className="p-3">Txn ID</th>
                <th className="p-3">Date</th>
                <th className="p-3">Client</th>
                <th className="p-3">Type</th>
                <th className="p-3">Method</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="p-6 text-center text-sm text-muted-foreground"
                  >
                    No payments match these filters.
                  </td>
                </tr>
              ) : (
                rows.map(({ p, client }) => (
                  <tr
                    key={p.id}
                    className={`border-b last:border-0 hover:bg-muted/20 ${
                      p.status !== "active" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-3 font-mono">{p.txn_id}</td>
                    <td className="p-3">{ddmmyyyy(p.payment_date)}</td>
                    <td className="p-3 font-medium">
                      {client ? `${client.name} (${client.code})` : "—"}
                    </td>
                    <td className="p-3 capitalize">{p.kind}</td>
                    <td className="p-3">{p.method}</td>
                    <td className="p-3 text-right">{rupee(p.total_amount)}</td>
                    <td className="p-3 text-right font-semibold text-primary">
                      {rupee(p.paid_amount)}
                    </td>
                    <td className="p-3 text-right">
                      {p.balance_amount > 0 ? (
                        <span className="font-semibold text-destructive">
                          {rupee(p.balance_amount)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="p-3">
                      <Badge variant={p.status === "active" ? "green" : "red"}>
                        {p.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SalesIncomeEntryView({ data }: { data: TfbData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [incKind, setIncKind] = useState<"received" | "receivable">("received");
  const [incParty, setIncParty] = useState("");
  const [incDesc, setIncDesc] = useState("");
  const [incAmt, setIncAmt] = useState("");
  const [incDate, setIncDate] = useState(todayISO());

  async function handleAddIncome(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(incAmt);
    if (!incParty.trim() || !amt || amt <= 0) {
      toast.error("Enter party name and positive amount.");
      return;
    }
    setBusy(true);
    try {
      await addManualIncome({
        kind: incKind,
        party: incParty.trim(),
        description: incDesc.trim(),
        expectedAmount: amt,
        receivedAmount: incKind === "received" ? amt : 0,
        entryDate: incDate,
      });
      await qc.invalidateQueries({ queryKey: ["tfb-data"] });
      toast.success("Manual income saved to Supabase.");
      setIncParty("");
      setIncDesc("");
      setIncAmt("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <SalesPageHeader
        eyebrow="Finance"
        title="Income Entry"
        subtitle="Record manual income receipts and receivables."
      />
      <Card className="rounded-2xl border bg-card p-5 shadow-sm">
        <h3 className="mb-3 font-serif text-lg font-bold">
          Manual Income &amp; Receivables
        </h3>
        <form onSubmit={handleAddIncome} className="grid gap-3 text-sm sm:grid-cols-6">
          <select
            value={incKind}
            onChange={(e) =>
              setIncKind(e.target.value as "received" | "receivable")
            }
            className="rounded-xl border bg-card px-2.5 py-2 font-semibold"
          >
            <option value="received">Received</option>
            <option value="receivable">Receivable</option>
          </select>
          <input
            type="date"
            value={incDate}
            onChange={(e) => setIncDate(e.target.value)}
            className="rounded-xl border bg-card px-2.5 py-2"
          />
          <input
            value={incParty}
            onChange={(e) => setIncParty(e.target.value)}
            placeholder="Party / Event *"
            className="rounded-xl border bg-card px-3 py-2"
          />
          <input
            value={incDesc}
            onChange={(e) => setIncDesc(e.target.value)}
            placeholder="Description"
            className="rounded-xl border bg-card px-3 py-2"
          />
          <input
            type="number"
            value={incAmt}
            onChange={(e) => setIncAmt(e.target.value)}
            placeholder="Amount (₹) *"
            className="rounded-xl border bg-card px-3 py-2 font-bold"
          />
          <Button type="submit" disabled={busy}>
            <Plus className="h-4 w-4" /> Log Income
          </Button>
        </form>

        <div className="mt-4 space-y-2">
          {data.manualIncome
            .filter((m) => m.status === "active")
            .map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold">{m.party}</span> ·{" "}
                  <span className="text-muted-foreground">
                    {ddmmyyyy(m.entry_date)}{" "}
                    {m.description && `· ${m.description}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">
                    {rupee(
                      m.kind === "received"
                        ? m.received_amount
                        : m.expected_amount
                    )}
                  </span>
                  {m.kind === "receivable" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await markManualIncomeReceived(m);
                        await qc.invalidateQueries({ queryKey: ["tfb-data"] });
                      }}
                    >
                      Mark Received
                    </Button>
                  ) : (
                    <Badge variant="green">Received</Badge>
                  )}
                </div>
              </div>
            ))}
        </div>
      </Card>
    </div>
  );
}

export interface FinanceVerticalCardItem {
  key: string;
  title: string;
  subtitle?: string;
  received: number;
  spent: number;
  balance: number;
  icon: typeof Banknote;
  highlight?: boolean;
}

export function FinanceVerticalSummaryStack({
  cards,
}: {
  cards: FinanceVerticalCardItem[];
}) {
  return (
    <div className="flex flex-col space-y-4">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={card.key}
            className={`rounded-2xl border p-5 sm:p-6 shadow-sm transition ${
              card.highlight
                ? "border-primary/30 bg-accent/45"
                : "border-border bg-card"
            }`}
          >
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    card.highlight
                      ? "border-primary/30 bg-primary text-primary-foreground"
                      : "border-border bg-muted/60 text-primary"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-muted-foreground">
                      {idx + 1}.
                    </span>
                    <h3 className="font-serif text-lg font-bold text-foreground">
                      {card.title}
                    </h3>
                  </div>
                  {card.subtitle && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {card.subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:min-w-[460px]">
                <div className="rounded-xl border border-border/80 bg-card/90 px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Received / Allocated
                  </div>
                  <div className="mt-1 text-lg font-bold text-foreground tabular-nums">
                    {rupee(card.received)}
                  </div>
                </div>
                <div className="rounded-xl border border-border/80 bg-card/90 px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Spent (Expenses)
                  </div>
                  <div className="mt-1 text-lg font-bold text-rose-700 tabular-nums">
                    {rupee(card.spent)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900">
                    Current Balance
                  </div>
                  <div className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
                    {rupee(card.balance)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FinanceKpi({
  label,
  value,
  hint,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "primary" | "wine";
  icon: typeof Banknote;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${
        tone === "primary"
          ? "border-primary/25 bg-accent/60"
          : tone === "wine"
            ? "border-wine/20 bg-wine text-wine-foreground"
            : "bg-card text-card-foreground"
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 text-xs ${
          tone === "wine" ? "opacity-80" : "text-muted-foreground"
        }`}
      >
        <span>{label}</span>
        <Icon className="size-4 shrink-0" />
      </div>
      <div className="mt-1.5 text-2xl font-bold">{value}</div>
      {hint && (
        <div
          className={`mt-1 text-[11px] ${
            tone === "wine" ? "opacity-75" : "text-muted-foreground"
          }`}
        >
          {hint}
        </div>
      )}
    </div>
  );
}
