import React, { useState } from "react";
import { Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import {
  ClipboardCheck,
  FilePlus2,
  ListChecks,
  Share2,
  Users,
} from "lucide-react";
import { ClientsShell, type ClientsNavItem } from "@/components/shells/ClientsShell";
import { QuotationGenerator } from "@/components/sales/QuotationGenerator";
import { EnquiryListAndConversion } from "@/components/sales/EnquiryListAndConversion";
import { ClientListAndProfile } from "@/components/sales/ClientProfileAndGrid";
import {
  DailyStatusView,
  EodReportView,
} from "@/components/sales/DailyChecklistAndReport";
import type { StaffSession, TfbData } from "@/lib/supabase-data";

export function SalesDashboard({
  data,
  session,
}: {
  data: TfbData;
  session: StaffSession;
}) {
  const [params, setParams] = useSearchParams();
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    params.get("client")
  );

  const pendingEnqCount = data.enquiries.filter(
    (e) => e.status !== "converted"
  ).length;

  const nav: ClientsNavItem[] = [
    { to: "/sales", label: "New Client / Quote", icon: FilePlus2 },
    {
      to: "/sales/enquiries",
      label: "Enquiries",
      icon: ListChecks,
      badge: pendingEnqCount,
    },
    { to: "/sales/clients", label: "Clients & 26-Box", icon: Users },
    { to: "/sales/daily", label: "Daily Status", icon: ClipboardCheck },
    { to: "/sales/eod", label: "EOD Report", icon: Share2 },
  ];

  return (
    <ClientsShell
      nav={nav}
      roleLabel={session.roleLabel}
      userName={session.displayName}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <Routes>
          <Route
            index
            element={
              <QuotationGenerator
                data={data}
                onSaved={() => setParams({})}
              />
            }
          />
          <Route
            path="enquiries"
            element={
              <EnquiryListAndConversion
                data={data}
                onConverted={(cid) => {
                  setSelectedClientId(cid);
                }}
              />
            }
          />
          <Route
            path="clients"
            element={
              <ClientListAndProfile
                data={data}
                selectedClientId={selectedClientId}
                onSelectClient={setSelectedClientId}
              />
            }
          />
          <Route path="daily" element={<DailyStatusView data={data} />} />
          <Route path="eod" element={<EodReportView data={data} />} />
          <Route path="*" element={<Navigate to="/sales" replace />} />
        </Routes>
      </div>
    </ClientsShell>
  );
}
