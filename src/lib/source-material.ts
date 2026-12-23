import { PDFParse } from "pdf-parse";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { OfficeParser, type OfficeChunk, type OfficeContentNode } from "officeparser";

export type SourceFormat = "pdf" | "docx" | "pptx" | "txt" | "md" | "pasted";
export type SourceSection = { ref: string; title: string; text: string };
export type ExtractedSource = { format: SourceFormat; name: string; sections: SourceSection[]; truncated: boolean; notice?: string };

const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_SOURCE_CHARACTERS = 65_000;
const MAX_DOCUMENT_SECTIONS = 300;
const MAX_PDF_OCR_PAGES = 60;
const appRequire = createRequire(join(process.cwd(), "package.json"));
const englishOcrDataPath = join(dirname(appRequire.resolve("@tesseract.js-data/eng")), "4.0.0_best_int");

function pdfImageTextByPage(nodes: OfficeContentNode[]) {
  const textByPage = new Map<number, string[]>();
  const visit = (node: OfficeContentNode, parentPage?: number) => {
    const page = node.type === "page" ? node.metadata?.pageNumber ?? parentPage : parentPage;
    if (node.type === "image" && page && node.text?.trim()) {
      const imageText = node.text.trim();
      const existing = textByPage.get(page) ?? [];
      if (!existing.some((text) => text.toLowerCase() === imageText.toLowerCase())) existing.push(imageText);
      textByPage.set(page, existing);
    }
    node.children?.forEach((child) => visit(child, page));
  };
  nodes.forEach((node) => visit(node));
  return textByPage;
}

