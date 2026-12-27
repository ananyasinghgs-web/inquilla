"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  FileText,
  Presentation,
  Search,
  Sparkles,
  X,
} from "lucide-react";

const STUDIO_CHOICES = [
  {
    id: "resume",
    title: "Resume Studio",
    description: "Tailor role positioning and tighten career bullets.",
    href: "/dashboard/resume",
    icon: FileText,
  },
  {
    id: "report",
    title: "Report Studio",
    description: "Build structured executive briefs and strategy reports.",
    href: "/dashboard/report",
    icon: Sparkles,
  },
  {
    id: "presentation",
    title: "Presentation Studio",
    description: "Shape crisp slide narratives and pacing notes.",
    href: "/dashboard/presentation",
    icon: Presentation,
  },
  {
    id: "research",
    title: "Research Studio",
    description: "Organize references and draft structured syntheses.",
    href: "/dashboard/research",
    icon: Search,
  },
];

interface StartProjectModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Native modal <dialog> for starting a new workspace project.
 * Navigates directly to the chosen dedicated studio route without faking DB persistence.
 */
export function StartProjectModal({ open, onClose }: StartProjectModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [selectedHref, setSelectedHref] = useState("/dashboard/report");
  const [projectTitle, setProjectTitle] = useState("");

  // Sync modal open state with native showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Handle native close event (Esc, backdrop click, close button) & reset returnValue
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onNativeClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    dialog.addEventListener("close", onNativeClose);

    // Fallback light-dismiss for browsers lacking closedby="any" (e.g. Safari)
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (
        !("closedBy" in HTMLDialogElement.prototype) &&
        pressedOutside &&
        isOutside(e)
      ) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);

    return () => {
      dialog.removeEventListener("close", onNativeClose);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = projectTitle.trim()
      ? `${selectedHref}?title=${encodeURIComponent(projectTitle.trim())}`
      : selectedHref;
    setProjectTitle("");
    dialogRef.current?.close();
    router.push(target);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="start-project-title"
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      className="app-dialog m-auto w-[min(92dvw,34rem)] rounded-2xl border border-[#E8E4EF] bg-white p-0 text-[#15131B] shadow-[0_28px_72px_-16px_rgba(21,19,27,0.28)]"
    >
      <form onSubmit={handleSubmit} className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1
              id="start-project-title"
              className="font-display text-xl font-semibold tracking-[-0.02em] text-[#15131B]"
            >
              Start a new project
            </h1>
            <p className="mt-1 text-sm text-[#565066]">
              Choose a dedicated studio to open your workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#565066] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6">
          <label
            htmlFor="new-project-name"
            className="block text-xs font-medium uppercase tracking-[0.06em] text-[#565066]"
          >
            Project title (optional)
          </label>
          <input
            id="new-project-name"
            type="text"
            autoFocus
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            placeholder="e.g., Q1 Market Expansion Brief"
            className="mt-2 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
          />
        </div>

        <fieldset className="mt-6">
          <legend className="text-xs font-medium uppercase tracking-[0.06em] text-[#565066]">
            Select workspace
          </legend>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {STUDIO_CHOICES.map((studio) => {
              const Icon = studio.icon;
              const isSelected = selectedHref === studio.href;
              return (
                <button
                  key={studio.id}
                  type="button"
                  onClick={() => setSelectedHref(studio.href)}
                  aria-pressed={isSelected}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? "border-[#6D42C7] bg-[#F5F2FC]"
                      : "border-[#E8E4EF] bg-white hover:border-[#DCD2F2] hover:bg-[#FAF9FC]"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      isSelected
                        ? "bg-[#6D42C7] text-white"
                        : "bg-[#F5F2FC] text-[#6D42C7]"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="mt-3 text-sm font-semibold text-[#15131B]">
                    {studio.title}
                  </span>
                  <span className="mt-0.5 text-xs leading-relaxed text-[#565066]">
                    {studio.description}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-7 flex flex-col-reverse items-stretch justify-end gap-2.5 border-t border-[#E8E4EF] pt-5 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-lg border border-[#E8E4EF] bg-white px-4 py-2 text-sm font-medium text-[#15131B] hover:bg-[#FAF9FC] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-5 py-2 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
          >
            <span>Open workspace</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </dialog>
  );
}

