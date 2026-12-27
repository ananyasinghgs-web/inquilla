"use client";

import React from "react";
import {
  ArrowUpRight,
  FileText,
  FolderOpen,
  GitBranch,
  Presentation,
  Search,
  Sparkles,
} from "lucide-react";
import { PRODUCT_MODULES } from "@/data/previewData";
import { selectStudio } from "./Navbar";

const MODULE_ICONS: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  "resume-studio": FileText,
  "report-studio": Sparkles,
  "presentation-studio": Presentation,
  "research-studio": Search,
  "document-navigator": GitBranch,
  "my-documents": FolderOpen,
};

export function FeatureOverview() {
  return (
    <section
      id="overview"
      className="border-y border-[#E8E4EF] bg-[#FAF9FC] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.1em] text-[#6D42C7]">
            Platform Overview
          </p>
          <h2 className="mt-3 font-display text-[clamp(1.85rem,3.4vw,2.65rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[#15131B] [text-wrap:balance]">
            Six focused modules. One disciplined workflow.
          </h2>
          <p className="mt-4 text-[1rem] leading-[1.68] text-[#565066]">
            Instead of crowding every control onto a single canvas, Inquilla
            organizes your work into dedicated studios supported by structural
            intelligence and a calm document library.
          </p>
        </div>

        {/* Clean editorial 3x2 grid using generous spacing and top hairlines */}
        <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-12 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
          {PRODUCT_MODULES.map((mod) => {
            const Icon = MODULE_ICONS[mod.id] ?? FileText;
            return (
              <article
                key={mod.id}
                className="reveal-on-scroll flex flex-col border-t border-[#DCD2F2] pt-7"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-[#E8E4EF] text-[#6D42C7]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                    {mod.category}
                  </span>
                </div>

                <h3 className="mt-6 font-display text-xl font-semibold tracking-[-0.02em] text-[#15131B]">
                  {mod.title}
                </h3>

                <p className="mt-2.5 flex-1 text-[0.95rem] leading-[1.65] text-[#565066]">
                  {mod.description}
                </p>

                <a
                  href={mod.href}
                  onClick={() => {
                    if (mod.studioTarget) selectStudio(mod.studioTarget);
                  }}
                  className="mt-6 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[#6D42C7] hover:text-[#5832A8] transition-colors"
                >
                  <span>{mod.linkLabel}</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