function safeReference(value: string) {
  return value.replace(/[\r\n\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

function extensionOf(name: string) {
  return name.toLowerCase().split(".").pop() ?? "";
}

function validateUtf8(bytes: Uint8Array) {
  if (bytes.some((byte) => byte === 0)) throw new Error("That file contains binary data. Choose a valid .txt or .md file.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error("That text file is not valid UTF-8. Save it as UTF-8 and try again."); }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw new Error("That file contains binary data. Choose a valid .txt or .md file.");
  return text.replace(/^\uFEFF/, "");
}

function splitPlainText(text: string, format: "txt" | "md" | "pasted"): SourceSection[] {
  const clean = text.replace(/\r\n?/g, "\n").trim();
  const pieces: Array<{ title: string; text: string }> = [];
  if (format === "md") {
    let title = "Introduction";
    let body: string[] = [];
    for (const line of clean.split("\n")) {
      const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
      if (heading) {
        if (body.join("\n").trim()) pieces.push({ title, text: body.join("\n").trim() });
        title = heading[1].slice(0, 120);
        body = [];
      } else body.push(line);
    }
    if (body.join("\n").trim()) pieces.push({ title, text: body.join("\n").trim() });
  }
  if (!pieces.length) {
    const paragraphs = clean.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
    let current = "";
    for (const paragraph of paragraphs) {
      if (current && current.length + paragraph.length + 2 > 5000) {
        pieces.push({ title: `Section ${pieces.length + 1}`, text: current });
        current = "";
      }
      current += `${current ? "\n\n" : ""}${paragraph}`;
    }
    if (current) pieces.push({ title: `Section ${pieces.length + 1}`, text: current });
  }
  return pieces.map((piece, index) => ({ ref: safeReference(`${format === "pasted" ? "Pasted notes" : "Section"} ${index + 1}: ${piece.title}`), ...piece }));
}

function capSections(sections: SourceSection[]) {
  let remaining = MAX_SOURCE_CHARACTERS;
  const kept: SourceSection[] = [];
  let truncated = false;
  for (const section of sections) {
    if (remaining <= 0 || kept.length >= MAX_DOCUMENT_SECTIONS) { truncated = true; break; }
    const text = section.text.slice(0, remaining).trim();
    if (text) kept.push({ ...section, text });
    remaining -= text.length;
    if (text.length < section.text.length) { truncated = true; break; }
  }
  return { sections: kept, truncated };
}

function officeSections(chunks: OfficeChunk[], format: "docx" | "pptx") {
  const grouped = new Map<string, SourceSection>();
  chunks.forEach((chunk, index) => {
    const text = chunk.text.trim();
    if (!text) return;
    const heading = chunk.metadata.closestHeading?.trim();
    const key = safeReference(format === "pptx"
      ? `Slide ${chunk.metadata.slideNumber ?? index + 1}`
      : `Section ${heading ? `${heading.slice(0, 100)} · ` : ""}${index + 1}`);
    const existing = grouped.get(key);
    if (existing) existing.text += `\n\n${text}`;
    else grouped.set(key, { ref: key, title: heading || key, text });
  });
  return Array.from(grouped.values());
}

export async function extractSource(file: File | null, pastedText: string): Promise<ExtractedSource> {
  let sourceFormat: SourceFormat;
  let name: string;
  let sections: SourceSection[];
  if (!file) {
    const text = pastedText.trim();
    if (text.length < 80) throw new Error("Paste at least a few paragraphs of course notes (80 characters or more).");
    if (text.length > 500_000) throw new Error("That text is too long to process at once. Split it into smaller sections and try again.");
    sourceFormat = "pasted";
    name = "Pasted notes";
    sections = splitPlainText(text, sourceFormat);
  } else {
    if (!file.size) throw new Error("That file is empty. Choose another file.");
    if (file.size > MAX_FILE_SIZE) throw new Error("This file is larger than 20 MB. Choose a smaller file.");
    const extension = extensionOf(file.name);
    if (extension === "doc") throw new Error("Old .doc files are not supported yet. Open it in Word and save it as .docx.");
    if (!["pdf", "docx", "pptx", "txt", "md"].includes(extension)) throw new Error("Choose a PDF, Word (.docx), PowerPoint (.pptx), .txt, or .md file.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
    const isLegacyOffice = bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    if ((extension === "pdf" && !isPdf) || (["docx", "pptx"].includes(extension) && !isZip) || (["txt", "md"].includes(extension) && (isPdf || isZip || isLegacyOffice))) {
      throw new Error("The file content does not match its extension. Choose the original file and try again.");
    }
    if (isLegacyOffice) throw new Error("This looks like an old Office .doc file. Save it as .docx, .pptx, .txt, or .md and try again.");
    name = file.name;
    sourceFormat = extension as SourceFormat;
    if (sourceFormat === "pdf") {
      const parser = new PDFParse({ data: Buffer.from(bytes) });
      try {
        const result = await parser.getText();
        if (result.pages.length > MAX_DOCUMENT_SECTIONS) throw new Error(`This PDF has more than ${MAX_DOCUMENT_SECTIONS} pages. Split it into smaller sections and try again.`);
        const textByPage = new Map(result.pages.map((page) => [page.num, page.text.trim()]));
        const notices: string[] = [];
        const pagesToOcr = Math.min(result.pages.length, MAX_PDF_OCR_PAGES);
        if (pagesToOcr > 0) {
          try {
            const imageAst = await OfficeParser.parseOffice(Buffer.from(bytes), {
              fileType: "pdf",
              allowRemoteAssets: false,
              extractAttachments: true,
              ocr: true,
              ocrConfig: {
                language: "eng",
                langPath: englishOcrDataPath,
                cacheMethod: "none",
                timeout: { workerLoad: 20_000, recognition: 12_000, autoTerminate: 10_000 },
              },
              pdfParserConfig: { pageRange: `1-${pagesToOcr}`, maxImagePixels: 40_000_000 },
            });
            for (const [page, imageTexts] of pdfImageTextByPage(imageAst.content)) {
              const existing = textByPage.get(page) ?? "";
              textByPage.set(page, [existing, ...imageTexts].filter(Boolean).join("\n\n[Text recognized in image]\n"));
            }
          } catch (error) {
            console.error("PDF image text recognition failed:", error);
            notices.push("JAH could not read text from some PDF images, but it extracted selectable PDF text where available.");
          }
        }
        if (result.pages.length > MAX_PDF_OCR_PAGES) {
          notices.push(`JAH read image text on the first ${MAX_PDF_OCR_PAGES} pages. Selectable text was read from the rest of the PDF too.`);
        }
        sections = result.pages.map((page) => ({ ref: `PDF page ${page.num}`, title: `PDF page ${page.num}`, text: textByPage.get(page.num) ?? "" })).filter((section) => section.text);
        const capped = capSections(sections);
        if (!capped.sections.length) throw new Error("I couldn't find readable text in this PDF. Try a clearer scan or paste the material instead.");
        return { format: sourceFormat, name, sections: capped.sections, truncated: capped.truncated, notice: notices.join(" ") || undefined };
      } catch (error) {
        if (error instanceof Error && (error.message.startsWith("This PDF has more than") || error.message.startsWith("I couldn't find readable text"))) throw error;
        throw new Error("I couldn't read that PDF. It may be damaged, password-protected, or image-only.");
      } finally { await parser.destroy(); }
    } else if (sourceFormat === "docx" || sourceFormat === "pptx") {
      let ast;
      try {
        ast = await OfficeParser.parseOffice(Buffer.from(bytes), {
          allowRemoteAssets: false,
          ignoreNotes: true,
          ignoreComments: true,
          ignoreHeadersAndFooters: true,
          ignoreSlideMasters: true,
          extractAttachments: true,
          ocr: true,
          ocrConfig: {
            language: "eng",
            langPath: englishOcrDataPath,
            cacheMethod: "none",
            timeout: { workerLoad: 20_000, recognition: 12_000, autoTerminate: 10_000 },
          },
          decompressionLimits: { maxUncompressedBytes: 64 * 1024 * 1024, maxZipEntries: 2000, maxXmlElements: 250_000 },
        });
        if (ast.type !== sourceFormat) throw new Error("The file content doesn't match its extension.");
        if (sourceFormat === "pptx" && ast.content.filter((node) => node.type === "slide").length > MAX_DOCUMENT_SECTIONS) {
          throw new Error(`This PowerPoint has more than ${MAX_DOCUMENT_SECTIONS} slides. Split it into smaller sections and try again.`);
        }
        const result = await ast.to("chunks", { chunksConfig: { strategy: "document-structure", splitBy: sourceFormat === "pptx" ? "slide" : "heading", maxChunkSize: 5000, tableSplitStrategy: "flatten" } });
        sections = Array.isArray(result.value) ? officeSections(result.value as OfficeChunk[], sourceFormat) : [];
      } catch (error) {
        if (error instanceof Error && (error.message.includes("more than") || error.message.includes("content doesn't match"))) throw error;
        console.error(`${sourceFormat.toUpperCase()} text extraction failed:`, error);
        throw new Error(`I couldn't read that ${sourceFormat === "docx" ? "Word document" : "PowerPoint"}. Make sure it is a valid, unencrypted file.`);
      }
    } else {
      sections = splitPlainText(validateUtf8(bytes), sourceFormat);
    }
  }
  const capped = capSections(sections);
  if (!capped.sections.length) throw new Error("I couldn't find readable text in this material. Add selectable text or paste your notes directly.");
  return { format: sourceFormat, name, sections: capped.sections, truncated: capped.truncated };
}
