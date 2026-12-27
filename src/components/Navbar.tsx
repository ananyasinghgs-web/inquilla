"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  FileText,
  FolderOpen,
  GitBranch,
  Menu,
  Presentation,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { InquillaLogo } from "./InquillaLogo";
import type { StudioKey } from "@/data/previewData";

const STUDIO_LINKS: {
  label: string;
  description: string;
  href: string;
  studio?: StudioKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    label: "Resume Studio",
    description: "Role alignment & impact clarity",
    href: "#workspaces",
    studio: "resume",
    icon: FileText,
  },
  {
    label: "Report Studio",
    description: "Executive briefs & evidence checks",
    href: "#workspaces",
    studio: "report",
    icon: Sparkles,
  },
  {
    label: "Presentation Studio",
    description: "Slide arcs & speaker pacing",
    href: "#workspaces",
    studio: "presentation",
    icon: Presentation,
  },
  {
    label: "Research Studio",
    description: "Source synthesis & citation mapping",
    href: "#workspaces",
    studio: "research",
    icon: Search,
  },
  {
    label: "Document Navigator",
    description: "Hierarchy & structural diagnostics",
    href: "#navigator",
    icon: GitBranch,
  },
  {
    label: "My Documents",
    description: "Organized library of active drafts",
    href: "#my-documents",
    icon: FolderOpen,
  },
];

const NAV_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "workspaces", label: "Workspaces" },
  { id: "navigator", label: "Navigator" },
  { id: "how-it-works", label: "How it works" },
];

export function selectStudio(studio: StudioKey) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("inquilla:select-studio", { detail: studio })
    );
  }
}

