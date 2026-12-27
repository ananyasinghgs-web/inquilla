"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  FolderOpen,
  GitBranch,
  LayoutDashboard,
  Menu,
  Plus,
  Presentation,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { InquillaLogo } from "@/components/InquillaLogo";
import { APP_NAV_ITEMS, type AppSectionId } from "@/data/appData";
import { StartProjectModal } from "./StartProjectModal";

const NAV_ICONS: Record<
  AppSectionId,
  React.ComponentType<{ className?: string }>
> = {
  dashboard: LayoutDashboard,
  resume: FileText,
  report: Sparkles,
  presentation: Presentation,
  research: Search,
  navigator: GitBranch,
  documents: FolderOpen,
};

function SidebarContent({
  pathname,
  onNavigate,
  onNewProject,
}: {
  pathname: string;
  onNavigate?: () => void;
  onNewProject: () => void;
}) {
  const coreItems = APP_NAV_ITEMS.filter((i) => i.group === "core");
  const studioItems = APP_NAV_ITEMS.filter((i) => i.group === "studios");
  const libraryItems = APP_NAV_ITEMS.filter((i) => i.group === "library");

  const renderLink = (item: (typeof APP_NAV_ITEMS)[number]) => {
    const Icon = NAV_ICONS[item.id];
    const isActive =
      item.href === "/dashboard"
        ? pathname === "/dashboard"
        : pathname.startsWith(item.href);

    return (
      <li key={item.id}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={isActive ? "page" : undefined}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            isActive
              ? "bg-[#F5F2FC] text-[#5832A8]"
              : "text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B]"
          }`}
        >
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive ? "text-[#6D42C7]" : "text-[#6E6880]"
            }`}
            aria-hidden="true"
          />
          <span>{item.label}</span>
          {isActive && (
            <span
              className="ml-auto h-1.5 w-1.5 rounded-full bg-[#6D42C7]"
              aria-hidden="true"
            />
          )}
        </Link>
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-[#E8E4EF] px-5">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="inline-flex items-center rounded-md py-1"
          aria-label="Inquilla dashboard home"
        >
          <InquillaLogo variant="dark" size={26} />
        </Link>
        <span className="rounded border border-[#DCD2F2] bg-[#F5F2FC] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
          App
        </span>
      </div>

      <div className="px-4 pt-4">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            onNewProject();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-3.5 py-2.5 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Start New Project</span>
        </button>
      </div>

      <nav
        aria-label="Application navigation"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        <div>
          <ul className="space-y-0.5">{coreItems.map(renderLink)}</ul>
        </div>

        <div>
          <p className="mb-2 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#6E6880]">
            Studios
          </p>
          <ul className="space-y-0.5">{studioItems.map(renderLink)}</ul>
        </div>

        <div>
          <p className="mb-2 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#6E6880]">
            Intelligence & Library
          </p>
          <ul className="space-y-0.5">{libraryItems.map(renderLink)}</ul>
        </div>
      </nav>

      <div className="border-t border-[#E8E4EF] p-4 space-y-3">
        <div className="rounded-lg bg-[#FAF9FC] px-3 py-2.5 border border-[#E8E4EF]">
          <p className="text-xs font-medium text-[#15131B]">Phase 2 Workspace</p>
          <p className="mt-0.5 text-[11px] leading-snug text-[#565066]">
            UI preview. AI, auth & storage connect in later phases.
          </p>
        </div>

        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#565066] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Public website</span>
        </Link>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const drawerRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const openBtnRef = useRef<HTMLButtonElement>(null);

  const activeNavItem =
    APP_NAV_ITEMS.find((item) =>
      item.href === "/dashboard"
        ? pathname === "/dashboard"
        : pathname.startsWith(item.href)
    ) ?? APP_NAV_ITEMS[0];

  // Open native scroll-snap mobile drawer
  const openDrawer = async () => {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller) return;

    drawer.showModal();

    if (
      typeof CSS !== "undefined" &&
      !CSS.supports("scroll-initial-target", "nearest")
    ) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r))
      );
    }

    scroller.scrollTo({ left: 0, behavior: "auto" });
  };

  // Close mobile drawer smoothly by scrolling back to closed snap stop
  const closeDrawer = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
  };

  // Wire IntersectionObserver, Escape cancel, light-dismiss, and backdrop fallback
  useEffect(() => {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!drawer || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 1);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close();
          setDrawerOpen(false);
        } else if (entry.intersectionRatio === 1) {
          setDrawerOpen(true);
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] }
    );

    observer.observe(sheet);

    const onScrollFallback = () => {
      if (sheet.offsetWidth === 0) return;
      const ratio = Math.max(
        0,
        Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth)
      );
      drawer.style.setProperty("--drawer-backdrop", String(ratio));
    };

    const usesScrollFallback =
      typeof CSS !== "undefined" && !CSS.supports("animation-timeline: scroll()");

    if (usesScrollFallback) {
      scroller.addEventListener("scroll", onScrollFallback, { passive: true });
    }

    const onDrawerClick = (e: MouseEvent) => {
      if (!sheet.contains(e.target as Node)) {
        closeDrawer();
      }
    };

    const onCancel = (e: Event) => {
      if (e.cancelable) {
        e.preventDefault();
        closeDrawer();
      }
    };

    drawer.addEventListener("click", onDrawerClick);
    drawer.addEventListener("cancel", onCancel);

    return () => {
      observer.disconnect();
      if (usesScrollFallback) {
        scroller.removeEventListener("scroll", onScrollFallback);
      }
      drawer.removeEventListener("click", onDrawerClick);
      drawer.removeEventListener("cancel", onCancel);
    };
  }, []);

  return (
    <div className="flex min-h-dvh bg-[#FAF9FC] text-[#15131B]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[260px] lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E8E4EF] lg:bg-white">
        <SidebarContent
          pathname={pathname}
          onNewProject={() => setModalOpen(true)}
        />
      </aside>

      {/* Mobile Native <dialog> Scroll-Snap Drawer */}
      <dialog
        ref={drawerRef}
        id="app-nav-drawer"
        aria-label="Application navigation drawer"
        className="app-drawer lg:hidden"
      >
        <div ref={scrollerRef} className="app-drawer-scroller">
          <div ref={sheetRef} className="app-drawer-sheet relative">
            <button
              type="button"
              onClick={closeDrawer}
              autoFocus
              aria-label="Close navigation menu"
              className="absolute right-3 top-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8E4EF] bg-white text-[#565066] hover:bg-[#FAF9FC] hover:text-[#15131B]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent
              pathname={pathname}
              onNavigate={closeDrawer}
              onNewProject={() => setModalOpen(true)}
            />
          </div>
        </div>
      </dialog>

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E8E4EF] bg-white/95 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={openBtnRef}
              type="button"
              onClick={openDrawer}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="app-nav-drawer"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8E4EF] bg-white text-[#15131B] hover:bg-[#FAF9FC] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-[#15131B] sm:text-[15px]">
                {activeNavItem.label}
              </p>
              <p className="hidden truncate text-xs text-[#565066] sm:block">
                {activeNavItem.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/dashboard/documents"
              className="hidden items-center gap-1.5 rounded-lg border border-[#E8E4EF] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4557] hover:border-[#DCD2F2] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors sm:inline-flex"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#6D42C7]" aria-hidden="true" />
              <span>Library</span>
            </Link>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5832A8] transition-colors sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">New project</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </header>

        {/* Active Page Canvas */}
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-8 sm:py-10">
          {children}
        </main>
      </div>

      {/* Start New Project Modal */}
      <StartProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}

