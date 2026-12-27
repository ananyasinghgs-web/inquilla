import React from "react";
import { HOW_IT_WORKS_STEPS } from "@/data/previewData";

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.1em] text-[#6D42C7]">
            How It Works
          </p>
          <h2 className="mt-3 font-display text-[clamp(1.85rem,3.4vw,2.65rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[#15131B] [text-wrap:balance]">
            From raw material to refined document in four calm steps.
          </h2>
        </div>

        <ol className="mt-14 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4 lg:gap-8">
          {HOW_IT_WORKS_STEPS.map((item, idx) => (
            <li key={item.step} className="reveal-on-scroll relative">
              <div className="flex items-center gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#DCD2F2] bg-[#F5F2FC] font-mono text-xs font-semibold text-[#5832A8]">
                  {item.step}
                </span>
                {idx < HOW_IT_WORKS_STEPS.length - 1 && (
                  <span
                    className="hidden h-px flex-1 bg-[#E8E4EF] lg:block"
                    aria-hidden="true"
                  />
                )}
              </div>

              <h3 className="mt-6 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
                {item.title}
              </h3>

              <p className="mt-2.5 text-[0.95rem] leading-[1.65] text-[#565066]">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

