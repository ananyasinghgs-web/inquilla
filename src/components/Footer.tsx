"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { InquillaLogo } from "./InquillaLogo";
import { selectStudio } from "./Navbar";

export function Footer() {
  return (
    <>
      {/* Calm Closing CTA Band */}
      <section className="border-t border-[#E8E4EF] bg-[#FAF9FC] py-20 sm:py-24">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-[clamp(1.85rem,3.4vw,2.65rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[#15131B] [text-wrap:balance]">
              Built for writers, analysts, and researchers who care about craft.
            </h2>
            <p className="mt-4 text-[1rem] leading-[1.68] text-[#565066]">
              Explore the Phase 1 frontend preview of Inquilla’s studios and
              Document Navigator. Authentication, document uploads, and live AI
              workflows arrive in upcoming phases.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href="#workspaces"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-6 py-3 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors sm:w-auto"
              >
                <span>Revisit workspace previews</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#top"
                className="inline-flex w-full items-center justify-center rounded-lg border border-[#DCD2F2] bg-white px-6 py-3 text-sm font-medium text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors sm:w-auto"
              >
                Back to top
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Main Footer */}
      <footer className="dark-section bg-[#15131B] text-[#C9C4D6]">
        <div className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8">
          <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
            <div className="md:col-span-5">
              <a
                href="#top"
                className="inline-flex items-center rounded-md py-1"
                aria-label="Inquilla home"
              >
                <InquillaLogo variant="light" size={30} />
              </a>
              <p className="mt-4 text-sm font-medium text-white">
                Research Smarter. Write Better.
              </p>
              <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-[#A9A1BE]">
                An AI-powered Research and Document Intelligence platform
                designed to bring structure, rigor, and calm clarity to every
                draft.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Studios
                </p>
                <ul className="mt-4 space-y-2.5 text-sm">
                  <li>
                    <a
                      href="#workspaces"
                      onClick={() => selectStudio("resume")}
                      className="hover:text-white transition-colors"
                    >
                      Resume Studio
                    </a>
                  </li>
                  <li>
                    <a
                      href="#workspaces"
                      onClick={() => selectStudio("report")}
                      className="hover:text-white transition-colors"
                    >
                      Report Studio
                    </a>
                  </li>
                  <li>
                    <a
                      href="#workspaces"
                      onClick={() => selectStudio("presentation")}
                      className="hover:text-white transition-colors"
                    >
                      Presentation Studio
                    </a>
                  </li>
                  <li>
                    <a
                      href="#workspaces"
                      onClick={() => selectStudio("research")}
                      className="hover:text-white transition-colors"
                    >
                      Research Studio
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Platform
                </p>
                <ul className="mt-4 space-y-2.5 text-sm">
                  <li>
                    <a
                      href="#overview"
                      className="hover:text-white transition-colors"
                    >
                      Overview
                    </a>
                  </li>
                  <li>
                    <a
                      href="#navigator"
                      className="hover:text-white transition-colors"
                    >
                      Document Navigator
                    </a>
                  </li>
                  <li>
                    <a
                      href="#my-documents"
                      className="hover:text-white transition-colors"
                    >
                      My Documents
                    </a>
                  </li>
                  <li>
                    <a
                      href="#how-it-works"
                      className="hover:text-white transition-colors"
                    >
                      How it works
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Status
                </p>
                <ul className="mt-4 space-y-2.5 text-sm">
                  <li className="text-white">Frontend Preview</li>
                  <li className="text-[#A9A1BE]">Phase 1 of Platform</li>
                  <li className="text-[#A9A1BE]">Sample Content Only</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-14 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-8 text-xs text-[#8E86A6] sm:flex-row sm:items-center">
            <p>© 2026 Inquilla. All rights reserved.</p>
            <p className="font-mono">
              Inquilla · Research and Document Intelligence
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}

