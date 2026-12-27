"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  FileText,
  Presentation,
  Search,
  Sparkles,
} from "lucide-react";
import type { StudioKey } from "@/data/previewData";

const STUDIOS: {
  key: StudioKey;
  label: string;
  tabId: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: "resume",
    label: "Resume Studio",
    tabId: "tab-resume",
    icon: FileText,
  },
  {
    key: "report",
    label: "Report Studio",
    tabId: "tab-report",
    icon: Sparkles,
  },
  {
    key: "presentation",
    label: "Presentation Studio",
    tabId: "tab-presentation",
    icon: Presentation,
  },
  {
    key: "research",
    label: "Research Studio",
    tabId: "tab-research",
    icon: Search,
  },
];

export function WorkspacePreviews() {
  const [active, setActive] = useState<StudioKey>("resume");
  const tabRefs = useRef<Record<StudioKey, HTMLButtonElement | null>>({
    resume: null,
    report: null,
    presentation: null,
    research: null,
  });
  const panelRefs = useRef<Record<StudioKey, HTMLDivElement | null>>({
    resume: null,
    report: null,
    presentation: null,
    research: null,
  });

  // Listen to studio selection events dispatched from Navbar or FeatureOverview
  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<StudioKey>;
      if (custom.detail && tabRefs.current[custom.detail]) {
        setActive(custom.detail);
      }
    };
    window.addEventListener("inquilla:select-studio", handler);
    return () => window.removeEventListener("inquilla:select-studio", handler);
  }, []);

  // Sync tab selection when find-in-page matches content inside hidden="until-found" panels
  useEffect(() => {
    const cleanups: (() => void)[] = [];
    for (const studio of STUDIOS) {
      const panel = panelRefs.current[studio.key];
      if (!panel) continue;
      const onBeforeMatch = () => setActive(studio.key);
      panel.addEventListener("beforematch", onBeforeMatch);
      cleanups.push(() =>
        panel.removeEventListener("beforematch", onBeforeMatch)
      );
    }
    return () => cleanups.forEach((fn) => fn());
  }, []);

  // Apply hidden="until-found" attribute accurately via DOM for cross-browser support
  useEffect(() => {
    for (const studio of STUDIOS) {
      const panel = panelRefs.current[studio.key];
      if (!panel) continue;
      if (studio.key === active) {
        panel.removeAttribute("hidden");
        panel.tabIndex = 0;
      } else {
        panel.setAttribute("hidden", "until-found");
        panel.removeAttribute("tabindex");
      }
    }
    const tabEl = tabRefs.current[active];
    if (tabEl) {
      tabEl.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [active]);

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex = index;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % STUDIOS.length;
    else if (e.key === "ArrowLeft")
      nextIndex = (index - 1 + STUDIOS.length) % STUDIOS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = STUDIOS.length - 1;
    else return;

    e.preventDefault();
    const nextStudio = STUDIOS[nextIndex];
    setActive(nextStudio.key);
    tabRefs.current[nextStudio.key]?.focus();
  };

  return (
    <section id="workspaces" className="bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.1em] text-[#6D42C7]">
              Workspace Previews
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.85rem,3.4vw,2.65rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[#15131B] [text-wrap:balance]">
              Four dedicated studios built for the way you write.
            </h2>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
            Static sample content · Phase 1 preview
          </p>
        </div>

        {/* Accessible Single-Row Tablist */}
        <div
          role="tablist"
          aria-label="Inquilla workspace studios"
          className="studio-tablist mt-12 border-b border-[#E8E4EF] gap-2 sm:gap-6"
        >
          {STUDIOS.map((studio, index) => {
            const Icon = studio.icon;
            const isSelected = active === studio.key;
            return (
              <button
                key={studio.key}
                ref={(el) => {
                  tabRefs.current[studio.key] = el;
                }}
                type="button"
                role="tab"
                id={studio.tabId}
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActive(studio.key)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className="studio-tab inline-flex items-center gap-2 px-1 py-4 text-sm font-medium whitespace-nowrap"
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{studio.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Panels placed in single CSS grid cell so hidden="until-found" leaves zero gaps */}
        <div className="mt-8 grid">
          {/* Panel 1: Resume Studio */}
          <div
            ref={(el) => {
              panelRefs.current.resume = el;
            }}
            role="tabpanel"
            aria-labelledby="tab-resume"
            className="col-start-1 row-start-1"
          >
            <div className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white shadow-[0_18px_48px_-24px_rgba(21,19,27,0.12)]">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Resume Sheet */}
                <div className="p-6 sm:p-10 lg:col-span-7">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E8E4EF] pb-5">
                    <div>
                      <h3 className="font-display text-xl font-semibold text-[#15131B]">
                        Aanya Mehta
                      </h3>
                      <p className="text-sm text-[#565066]">
                        Senior Product Manager · Climate & Infrastructure SaaS
                      </p>
                    </div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#6D42C7]">
                      Resume Studio
                    </span>
                  </div>

                  <div className="mt-6 space-y-5">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                        Selected Experience
                      </p>
                      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-[15px] font-semibold text-[#15131B]">
                          Product Lead — Gridline Analytics
                        </h4>
                        <span className="font-mono text-xs text-[#565066]">
                          2023 – Present
                        </span>
                      </div>
                      <ul className="mt-3 space-y-3 text-sm leading-relaxed text-[#4A4557]">
                        <li className="flex gap-2.5">
                          <span
                            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6D42C7]"
                            aria-hidden="true"
                          />
                          <span>
                            Launched regional forecasting workflows adopted by
                            18 utility operators, cutting manual reporting prep
                            by 42%.
                          </span>
                        </li>
                        <li className="flex gap-2.5 rounded-lg bg-[#F5F2FC] p-2.5 -mx-2.5 text-[#15131B]">
                          <span
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6D42C7]"
                            aria-hidden="true"
                          />
                          <span>
                            Managed cross-functional roadmap for enterprise
                            onboarding and stakeholder alignment.
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className="border-t border-[#E8E4EF] pt-5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                        Core Capabilities
                      </p>
                      <p className="mt-2 text-sm text-[#4A4557]">
                        Product Strategy · Enterprise Discovery · Pricing
                        Packaging · Regulatory Workflows · SQL & Cohort Analysis
                      </p>
                    </div>
                  </div>
                </div>

                {/* Resume Guidance Rail */}
                <aside className="border-t border-[#E8E4EF] bg-[#FAF9FC] p-6 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                    Draft Diagnostics (Sample)
                  </p>
                  <h4 className="mt-2 font-display text-lg font-semibold text-[#15131B]">
                    Sharpen outcome specificity
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-[#565066]">
                    Compare how clearly each bullet communicates measurable
                    scope against a target role description.
                  </p>

                  <div className="mt-6 space-y-3">
                    <div className="rounded-xl border border-[#DCD2F2] bg-white p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#5832A8]">
                        <AlertCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Highlighted bullet needs an outcome</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#565066]">
                        “Managed cross-functional roadmap” describes activity.
                        Replace with onboarding duration reduction or activation
                        impact.
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#15131B]">
                        <Check
                          className="h-4 w-4 text-[#6D42C7]"
                          aria-hidden="true"
                        />
                        <span>Clean section hierarchy</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#565066]">
                        Consistent chronology, concise summary header, and
                        scannable role formatting ready for ATS export.
                      </p>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          </div>

          {/* Panel 2: Report Studio */}
          <div
            ref={(el) => {
              panelRefs.current.report = el;
            }}
            role="tabpanel"
            aria-labelledby="tab-report"
            hidden
            className="col-start-1 row-start-1"
          >
            <div className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white shadow-[0_18px_48px_-24px_rgba(21,19,27,0.12)]">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="p-6 sm:p-10 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-[#E8E4EF] pb-5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6D42C7]">
                      Report Studio · Sample Brief
                    </span>
                    <span className="font-mono text-xs text-[#565066]">
                      2,555 words
                    </span>
                  </div>
                  <h3 className="mt-6 font-display text-xl font-semibold tracking-[-0.02em] text-[#15131B] sm:text-2xl">
                    Annual Renewable Grid Transition Report 2026
                  </h3>
                  <p className="mt-4 text-[15px] leading-[1.72] text-[#4A4557]">
                    Regional transmission bottlenecks slowed clean-capacity
                    integration across three of four northern corridors. While
                    utility-scale storage prices stabilized in the first half,
                    interconnection queue delays drove the largest share of
                    project schedule variance.
                  </p>

                  {/* Section Length Balance Bars */}
                  <div className="mt-8 space-y-4">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                      Section Proportion
                    </p>
                    {[
                      { name: "01 Executive Summary", pct: 22, note: "Balanced" },
                      { name: "02 Analytical Findings", pct: 54, note: "Heavy" },
                      { name: "03 Recommendations", pct: 24, note: "Balanced" },
                    ].map((bar) => (
                      <div key={bar.name}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="font-medium text-[#15131B]">
                            {bar.name}
                          </span>
                          <span className="font-mono text-[#565066]">
                            {bar.pct}% · {bar.note}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#F5F2FC]">
                          <div
                            className="h-full rounded-full bg-[#6D42C7]"
                            style={{ width: `${bar.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <aside className="border-t border-[#E8E4EF] bg-[#FAF9FC] p-6 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                    Review Checklist (Sample)
                  </p>
                  <ul className="mt-5 divide-y divide-[#E8E4EF] text-sm">
                    <li className="py-3.5 first:pt-0">
                      <p className="font-medium text-[#15131B]">
                        Executive summary alignment
                      </p>
                      <p className="mt-1 text-xs text-[#565066]">
                        Key recommendation matches findings in Section 03 with
                        consistent timeframe terminology.
                      </p>
                    </li>
                    <li className="py-3.5">
                      <p className="font-medium text-[#5832A8]">
                        1 citation gap flagged
                      </p>
                      <p className="mt-1 text-xs text-[#565066]">
                        Interconnection tariff deadline in Section 01.2 lacks a
                        primary filing link.
                      </p>
                    </li>
                    <li className="py-3.5 last:pb-0">
                      <p className="font-medium text-[#15131B]">
                        Tonal consistency
                      </p>
                      <p className="mt-1 text-xs text-[#565066]">
                        Formal analytical register maintained throughout without
                        casual drift.
                      </p>
                    </li>
                  </ul>
                </aside>
              </div>
            </div>
          </div>

          {/* Panel 3: Presentation Studio */}
          <div
            ref={(el) => {
              panelRefs.current.presentation = el;
            }}
            role="tabpanel"
            aria-labelledby="tab-presentation"
            hidden
            className="col-start-1 row-start-1"
          >
            <div className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white shadow-[0_18px_48px_-24px_rgba(21,19,27,0.12)]">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Active Slide Preview */}
                <div className="p-6 sm:p-10 lg:col-span-8">
                  <div className="flex items-center justify-between text-xs text-[#565066]">
                    <span className="font-mono uppercase tracking-[0.08em] text-[#6D42C7]">
                      Presentation Studio · Slide 04 of 12
                    </span>
                    <span className="font-mono">16:9 Canvas</span>
                  </div>

                  <div className="mt-5 flex aspect-[16/9] flex-col justify-between rounded-xl bg-[#15131B] p-6 text-white sm:p-9">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#C4B0F2]">
                        Why teams adopt Inquilla
                      </span>
                      <span className="font-mono text-[11px] text-white/60">
                        04
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display text-xl font-semibold leading-tight tracking-[-0.025em] sm:text-3xl">
                        Clear thinking stalls when review happens too late.
                      </h3>
                      <div className="mt-6 grid grid-cols-1 gap-4 border-t border-white/15 pt-5 text-xs text-white/80 sm:grid-cols-3">
                        <div>
                          <p className="font-mono text-[#C4B0F2]">01</p>
                          <p className="mt-1 font-medium text-white">
                            Scattered sources
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[#C4B0F2]">02</p>
                          <p className="mt-1 font-medium text-white">
                            Hidden logic gaps
                          </p>
                        </div>
                        <div>
                          <p className="font-mono text-[#C4B0F2]">03</p>
                          <p className="mt-1 font-medium text-white">
                            Late structural rewrites
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Deck Sequence & Pacing Rail */}
                <aside className="border-t border-[#E8E4EF] bg-[#FAF9FC] p-6 sm:p-8 lg:col-span-4 lg:border-l lg:border-t-0">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                    Story Arc & Notes
                  </p>
                  <ol className="mt-4 space-y-2 text-sm">
                    <li className="rounded-lg px-3 py-2 text-[#565066]">
                      01 · Title & Opening Framing
                    </li>
                    <li className="rounded-lg px-3 py-2 text-[#565066]">
                      02 · Context: Document Volume
                    </li>
                    <li className="rounded-lg px-3 py-2 text-[#565066]">
                      03 · Current Workflow Friction
                    </li>
                    <li className="rounded-lg bg-white border border-[#DCD2F2] px-3 py-2 font-medium text-[#5832A8]">
                      04 · Late-Stage Review Cost
                    </li>
                    <li className="rounded-lg px-3 py-2 text-[#565066]">
                      05 · Unified Studio Approach
                    </li>
                  </ol>
                  <div className="mt-6 border-t border-[#E8E4EF] pt-4">
                    <p className="text-xs font-medium text-[#15131B]">
                      Pacing note (Sample)
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#565066]">
                      Keep Slide 04 under 45 seconds. Transition directly from
                      late structural rewrites into the Navigator walkthrough.
                    </p>
                  </div>
                </aside>
              </div>
            </div>
          </div>

          {/* Panel 4: Research Studio */}
          <div
            ref={(el) => {
              panelRefs.current.research = el;
            }}
            role="tabpanel"
            aria-labelledby="tab-research"
            hidden
            className="col-start-1 row-start-1"
          >
            <div className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white shadow-[0_18px_48px_-24px_rgba(21,19,27,0.12)]">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Synthesis Canvas */}
                <div className="p-6 sm:p-10 lg:col-span-7">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6D42C7]">
                    Research Studio · Synthesis Workspace
                  </span>
                  <h3 className="mt-3 font-display text-xl font-semibold tracking-[-0.02em] text-[#15131B] sm:text-2xl">
                    Urban Heat Island Mitigation Study
                  </h3>
                  <p className="mt-4 text-[15px] leading-[1.72] text-[#4A4557]">
                    Across comparative metropolitan studies, reflective roofing
                    programs reduce afternoon surface temperatures fastest in
                    dense commercial districts{" "}
                    <span className="rounded bg-[#F5F2FC] px-1.5 py-0.5 font-mono text-xs text-[#5832A8]">
                      [S1]
                    </span>
                    . Long-term canopy expansion yields broader night-time
                    cooling benefits once maturity thresholds are crossed{" "}
                    <span className="rounded bg-[#F5F2FC] px-1.5 py-0.5 font-mono text-xs text-[#5832A8]">
                      [S2, S3]
                    </span>
                    .
                  </p>

                  <div className="mt-8 border-t border-[#E8E4EF] pt-5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                      Cross-Source Themes
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {[
                        "Albedo retrofits",
                        "Tree canopy equity",
                        "Cooling center access",
                        "10-year maintenance cost",
                      ].map((theme) => (
                        <span
                          key={theme}
                          className="rounded-full border border-[#DCD2F2] bg-[#FAF9FC] px-3 py-1 text-xs font-medium text-[#15131B]"
                        >
                          {theme}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Source Library Rail */}
                <aside className="border-t border-[#E8E4EF] bg-[#FAF9FC] p-6 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
                    Reference Shelf (Sample)
                  </p>
                  <div className="mt-4 space-y-3">
                    {[
                      {
                        tag: "S1",
                        title: "Cool Roof Performance in Dense Corridors",
                        meta: "Municipal Climate Review · 2025",
                      },
                      {
                        tag: "S2",
                        title: "Longitudinal Urban Canopy Cooling Metrics",
                        meta: "Journal of Civic Ecology · 2024",
                      },
                      {
                        tag: "S3",
                        title: "Equitable Shade Planning Frameworks",
                        meta: "Regional Planning Institute · 2025",
                      },
                    ].map((src) => (
                      <div
                        key={src.tag}
                        className="flex items-start gap-3 rounded-xl border border-[#E8E4EF] bg-white p-3.5"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#F5F2FC] font-mono text-[11px] font-semibold text-[#6D42C7]">
                          {src.tag}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#15131B] leading-snug">
                            {src.title}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#565066]">
                            <BookOpen
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{src.meta}</span>
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </aside>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

