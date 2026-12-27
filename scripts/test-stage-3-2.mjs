import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

/**
 * Stage 3.2 Real Content Extraction & Scanned-PDF Detection Test Suite.
 * Constructs realistic binary PDF (multi-page, scanned, mixed, encrypted, corrupted),
 * DOCX (headings, paragraphs, lists, table, corrupted), PPTX (11 slides with deliberate
 * out-of-order ZIP entries + speaker notes + empty slide), TXT, and Markdown (with raw
 * HTML script omission) documents, uploads them via `/api/documents/upload`, fetches
 * full extracted AST via `/api/documents/[id]?includeContent=true`, prints real sample
 * extracted output, and cleans up all test files afterwards.
 */

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawData = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data, "utf8");
    const compressed = deflateRawSync(rawData);
    const crc = crc32(rawData);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);

    localParts.push(lfh, nameBuf, compressed);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compressed.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

function pdfEscape(str) {
  return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Pure-Node PDF builder supporting multi-page text, metadata, embedded images,
 * and standard PDF /Encrypt V=1 R=2 dictionary (triggers pdfjs PasswordException).
 */
function buildPdf({ pages, metadata = {}, encrypted = false }) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pagesPlaceholderIdx = objects.length;
  addObj(""); // placeholder for /Pages
  const pageIds = [];

  for (const p of pages) {
    let resources = `<< /Font << /F1 ${fontId} 0 R >>`;
    const ops = [];

    if (p.lines && p.lines.length > 0) {
      ops.push("BT");
      let y = 740;
      for (const line of p.lines) {
        const size = line.size ?? 12;
        ops.push(`/F1 ${size} Tf`);
        ops.push(`1 0 0 1 56 ${y} Tm`);
        ops.push(`(${pdfEscape(line.text)}) Tj`);
        y -= size + 10;
      }
      ops.push("ET");
    }

    if (p.hasImage) {
      const imgData = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]);
      const imgId = addObj(
        `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${imgData.length} >>\nstream\n${imgData.toString("latin1")}\nendstream`
      );
      resources += ` /XObject << /Im0 ${imgId} 0 R >>`;
      ops.push("q 300 0 0 300 100 300 cm /Im0 Do Q");
    }

    resources += " >>";
    const streamStr = ops.join("\n");
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamStr, "latin1")} >>\nstream\n${streamStr}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesPlaceholderIdx + 1} 0 R /MediaBox [0 0 612 792] /Resources ${resources} /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesPlaceholderIdx] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`;
  const catalogId = addObj(
    `<< /Type /Catalog /Pages ${pagesPlaceholderIdx + 1} 0 R >>`
  );

  let infoId = null;
  if (Object.keys(metadata).length > 0) {
    const entries = Object.entries(metadata).map(
      ([k, v]) => `/${k} (${pdfEscape(v)})`
    );
    infoId = addObj(`<< ${entries.join(" ")} >>`);
  }

  let encryptId = null;
  if (encrypted) {
    // Valid structural V=1 R=2 /Encrypt dictionary with dummy O/U hashes so pdfjs detects password protection
    const fakeO = createHash("md5").update("owner-secret").digest("hex").toUpperCase();
    const fakeU = createHash("md5").update("user-secret").digest("hex").toUpperCase();
    encryptId = addObj(
      `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${fakeO}${fakeO}> /U <${fakeU}${fakeU}> >>`
    );
  }

  const parts = ["%PDF-1.4\n"];
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(parts.join(""), "latin1"));
    parts.push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }
  const xrefPos = Buffer.byteLength(parts.join(""), "latin1");
  parts.push(`xref\n0 ${objects.length + 1}\n`);
  parts.push("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    parts.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  parts.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R${
      infoId ? ` /Info ${infoId} 0 R` : ""
    }${encryptId ? ` /Encrypt ${encryptId} 0 R /ID [<0123456789ABCDEF><0123456789ABCDEF>]` : ""} >>\nstartxref\n${xrefPos}\n%%EOF\n`
  );
  return Buffer.from(parts.join(""), "latin1");
}

/**
 * Realistic multi-section DOCX fixture with H1/H2 headings, paragraphs,
 * unordered list, ordered list, and a 3-column table.
 */