export function Navbar() {
  const headerRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const dropdownItemRef = useRef<HTMLLIElement>(null);
  const dropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const submenuRef = useRef<HTMLUListElement>(null);
  const isWideRef = useRef<boolean>(false);
  const hoverPreviewRef = useRef<boolean>(false);
  const lastHeaderWidthRef = useRef<number>(0);

  const [isWide, setIsWide] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("overview");
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Conditionally load popover polyfill only if native Popover API is absent
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      !Object.hasOwn(HTMLElement.prototype, "popover")
    ) {
      void import("@oddbird/popover-polyfill");
    }
  }, []);

  // Track subtle hairline border on scroll
  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Track currently visible section for aria-current indicator
  useEffect(() => {
    const ids = NAV_SECTIONS.map((s) => s.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-35% 0px -50% 0px", threshold: [0.1, 0.35, 0.6] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Measure inline fit and synchronize popover attributes cleanly
  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    const submenu = submenuRef.current;
    const trigger = dropdownTriggerRef.current;

    if (!header || !inner || !menu || !submenu || !trigger) return;

    const applyMode = (wide: boolean, wasMenuOpen: boolean) => {
      isWideRef.current = wide;
      setIsWide(wide);
      header.classList.toggle("is-wide", wide);

      if (wide) {
        menu.removeAttribute("popover");
        submenu.setAttribute("popover", "auto");
        submenu.hidden = false;
      } else {
        menu.setAttribute("popover", "auto");
        submenu.removeAttribute("popover");
        submenu.hidden = true;
        setSubmenuOpen(false);
        trigger.setAttribute("aria-expanded", "false");
        if (wasMenuOpen && typeof menu.showPopover === "function") {
          try {
            menu.showPopover();
          } catch {
            // Ignore if already open
          }
        }
      }
    };

    const measure = () => {
      let wasMenuOpen = false;
      try {
        wasMenuOpen = menu.matches(":popover-open");
      } catch {
        wasMenuOpen = false;
      }

      header.classList.add("is-measuring");
      header.classList.add("is-wide");
      menu.removeAttribute("popover");
      submenu.setAttribute("popover", "auto");

      const fits = inner.scrollWidth <= inner.clientWidth + 1;
      applyMode(fits, wasMenuOpen);

      requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    lastHeaderWidthRef.current = header.getBoundingClientRect().width;
    measure();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === header) {
          const width = entry.contentRect.width;
          if (isWideRef.current || width > lastHeaderWidthRef.current + 1) {
            measure();
          }
          lastHeaderWidthRef.current = width;
        } else {
          measure();
        }
      }
    });

    ro.observe(header);
    ro.observe(menu);

    const onMenuToggle = (e: Event) => {
      const toggleEvent = e as ToggleEvent;
      setMenuOpen(toggleEvent.newState === "open");
    };

    const onSubmenuToggle = (e: Event) => {
      const toggleEvent = e as ToggleEvent;
      const open = toggleEvent.newState === "open";
      setSubmenuOpen(open);
      trigger.setAttribute("aria-expanded", String(open));

      // Fallback positioning for browsers lacking CSS Anchor Positioning
      if (
        open &&
        isWideRef.current &&
        typeof CSS !== "undefined" &&
        !CSS.supports("position-area", "block-end")
      ) {
        const tRect = trigger.getBoundingClientRect();
        const sRect = submenu.getBoundingClientRect();
        let top = tRect.bottom + 8;
        if (top + sRect.height > window.innerHeight - 12) {
          top = Math.max(12, tRect.top - sRect.height - 8);
        }
        const left = Math.min(
          Math.max(12, tRect.left),
          Math.max(12, window.innerWidth - sRect.width - 12)
        );
        submenu.style.top = `${top}px`;
        submenu.style.left = `${left}px`;
      }
    };

    menu.addEventListener("toggle", onMenuToggle);
    submenu.addEventListener("toggle", onSubmenuToggle);

    return () => {
      ro.disconnect();
      menu.removeEventListener("toggle", onMenuToggle);
      submenu.removeEventListener("toggle", onSubmenuToggle);
    };
  }, []);

  const handleSubmenuTriggerClick = (
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const submenu = submenuRef.current;
    const trigger = dropdownTriggerRef.current;
    if (!submenu || !trigger) return;

    if (isWideRef.current) {
      if (hoverPreviewRef.current) {
        hoverPreviewRef.current = false;
        e.preventDefault();
      }
      return;
    }

    // Narrow layout: toggle inline disclosure list
    e.preventDefault();
    const nextHidden = !submenu.hidden;
    submenu.hidden = nextHidden;
    setSubmenuOpen(!nextHidden);
    trigger.setAttribute("aria-expanded", String(!nextHidden));
  };

  const handleDropdownPointerEnter = (e: React.PointerEvent) => {
    if (
      !isWideRef.current ||
      e.pointerType === "touch" ||
      typeof window === "undefined" ||
      !window.matchMedia("(hover: hover)").matches
    ) {
      return;
    }
    const submenu = submenuRef.current;
    const trigger = dropdownTriggerRef.current;
    if (!submenu || !trigger || submenu.matches(":popover-open")) return;
    try {
      hoverPreviewRef.current = true;
      submenu.showPopover();
    } catch {
      hoverPreviewRef.current = false;
    }
  };

  const handleDropdownPointerLeave = () => {
    if (!isWideRef.current || !hoverPreviewRef.current) return;
    const submenu = submenuRef.current;
    if (submenu && submenu.matches(":popover-open")) {
      try {
        submenu.hidePopover();
      } catch {
        // Ignore
      }
    }
    hoverPreviewRef.current = false;
  };

  const handleDropdownFocusOut = (e: React.FocusEvent<HTMLLIElement>) => {
    if (!isWideRef.current) return;
    const related = e.relatedTarget as Node | null;
    if (
      related &&
      dropdownItemRef.current &&
      !dropdownItemRef.current.contains(related)
    ) {
      const submenu = submenuRef.current;
      if (submenu && submenu.matches(":popover-open")) {
        try {
          submenu.hidePopover();
        } catch {
          // Ignore
        }
      }
      hoverPreviewRef.current = false;
    }
  };

  const closeMenus = () => {
    const submenu = submenuRef.current;
    const menu = menuRef.current;
    if (isWideRef.current && submenu?.matches(":popover-open")) {
      try {
        submenu.hidePopover();
      } catch {
        // Ignore
      }
    }
    if (!isWideRef.current && menu?.matches(":popover-open")) {
      try {
        menu.hidePopover();
      } catch {
        // Ignore
      }
    }
    hoverPreviewRef.current = false;
  };

  return (
    <header
      ref={headerRef}
      className={`site-header sticky top-0 z-50 w-full ${
        isScrolled ? "is-scrolled" : ""
      }`}
    >
      <div
        ref={innerRef}
        className="header-inner mx-auto flex h-[4.5rem] max-w-[1200px] items-center justify-between gap-6 px-5 sm:px-8"
      >
        <a
          href="#top"
          className="inline-flex items-center rounded-md py-1"
          aria-label="Inquilla home"
        >
          <InquillaLogo variant="dark" size={30} />
        </a>

        <nav className="site-nav flex items-center" aria-label="Primary">
          <button
            className="menu-button inline-flex items-center gap-2 rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2 text-sm font-medium text-[#15131B] hover:border-[#DCD2F2] hover:bg-[#FAF9FC] transition-colors"
            type="button"
            aria-controls="site-menu"
            aria-expanded={menuOpen}
            {...({
              popovertarget: "site-menu",
              popovertargetaction: "toggle",
            } as React.ButtonHTMLAttributes<HTMLButtonElement>)}
          >
            {menuOpen ? (
              <X className="h-4 w-4 text-[#565066]" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4 text-[#565066]" aria-hidden="true" />
            )}
            <span>Menu</span>
          </button>

          <ul
            ref={menuRef}
            id="site-menu"
            className="site-menu list-none"
            {...({ popover: "auto" } as React.HTMLAttributes<HTMLUListElement>)}
          >
            <li>
              <a
                href="#overview"
                onClick={closeMenus}
                aria-current={activeSection === "overview" ? "page" : undefined}
                className="nav-link block rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
              >
                Overview
              </a>
            </li>

            <li
              ref={dropdownItemRef}
              className="nav-dropdown relative"
              onPointerEnter={handleDropdownPointerEnter}
              onPointerLeave={handleDropdownPointerLeave}
              onBlur={handleDropdownFocusOut}
            >
              <button
                ref={dropdownTriggerRef}
                type="button"
                aria-expanded={submenuOpen}
                aria-controls="studios-menu"
                onClick={handleSubmenuTriggerClick}
                className="dropdown-trigger flex w-full items-center justify-between gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
                {...(isWide
                  ? ({
                      popovertarget: "studios-menu",
                    } as React.ButtonHTMLAttributes<HTMLButtonElement>)
                  : {})}
              >
                <span>Studios</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#565066] transition-transform duration-150 ${
                    submenuOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              <ul
                ref={submenuRef}
                id="studios-menu"
                className="dropdown-list list-none mt-1 space-y-0.5 pl-2 lg:mt-0 lg:pl-0"
              >
                {STUDIO_LINKS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.label}>
                      <a
                        href={item.href}
                        onClick={() => {
                          if (item.studio) selectStudio(item.studio);
                          closeMenus();
                        }}
                        className="group flex items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[#F5F2FC] transition-colors"
                      >
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F5F2FC] text-[#6D42C7] group-hover:bg-white transition-colors">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="block min-w-0">
                          <span className="block text-sm font-medium text-[#15131B] leading-snug">
                            {item.label}
                          </span>
                          <span className="block text-xs text-[#565066] leading-snug">
                            {item.description}
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </li>

            <li>
              <a
                href="#workspaces"
                onClick={closeMenus}
                aria-current={
                  activeSection === "workspaces" ? "page" : undefined
                }
                className="nav-link block rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
              >
                Workspaces
              </a>
            </li>

            <li>
              <a
                href="#navigator"
                onClick={closeMenus}
                aria-current={
                  activeSection === "navigator" ? "page" : undefined
                }
                className="nav-link block rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
              >
                Navigator
              </a>
            </li>

            <li>
              <a
                href="#how-it-works"
                onClick={closeMenus}
                aria-current={
                  activeSection === "how-it-works" ? "page" : undefined
                }
                className="nav-link block rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B] transition-colors"
              >
                How it works
              </a>
            </li>

            {!isWide && (
              <li className="mt-2 border-t border-[#E8E4EF] pt-3">
                <a
                  href="#workspaces"
                  onClick={closeMenus}
                  className="flex w-full items-center justify-center rounded-lg bg-[#6D42C7] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
                >
                  Explore previews
                </a>
              </li>
            )}
          </ul>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <a
            href="#navigator"
            className="rounded-lg px-3 py-2 text-sm font-medium text-[#4A4557] hover:text-[#15131B] transition-colors"
          >
            Platform tour
          </a>
          <a
            href="#workspaces"
            className="rounded-lg bg-[#6D42C7] px-4 py-2 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
          >
            Explore previews
          </a>
        </div>
      </div>
    </header>
  );
}
