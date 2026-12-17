import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import logo from "@/assets/fuelbox-logo.png";
import { isSupabaseConfigured } from "@/integrations/supabase/client";
import { signInStaff } from "@/lib/supabase-data";
import { Button } from "@/components/ui";

export function LoginPage() {
  const navigate = useNavigate();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await signInStaff(login, password);
      navigate(session.homePath, { replace: true });
    } catch (err: any) {
      setError(err?.message || "Invalid username or password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Exact left brand panel from fuelbox-finance-flow/src/routes/auth.tsx */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-brand p-12 text-primary-foreground lg:flex">
        <div className="text-sm font-semibold uppercase tracking-[0.3em] opacity-80">
          Operations & Finance Portal
        </div>
        <div>
          <h1 className="text-5xl font-bold leading-tight">
            Every box.
            <br />
            Every rupee.
            <br />
            Accounted for.
          </h1>
          <p className="mt-6 max-w-md text-primary-foreground/75">
            Unified subscription, macro-scaled kitchen prep, product packaging,
            delivery routing, and 70/30 financial splits powered by Supabase.
          </p>
        </div>
        <div className="text-xs opacity-60">© THE FUEL BOX</div>
      </div>

      {/* Exact right login form from fuelbox-finance-flow/src/routes/auth.tsx */}
      <div className="flex items-center justify-center bg-background p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-6">
          <div className="flex flex-col items-center text-center">
            <img
              src={logo}
              alt="THE FUEL BOX logo"
              width={96}
              height={96}
              className="h-20 w-20 object-contain"
            />
            <h2 className="mt-3 text-2xl font-bold tracking-tight">
              THE FUEL BOX
            </h2>
            <p className="text-sm text-muted-foreground">
              Sign in to your role dashboard
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Supabase setup required:</strong> Add{" "}
              <code>VITE_SUPABASE_URL</code> and{" "}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in{" "}
              <code>tfb-unified-platform/.env</code> and run{" "}
              <code>supabase/migrations/0001_unified_schema.sql</code>.
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="login" className="text-sm font-medium">
              Email / Role ID
            </label>
            <div className="relative">
              <User className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="login"
                autoComplete="username"
                placeholder="e.g. admin@tfb.in or sales@tfb.in"
                className="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                className="h-10 w-full rounded-lg border border-input bg-card px-9 text-sm focus:ring-2 focus:ring-ring focus:outline-none"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow((s) => !s)}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Login
          </Button>
        </form>
      </div>
    </div>
  );
}
