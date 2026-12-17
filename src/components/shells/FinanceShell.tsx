import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import logo from "@/assets/fuelbox-logo.png";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/components/ui";

export type FinanceNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
};

/**
 * Exact clone of fuelbox-finance-flow/src/components/fb/AppShell.tsx
 */
export function FinanceShell({
  nav,
  name,
  roleLabel,
  children,
}: {
  nav: FinanceNavItem[];
  name: string;
  roleLabel: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-foreground">
          <img src={logo} alt="" width={32} height={32} className="h-8 w-8 object-contain" />
        </div>
        <div>
          <div className="font-display text-sm font-bold tracking-wide text-sidebar-accent-foreground">
            THE FUEL BOX
          </div>
          <div className="text-[11px] uppercase tracking-wider text-sidebar-foreground/60">
            {roleLabel}
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {nav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.split("/").length <= 2}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                  isActive
                    ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground"
                    : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {item.badge != null && item.badge > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-4">
        <div className="mb-3 truncate text-sm font-medium text-sidebar-accent-foreground">
          {name}
        </div>
        <button
          type="button"
          onClick={signOut}
          className="flex h-8 w-full cursor-pointer items-center justify-center rounded-lg bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:opacity-90"
        >
          <LogOut className="mr-2 h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        {sidebar}
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebar}</div>
          <div className="flex-1 bg-black/40" onClick={() => setOpen(false)}>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="m-3 rounded-lg bg-card p-2 text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-1.5 hover:bg-muted"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display font-bold">THE FUEL BOX</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
