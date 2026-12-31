import React, { useState } from "react";
import {
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Box,
  CalendarCheck,
  ChefHat,
  ClipboardCheck,
  Download,
  FileBarChart,
  FileCheck2,
  HandCoins,
  History,
  LayoutDashboard,
  ListChecks,
  LockOpen,
  Package,
  PiggyBank,
  ScrollText,
  ShoppingBasket,
  Truck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { ItemsIngredientsManager } from "@/components/shared/ItemsIngredientsManager";
import { ClientListAndProfile } from "@/components/sales/ClientProfileAndGrid";
import {
  DailyStatusView,
  EodReportView,
} from "@/components/sales/DailyChecklistAndReport";
import { EnquiryListAndConversion } from "@/components/sales/EnquiryListAndConversion";
import { QuotationGenerator } from "@/components/sales/QuotationGenerator";
import {
  SalesAccountPage,
  SalesFinancialReportsView,
} from "@/components/sales/SalesAccountPage";
import {
  SalesBalancePaymentView,
  SalesConversionView,
  SalesTrackingView,
} from "@/components/sales/SalesExtraClientViews";
import { SalesFinanceConvertView } from "@/components/sales/SalesFinanceConvertView";
import {
  SalesApprovalsView,
  SalesFinanceOverview,
  SalesIncomeEntryView,
  SalesPaymentHistoryView,
} from "@/components/sales/SalesFinanceViews";
import {
  SalesExcelView,
  SalesMasterMenuView,
} from "@/components/sales/SalesMasterMenuView";
import {
  SalesAuditLogView,
  SalesBoxesView,
  SalesKitchenView,
} from "@/components/sales/SalesOpsAndKitchenViews";
import { SalesOverviewDashboard } from "@/components/sales/SalesOverviewDashboard";
import {
  SalesPageHeader,
  SalesShell,
  type SalesNavItem,
} from "@/components/sales/SalesShell";
import { exportClientsWorkbook } from "@/lib/excel-export";
import {
  getPendingFinanceEntries,
  type StaffSession,
  type TfbData,
} from "@/lib/supabase-data";

export function SalesDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    params.get("client")
  );

  const pendingEnqCount = data.enquiries.filter(
    (e) => e.status !== "converted"
  ).length;
  const pendingUnlocksCount = data.unlockRequests.filter(
    (u) => u.status === "pending"
  ).length;
  const pendingConvertCount = getPendingFinanceEntries(data).length;

  const nav: SalesNavItem[] = [
    { to: "/sales", label: "Dashboard", icon: LayoutDashboard, section: "main" },
    { to: "/sales/boxes", label: "Boxes", icon: Box, section: "main" },
    {
      to: "/sales/clients",
      label: "Clients",
      icon: Users,
      section: "main",
    },
    {
      to: "/sales/new-client",
      label: "New Client",
      icon: UserPlus,
      section: "main",
    },
    {
      to: "/sales/enquiries",
      label: "Enquiries",
      icon: ListChecks,
      badge: pendingEnqCount,
      section: "main",
    },
    {
      to: "/sales/tracking",
      label: "Tracking",
      icon: CalendarCheck,
      section: "main",
    },
    {
      to: "/sales/daily",
      label: "Status",
      icon: ClipboardCheck,
      section: "main",
    },
    {
      to: "/sales/eod",
      label: "EOD",
      icon: FileCheck2,
      section: "main",
    },
    {
      to: "/sales/kitchen",
      label: "Kitchen Dashboard",
      icon: ChefHat,
      section: "main",
    },
    {
      to: "/sales/menu",
      label: "Fixed Menu",
      icon: BookOpen,
      section: "main",
    },
    {
      to: "/sales/items",
      label: "Items & Ingredients",
      icon: UtensilsCrossed,
      section: "main",
    },
    {
      to: "/sales/finance",
      label: "Finance",
      icon: Banknote,
      section: "finance",
    },
    {
      to: "/sales/finance/convert",
      label: "Convert",
      icon: ArrowLeftRight,
      badge: pendingConvertCount,
      section: "finance",
    },
    {
      to: "/sales/finance/product",
      label: "Product Material",
      icon: Package,
      section: "finance",
    },
    {
      to: "/sales/finance/profit",
      label: "Profit Management",
      icon: PiggyBank,
      section: "finance",
    },
    {
      to: "/sales/finance/food",
      label: "Food Material",
      icon: ShoppingBasket,
      section: "finance",
    },
    {
      to: "/sales/finance/kitchen",
      label: "Kitchen",
      icon: ChefHat,
      section: "finance",
    },
    {
      to: "/sales/finance/delivery",
      label: "Delivery",
      icon: Truck,
      section: "finance",
    },
    {
      to: "/sales/finance/approvals",
      label: "30% Approvals",
      icon: LockOpen,
      badge: pendingUnlocksCount,
      section: "finance",
    },
    {
      to: "/sales/finance/history",
      label: "Payment History",
      icon: History,
      section: "finance",
    },
    {
      to: "/sales/finance/income",
      label: "Income Entry",
      icon: Wallet,
      section: "finance",
    },
    {
      to: "/sales/finance/balance",
      label: "Balance Payment",
      icon: HandCoins,
      section: "finance",
    },
    {
      to: "/sales/finance/conversion",
      label: "Trial / Package Conversion",
      icon: ArrowLeftRight,
      section: "finance",
    },
    {
      to: "/sales/finance/reports",
      label: "Financial Reports",
      icon: FileBarChart,
      section: "finance",
    },
    {
      to: "/sales/excel",
      label: "Excel Downloads",
      icon: Download,
      section: "finance",
    },
    {
      to: "/sales/audit",
      label: "Audit Log",
      icon: ScrollText,
      section: "finance",
    },
  ];

  return (
    <SalesShell
      nav={nav}
      roleLabel={session.roleLabel}
      userName={session.displayName}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <Routes>
          <Route
            index
            element={
              <SalesOverviewDashboard
                data={data}
                onSelectClient={(cid) => {
                  setSelectedClientId(cid);
                  navigate("/sales/clients");
                }}
                onNewClient={() => navigate("/sales/new-client")}
              />
            }
          />
          <Route
            path="boxes"
            element={
              <SalesBoxesView
                data={data}
                onSelectClient={(cid) => {
                  setSelectedClientId(cid);
                  navigate("/sales/clients");
                }}
              />
            }
          />
          <Route
            path="new-client"
            element={
              <div className="space-y-6">
                <SalesPageHeader
                  eyebrow="Sales & Leads"
                  title="New Client / Quote"
                />
                <QuotationGenerator
                  data={data}
                  onSaved={() => navigate("/sales/enquiries")}
                  onDirectSaved={(cid) => {
                    setSelectedClientId(cid);
                    navigate("/sales/clients");
                  }}
                />
              </div>
            }
          />
          <Route
            path="enquiries"
            element={
              <div className="space-y-6">
                <SalesPageHeader
                  eyebrow="Sales & Leads"
                  title="Enquiries"
                />
                <EnquiryListAndConversion
                  data={data}
                  onEditEnquiry={(enq) =>
                    navigate(`/sales/new-client?editEnquiry=${enq.id}`)
                  }
                  onConverted={(cid) => {
                    setSelectedClientId(cid);
                    navigate("/sales/clients");
                  }}
                />
              </div>
            }
          />
          <Route
            path="clients"
            element={
              <div className="space-y-6">
                <SalesPageHeader
                  eyebrow="Client Manager"
                  title="Clients"
                  right={
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => exportClientsWorkbook(data)}
                        className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 py-2 text-sm font-medium shadow-sm hover:bg-accent hover:text-accent-foreground"
                      >
                        <Download className="size-4" /> Clients Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/sales/new-client")}
                        className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90"
                      >
                        New client
                      </button>
                    </div>
                  }
                />
                <ClientListAndProfile
                  data={data}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                />
              </div>
            }
          />
          <Route
            path="tracking"
            element={
              <SalesTrackingView
                data={data}
                onSelectClient={(cid) => {
                  setSelectedClientId(cid);
                  navigate("/sales/clients");
                }}
              />
            }
          />
          <Route
            path="daily"
            element={
              <div className="space-y-6">
                <SalesPageHeader
                  eyebrow="Deliveries"
                  title="Status"
                />
                <DailyStatusView data={data} />
              </div>
            }
          />
          <Route
            path="eod"
            element={
              <div className="space-y-6">
                <SalesPageHeader
                  eyebrow="Operations"
                  title="EOD Report"
                />
                <EodReportView data={data} />
              </div>
            }
          />
          <Route path="kitchen" element={<SalesKitchenView data={data} />} />
          <Route path="menu" element={<SalesMasterMenuView data={data} />} />
          <Route path="items" element={<ItemsIngredientsManager data={data} />} />
          <Route
            path="finance"
            element={<SalesFinanceOverview data={data} />}
          />
          <Route
            path="finance/product"
            element={
              <SalesAccountPage
                data={data}
                account="product"
                title="Product Material"
              />
            }
          />
          <Route
            path="finance/profit"
            element={
              <SalesAccountPage
                data={data}
                account="profit"
                title="Profit Management"
              />
            }
          />
          <Route
            path="finance/food"
            element={
              <SalesAccountPage
                data={data}
                account="food"
                title="Food Material"
              />
            }
          />
          <Route
            path="finance/kitchen"
            element={
              <SalesAccountPage
                data={data}
                account="kitchen"
                title="Kitchen"
              />
            }
          />
          <Route
            path="finance/delivery"
            element={
              <SalesAccountPage
                data={data}
                account="delivery"
                title="Delivery"
              />
            }
          />
          <Route
            path="finance/convert"
            element={<SalesFinanceConvertView data={data} />}
          />
          <Route
            path="finance/approvals"
            element={<SalesApprovalsView data={data} />}
          />
          <Route
            path="finance/history"
            element={<SalesPaymentHistoryView data={data} />}
          />
          <Route
            path="finance/income"
            element={<SalesIncomeEntryView data={data} />}
          />
          <Route
            path="finance/balance"
            element={<SalesBalancePaymentView data={data} />}
          />
          <Route
            path="finance/conversion"
            element={<SalesConversionView data={data} />}
          />
          <Route
            path="finance/reports"
            element={<SalesFinancialReportsView data={data} />}
          />
          <Route path="excel" element={<SalesExcelView data={data} />} />
          <Route path="audit" element={<SalesAuditLogView data={data} />} />
          <Route path="*" element={<Navigate to="/sales" replace />} />
        </Routes>
      </div>
    </SalesShell>
  );
}
