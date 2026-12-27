export type AppSectionId =
  | "dashboard"
  | "resume"
  | "report"
  | "presentation"
  | "research"
  | "navigator"
  | "documents";

export interface AppNavItem {
  id: AppSectionId;
  label: string;
  shortLabel: string;
  href: string;
  description: string;
  group: "core" | "studios" | "library";
}

export const APP_NAV_ITEMS: AppNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    href: "/dashboard",
    description: "Overview, recent documents, and shortcuts",
    group: "core",
  },
  {
    id: "resume",
    label: "Resume Studio",
    shortLabel: "Resume",
    href: "/dashboard/resume",
    description: "Upload a resume and align positioning against target roles.",
    group: "studios",
  },
  {
    id: "report",
    label: "Report Studio",
    shortLabel: "Report",
    href: "/dashboard/report",
    description: "Structure briefs, check section balance, and flag gaps.",
    group: "studios",
  },
  {
    id: "presentation",
    label: "Presentation Studio",
    shortLabel: "Presentation",
    href: "/dashboard/presentation",
    description: "Organize slide narratives, outlines, and speaker pacing.",
    group: "studios",
  },
  {
    id: "research",
    label: "Research Studio",
    shortLabel: "Research",
    href: "/dashboard/research",
    description: "Gather references, cross-check themes, and prepare synthesis.",
    group: "studios",
  },
  {
    id: "navigator",
    label: "Document Navigator",
    shortLabel: "Navigator",
    href: "/dashboard/navigator",
    description: "Inspect document hierarchy, flow, and structural notes.",
    group: "library",
  },
  {
    id: "documents",
    label: "My Documents",
    shortLabel: "Documents",
    href: "/dashboard/documents",
    description: "Browse, filter, and organize uploaded drafts in one library.",
    group: "library",
  },
];

export type DocumentStudioFilter =
  | "All"
  | "Resume"
  | "Report"
  | "Presentation"
  | "Research";

export interface SampleDocument {
  id: string;
  title: string;
  studio: Exclude<DocumentStudioFilter, "All">;
  studioRoute: string;
  format: string;
  sectionsLabel: string;
  updatedAt: string;
  status: "Draft" | "In review" | "Ready";
  isLocal?: boolean;
  sizeLabel?: string;
}

export const SAMPLE_DOCUMENTS: SampleDocument[] = [
  {
    id: "doc-grid-brief",
    title: "Q4 Grid Resilience Strategy Brief",
    studio: "Report",
    studioRoute: "/dashboard/report",
    format: "DOCX",
    sectionsLabel: "6 sections",
    updatedAt: "2 hours ago",
    status: "In review",
  },
  {
    id: "doc-pm-resume",
    title: "Aanya Mehta — Senior Product Manager Resume",
    studio: "Resume",
    studioRoute: "/dashboard/resume",
    format: "PDF",
    sectionsLabel: "4 sections",
    updatedAt: "Yesterday",
    status: "Draft",
  },
  {
    id: "doc-urban-heat",
    title: "Urban Heat Island Mitigation Study",
    studio: "Research",
    studioRoute: "/dashboard/research",
    format: "PDF Bundle",
    sectionsLabel: "3 sources",
    updatedAt: "3 days ago",
    status: "In review",
  },
  {
    id: "doc-series-a",
    title: "Series A Product Narrative Deck",
    studio: "Presentation",
    studioRoute: "/dashboard/presentation",
    format: "PPTX",
    sectionsLabel: "12 slides",
    updatedAt: "5 days ago",
    status: "Ready",
  },
  {
    id: "doc-policy-memo",
    title: "Municipal Transit Electrification Memo",
    studio: "Report",
    studioRoute: "/dashboard/report",
    format: "DOCX",
    sectionsLabel: "5 sections",
    updatedAt: "1 week ago",
    status: "Draft",
  },
  {
    id: "doc-climate-lit",
    title: "Distributed Battery Storage Literature Notes",
    studio: "Research",
    studioRoute: "/dashboard/research",
    format: "MD",
    sectionsLabel: "7 sources",
    updatedAt: "2 weeks ago",
    status: "Ready",
  },
];

export interface ActivityItem {
  id: string;
  action: string;
  target: string;
  workspace: string;
  time: string;
  href: string;
}

export const SAMPLE_ACTIVITY: ActivityItem[] = [
  {
    id: "act-1",
    action: "Prepared draft structure for",
    target: "Q4 Grid Resilience Strategy Brief",
    workspace: "Report Studio",
    time: "2h ago",
    href: "/dashboard/navigator",
  },
  {
    id: "act-2",
    action: "Saved layout checklist in",
    target: "Aanya Mehta — Senior PM Resume",
    workspace: "Resume Studio",
    time: "Yesterday",
    href: "/dashboard/resume",
  },
  {
    id: "act-3",
    action: "Grouped 3 sample references under",
    target: "Urban Heat Island Mitigation Study",
    workspace: "Research Studio",
    time: "3d ago",
    href: "/dashboard/research",
  },
  {
    id: "act-4",
    action: "Finalized slide sequence for",
    target: "Series A Product Narrative Deck",
    workspace: "Presentation Studio",
    time: "5d ago",
    href: "/dashboard/presentation",
  },
];

export interface SlideDraft {
  id: string;
  title: string;
  purpose: string;
  duration: string;
}

export const INITIAL_SLIDE_DRAFT: SlideDraft[] = [
  {
    id: "s-1",
    title: "Opening Framing & Context",
    purpose: "Anchor the problem space in one clear sentence.",
    duration: "45s",
  },
  {
    id: "s-2",
    title: "Why Late-Stage Document Review Fails",
    purpose: "Contrast scattered editing loops with structured review.",
    duration: "60s",
  },
  {
    id: "s-3",
    title: "Dedicated Studios & Document Navigator",
    purpose: "Walk through how each workspace keeps focus high.",
    duration: "90s",
  },
  {
    id: "s-4",
    title: "Expected Workflow Outcomes",
    purpose: "Summarize clarity, pacing, and structural rigor.",
    duration: "45s",
  },
];

export const RESEARCH_SAMPLE_SOURCES = [
  {
    id: "S1",
    title: "Cool Roof Performance in Dense Corridors",
    publisher: "Municipal Climate Review",
    year: "2025",
    type: "PDF",
  },
  {
    id: "S2",
    title: "Longitudinal Urban Canopy Cooling Metrics",
    publisher: "Journal of Civic Ecology",
    year: "2024",
    type: "PDF",
  },
  {
    id: "S3",
    title: "Equitable Shade Planning Frameworks",
    publisher: "Regional Planning Institute",
    year: "2025",
    type: "DOCX",
  },
];

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

