"use client";

import React, { useState } from "react";
import { FileText, FolderOpen, GitBranch } from "lucide-react";
import { MY_DOCUMENTS_SAMPLE, NAVIGATOR_NODES } from "@/data/previewData";

const STATUS_STYLES: Record<string, string> = {
  Strong: "bg-[#6D42C7]/25 text-[#DFD3FA] border-[#9675DF]/40",
  "Needs citation": "bg-white/10 text-white border-white/25",
  Tighten: "bg-[#4B2C8E]/40 text-[#E7DEFC] border-[#8B6AD9]/40",
};

export function DocumentNavigatorSection() {
  const [selectedId, setSelectedId] = useState<string>(NAVIGATOR_NODES[2].id);
  const selected =
    NAVIGATOR_NODES.find((node) => node.id === selectedId) ??
    NAVIGATOR_NODES[0];

  return (
    <section
      id="navigator"
      className="dark-section bg-[#15131B] py-24 text-white sm:py-32"
    >
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Left Narrative Column */}
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[#C4B0F2]">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Document Navigator</span>
            </div>

            <h2 className="mt-5 font-display text-[clamp(1.9rem,3.4vw,2.75rem)] font-semibold leading-[1.1] tracking-[-0.03em] text-white [text-wrap:balance]">
              See the entire architecture of your document before you rewrite a
              line.
            </h2>

            <p className="mt-5 text-[1rem] leading-[1.7] text-[#C9C4D6]">
              Long drafts hide structural drift—repeated arguments, buried
              recommendations, and claims stranded without sources. Document
              Navigator maps your hierarchy clearly so you can inspect any
              section in context.
            </p>

            <dl className="mt-9 grid grid-cols-2 gap-6 border-t border-white/12 pt-7">
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Hierarchy View
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-white">
                  Jump directly across headings and sub-sections
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Structural Notes
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-white">
                  Spot gaps, overlap, and pacing imbalances early
                </dd>
              </div>
            </dl>
          </div>

          {/* Right Interactive Blueprint Tree */}
          <div className="reveal-on-scroll lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#1E1B26]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
                <span className="text-sm font-medium text-white">
                  Q4 Grid Resilience Strategy Brief
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A9A1BE]">
                  Interactive sample tree
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Tree List */}
                <div className="border-b border-white/10 p-4 md:col-span-6 md:border-b-0 md:border-r">
                  <ul className="space-y-1" role="list">
                    {NAVIGATOR_NODES.map((node) => {
                      const isSelected = node.id === selected.id;
                      return (
                        <li
                          key={node.id}
                          className={
                            node.level === 2
                              ? "relative pl-5 before:absolute before:left-2 before:top-0 before:bottom-0 before:w-px before:bg-white/15"
                              : ""
                          }
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(node.id)}
                            aria-pressed={isSelected}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${
                              isSelected
                                ? "bg-[#6D42C7]/28 text-white"
                                : "text-[#C9C4D6] hover:bg-white/6 hover:text-white"
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono text-[11px] text-[#C4B0F2] shrink-0">
                                {node.index}
                              </span>
                              <span className="truncate text-sm font-medium">
                                {node.title}
                              </span>
                            </span>
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                node.status === "Strong"
                                  ? "bg-[#9E80E8]"
                                  : "bg-white"
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Selected Node Detail Inspector */}
                <div className="flex flex-col justify-between p-6 md:col-span-6">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-[#C4B0F2]">
                        Section {selected.index}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          STATUS_STYLES[selected.status]
                        }`}
                      >
                        {selected.status}
                      </span>
                    </div>

                    <h3 className="mt-3 font-display text-lg font-semibold text-white">
                      {selected.title}
                    </h3>

                    <p className="mt-3 rounded-lg border border-white/10 bg-[#15131B] p-3.5 text-xs italic leading-relaxed text-[#C9C4D6]">
                      “{selected.excerpt}”
                    </p>

                    <p className="mt-4 text-sm leading-relaxed text-[#DFDAE8]">
                      {selected.note}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 font-mono text-[11px] text-[#A9A1BE]">
                    <span>{selected.words} words</span>
                    <span>
                      {selected.level === 1
                        ? "Primary heading"
                        : "Sub-section"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Calm My Documents Library Strip */}
        <div
          id="my-documents"
          className="mt-20 border-t border-white/12 pt-14"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[#C4B0F2]">
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>My Documents</span>
              </div>
              <h3 className="mt-2 font-display text-xl font-semibold text-white sm:text-2xl">
                Every draft and source, calmly organized.
              </h3>
            </div>
            <p className="max-w-sm text-sm text-[#A9A1BE]">
              Your central library connects directly into Document Navigator and
              all four writing studios.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {MY_DOCUMENTS_SAMPLE.map((doc) => (
              <div
                key={doc.name}
                className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-[#1E1B26] px-5 py-4"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6D42C7]/22 text-[#C4B0F2]">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {doc.name}
                  </p>
                  <p className="mt-1 text-xs text-[#A9A1BE]">
                    {doc.type} · {doc.sections}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#8E86A6]">
                    {doc.updated}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

