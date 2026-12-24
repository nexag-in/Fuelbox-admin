import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/components/ui";

export type SalesNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  section?: "main" | "finance";
};

/**
 * Dedicated Sales Dashboard shell matching thefuelbox-clients/src/components/AppShell.tsx
 * pixel-for-pixel (.theme-sales cream canvas, wine top bar, white sidebar with forest-green active pills).
 */
export function SalesShell({
  nav,
  roleLabel,
  userName,
  children,
}: {
  nav: SalesNavItem[];
  roleLabel: string;
  userName: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const mainNav = nav.filter((n) => (n.section ?? "main") === "main");
  const financeNav = nav.filter((n) => n.section === "finance");

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  }

  const renderLink = (n: SalesNavItem) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.to === "/sales" || n.to === "/sales/finance"}
      onClick={() => setOpen(false)}
      className={({ isActive }) =>
        cn(
          "flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "!bg-primary !text-primary-foreground"
            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
        )
      }
    >
      <span className="flex min-w-0 items-center gap-3">
        <n.icon className="size-4 shrink-0" />
        <span className="truncate">{n.label}</span>
      </span>
      {n.badge != null && n.badge > 0 && (
        <span className="rounded-full bg-warning/30 px-2 py-0.5 text-[11px] font-semibold text-foreground">
          {n.badge}
        </span>
      )}
    </NavLink>
  );

  return (
    <div className="theme-sales min-h-screen bg-background text-foreground">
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-wine-foreground/10 px-2.5 py-1 text-xs font-semibold hover:bg-wine-foreground/20"
            >
              <LogOut className="size-3.5" /> Logout
            </button>
          </div>
        </div>
      </div>

      <div className="flex">
        <aside
          className={cn(
            "fixed inset-y-0 left-0 top-[52px] z-30 w-60 overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 transition-transform md:sticky md:top-0 md:h-[calc(100vh-52px)] md:translate-x-0",
            open ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <nav className="flex flex-col gap-1">
            {mainNav.map(renderLink)}

            {financeNav.length > 0 && (
              <>
                <div className="mt-4 mb-1 px-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/80">
                  Finance
                </div>
                {financeNav.map(renderLink)}
              </>
            )}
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

export function SalesPageHeader({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          {eyebrow}
        </p>
        <h1 className="font-serif text-3xl font-bold md:text-4xl">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {right}
    </div>
  );
}