function buildRealisticDocx() {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>`;

  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
</w:styles>`;

  const numbering = `<?xml version="1.0" encoding="UTF-8"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="2">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
</w:numbering>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Annual Grid Strategy Report</w:t></w:r></w:p>
    <w:p><w:r><w:t>This brief summarizes corridor storage investments across four northern regions.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Key Findings</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Evening ramp demand grew 6.4% annually.</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Queue wait times dominate schedule variance.</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Regional Cost Comparison</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Corridor</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>MW Target</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>North A</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>120 MW</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Approved</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>North B</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>90 MW</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Review</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Next Steps</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>Approve Phase 1 engineering deposits.</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>Lock dual-vendor switchboard allocations.</w:t></w:r></w:p>
  </w:body>
</w:document>`;

  return buildZip([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rels },
    { name: "word/_rels/document.xml.rels", data: docRels },
    { name: "word/styles.xml", data: styles },
    { name: "word/numbering.xml", data: numbering },
    { name: "word/document.xml", data: documentXml },
  ]);
}

/**
 * 11-slide PPTX with deliberate OUT-OF-ORDER ZIP entries (slide10 & slide11 added
 * before slide2) to guarantee ordering comes from `ppt/presentation.xml` + rels!
 * Includes titles, bullet body text, speaker notes (slide 1 & 10), and an empty slide 5.
 */
