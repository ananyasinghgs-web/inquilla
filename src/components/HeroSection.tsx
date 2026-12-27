import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileText, AlertCircle } from "lucide-react";

export function HeroSection() {
  return (
    <section
      id="top"
      className="relative bg-white pt-16 pb-20 sm:pt-24 sm:pb-28 lg:pt-28 lg:pb-32"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        {/* Centered Editorial Copy */}
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-3.5 py-1 text-xs font-medium tracking-[0.02em] text-[#5832A8]">
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#6D42C7]"
              aria-hidden="true"
            />
            Research Smarter. Write Better.
          </p>

          <h1 className="font-display text-[clamp(2.4rem,5.2vw,4.15rem)] font-semibold leading-[1.06] tracking-[-0.035em] text-[#15131B] [text-wrap:balance]">
            Turn complex documents into clear, persuasive work.
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-[1.0625rem] leading-[1.68] text-[#565066] sm:text-[1.125rem]">
            Inquilla brings research synthesis, structural clarity, and focused
            editing into one calm workspace—so you can see what weakens a draft
            and strengthen every section with purpose.
          </p>

          <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row sm:flex-wrap">
            <Link
              href="/dashboard"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-6 py-3 text-sm font-medium text-white shadow-sm hover:bg-[#5832A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D42C7] transition-colors sm:w-auto"
            >
              <span>Go to Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href="#workspaces"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#DCD2F2] bg-white px-6 py-3 text-sm font-medium text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors sm:w-auto"
            >
              <span>Explore workspaces</span>
            </a>
            <a
              href="#navigator"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#DCD2F2] bg-white px-6 py-3 text-sm font-medium text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors sm:w-auto"
            >
              <span>See Document Navigator</span>
            </a>
          </div>
        </div>

        {/* Calm Architectural Preview Frame */}
        <div className="reveal-on-scroll mt-16 sm:mt-20">
          <div className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white shadow-[0_24px_64px_-20px_rgba(21,19,27,0.12)]">
            {/* Minimal Window Chrome */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E4EF] bg-[#FAF9FC] px-5 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#F5F2FC] text-[#6D42C7]">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="truncate text-sm font-medium text-[#15131B]">
                  Q4 Grid Resilience Strategy Brief
                </span>
                <span className="hidden rounded border border-[#E8E4EF] bg-white px-2 py-0.5 font-mono text-[11px] text-[#565066] sm:inline-block">
                  Report Studio
                </span>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#565066]">
                Sample preview
              </span>
            </div>

            {/* Quiet 3-Pane Editorial Workspace Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left Outline Rail */}
              <aside
                aria-label="Sample document outline"
                className="border-b border-[#E8E4EF] bg-[#FAF9FC]/70 p-5 lg:col-span-3 lg:border-b-0 lg:border-r"
              >
                <p className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#565066]">
                  Outline
                </p>
                <ul className="space-y-1 text-sm">
                  <li className="rounded-md bg-[#F5F2FC] px-2.5 py-1.5 font-medium text-[#5832A8]">
                    01 · Executive Summary
                  </li>
                  <li className="rounded-md px-2.5 py-1.5 text-[#565066]">
                    01.1 · Regional Load Baseline
                  </li>
                  <li className="rounded-md px-2.5 py-1.5 text-[#565066]">
                    01.2 · Regulatory Drivers
                  </li>
                  <li className="rounded-md px-2.5 py-1.5 text-[#565066]">
                    02 · Analytical Findings
                  </li>
                  <li className="rounded-md px-2.5 py-1.5 text-[#565066]">
                    03 · Action Plan
                  </li>
                </ul>
              </aside>

              {/* Center Document Canvas */}
              <div className="p-6 sm:p-9 lg:col-span-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6D42C7]">
                  Section 01 · Executive Summary
                </p>
                <h2 className="mt-2 font-display text-xl font-semibold tracking-[-0.02em] text-[#15131B] sm:text-2xl">
                  Prioritizing corridor storage ahead of winter peak load
                </h2>
                <div className="mt-5 space-y-4 text-[15px] leading-[1.75] text-[#4A4557]">
                  <p>
                    Expanding grid-scale storage across four northern corridors
                    lowers peak curtailment risk prior to Q4 2027 commissioning.
                    Early engineering commitments preserve transformer delivery
                    windows before supply tightens.
                  </p>
                  <p>
                    <mark className="rounded bg-[#ECE5FA] px-1.5 py-0.5 text-[#15131B] decoration-[#6D42C7] underline decoration-2 underline-offset-4">
                      Pending settlement rules introduce firmer penalties for
                      unscheduled dispatch shortfalls next fiscal year.
                    </mark>{" "}
                    Pairing phased storage procurement with dual-vendor
                    switchboards keeps carrying costs predictable across base
                    and delayed-permit scenarios.
                  </p>
                </div>
              </div>

              {/* Right Calm Review Rail */}
              <aside
                aria-label="Sample review observations"
                className="border-t border-[#E8E4EF] bg-[#FAF9FC]/50 p-5 lg:col-span-3 lg:border-l lg:border-t-0"
              >
                <p className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#565066]">
                  Quality Notes
                </p>
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#DCD2F2] bg-white p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#5832A8]">
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Evidence gap</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#565066]">
                      Add the docket reference for the updated penalty schedule
                      mentioned in paragraph two.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#E8E4EF] bg-white p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#15131B]">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[#6D42C7]"
                        aria-hidden="true"
                      />
                      <span>Clear thesis</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#565066]">
                      Decision scope and target corridor timeline are concise
                      and easy to scan.
                    </p>
                  </div>

                  <div className="pt-1 border-t border-[#E8E4EF]">
                    <div className="flex items-center justify-between text-xs text-[#565066]">
                      <span>Readability</span>
                      <span className="font-mono text-[#15131B]">Concise</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-[#565066]">
                      <span>Structure</span>
                      <span className="font-mono text-[#15131B]">
                        6 sections
                      </span>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

