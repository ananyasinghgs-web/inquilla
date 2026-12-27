import type { Metadata } from "next";
import React, { Suspense } from "react";
import { AppShell } from "@/components/app/AppShell";

export const metadata: Metadata = {
  title: {
    default: "Dashboard · Inquilla Workspace",
    template: "%s · Inquilla Workspace",
  },
  description:
    "Inquilla SaaS application workspace for Resume, Report, Presentation, and Research Studios, Document Navigator, and My Documents.",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#FAF9FC] text-sm text-[#565066]">
          Loading Inquilla workspace…
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}

