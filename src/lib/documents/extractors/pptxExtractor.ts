import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import {
  MAX_PPTX_SLIDES,
  SLIDE_LOW_TEXT_WORDS_THRESHOLD,
} from "../constants";
import type {
  ExtractedList,
  NormalizedDocument,
  NormalizedSection,
  SlideSummary,
} from "../types";
import { clampExtractedText, countWords } from "./helpers";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  trimValues: false,
});

function asArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function resolveZipTarget(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = `${baseDir}/${target}`.split("/");
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  }
  return resolved.join("/");
}

function collectParagraphsFromTxBody(txBody: unknown): {
  lines: string[];
  bulletLines: string[];
} {
  if (!txBody || typeof txBody !== "object") {
    return { lines: [], bulletLines: [] };
  }
  const paragraphs = asArray((txBody as Record<string, unknown>).p);
  const lines: string[] = [];
  const bulletLines: string[] = [];

  for (const p of paragraphs) {
    if (!p || typeof p !== "object") continue;
    const pObj = p as Record<string, unknown>;
    const runs = asArray(pObj.r);
    const fields = asArray(pObj.fld);

    const textParts: string[] = [];
    for (const r of runs) {
      if (r && typeof r === "object" && "t" in r) {
        const val = (r as Record<string, unknown>).t;
        if (val !== undefined && val !== null) textParts.push(String(val));
      }
    }
    for (const f of fields) {
      if (f && typeof f === "object" && "t" in f) {
        const val = (f as Record<string, unknown>).t;
        if (val !== undefined && val !== null) textParts.push(String(val));
      }
    }

    const line = textParts.join("").replace(/\s+/g, " ").trim();
    if (!line) continue;

    const pPr = pObj.pPr as Record<string, unknown> | undefined;
    const hasBullet =
      Boolean(pPr && ("buChar" in pPr || "buAutoNum" in pPr || "lvl" in pPr)) &&
      !(pPr && "buNone" in pPr);

    lines.push(line);
    if (hasBullet) {
      bulletLines.push(line);
    }
  }

  return { lines, bulletLines };
}

