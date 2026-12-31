import * as XLSX from "xlsx";
import { ddmmyyyy } from "./schedule";
import type { TfbData } from "./supabase-data";

export function exportClientsWorkbook(data: TfbData) {
  const wb = XLSX.utils.book_new();

  const clientRows = data.clients.map((c) => {
    const sub = data.subscriptions.find((s) => s.client_id === c.id);
    const pays = data.payments.filter(
      (p) => p.client_id === c.id && p.status === "active"
    );
    const paid = pays.reduce((s, p) => s + p.paid_amount, 0);
    const bal = pays.reduce((s, p) => s + p.balance_amount, 0);
    return {
      Code: c.code,
      Name: c.name,
      Phone: c.phone,
      Status: c.status,
      Goal: c.goal,
      "Lead Source": c.lead_source_detail
        ? `${c.lead_source} (${c.lead_source_detail})`
        : c.lead_source,
      Plan: sub ? `${sub.type.toUpperCase()} (${sub.duration_days}d)` : "—",
      "Start Date": sub ? ddmmyyyy(sub.start_date) : "—",
      "End Date": sub ? ddmmyyyy(sub.end_date) : "—",
      "Lifetime Paid (INR)": paid,
      "Balance (INR)": bal,
    };
  });

  const payRows = data.payments.map((p) => {
    const c = data.clients.find((cl) => cl.id === p.client_id);
    return {
      "Txn ID": p.txn_id,
      Date: ddmmyyyy(p.payment_date),
      Client: c ? `${c.name} (${c.code})` : "—",
      Kind: p.kind,
      Method: p.method,
      "Total (INR)": p.total_amount,
      "Paid (INR)": p.paid_amount,
      "Balance (INR)": p.balance_amount,
      Status: p.status,
    };
  });

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clientRows), "Clients");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payRows), "Payments");
  XLSX.writeFile(wb, "TheFuelBox-Clients-Payments.xlsx");
}

export function exportAccountWorkbook(
  data: TfbData,
  account: "food" | "kitchen" | "product" | "delivery" | "profit"
) {
  const wb = XLSX.utils.book_new();
  const exps = data.expenses.filter(
    (e) => e.account === account && e.status === "active"
  );
  const rows = exps.map((e) => ({
    "Txn ID": e.txn_id,
    Date: ddmmyyyy(e.expense_date),
    Category: e.category,
    Item: e.item_name,
    Party: e.party,
    Quantity: e.quantity ?? "",
    Unit: e.unit,
    "Amount (INR)": e.amount,
    "From Reserve":
      account === "food" ? (e.uses_reserve ? "Yes (30%)" : "No (70%)") : "N/A",
    Notes: e.notes,
  }));

  const allocRows = data.paymentAllocations.map((a) => ({
    "Txn ID": a.txn_id,
    Date: ddmmyyyy(a.allocation_date),
    Boxes: a.boxes,
    "Allocated (INR)":
      account === "food"
        ? a.food_total_amount
        : account === "kitchen"
          ? Number(a.kitchen_amount ?? 0)
          : account === "product"
            ? a.product_amount
            : account === "delivery"
              ? a.delivery_amount
              : a.profit_amount,
    ...(account === "food"
      ? { "70% Open": a.food_open_amount, "30% Reserve": a.food_reserve_amount }
      : {}),
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Expenses");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(allocRows),
    "Allocations"
  );
  XLSX.writeFile(wb, `TheFuelBox-${account.toUpperCase()}-Report.xlsx`);
}
