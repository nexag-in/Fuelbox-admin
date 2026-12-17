import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/components/ui";

export type ClientsNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
};

/**
 * Exact clone of thefuelbox-clients/src/components/AppShell.tsx
 * Uses .theme-clients + bg-wine header + white sidebar with green rounded-xl active links.
 */
export function ClientsShell({
  nav,
  roleLabel,
  userName,
  children,
}: {
  nav: ClientsNavItem[];
  roleLabel: string;
  userName: string;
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

  return (
    <div className="theme-clients min-h-screen bg-background text-foreground">
      <div className="bg-wine text-wine-foreground">
        <div className="flex items-center justify-between px-4 py-3 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="md:hidden"
              onClick={() => setOpen((o) => !o)}
              aria-label="Menu"
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <span className="font-serif text-lg font-bold tracking-wide">
              TFBC · Meal Box
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs uppercase tracking-[0.2em] opacity-70 sm:block">
              {roleLabel} · {userName}
            </span>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-wine-foreground/10 px-2.5 py-1 text-xs font-semibold hover:bg-wine-foreground/20"
            >
              <LogOut className="size-3.5" /> Logout
            </button>
          </div>
        </div>
      </div>

      <div className="flex">
        <aside
          className={cn(
            "fixed inset-y-0 left-0 top-[52px] z-30 w-60 border-r bg-sidebar p-4 transition-transform md:sticky md:top-0 md:h-[calc(100vh-52px)] md:translate-x-0",
            open ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <nav className="flex flex-col gap-1">
            {nav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to.split("/").length <= 2}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "!bg-primary !text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  )
                }
              >
                <span className="flex items-center gap-3">
                  <n.icon className="size-4" />
                  {n.label}
                </span>
                {n.badge != null && n.badge > 0 && (
                  <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                    {n.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </aside>

        {open && (
          <div
            className="fixed inset-0 top-[52px] z-20 bg-foreground/20 md:hidden"
            onClick={() => setOpen(false)}
          />
        )}

        <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
