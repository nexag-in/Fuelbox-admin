import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChefHat, LogOut, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/components/ui";

export type KitchenNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
};

/**
 * Exact clone of daily-meal-minder/src/components/app/AppShell.tsx
 * Uses .theme-kitchen + sticky bg-forest header ("TFBC Kitchen") + max-w-3xl + fixed 5-tab bottom bar.
 */
export function KitchenShell({
  nav,
  children,
}: {
  nav: KitchenNavItem[];
  children: React.ReactNode;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  }

  return (
    <div className="theme-kitchen min-h-screen bg-background pb-24 text-foreground">
      <header className="sticky top-0 z-30 bg-forest text-forest-foreground">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <ChefHat className="h-5 w-5" />
            <span className="font-display font-bold tracking-tight">
              TFBC Kitchen
            </span>
          </div>
          <button
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            className="grid h-10 w-10 place-items-center rounded-full hover:bg-forest-foreground/10"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] shadow-card">
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/kitchen"}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-1 py-2.5 text-xs font-medium",
                  isActive ? "text-primary" : "text-muted-foreground"
                )
              }
            >
              <Icon className="h-6 w-6" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
