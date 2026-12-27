# Inquilla

**Research Smarter. Write Better.**

Inquilla is an AI-powered document intelligence and research platform built with Next.js, React, TypeScript, Tailwind CSS, and Google Gemini. It lets users upload real documents, extract structured content (with local OCR for scanned PDFs), explore document hierarchies, run grounded citation-verified AI analyses, ask streaming questions, improve writing side by side, audit resumes, and turn documents into presentation outlines.

> **Engineering Note:** Inquilla emphasizes *truthful, grounded AI* — every external Gemini request requires explicit user consent, citations are verified programmatically against the real extracted section tree, original uploaded files are never overwritten, and server API keys are never exposed to the browser.

---

## Table of Contents

- [Key Capabilities](#key-capabilities)
- [Workspaces](#workspaces)
- [Tech Stack](#tech-stack)
- [Architecture & Security Highlights](#architecture--security-highlights)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Running Automated Checks](#running-automated-checks)
- [Screenshots](#screenshots)
- [Current Limitations](#current-limitations)
- [Future Improvements](#future-improvements)

---

## Key Capabilities

- **Validated Multi-Format Upload Pipeline** — Supports `PDF`, `DOCX`, `PPTX`, `TXT`, and `MD` with magic-byte MIME verification (`file-type`), path-traversal sanitization, size ceilings (20 MB for PDF/DOCX/PPTX, 10 MB for TXT/MD; max 5 files / 50 MB per batch), and OOXML ZIP-bomb protection (`jszip`).
- **Real Server-Side Content Extraction** — Extracts normalized section hierarchies, paragraphs, lists, tables, code blocks, speaker notes, and metadata via `pdfjs-dist`, `mammoth`, `jszip` + `fast-xml-parser`, and `marked`, distinguishing source headings from inferred headings.
- **Scanned & Mixed PDF Detection + Local OCR** — Detects text-based, scanned, mixed, and encrypted PDFs. Runs selective page-level OCR locally via `tesseract.js` and `@napi-rs/canvas` (up to 25 pages per run; supports `eng`, `spa`, `fra`, `deu`, `hin`) while preserving pre-OCR snapshots.
- **Grounded AI Summaries, Key Findings & Research Gaps** — Generates structured analyses via Google Gemini (`@google/genai`), validates output strictly with Zod, strips hallucinated section IDs, verifies quoted snippets against extracted sections, and flags saved outputs as stale if the source file or OCR text changes.
- **Streaming Document Q&A (SSE)** — Progressive Server-Sent Events Q&A scoped strictly to a single document with follow-up conversation context (up to 6 recent turns), verified section/page citations, explicit `insufficient_evidence` handling, abort/stop controls, and persisted Q&A history.
- **AI Writing Improvement & Rewriting** — Eight grounded rewriting modes (`clarity`, `grammar`, `rewrite_professional`, `rewrite_academic`, `rewrite_simple`, `expand`, `shorten`, `resume_bullets`) with side-by-side comparison, alternative versions, copy controls, explicit draft-apply tracking, and revision history.
- **AI Resume Auditing** — Identifies detected vs. missing sections, weak descriptions, stronger fact-preserving bullet rewrites, and role-alignment feedback without inventing metrics or qualifications.
- **AI Presentation Outlining** — Distills uploaded documents into concise slide-by-slide titles, bullet points, speaker notes, and citations (copyable Markdown outline and scratchpad import).
- **Private Local Storage Abstraction** — Stores uploads, metadata, extracted AST JSON, analyses, and Q&A history privately inside `.inquilla-data/` (git-ignored) behind a clean `DocumentRepository` interface designed for future database migration.

---

## Workspaces

| Workspace | Route | What You Can Do |
| --- | --- | --- |
| **Resume Studio** | `/dashboard/resume` | Upload resumes (`PDF`, `DOCX`, `TXT`), add optional target role/JD context, run grounded AI resume audits, and refine bullet points without fabricating metrics. |
| **Report Studio** | `/dashboard/report` | Upload briefs/reports, generate AI summaries, key findings, and research gap analyses, stream grounded Q&A, and improve passages side by side. |
| **Presentation Studio** | `/dashboard/presentation` | Upload `PPTX` decks or source documents, inspect slides in true presentation order with speaker notes, generate slide-by-slide outlines with speaker notes, and refine slide copy. |
| **Research Studio** | `/dashboard/research` | Upload multiple reference documents, run summaries, findings, research gap analysis, and streaming Q&A, and polish prose in an academic register. |
| **Document Navigator** | `/dashboard/navigator` | Browse the real extracted hierarchy tree, inspect paragraphs/tables/lists/code blocks, run local OCR on scanned PDFs, jump from verified citations, ask streaming Q&A, and send any section to the rewriter. |
| **My Documents** | `/dashboard/documents` | Central library displaying all persisted uploads, search and studio filters, extraction/OCR status, AI readiness and saved output tags, expandable saved summary previews, and direct studio/navigator/delete actions. |

The public marketing landing page lives separately at `/`.

---

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org) (App Router, Turbopack, Cache Components)
- **UI & Language:** React 19, TypeScript 5, Tailwind CSS 4, custom accessible React components, [Lucide React](https://lucide.dev)
- **AI & Validation:** [Google Gen AI SDK (`@google/genai`)](https://www.npmjs.com/package/@google/genai) (default model: `gemini-3.5-flash-lite`), [Zod 4](https://zod.dev)
- **Document Processing & OCR:** `pdfjs-dist`, `mammoth`, `jszip`, `fast-xml-parser`, `marked`, `node-html-parser`, `file-type`, `tesseract.js`, `@napi-rs/canvas`
- **Tooling:** ESLint 10 (`eslint-config-next`), Node.js

---

## Architecture & Security Highlights

- **Server-only API keys:** `GEMINI_API_KEY` is read strictly on the server via `src/lib/ai/config.ts` (enforced with a `typeof window !== "undefined"` guard) and is never logged or exposed in `GET /api/ai/status` or browser bundles.
- **Explicit user consent:** No document text is sent to Google Gemini on upload, page load, or refresh. API routes enforce `consentConfirmed: true` and return `AI_CONSENT_REQUIRED` otherwise.
- **Prompt-injection hardening:** Uploaded document text, conversation history, and user inputs are delimited and explicitly treated as untrusted data in system instructions.
- **Verifiable provenance:** AI outputs store model metadata, included/omitted sections, OCR pages referenced, and a SHA-256 fingerprint covering both the raw file and extracted text. Any source update automatically flags prior analyses as `stale`.
- **Safe storage:** Uploaded files live strictly outside `public/` in `.inquilla-data/` (excluded via `.gitignore`), never served directly, and original files are never modified by AI actions.

---

## Project Structure

```text
inquilla/
├── scripts/                         # Automated verification scripts (Stages 3.1–3.5d)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── ai/status/           # GET safe server AI config status (no secrets)
│   │   │   └── documents/           # Upload, list (?includeAiStatus=true), get, delete
│   │   │       └── [id]/
│   │   │           ├── ocr/         # Selective local PDF OCR (tesseract.js)
│   │   │           ├── analysis/    # GET persisted analyses, outlines & revisions
│   │   │           ├── analyze/     # POST summary, key findings & research gaps
│   │   │           ├── ask/         # POST SSE streaming grounded Q&A
│   │   │           ├── qa/          # GET / DELETE document-scoped Q&A history
│   │   │           ├── improve/     # POST / PATCH writing improvement & apply tracking
│   │   │           ├── resume-analyze/        # POST grounded resume audit
│   │   │           └── presentation-outline/  # POST grounded slide outline generator
│   │   ├── dashboard/               # All 6 workspaces + overview dashboard
│   │   │   ├── documents/
│   │   │   ├── navigator/
│   │   │   ├── presentation/
│   │   │   ├── report/
│   │   │   ├── research/
│   │   │   └── resume/
│   │   └── page.tsx                 # Public landing page
│   ├── components/
│   │   ├── app/                     # AppShell, FileUploadZone & shared AI panels
│   │   └── ...                      # Landing page components
│   ├── data/                        # Clearly labelled example/sample preview data
│   └── lib/
│       ├── ai/                      # Config, Gemini provider, contextBuilder, prompts, analyzer, qa, stage35d, schemas
│       └── documents/               # Constants, validation, zipGuard, repository abstraction, extractors, ocr, client hooks
├── .env.example                     # Safe environment variable template
├── .gitignore                       # Excludes .env*, .inquilla-data/, .next/, node_modules/, keys, logs
└── package.json
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ (recommended) and **npm**
- A **Google Gemini API key** (optional to browse the app and extract/OCR documents locally; required for AI features)

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/ananyasinghgs-web/inquilla.git
   cd inquilla
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a local environment file `.env.local` in the project root (see [Environment Variables](#environment-variables) below). You can copy `.env.example` if present, or create `.env.local` manually:

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   INQUILLA_AI_MODEL=gemini-3.5-flash-lite
   INQUILLA_AI_MAX_INPUT_CHARS=120000
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) for the landing page, or [http://localhost:3000/dashboard](http://localhost:3000/dashboard) to enter the application workspaces.

### Production Build

```bash
npm run build
npm run start
```

---

## Environment Variables

All environment variables are server-side only (never prefix secrets with `NEXT_PUBLIC_`).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | For AI features | *(none)* | Google Gemini API key read from `.env.local`. Without it, upload, extraction, OCR, and navigation still work, and AI routes return an honest `503 AI_NOT_CONFIGURED` status. |
| `INQUILLA_AI_MODEL` | No | `gemini-3.5-flash-lite` | Optional Gemini model identifier override. |
| `INQUILLA_AI_MAX_INPUT_CHARS` | No | `120000` | Maximum extracted character budget sent to Gemini per request (clamped between `4000` and `500000`). |

> **Note:** `.env.local` is ignored by Git via `.gitignore` and must never be committed.

---

## Running Automated Checks

Type-check, lint, and build:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

With the dev server running at `http://localhost:3000`, run the verification scripts in `scripts/`:

```bash
node scripts/test-stage-3-1.mjs     # Upload validation, MIME checks, zip-bomb guards
node scripts/test-stage-3-2.mjs     # PDF, DOCX, PPTX, TXT & MD extraction
node scripts/test-stage-3-5a.mjs    # AI config, context builder, schemas, /api/ai/status
node scripts/test-stage-3-5b.mjs    # Summaries, findings & research gaps (mocked provider)
node scripts/test-stage-3-5c.mjs    # Streaming Q&A, citations & persistence (mocked provider)
node scripts/test-stage-3-5d.mjs    # Writing improvement, resume & deck outlines (mocked provider)
```

---

## Screenshots

> Add captured screenshots to a `docs/screenshots/` folder and update the paths below.

- **Landing Page** — `![Inquilla Landing Page](./docs/screenshots/landing.png)` *(placeholder)*
- **Dashboard Overview** — `![Inquilla Dashboard](./docs/screenshots/dashboard.png)` *(placeholder)*
- **Document Navigator & Verified Citations** — `![Document Navigator](./docs/screenshots/navigator.png)` *(placeholder)*
- **Report Studio (AI Analysis & Streaming Q&A)** — `![Report Studio](./docs/screenshots/report-studio.png)` *(placeholder)*
- **Resume Studio** — `![Resume Studio](./docs/screenshots/resume-studio.png)` *(placeholder)*
- **Presentation Studio** — `![Presentation Studio](./docs/screenshots/presentation-studio.png)` *(placeholder)*

---

## Current Limitations

- **Local development storage only:** Data is stored in `.inquilla-data/` under a single local development owner ID. Authentication and multi-user database persistence are not implemented yet.
- **No binary `.pptx` export:** Presentation Studio outputs structured, cited slide outlines and speaker notes as copyable Markdown and scratchpad items; downloadable `.pptx` file generation is not yet implemented.
- **Single-document AI scope:** Analysis, Q&A, resume audits, and presentation outlines query one selected document at a time rather than synthesizing across multiple uploaded documents simultaneously.
- **Non-destructive editing:** "Apply to editor" records draft approval in saved revision history and never overwrites original uploaded files.
- **OCR limits:** Selective local PDF OCR runs up to 25 pages per run across 5 configured language packs (`eng`, `spa`, `fra`, `deu`, `hin`).

---

## Future Improvements

- User authentication and cloud database/private object storage migration (implementing the existing `DocumentRepository` interface).
- Cross-document multi-source research synthesis and citation matrix comparisons in Research Studio.
- Export pipelines for refined reports (`.docx` / `.pdf`) and generated slide decks (`.pptx`).
- Background job queue with real-time progress streaming for large multi-page OCR workloads.
- Expanded OCR language packs and automated PDF layout/table reconstruction.
- Inline rich-text document editing paired with tracked AI revision diffs.
