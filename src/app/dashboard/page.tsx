"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  FileText,
  FolderOpen,
  GitBranch,
  Plus,
  Presentation,
  Search,
  Sparkles,
} from "lucide-react";
import {
  APP_NAV_ITEMS,
  SAMPLE_ACTIVITY,
  SAMPLE_DOCUMENTS,
  type AppSectionId,
} from "@/data/appData";
import { StartProjectModal } from "@/components/app/StartProjectModal";

const SHORTCUT_ICONS: Partial<
  Record<AppSectionId, React.ComponentType<{ className?: string }>>
> = {
  resume: FileText,
  report: Sparkles,
  presentation: Presentation,
  research: Search,
  navigator: GitBranch,
  documents: FolderOpen,
};

const STATUS_BADGE: Record<string, string> = {
  Draft: "bg-[#FAF9FC] text-[#565066] border-[#E8E4EF]",
  "In review": "bg-[#F5F2FC] text-[#5832A8] border-[#DCD2F2]",
  Ready: "bg-[#15131B] text-white border-[#15131B]",
};

export default function DashboardPage() {
  const [modalOpen, setModalOpen] = useState(false);

  const workspaces = APP_NAV_ITEMS.filter((item) => item.id !== "dashboard");
  const recentDocs = SAMPLE_DOCUMENTS.slice(0, 4);

  return (
    <div className="space-y-10">
      {/* Welcome Banner */}
      <section className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:flex-row sm:items-end sm:p-8">
        <div className="max-w-xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#6D42C7]">
            Workspace Overview
          </p>
          <h1 className="mt-2 font-display text-[clamp(1.65rem,3vw,2.2rem)] font-semibold tracking-[-0.03em] text-[#15131B]">
            Welcome back to Inquilla
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#565066] sm:text-[15px]">
            Choose a dedicated studio to upload a draft, inspect hierarchy in
            Document Navigator, or organize your active library.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center shrink-0">
          <Link
            href="/dashboard/navigator"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#DCD2F2] bg-white px-4 py-2.5 text-sm font-medium text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors"
          >
            <GitBranch className="h-4 w-4 text-[#6D42C7]" aria-hidden="true" />
            <span>Open Navigator</span>
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Start New Project</span>
          </button>
        </div>
      </section>

      {/* Workspace Shortcuts (All 6 Modules) */}
      <section aria-labelledby="shortcuts-heading">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            id="shortcuts-heading"
            className="font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]"
          >
            Workspace shortcuts
          </h2>
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#565066]">
            6 modules
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((item) => {
            const Icon = SHORTCUT_ICONS[item.id] ?? FileText;
            return (
              <Link
                key={item.id}
                href={item.href}
                className="group flex flex-col rounded-xl border border-[#E8E4EF] bg-white p-5 hover:border-[#C7B5ED] hover:bg-[#FAF9FC]/70 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5F2FC] text-[#6D42C7] group-hover:bg-[#6D42C7] group-hover:text-white transition-colors">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-[#8E86A6] group-hover:text-[#6D42C7] transition-colors"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-4 font-display text-[15px] font-semibold text-[#15131B]">
                  {item.label}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#565066]">
                  {item.description}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Documents + Activity Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Documents */}
        <section
          aria-labelledby="recent-docs-heading"
          className="rounded-2xl border border-[#E8E4EF] bg-white lg:col-span-8"
        >
          <div className="flex items-center justify-between gap-4 border-b border-[#E8E4EF] px-6 py-4">
            <div>
              <h2
                id="recent-docs-heading"
                className="font-display text-base font-semibold text-[#15131B]"
              >
                Recent documents
              </h2>
              <p className="text-xs text-[#565066]">
                Sample workspace items for Phase 2 navigation
              </p>
            </div>
            <Link
              href="/dashboard/documents"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6D42C7] hover:text-[#5832A8]"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <ul className="divide-y divide-[#E8E4EF]">
            {recentDocs.map((doc) => (
              <li key={doc.id}>
                <Link
                  href={doc.studioRoute}
                  className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 hover:bg-[#FAF9FC] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] text-[#6D42C7]">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#15131B]">
                        {doc.title}
                      </p>
                      <p className="text-xs text-[#565066]">
                        {doc.studio} Studio · {doc.format} · {doc.sectionsLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        STATUS_BADGE[doc.status]
                      }`}
                    >
                      {doc.status}
                    </span>
                    <span className="hidden font-mono text-[11px] text-[#6E6880] sm:inline">
                      {doc.updatedAt}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Clean Activity Overview */}
        <section
          aria-labelledby="activity-heading"
          className="rounded-2xl border border-[#E8E4EF] bg-white lg:col-span-4"
        >
          <div className="border-b border-[#E8E4EF] px-6 py-4">
            <h2
              id="activity-heading"
              className="font-display text-base font-semibold text-[#15131B]"
            >
              Activity overview
            </h2>
            <p className="text-xs text-[#565066]">Sample timeline</p>
          </div>

          <ol className="divide-y divide-[#E8E4EF]">
            {SAMPLE_ACTIVITY.map((entry) => (
              <li key={entry.id} className="px-6 py-4">
                <Link
                  href={entry.href}
                  className="group block space-y-1 text-sm"
                >
                  <p className="leading-snug text-[#4A4557]">
                    {entry.action}{" "}
                    <span className="font-medium text-[#15131B] group-hover:text-[#6D42C7] transition-colors">
                      {entry.target}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] text-[#6E6880]">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {entry.workspace} · {entry.time}
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <StartProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}