function buildRealisticPptx() {
  const entries = [
    {
      name: "[Content_Types].xml",
      data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    },
    {
      name: "docProps/core.xml",
      data: `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Inquilla Strategy Deck</dc:title><dc:creator>Inquilla Team</dc:creator></cp:coreProperties>`,
    },
  ];

  const sldIds = [];
  const rels = [];
  const slideNums = [1, 10, 11, 2, 3, 4, 5, 6, 7, 8, 9]; // intentionally scrambled ZIP order!

  for (const num of slideNums) {
    const isEmpty = num === 5;
    const titleText = isEmpty ? "" : `Slide ${num} Title`;
    const bodyText = isEmpty
      ? ""
      : `Core point for slide number ${num} with actionable details.`;

    const slideXml = isEmpty
      ? `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:pic/></p:spTree></p:cSld></p:sld>`
      : `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>
          <p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${titleText}</a:t></a:r></a:p></p:txBody></p:sp>
          <p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr><p:txBody>
            <a:p><a:pPr lvl="0"><a:buChar char="•"/></a:pPr><a:r><a:t>${bodyText}</a:t></a:r></a:p>
            <a:p><a:r><a:t>Supporting sentence on slide ${num}.</a:t></a:r></a:p>
          </p:txBody></p:sp>
        </p:spTree></p:cSld></p:sld>`;

    entries.push({ name: `ppt/slides/slide${num}.xml`, data: slideXml });

    if (num === 1 || num === 10) {
      entries.push({
        name: `ppt/notesSlides/notesSlide${num}.xml`,
        data: `<?xml version="1.0"?><p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>
          <p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>Speaker note for slide ${num}: pause briefly and emphasize structure.</a:t></a:r></a:p></p:txBody></p:sp>
        </p:spTree></p:cSld></p:notes>`,
      });
      entries.push({
        name: `ppt/slides/_rels/slide${num}.xml.rels`,
        data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="nId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${num}.xml"/></Relationships>`,
      });
    }
  }

  for (let i = 1; i <= 11; i++) {
    sldIds.push(`<p:sldId id="${255 + i}" r:id="rId${i}"/>`);
    rels.push(
      `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>`
    );
  }

  entries.push({
    name: "ppt/presentation.xml",
    data: `<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst>${sldIds.join("")}</p:sldIdLst></p:presentation>`,
  });
  entries.push({
    name: "ppt/_rels/presentation.xml.rels",
    data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
  });

  return buildZip(entries);
}

async function uploadAndFetch(name, buf, studio) {
  const form = new FormData();
  form.append("studio", studio);
  form.append("files", new Blob([buf]), name);
  const upRes = await fetch(`${BASE_URL}/api/documents/upload`, {
    method: "POST",
    body: form,
  });
  const upBody = await upRes.json();
  const doc = upBody.results?.[0]?.document;
  if (!doc) return { upResStatus: upRes.status, upBody, extracted: null };

  const detRes = await fetch(
    `${BASE_URL}/api/documents/${doc.id}?includeContent=true`
  );
  const detBody = await detRes.json();
  return {
    upResStatus: upRes.status,
    doc: detBody.document,
    extracted: detBody.extractedContent,
  };
}

const createdIds = [];
let passed = 0;

async function test(label, fn) {
  await fn();
  passed++;
  console.log(`PASS  ${label}`);
}

try {
  // 1. Multi-page text PDF with metadata
  await test("PDF: multi-page extraction, page numbers, metadata, text_based", async () => {
    const pdfBuf = buildPdf({
      metadata: {
        Title: "Renewable Grid Outlook",
        Author: "Ananya Singh",
        Subject: "Energy Storage",
      },
      pages: [
        {
          lines: [
            { text: "Executive Overview", size: 20 },
            { text: "Expanding grid-scale storage lowers peak curtailment risk across northern corridors.", size: 11 },
            { text: "Engineering milestones must align with transformer procurement windows before Q4 2027.", size: 11 },
          ],
        },
        {
          lines: [
            { text: "Regional Analysis", size: 20 },
            { text: "Evening ramp demand grew 6.4 percent annually across metropolitan distribution zones.", size: 11 },
            { text: "Dual-vendor switchboard allocations protect project delivery schedules.", size: 11 },
          ],
        },
      ],
    });

    const { doc, extracted } = await uploadAndFetch("outlook.pdf", pdfBuf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "extracted");
    assert.equal(extracted.pdfClassification, "text_based");
    assert.equal(extracted.stats.pageCount, 2);
    assert.equal(extracted.metadata.title, "Renewable Grid Outlook");
    assert.equal(extracted.metadata.author, "Ananya Singh");
    assert.equal(extracted.sections[0].pageNumber, 1);
    assert.equal(extracted.sections[0].headingSource, "inferred");
    assert.ok(extracted.extractedText.includes("Executive Overview"));
    assert.ok(extracted.extractedText.includes("Dual-vendor switchboard"));
    console.log("   ↳ sample excerpt:", JSON.stringify(doc.extractionSummary.previewText.slice(0, 140)));
  });

  // 2. Scanned PDF (image-only, zero text)
  await test("PDF: scanned/image-only PDF detected honestly as needs_ocr", async () => {
    const scannedPdf = buildPdf({
      pages: [{ hasImage: true, lines: [] }],
    });
    const { doc, extracted } = await uploadAndFetch("scanned-doc.pdf", scannedPdf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "needs_ocr");
    assert.equal(extracted.pdfClassification, "scanned");
    assert.deepEqual(extracted.pagesNeedingOcr, [1]);
    assert.ok(extracted.warnings[0].toLowerCase().includes("ocr has not been run"));
  });

  // 3. Mixed PDF (Page 1 text, Page 2 image-only)
  await test("PDF: mixed PDF detected as partial with exact pagesNeedingOcr", async () => {
    const mixedPdf = buildPdf({
      pages: [
        {
          lines: [
            { text: "Readable cover page with complete executive summary text exceeding fifty characters.", size: 12 },
          ],
        },
        { hasImage: true, lines: [] },
      ],
    });
    const { doc, extracted } = await uploadAndFetch("mixed-doc.pdf", mixedPdf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "partial");
    assert.equal(extracted.pdfClassification, "mixed");
    assert.deepEqual(extracted.pagesNeedingOcr, [2]);
    assert.ok(extracted.extractedText.includes("Readable cover page"));
  });

  // 4. Encrypted / password-protected PDF
  await test("PDF: encrypted/password-protected PDF returns ENCRYPTED_PDF", async () => {
    const encPdf = buildPdf({
      encrypted: true,
      pages: [{ lines: [{ text: "Secret content", size: 12 }] }],
    });
    const { doc, extracted } = await uploadAndFetch("locked.pdf", encPdf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "failed");
    assert.equal(extracted.pdfClassification, "encrypted");
    assert.equal(extracted.error.code, "ENCRYPTED_PDF");
  });

  // 5. Corrupted PDF (valid header, garbage body)
  await test("PDF: corrupted PDF fails gracefully without crashing server", async () => {
    const badPdf = Buffer.from("%PDF-1.4\n<<<NOT A REAL PDF STRUCTURE>>>%%%$$$");
    const { doc, extracted } = await uploadAndFetch("corrupted.pdf", badPdf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "failed");
    assert.equal(extracted.extractionStatus, "failed");
  });

  // 6. Realistic DOCX (headings, paragraphs, lists, table)
  await test("DOCX: headings, paragraphs, bullet/numbered lists, and table extracted", async () => {
    const docxBuf = buildRealisticDocx();
    const { doc, extracted } = await uploadAndFetch("grid-strategy.docx", docxBuf, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "extracted");
    assert.equal(extracted.sections[0].title, "Annual Grid Strategy Report");
    assert.equal(extracted.sections[0].headingSource, "source");
    assert.equal(extracted.sections[0].level, 1);
    assert.equal(extracted.sections[0].children.length, 3);
    assert.equal(extracted.stats.tableCount, 1);
    assert.equal(extracted.stats.listCount, 2);
    const table = extracted.sections[0].children[1].tables[0];
    assert.ok(table.rows.length >= 2);
    console.log("   ↳ docx tree:", extracted.sections[0].title, "->", extracted.sections[0].children.map((c) => c.title).join(" | "));
  });

  // 7. Corrupted DOCX XML inside valid OOXML ZIP
  await test("DOCX: corrupted XML fails gracefully without crashing", async () => {
    const badDocx = buildZip([
      { name: "[Content_Types].xml", data: "<Types/>" },
      { name: "word/document.xml", data: "<<<BROKEN XML" },
    ]);
    const { doc, extracted } = await uploadAndFetch("broken.docx", badDocx, "report");
    createdIds.push(doc.id);

    assert.equal(doc.status, "failed");
    assert.equal(extracted.extractionStatus, "failed");
  });

  // 8. 11-slide PPTX (slide 10 MUST follow slide 9, speaker notes, empty slide 5)
  await test("PPTX: true presentation order (slide 1..11), titles, bullets, speaker notes, empty slide", async () => {
    const pptxBuf = buildRealisticPptx();
    const { doc, extracted } = await uploadAndFetch("strategy-deck.pptx", pptxBuf, "presentation");
    createdIds.push(doc.id);

    assert.equal(doc.status, "partial"); // because slide 5 is intentionally empty
    assert.equal(extracted.stats.slideCount, 11);
    const numbers = extracted.sections.map((s) => s.slideNumber);
    assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.equal(extracted.sections[9].title, "Slide 10 Title"); // slide 10 after slide 9!
    assert.equal(extracted.sections[10].title, "Slide 11 Title");
    assert.ok(extracted.sections[0].speakerNotes?.includes("Speaker note for slide 1"));
    assert.ok(extracted.sections[9].speakerNotes?.includes("Speaker note for slide 10"));
    assert.deepEqual(extracted.lowTextSlides, [5]);
    console.log("   ↳ pptx slide order:", numbers.join(", "), "| lowTextSlides:", JSON.stringify(extracted.lowTextSlides));
  });

  // 9. Plain TXT with paragraphs & inferred heading
  await test("TXT: preserves paragraphs, counts words/chars, flags inferred heading", async () => {
    const txt = "1. Project Scope\n\nLine one inside paragraph.\nLine two preserved.\n\nSecond paragraph content here.";
    const { doc, extracted } = await uploadAndFetch("notes.txt", Buffer.from(txt, "utf8"), "research");
    createdIds.push(doc.id);

    assert.equal(doc.status, "extracted");
    assert.equal(extracted.sections[0].headingSource, "inferred");
    assert.ok(extracted.sections[0].paragraphs[0].includes("\n"));
    assert.ok(extracted.stats.wordCount >= 12);
    assert.equal(extracted.stats.charCount, txt.length);
  });

  // 10. Markdown with headings, lists, links, code block, table & raw HTML stripped
  await test("MD: preserves hierarchy, lists, links, code blocks, table, omits raw HTML", async () => {
    const md = `# Research Brief\n\nSummary with [Open Source](https://example.com/study).\n\n<script>alert("xss")</script>\n\n## Methodology\n\n- Step alpha\n- Step beta\n\n\`\`\`ts\nconst x = 42;\n\`\`\`\n\n| Metric | Value |\n| --- | --- |\n| Cost | 12 |\n`;
    const { doc, extracted } = await uploadAndFetch("brief.md", Buffer.from(md, "utf8"), "research");
    createdIds.push(doc.id);

    assert.equal(doc.status, "extracted");
    assert.equal(extracted.sections[0].headingSource, "source");
    assert.equal(extracted.sections[0].links[0].href, "https://example.com/study");
    assert.equal(extracted.sections[0].children[0].codeBlocks[0].language, "ts");
    assert.equal(extracted.stats.tableCount, 1);
    assert.equal(extracted.stats.listCount, 1);
    assert.ok(extracted.warnings.some((w) => w.toLowerCase().includes("raw html")));
    console.log("   ↳ md warning:", extracted.warnings[0]);
  });

  console.log(`\nALL ${passed} STAGE 3.2 EXTRACTION TESTS PASSED`);
} finally {
  for (const id of createdIds) {
    await fetch(`${BASE_URL}/api/documents/${id}`, { method: "DELETE" }).catch(
      () => {}
    );
  }
}