function extractCoreMetadata(xmlText: string | undefined): {
  title?: string;
  author?: string;
  subject?: string;
  createdAt?: string;
  modifiedAt?: string;
} {
  if (!xmlText) return {};
  try {
    const parsed = parser.parse(xmlText) as Record<string, unknown>;
    const props = (parsed.coreProperties ?? {}) as Record<string, unknown>;
    return {
      title: props.title ? String(props.title).trim() || undefined : undefined,
      author: props.creator ? String(props.creator).trim() || undefined : undefined,
      subject: props.subject ? String(props.subject).trim() || undefined : undefined,
      createdAt: props.created ? String(props.created).trim() || undefined : undefined,
      modifiedAt: props.modified ? String(props.modified).trim() || undefined : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Extracts slides from `.pptx` files in TRUE presentation order using
 * `ppt/presentation.xml` + `ppt/_rels/presentation.xml.rels` (so slide 10
 * always follows slide 9 rather than sorting after slide 1).
 * Extracts titles, body text, bullet points, speaker notes, and flags low-text slides.
 */
export async function extractPptxDocument(params: {
  documentId: string;
  fileName: string;
  buffer: Buffer;
}): Promise<NormalizedDocument> {
  const extractedAt = new Date().toISOString();
  const warnings: string[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(params.buffer);
  } catch {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "pptx",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "CORRUPTED_ARCHIVE",
        message: "This PPTX file could not be opened as a valid presentation archive.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  try {
    const presXml = await zip.file("ppt/presentation.xml")?.async("text");
    const relsXml = await zip
      .file("ppt/_rels/presentation.xml.rels")
      ?.async("text");

    if (!presXml || !relsXml) {
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pptx",
        metadata: {},
        extractedText: "",
        textTruncated: false,
        sections: [],
        extractionStatus: "failed",
        warnings: [],
        error: {
          code: "EXTRACTION_FAILED",
          message: "Presentation is missing required slide ordering XML metadata.",
        },
        stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
        extractedAt,
        isSample: false,
      };
    }

    const presObj = parser.parse(presXml) as Record<string, unknown>;
    const relsObj = parser.parse(relsXml) as Record<string, unknown>;

    const relMap = new Map<string, string>();
    const relContainer = (relsObj.Relationships ?? {}) as Record<string, unknown>;
    for (const rel of asArray(relContainer.Relationship)) {
      if (rel && typeof rel === "object") {
        const rObj = rel as Record<string, unknown>;
        const id = String(rObj["@_Id"] ?? "");
        const target = String(rObj["@_Target"] ?? "");
        if (id && target) {
          relMap.set(id, resolveZipTarget("ppt", target));
        }
      }
    }

    const presentation = (presObj.presentation ?? {}) as Record<string, unknown>;
    const sldIdLst = (presentation.sldIdLst ?? {}) as Record<string, unknown>;
    const slideIds = asArray(sldIdLst.sldId);

    const orderedSlidePaths: string[] = [];
    for (const sld of slideIds) {
      if (!sld || typeof sld !== "object") continue;
      const sObj = sld as Record<string, unknown>;
      const relId = String(sObj["@_id"] ?? sObj["@_r:id"] ?? "");
      // Check all attributes ending with `id` (since removeNSPrefix strips `r:`)
      let target = relMap.get(relId);
      if (!target) {
        for (const [k, v] of Object.entries(sObj)) {
          if (k.startsWith("@_") && typeof v === "string" && relMap.has(v)) {
            target = relMap.get(v);
            break;
          }
        }
      }
      if (target) orderedSlidePaths.push(target);
    }

    // Fallback only if presentation.xml omits sldIdLst: numeric natural sort
    if (orderedSlidePaths.length === 0) {
      const slideFiles = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
        .sort((a, b) => {
          const numA = Number(a.match(/slide(\d+)\.xml/)?.[1] ?? 0);
          const numB = Number(b.match(/slide(\d+)\.xml/)?.[1] ?? 0);
          return numA - numB;
        });
      orderedSlidePaths.push(...slideFiles);
      if (slideFiles.length > 0) {
        warnings.push(
          "Slide order relationship list was missing; slides were ordered numerically by file index."
        );
      }
    }

    if (orderedSlidePaths.length === 0) {
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pptx",
        metadata: {},
        extractedText: "",
        textTruncated: false,
        sections: [],
        extractionStatus: "failed",
        warnings: [],
        error: {
          code: "EMPTY_FILE",
          message: "No slides were found inside this PPTX presentation.",
        },
        stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
        extractedAt,
        isSample: false,
      };
    }

    if (orderedSlidePaths.length > MAX_PPTX_SLIDES) {
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pptx",
        metadata: { slideCount: orderedSlidePaths.length },
        extractedText: "",
        textTruncated: false,
        sections: [],
        extractionStatus: "failed",
        warnings: [],
        error: {
          code: "RESOURCE_LIMIT_EXCEEDED",
          message: `Presentation has ${orderedSlidePaths.length} slides, exceeding the ${MAX_PPTX_SLIDES}-slide limit.`,
        },
        stats: {
          wordCount: 0,
          charCount: 0,
          sectionCount: 0,
          tableCount: 0,
          listCount: 0,
          slideCount: orderedSlidePaths.length,
        },
        extractedAt,
        isSample: false,
      };
    }

    const coreMetaXml = await zip.file("docProps/core.xml")?.async("text");
    const coreMeta = extractCoreMetadata(coreMetaXml);

    const sections: NormalizedSection[] = [];
    const slidesSummary: SlideSummary[] = [];
    const lowTextSlides: number[] = [];
    const combinedTextParts: string[] = [];
    let totalLists = 0;

    for (let idx = 0; idx < orderedSlidePaths.length; idx++) {
      const slideNumber = idx + 1;
      const slidePath = orderedSlidePaths[idx];
      const slideXml = await zip.file(slidePath)?.async("text");

      if (!slideXml) {
        warnings.push(`Slide ${slideNumber} XML entry (${slidePath}) could not be read.`);
        lowTextSlides.push(slideNumber);
        continue;
      }

      const slideObj = parser.parse(slideXml) as Record<string, unknown>;
      const sld = (slideObj.sld ?? {}) as Record<string, unknown>;
      const cSld = (sld.cSld ?? {}) as Record<string, unknown>;
      const spTree = (cSld.spTree ?? {}) as Record<string, unknown>;

      const shapes = asArray(spTree.sp);
      const pics = asArray(spTree.pic);
      const hasImages = pics.length > 0;

      let slideTitle: string | undefined;
      const paragraphs: string[] = [];
      const bullets: string[] = [];

      for (const sp of shapes) {
        if (!sp || typeof sp !== "object") continue;
        const spObj = sp as Record<string, unknown>;
        const nvSpPr = (spObj.nvSpPr ?? {}) as Record<string, unknown>;
        const nvPr = (nvSpPr.nvPr ?? {}) as Record<string, unknown>;
        const ph = nvPr.ph as Record<string, unknown> | undefined;
        const phType = ph?.["@_type"] ? String(ph["@_type"]) : "";

        const { lines, bulletLines } = collectParagraphsFromTxBody(spObj.txBody);
        if (lines.length === 0) continue;

        if (!slideTitle && (phType === "title" || phType === "ctrTitle")) {
          slideTitle = lines.join(" ").trim();
        } else {
          for (const line of lines) {
            if (bulletLines.includes(line)) {
              bullets.push(line);
            } else {
              paragraphs.push(line);
            }
          }
        }
      }

      // Extract speaker notes via slide relationship file if present
      let speakerNotes: string | undefined;
      const slideFileName = slidePath.split("/").pop() ?? "";
      const slideDir = slidePath.slice(0, slidePath.lastIndexOf("/"));
      const slideRelsPath = `${slideDir}/_rels/${slideFileName}.rels`;
      const slideRelsXml = await zip.file(slideRelsPath)?.async("text");

      if (slideRelsXml) {
        const sRelsObj = parser.parse(slideRelsXml) as Record<string, unknown>;
        const sRelCont = (sRelsObj.Relationships ?? {}) as Record<string, unknown>;
        for (const rel of asArray(sRelCont.Relationship)) {
          if (!rel || typeof rel !== "object") continue;
          const rObj = rel as Record<string, unknown>;
          const type = String(rObj["@_Type"] ?? "");
          const target = String(rObj["@_Target"] ?? "");
          if (type.includes("notesSlide") && target) {
            const notesPath = resolveZipTarget(slideDir, target);
            const notesXml = await zip.file(notesPath)?.async("text");
            if (notesXml) {
              const notesObj = parser.parse(notesXml) as Record<string, unknown>;
              const notesRoot = (notesObj.notes ?? {}) as Record<string, unknown>;
              const notesCSld = (notesRoot.cSld ?? {}) as Record<string, unknown>;
              const notesTree = (notesCSld.spTree ?? {}) as Record<string, unknown>;
              const noteLines: string[] = [];
              for (const nSp of asArray(notesTree.sp)) {
                if (!nSp || typeof nSp !== "object") continue;
                const nSpObj = nSp as Record<string, unknown>;
                const nNvPr = ((nSpObj.nvSpPr as Record<string, unknown> | undefined)
                  ?.nvPr ?? {}) as Record<string, unknown>;
                const nPh = nNvPr.ph as Record<string, unknown> | undefined;
                if (nPh?.["@_type"] === "sldNum") continue;
                const { lines } = collectParagraphsFromTxBody(nSpObj.txBody);
                noteLines.push(...lines);
              }
              const joined = noteLines.join("\n").trim();
              if (joined) speakerNotes = joined;
            }
          }
        }
      }

      const lists: ExtractedList[] | undefined =
        bullets.length > 0 ? [{ ordered: false, items: bullets }] : undefined;
      if (lists) totalLists++;

      const slideTextBlob = [
        slideTitle ?? "",
        ...paragraphs,
        ...bullets,
      ]
        .filter(Boolean)
        .join("\n");
      const wordCount = countWords(slideTextBlob);
      const lowText = wordCount < SLIDE_LOW_TEXT_WORDS_THRESHOLD;

      if (lowText) {
        lowTextSlides.push(slideNumber);
      }

      sections.push({
        id: `slide-${slideNumber}`,
        index: String(slideNumber).padStart(2, "0"),
        title: slideTitle || `Slide ${slideNumber}`,
        level: 1,
        kind: "slide",
        headingSource: slideTitle ? "source" : "none",
        slideNumber,
        wordCount,
        paragraphs,
        lists,
        speakerNotes,
        hasImages,
        lowText,
        children: [],
      });

      slidesSummary.push({
        slideNumber,
        title: slideTitle,
        wordCount,
        hasImages,
        hasSpeakerNotes: Boolean(speakerNotes),
        lowText,
      });

      combinedTextParts.push(
        `--- Slide ${slideNumber}${slideTitle ? `: ${slideTitle}` : ""} ---\n${slideTextBlob}${speakerNotes ? `\n[Speaker Notes]\n${speakerNotes}` : ""}`
      );
    }

    if (lowTextSlides.length > 0) {
      warnings.push(
        `${lowTextSlides.length} slide${lowTextSlides.length === 1 ? "" : "s"} (${lowTextSlides.join(", ")}) contained little or no extractable text.`
      );
    }

    const fullText = combinedTextParts.join("\n\n").trim();
    const { text: extractedText, truncated } = clampExtractedText(fullText);
    if (truncated) {
      warnings.push("Extracted text was truncated at the 500,000-character limit.");
    }

    const totalWords = sections.reduce((sum, s) => sum + s.wordCount, 0);
    const extractionStatus =
      lowTextSlides.length === orderedSlidePaths.length
        ? "partial"
        : lowTextSlides.length > 0
          ? "partial"
          : "extracted";

    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "pptx",
      metadata: {
        ...coreMeta,
        title: coreMeta.title || sections[0]?.title,
        slideCount: orderedSlidePaths.length,
      },
      extractedText,
      textTruncated: truncated,
      sections,
      slides: slidesSummary,
      lowTextSlides: lowTextSlides.length > 0 ? lowTextSlides : undefined,
      extractionStatus,
      warnings,
      stats: {
        wordCount: totalWords,
        charCount: fullText.length,
        sectionCount: sections.length,
        tableCount: 0,
        listCount: totalLists,
        slideCount: orderedSlidePaths.length,
      },
      extractedAt,
      isSample: false,
    };
  } catch (err) {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "pptx",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EXTRACTION_FAILED",
        message:
          err instanceof Error
            ? `Failed to extract PPTX presentation: ${err.message}`
            : "Failed to extract content from this PPTX file.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }
}

