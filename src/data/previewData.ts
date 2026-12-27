export type StudioKey = "resume" | "report" | "presentation" | "research";

export interface ModuleItem {
  id: string;
  title: string;
  category: string;
  description: string;
  href: string;
  studioTarget?: StudioKey;
  linkLabel: string;
}

export const PRODUCT_MODULES: ModuleItem[] = [
  {
    id: "resume-studio",
    title: "Resume Studio",
    category: "Career",
    description:
      "Refine role positioning, tighten bullet impact, and verify section balance against your target brief.",
    href: "#workspaces",
    studioTarget: "resume",
    linkLabel: "Preview studio",
  },
  {
    id: "report-studio",
    title: "Report Studio",
    category: "Strategy",
    description:
      "Structure executive summaries, surface unsupported claims, and maintain crisp tonal consistency across pages.",
    href: "#workspaces",
    studioTarget: "report",
    linkLabel: "Preview studio",
  },
  {
    id: "presentation-studio",
    title: "Presentation Studio",
    category: "Narrative",
    description:
      "Shape clear slide arcs, prune overcrowded talking points, and align speaker notes with deck pacing.",
    href: "#workspaces",
    studioTarget: "presentation",
    linkLabel: "Preview studio",
  },
  {
    id: "research-studio",
    title: "Research Studio",
    category: "Synthesis",
    description:
      "Organize sources side by side, map recurring evidence, and draft structured syntheses without tab sprawl.",
    href: "#workspaces",
    studioTarget: "research",
    linkLabel: "Preview studio",
  },
  {
    id: "document-navigator",
    title: "Document Navigator",
    category: "Structure",
    description:
      "Visualize document hierarchy as an interactive map to spot orphan sections, weak transitions, and gaps.",
    href: "#navigator",
    linkLabel: "Explore navigator",
  },
  {
    id: "my-documents",
    title: "My Documents",
    category: "Library",
    description:
      "Keep drafts, uploaded references, and active workspace editions organized in one quiet, searchable library.",
    href: "#navigator",
    linkLabel: "See how it fits",
  },
];

export interface NavigatorNode {
  id: string;
  index: string;
  title: string;
  level: 1 | 2;
  words: number;
  status: "Strong" | "Needs citation" | "Tighten";
  note: string;
  excerpt: string;
  childrenCount?: number;
}

export const NAVIGATOR_NODES: NavigatorNode[] = [
  {
    id: "exec-summary",
    index: "01",
    title: "Executive Summary",
    level: 1,
    words: 240,
    status: "Strong",
    note: "Frames the decision, timeline, and regional scope clearly within the opening two paragraphs.",
    excerpt:
      "Expanding grid-scale storage across four northern corridors lowers peak curtailment risk by 28% prior to Q4 2027 commissioning.",
    childrenCount: 2,
  },
  {
    id: "market-baseline",
    index: "01.1",
    title: "Regional Load Baseline",
    level: 2,
    words: 410,
    status: "Strong",
    note: "Consistent historical metrics (2022–2025) linked cleanly to appendix figures.",
    excerpt:
      "Evening ramp demand grew 6.4% annually across metro zones while baseload transmission capacity stayed effectively flat.",
  },
  {
    id: "policy-drivers",
    index: "01.2",
    title: "Regulatory & Tariff Drivers",
    level: 2,
    words: 315,
    status: "Needs citation",
    note: "Paragraph 2 references updated capacity-market deadlines without linking a primary filing.",
    excerpt:
      "Pending settlement rules introduce firmer penalties for unscheduled dispatch shortfalls beginning next fiscal year.",
  },
  {
    id: "findings",
    index: "02",
    title: "Core Analytical Findings",
    level: 1,
    words: 680,
    status: "Tighten",
    note: "Sub-argument on interconnection delays repeats background already established in Section 01.1.",
    excerpt:
      "Queue wait times now represent the dominant schedule variance, outpacing hardware procurement risk across three of four sites.",
    childrenCount: 2,
  },
  {
    id: "cost-sensitivity",
    index: "02.1",
    title: "Capital Sensitivity Scenarios",
    level: 2,
    words: 520,
    status: "Strong",
    note: "Clear side-by-side assumptions for base, upside, and delayed-permit scenarios.",
    excerpt:
      "A six-month delay in transformer delivery increases levelized carrying cost more sharply than a 10% cell-price variance.",
  },
  {
    id: "recommendations",
    index: "03",
    title: "Recommended Action Plan",
    level: 1,
    words: 390,
    status: "Strong",
    note: "Concrete owners, milestones, and decision gates make the closing section immediately actionable.",
    excerpt:
      "Approve Phase 1 engineering deposits in January, lock dual-vendor switchboard allocations, and revisit siting contingencies in April.",
  },
];

export const MY_DOCUMENTS_SAMPLE = [
  {
    name: "Q4 Grid Resilience Strategy Brief",
    type: "Report Studio",
    updated: "Updated 2h ago",
    sections: "6 sections",
  },
  {
    name: "Aanya Mehta — Senior PM Resume",
    type: "Resume Studio",
    updated: "Updated yesterday",
    sections: "4 sections",
  },
  {
    name: "Urban Heat Island Synthesis",
    type: "Research Studio",
    updated: "Updated 3d ago",
    sections: "9 sources",
  },
];

export const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Bring your material",
    description:
      "Add drafts, reports, research notes, or source documents into My Documents to establish one organized baseline.",
  },
  {
    step: "02",
    title: "Inspect structure & quality",
    description:
      "Open Document Navigator to view hierarchy at a glance, flag weak transitions, and locate claims needing evidence.",
  },
  {
    step: "03",
    title: "Refine in the right studio",
    description:
      "Work inside Resume, Report, Presentation, or Research Studio—each shaped around the craft of that specific format.",
  },
  {
    step: "04",
    title: "Deliver with clarity",
    description:
      "Walk away with a disciplined, cohesive document whose arguments, tone, and structure hold up under scrutiny.",
  },
];

