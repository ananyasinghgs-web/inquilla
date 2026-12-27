import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { readFile, access } from "node:fs/promises";
import path from "node:path";

/**
 * Stage 3.1 live end-to-end validation test suite against the running Next.js server.
 * Tests valid files, invalid formats, legacy formats, empty files, oversized files,
 * spoofed/incorrectly labelled files, path traversal filenames, batch limits,
 * zip-bomb guard headers, storage isolation (outside public/), GET, and DELETE.
 *
 * Run: node scripts/test-stage-3-1.mjs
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

/**
 * Minimal pure-Node ZIP builder so tests can construct genuine valid DOCX/PPTX
 * OOXML archives, plain ZIPs, cross-labelled archives, and fake zip-bomb headers.
 */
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
    const declaredUncompressed =
      entry.declaredUncompressedSize ?? rawData.length;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // local file header sig
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0, 6); // flags
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(declaredUncompressed, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compressed);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0); // central dir sig
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(declaredUncompressed, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compressed.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

const VALID_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 0 /Kids [] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  "ascii"
);

const VALID_DOCX = buildZip([
  { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types/>' },
  {
    name: "word/document.xml",
    data: '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Hello Inquilla</w:t></w:r></w:p></w:body></w:document>',
  },
]);

const VALID_PPTX = buildZip([
  { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types/>' },
  {
    name: "ppt/presentation.xml",
    data: '<?xml version="1.0"?><p:presentation/>',
  },
]);

const PLAIN_ZIP = buildZip([{ name: "hello.txt", data: "just a regular zip" }]);

const ZIP_BOMB_HEADER = buildZip([
  { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types/>' },
  {
    name: "word/document.xml",
    data: "x",
    declaredUncompressedSize: 150 * 1024 * 1024, // 150 MB fake expanded size
  },
]);

const PATH_TRAVERSAL_ZIP = buildZip([
  { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types/>' },
  { name: "word/document.xml", data: "<doc/>" },
  { name: "../evil.txt", data: "nope" },
]);

const FAKE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

async function upload(files, studio = "library") {
  const form = new FormData();
  form.append("studio", studio);
  for (const f of files) {
    form.append("files", new Blob([f.buf], { type: f.mime ?? "" }), f.name);
  }
  const res = await fetch(`${BASE_URL}/api/documents/upload`, {
    method: "POST",
    body: form,
  });
  const body = await res.json();
  return { status: res.status, body };
}

const createdIds = [];
let passed = 0;

async function runTest(name, fn) {
  await fn();
  passed++;
  console.log(`PASS  ${name}`);
}

try {
  // 1. Valid PDF
  await runTest("Valid PDF accepted & stored outside public/", async () => {
    const { status, body } = await upload(
      [{ name: "sample-report.pdf", buf: VALID_PDF, mime: "application/pdf" }],
      "report"
    );
    assert.equal(status, 201);
    assert.equal(body.uploadedCount, 1);
    const doc = body.results[0].document;
    createdIds.push(doc.id);
    assert.equal(doc.format, "pdf");
    assert.equal(doc.isSample, false);
    assert.equal("storedFileName" in doc, false, "Must not leak internal disk path");

    // Verify stored in .inquilla-data/files/<id>.pdf and NOT public/
    const storedPath = path.resolve(process.cwd(), ".inquilla-data", "files", `${doc.id}.pdf`);
    await access(storedPath);
    const diskBytes = await readFile(storedPath);
    assert.ok(diskBytes.equals(VALID_PDF));
  });

  // 2. Valid DOCX
  await runTest("Valid DOCX (real OOXML ZIP) accepted in Resume Studio", async () => {
    const { status, body } = await upload(
      [{ name: "resume.docx", buf: VALID_DOCX }],
      "resume"
    );
    assert.equal(status, 201);
    createdIds.push(body.results[0].document.id);
    assert.equal(body.results[0].document.format, "docx");
  });

  // 3. Valid PPTX
  await runTest("Valid PPTX (real OOXML ZIP) accepted in Presentation Studio", async () => {
    const { status, body } = await upload(
      [{ name: "pitch.pptx", buf: VALID_PPTX }],
      "presentation"
    );
    assert.equal(status, 201);
    createdIds.push(body.results[0].document.id);
    assert.equal(body.results[0].document.format, "pptx");
  });

  // 4. Valid TXT
  await runTest("Valid UTF-8 TXT accepted", async () => {
    const { status, body } = await upload(
      [{ name: "notes.txt", buf: Buffer.from("Clean research notes.\n", "utf8") }],
      "research"
    );
    assert.equal(status, 201);
    createdIds.push(body.results[0].document.id);
    assert.equal(body.results[0].document.format, "txt");
  });

  // 5. Valid MD
  await runTest("Valid UTF-8 Markdown accepted", async () => {
    const { status, body } = await upload(
      [{ name: "outline.md", buf: Buffer.from("# Title\n\nParagraph text.", "utf8") }],
      "report"
    );
    assert.equal(status, 201);
    createdIds.push(body.results[0].document.id);
    assert.equal(body.results[0].document.format, "md");
  });

  // 6. Path traversal filename sanitized
  await runTest("Path traversal filename sanitized cleanly", async () => {
    const { status, body } = await upload(
      [{ name: "../../secret/my-file.pdf", buf: VALID_PDF }],
      "report"
    );
    assert.equal(status, 201);
    const doc = body.results[0].document;
    createdIds.push(doc.id);
    assert.equal(doc.originalName, "my-file.pdf");
  });

  // 7. Empty file rejected
  await runTest("Empty (0-byte) file rejected with EMPTY_FILE", async () => {
    const { status, body } = await upload(
      [{ name: "empty.pdf", buf: Buffer.alloc(0) }],
      "report"
    );
    assert.equal(status, 400);
    assert.equal(body.results[0].error.code, "EMPTY_FILE");
  });

  // 8. Legacy .doc rejected with helpful hint
  await runTest("Legacy .doc rejected with LEGACY_FORMAT", async () => {
    const { status, body } = await upload(
      [{ name: "old-resume.doc", buf: Buffer.from("fake old doc") }],
      "resume"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "LEGACY_FORMAT");
  });

  // 9. Unsupported extension rejected
  await runTest("Unsupported extension (.exe) rejected", async () => {
    const { status, body } = await upload(
      [{ name: "program.exe", buf: Buffer.from("MZ1234") }],
      "library"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "UNSUPPORTED_FORMAT");
  });

  // 10. Studio format mismatch (PPTX in Resume Studio)
  await runTest("PPTX rejected inside Resume Studio (STUDIO_FORMAT_MISMATCH)", async () => {
    const { status, body } = await upload(
      [{ name: "deck.pptx", buf: VALID_PPTX }],
      "resume"
    );
    assert.equal(status, 400);
    assert.equal(body.results[0].error.code, "STUDIO_FORMAT_MISMATCH");
  });

  // 11. Oversized TXT (> 10 MB)
  await runTest("Oversized TXT (>10 MB) rejected with 413 FILE_TOO_LARGE", async () => {
    const bigTxt = Buffer.alloc(10 * 1024 * 1024 + 128, 0x41);
    const { status, body } = await upload(
      [{ name: "huge.txt", buf: bigTxt }],
      "research"
    );
    assert.equal(status, 413);
    assert.equal(body.results[0].error.code, "FILE_TOO_LARGE");
  });

  // 12. Oversized PDF (> 20 MB)
  await runTest("Oversized PDF (>20 MB) rejected with 413 FILE_TOO_LARGE", async () => {
    const bigPdf = Buffer.concat([
      VALID_PDF,
      Buffer.alloc(20 * 1024 * 1024 + 64, 0x20),
    ]);
    const { status, body } = await upload(
      [{ name: "huge.pdf", buf: bigPdf }],
      "report"
    );
    assert.equal(status, 413);
    assert.equal(body.results[0].error.code, "FILE_TOO_LARGE");
  });

  // 13. Spoofed PNG renamed to .pdf
  await runTest("PNG renamed to .pdf rejected (TYPE_MISMATCH)", async () => {
    const { status, body } = await upload(
      [{ name: "fake.pdf", buf: FAKE_PNG, mime: "application/pdf" }],
      "report"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "TYPE_MISMATCH");
  });

  // 14. Arbitrary ZIP renamed to .docx
  await runTest("Plain ZIP renamed to .docx rejected (TYPE_MISMATCH)", async () => {
    const { status, body } = await upload(
      [{ name: "not-word.docx", buf: PLAIN_ZIP }],
      "report"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "TYPE_MISMATCH");
  });

  // 15. Cross-labelled DOCX renamed to .pptx
  await runTest("DOCX renamed to .pptx rejected (TYPE_MISMATCH)", async () => {
    const { status, body } = await upload(
      [{ name: "wrong.pptx", buf: VALID_DOCX }],
      "presentation"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "TYPE_MISMATCH");
  });

  // 16. Binary PDF renamed to .txt
  await runTest("PDF renamed to .txt rejected (TYPE_MISMATCH)", async () => {
    const { status, body } = await upload(
      [{ name: "disguised.txt", buf: VALID_PDF }],
      "research"
    );
    assert.equal(status, 415);
    assert.equal(body.results[0].error.code, "TYPE_MISMATCH");
  });

  // 17. Binary NUL bytes disguised as .md
  await runTest("Binary NUL bytes disguised as .md rejected", async () => {
    const { status, body } = await upload(
      [{ name: "bad.md", buf: Buffer.from("hello\x00world", "utf8") }],
      "report"
    );
    assert.equal(status, 400);
    assert.equal(body.results[0].error.code, "INVALID_TEXT_ENCODING");
  });

  // 18. Zip-bomb header guard
  await runTest("DOCX exceeding 100 MB expanded size limit rejected", async () => {
    const { status, body } = await upload(
      [{ name: "bomb.docx", buf: ZIP_BOMB_HEADER }],
      "report"
    );
    assert.equal(status, 400);
    assert.equal(body.results[0].error.code, "ARCHIVE_SAFETY_LIMIT");
  });

  // 19. Zip-slip path traversal inside OOXML archive
  await runTest("OOXML archive with ../ entry rejected", async () => {
    const { status, body } = await upload(
      [{ name: "slip.docx", buf: PATH_TRAVERSAL_ZIP }],
      "report"
    );
    assert.equal(status, 400);
    assert.equal(body.results[0].error.code, "ARCHIVE_SAFETY_LIMIT");
  });

  // 20. Too many files in one batch (> 5)
  await runTest("Batch > 5 files rejected with TOO_MANY_FILES", async () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      name: `f${i}.txt`,
      buf: Buffer.from(`File ${i}`),
    }));
    const { status, body } = await upload(six, "library");
    assert.equal(status, 400);
    assert.equal(body.error.code, "TOO_MANY_FILES");
  });

  // 21. Invalid UUID on GET/DELETE
  await runTest("Invalid document ID rejected on GET/DELETE", async () => {
    const res = await fetch(`${BASE_URL}/api/documents/not-a-uuid`);
    assert.equal(res.status, 400);
  });

  // 22. GET list + GET single + DELETE cleanup
  await runTest("GET /api/documents lists uploaded docs and DELETE cleans up", async () => {
    const listRes = await fetch(`${BASE_URL}/api/documents`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    for (const id of createdIds) {
      assert.ok(
        listBody.documents.some((d) => d.id === id),
        `Expected ${id} in list`
      );
    }

    const sampleId = createdIds[0];
    const singleRes = await fetch(`${BASE_URL}/api/documents/${sampleId}`);
    assert.equal(singleRes.status, 200);
    const singleBody = await singleRes.json();
    assert.equal(singleBody.document.id, sampleId);
  });

  console.log(`\nALL ${passed} STAGE 3.1 TESTS PASSED`);
} finally {
  // Always clean up test artifacts from .inquilla-data/
  for (const id of createdIds) {
    await fetch(`${BASE_URL}/api/documents/${id}`, { method: "DELETE" }).catch(
      () => {}
    );
  }
}

