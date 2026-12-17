import React from "react";
import { X } from "lucide-react";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card text-card-foreground shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = "default",
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: "default" | "green" | "amber" | "red" | "wine";
  icon?: React.ReactNode;
}) {
  const toneCls =
    tone === "green"
      ? "border-emerald-200 bg-emerald-50/60"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50/70"
        : tone === "red"
          ? "border-rose-200 bg-rose-50/70"
          : tone === "wine"
            ? "border-stone-300 bg-stone-50"
            : "border-border bg-card";

  return (
    <div className={cn("rounded-2xl border p-4 shadow-sm", toneCls)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon && <span className="text-primary">{icon}</span>}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight text-foreground">
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function Badge({
  children,
  variant = "neutral",
  className,
}: {
  children: React.ReactNode;
  variant?: "neutral" | "green" | "amber" | "red" | "blue" | "wine";
  className?: string;
}) {
  const cls = {
    neutral: "bg-secondary text-secondary-foreground border-border",
    green: "bg-emerald-100 text-emerald-900 border-emerald-200",
    amber: "bg-amber-100 text-amber-900 border-amber-200",
    red: "bg-rose-100 text-rose-900 border-rose-200",
    blue: "bg-sky-100 text-sky-900 border-sky-200",
    wine: "bg-[#3d1f28] text-white border-[#3d1f28]",
  }[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        cls,
        className
      )}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const vCls = {
    primary:
      "bg-primary text-primary-foreground hover:opacity-90 shadow-sm disabled:opacity-50",
    secondary:
      "bg-secondary text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50",
    outline:
      "border border-border bg-card text-foreground hover:bg-muted disabled:opacity-50",
    danger:
      "bg-destructive text-destructive-foreground hover:opacity-90 disabled:opacity-50",
    ghost: "text-foreground hover:bg-muted disabled:opacity-50",
  }[variant];

  const sCls = {
    sm: "h-8 px-3 text-xs rounded-lg",
    md: "h-9 px-4 text-sm rounded-xl",
    lg: "h-11 px-5 text-sm rounded-xl",
  }[size];

  return (
    <button
      {...props}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 font-semibold transition focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed",
        vCls,
        sCls,
        className
      )}
    >
      {children}
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-2xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        className={cn(
          "max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl",
          maxWidth
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b pb-3">
          <div>
            <h3 className="text-lg font-bold text-foreground">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
