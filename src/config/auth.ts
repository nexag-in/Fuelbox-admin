/**
 * Centralized 6-Role Authentication & Route Configuration for The Fuel Box (TFB).
 * Edit the emails, default passwords, or display names here, and create/update
 * the matching users in Supabase Authentication (or run scripts/provision-supabase-users.mjs).
 */

export type TfbRole =
  | "admin"
  | "sales"
  | "kitchen"
  | "product"
  | "delivery"
  | "finance";

export interface RoleCredentialConfig {
  role: TfbRole;
  email: string;
  defaultPassword: string;
  displayName: string;
  roleLabel: string;
  homePath: string;
  description: string;
}

export const ROLE_CREDENTIALS: RoleCredentialConfig[] = [
  {
    role: "admin",
    email: "admin@tfb.in",
    defaultPassword: "TFB@Admin2026",
    displayName: "Admin",
    roleLabel: "Admin Master Control",
    homePath: "/admin",
    description: "Full master control, 30% reserve approvals, inventory & settings",
  },
  {
    role: "sales",
    email: "sales@tfb.in",
    defaultPassword: "TFB@Sales2026",
    displayName: "Sales Team",
    roleLabel: "Sales & Client Manager",
    homePath: "/sales",
    description: "Leads, macro quotations & stickers, enquiries, conversions, 26-box tracker & EOD",
  },
  {
    role: "kitchen",
    email: "kitchen@tfb.in",
    defaultPassword: "TFB@Kitchen2026",
    displayName: "Chef / Kitchen",
    roleLabel: "Kitchen / Food Manager",
    homePath: "/kitchen",
    description: "Daily meal prep counts, scaled ingredients, 70% open budget, forecasting & stock",
  },
  {
    role: "product",
    email: "product@tfb.in",
    defaultPassword: "TFB@Product2026",
    displayName: "Jinto · Product",
    roleLabel: "Product Material Manager",
    homePath: "/product",
    description: "Daily box counts, packaging materials, sticker queue & product ledger",
  },
  {
    role: "delivery",
    email: "delivery@tfb.in",
    defaultPassword: "TFB@Delivery2026",
    displayName: "Delivery Lead",
    roleLabel: "Delivery Operations",
    homePath: "/delivery",
    description: "Daily delivery schedule, time slots, client addresses & delivery payouts",
  },
  {
    role: "finance",
    email: "finance@tfb.in",
    defaultPassword: "TFB@Finance2026",
    displayName: "Ajith · Finance",
    roleLabel: "Profit & Expense Manager",
    homePath: "/profit",
    description: "Net profit, operational expenses, manual income & 70/30 split tracking",
  },
];

export const ROLE_BY_EMAIL: Record<string, RoleCredentialConfig> = Object.fromEntries(
  ROLE_CREDENTIALS.map((r) => [r.email.toLowerCase(), r])
);

export const ROLE_CONFIG: Record<TfbRole, RoleCredentialConfig> = Object.fromEntries(
  ROLE_CREDENTIALS.map((r) => [r.role, r])
) as Record<TfbRole, RoleCredentialConfig>;

export function normalizeLoginEmail(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (trimmed.includes("@")) return trimmed;
  // Convenience alias: typing "admin" resolves to "admin@tfb.in", etc.
  const matched = ROLE_CREDENTIALS.find((r) => r.role === trimmed);
  return matched ? matched.email : `${trimmed}@tfb.in`;
}
