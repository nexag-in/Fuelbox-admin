import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import type { TfbRole } from "./config/auth";
import {
  useReconcileUnifiedNegativeBalancesOnce,
  useStaffSession,
  useTfbData,
  type StaffSession,
} from "./lib/supabase-data";
import { LoginPage } from "./pages/LoginPage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { SalesDashboard } from "./pages/SalesDashboard";
import { KitchenDashboard } from "./pages/KitchenDashboard";
import { ProductDashboard } from "./pages/ProductDashboard";
import { DeliveryDashboard } from "./pages/DeliveryDashboard";
import { ProfitDashboard } from "./pages/ProfitDashboard";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

function RoleRoute({
  allowedRole,
  session,
  render,
}: {
  allowedRole: TfbRole;
  session: StaffSession;
  render: (data: NonNullable<ReturnType<typeof useTfbData>["data"]>) => React.ReactNode;
}) {
  // Strict role isolation: redirect if user attempts to visit another role's dashboard
  if (session.role !== allowedRole) {
    return <Navigate to={session.homePath} replace />;
  }

  const { data, isLoading, error } = useTfbData(true);
  useReconcileUnifiedNegativeBalancesOnce(data);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm font-semibold text-muted-foreground">
        Loading {session.roleLabel} from Supabase...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
          <div className="font-bold">Could not load Supabase data</div>
          <p className="mt-1 text-xs">{(error as Error)?.message}</p>
        </div>
      </div>
    );
  }

  return <>{render(data)}</>;
}

function AppRoutes() {
  const { session, loading } = useStaffSession();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm font-semibold text-muted-foreground">
        Checking session...
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/auth"
        element={
          session ? <Navigate to={session.homePath} replace /> : <LoginPage />
        }
      />
      <Route
        path="/"
        element={
          <Navigate to={session ? session.homePath : "/auth"} replace />
        }
      />

      <Route
        path="/admin/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="admin"
              session={session}
              render={(data) => <AdminDashboard data={data} session={session} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="/sales/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="sales"
              session={session}
              render={(data) => <SalesDashboard data={data} session={session} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="/kitchen/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="kitchen"
              session={session}
              render={(data) => <KitchenDashboard data={data} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="/product/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="product"
              session={session}
              render={(data) => <ProductDashboard data={data} session={session} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="/delivery/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="delivery"
              session={session}
              render={(data) => <DeliveryDashboard data={data} session={session} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="/profit/*"
        element={
          session ? (
            <RoleRoute
              allowedRole="finance"
              session={session}
              render={(data) => <ProfitDashboard data={data} session={session} />}
            />
          ) : (
            <Navigate to="/auth" replace />
          )
        }
      />

      <Route
        path="*"
        element={
          <Navigate to={session ? session.homePath : "/auth"} replace />
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <Toaster position="top-right" richColors />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
