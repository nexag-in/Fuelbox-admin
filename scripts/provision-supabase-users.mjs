/**
 * Provisions the 6 role-based staff accounts in Supabase Auth + user_roles.
 * Usage:
 *   SUPABASE_URL="https://xxx.supabase.co" SUPABASE_SERVICE_ROLE_KEY="..." node scripts/provision-supabase-users.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables first.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const STAFF_USERS = [
  { email: "admin@tfb.in", password: "TFB@Admin2026", role: "admin", display_name: "Admin" },
  { email: "sales@tfb.in", password: "TFB@Sales2026", role: "sales", display_name: "Sales Team" },
  { email: "kitchen@tfb.in", password: "TFB@Kitchen2026", role: "kitchen", display_name: "Chef / Kitchen" },
  { email: "product@tfb.in", password: "TFB@Product2026", role: "product", display_name: "Jinto · Product" },
  { email: "delivery@tfb.in", password: "TFB@Delivery2026", role: "delivery", display_name: "Delivery Lead" },
  { email: "finance@tfb.in", password: "TFB@Finance2026", role: "finance", display_name: "Ajith · Finance" },
];

for (const u of STAFF_USERS) {
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { role: u.role, display_name: u.display_name },
  });

  if (error && !error.message.toLowerCase().includes("already")) {
    console.error(`Failed creating ${u.email}:`, error.message);
    continue;
  }

  let userId = created?.user?.id;
  if (!userId) {
    const { data: list } = await supabase.auth.admin.listUsers({ perPage: 200 });
    userId = list?.users.find((x) => x.email?.toLowerCase() === u.email)?.id;
  }

  if (userId) {
    await supabase.from("user_roles").upsert({
      user_id: userId,
      email: u.email,
      display_name: u.display_name,
      role: u.role,
    }, { onConflict: "user_id" });
    console.log(`Provisioned ${u.role.toUpperCase()}: ${u.email} / ${u.password}`);
  }
}
