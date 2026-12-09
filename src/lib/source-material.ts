import { PDFParse } from "pdf-parse";
import { createWorker, PSM } from "tesseract.js";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { OfficeParser, type OfficeChunk } from "officeparser";
import { UsageLimitError } from "@/lib/usage-limits";
import { readPageOcrCache, reserveVisionPage, sha256Hex, writePageOcrCache, type TesseractPageResult, type VisionPageResult } from "@/lib/page-ocr-cache";

export type SourceFormat = "pdf" | "docx" | "pptx" | "txt" | "md" | "image" | "pasted";
export type SourceSection = { ref: string; title: string; text: string };
export type ExtractedSource = { format: SourceFormat; name: string; sections: SourceSection[]; truncated: boolean; notice?: string; unreadablePages?: number[]; visionAvailable?: boolean };

const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_SOURCE_CHARACTERS = 65_000;
const MAX_DOCUMENT_SECTIONS = 300;
const MAX_PDF_OCR_PAGES = 8;
const PDF_OCR_DPI = 250;
const appRequire = createRequire(join(process.cwd(), "package.json"));
const englishOcrDataPath = join(dirname(appRequire.resolve("@tesseract.js-data/eng")), "4.0.0_best_int");
type PdfOcrOptions = {
  mode?: string;
  visionMode?: string;
  retryVisionPages?: number[];
  beforeVisionCall?: (page: number) => Promise<void>;
  visionOcr?: (png: Uint8Array, page: number) => Promise<{ text: string; description: string }>;
};

function formatSkippedPages(pages: number[]) {
  if (!pages.length) return "";
  const list = pages.length === 1 ? String(pages[0]) : `${pages.slice(0, -1).join(", ")} and ${pages.at(-1)}`;
  return `${pages.length === 1 ? "Page" : "Pages"} ${list} couldn't be read clearly.`;
}

const OCR_DICTIONARY = new Set((`a about above after again all also am an and another any are around as at back be because been before being between both but by can cannot change chapter class code common computer could data database day define different do does during each example explain file first for form from function get give has have he help her here high how i if in include into is it its itself just key kind know large learn let like line list little long made make many may meaning member method more most much must name network networking new no not notes number of object objects of off on one only or other our out page part people per person phrase place program programming project question questions read reference return right same save section see set should show simple since size so some source student students such system table take test text than that the their them then there these they thing think this those through time to together topic type under until up use used user value was we well were what when where which while who why will with word work working world would you your abs ack acknowledge address algorithm alias all data api application arp ascii ask asynchronous authentication available bandwidth binary bit browser byte cache calculate calculation call case character check checksum class client clock code collision command communication compile computer connection connect container content control count course create css current daemon database debug decimal default define delete destination device diagram dictionary disk display distribute document download driver electronic encapsulation end engineer ethernet every exam example execute expression external extract failed feature field figure filter find flag flow folder follow forward frame function gateway generate get gif given global grade graph group hardware header host hostname html http https image implementation include index inheritance input install internet ipv4 java javascript kernel key keyword label layer link list local logic loop machine mac mask math member memory message method metric module monitor motherboard mouse multiple mutex name namespace network networked networking node number object offline operation operating option oracle os output packet page panel parameter parse part pass password path pdf performance physical pixel pointer port power process processor protocol public query queue random range rate read recognized record recursion reference registry request resource response result return router routing routine row rule run scan scheme script search security sequence server service setting signal software source space stack standard statement storage stream string student subnet switch symbol table tcp technology temporary test thread timeout token topic tps transport tree troubleshooting truth type udp unit update usb use user utf value variable verify video virtual voltage war word write xhr yes zero`.toLowerCase().match(/[a-z]{1,}/g) ?? []));
const wordPattern = /[A-Za-z][A-Za-z'-]*/g;
const unusualPattern = /[^\p{L}\p{N}\s.,;:!?'"“”‘’(){}\[\]<>/=+\-_*%#&@]/gu;

function getThreshold(name: string, fallback: number, min: number, max: number) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function scoreOcr(text: string, confidence: number | null): Pick<TesseractPageResult, "wordRatio" | "unusualSymbolRatio" | "quality" | "failed"> {
  const words = text.match(wordPattern) ?? [];
  const wordRatio = words.length ? words.filter((word) => OCR_DICTIONARY.has(word.toLowerCase())).length / words.length : 0;
  const nonSpaceCharacters = text.replace(/\s/g, "");
  const unusualSymbolRatio = nonSpaceCharacters.length
    ? (nonSpaceCharacters.match(unusualPattern) ?? []).length / nonSpaceCharacters.length
    : 1;
  const normalizedConfidence = confidence === null ? 0.5 : confidence / 100;
  const quality = Math.max(0, Math.min(1, wordRatio * 0.55 + (1 - unusualSymbolRatio) * 0.2 + normalizedConfidence * 0.25));
  const failed = words.length === 0 || wordRatio < getThreshold("OCR_MIN_WORD_RATIO", 0.35, 0, 1)
    || unusualSymbolRatio > getThreshold("OCR_MAX_UNUSUAL_SYMBOL_RATIO", 0.2, 0, 1)
    || (confidence !== null && confidence < getThreshold("OCR_MIN_CONFIDENCE", 40, 0, 100));
  return { wordRatio, unusualSymbolRatio, quality, failed };
}

async function estimateDeskewAngle(png: Uint8Array) {
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(png).greyscale().normalize().resize({ width: 900, withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  const points: Array<[number, number]> = [];
  const step = Math.max(1, Math.floor(Math.max(info.width, info.height) / 1500));
  for (let y = 2; y < info.height - 2; y += step) {
    for (let x = 2; x < info.width - 2; x += step) {
      if (data[y * info.width + x] < 150) points.push([x, y]);
    }
  }
  if (points.length < 100) return 0;
  let bestAngle = 0;
  let bestScore = -Infinity;
  const centerX = info.width / 2;
  for (let angle = -6; angle <= 6; angle += 0.25) {
    const slope = Math.tan(angle * Math.PI / 180);
    const rows = new Uint32Array(info.height + Math.ceil(info.width * 0.12));
    for (const [x, y] of points) {
      const projected = Math.round(y + (x - centerX) * slope + info.width * 0.06);
      if (projected >= 0 && projected < rows.length) rows[projected] += 1;
    }
    let score = 0;
    for (const count of rows) score += count * count;
    if (score > bestScore) { bestScore = score; bestAngle = angle; }
  }
  return Math.abs(bestAngle) < 0.35 ? 0 : bestAngle;
}

async function preprocessOcrImage(png: Uint8Array) {
  try {
    const { default: sharp } = await import("sharp");
    const angle = await estimateDeskewAngle(png);
    return await sharp(png).greyscale().normalize().rotate(angle, { background: { r: 255, g: 255, b: 255, alpha: 1 } }).png().toBuffer();
  } catch (error) {
    if (error instanceof Error && /Could not load the .*sharp.* module/i.test(error.message)) {
      console.warn("Sharp's native runtime is unavailable; using the original 250 DPI page image for OCR.");
      return png;
    }
    throw error;
  }
}

function poorOcr(result: Pick<TesseractPageResult, "text" | "wordRatio" | "unusualSymbolRatio" | "confidence">) {
  return !result.text.trim() || result.wordRatio < getThreshold("OCR_MIN_WORD_RATIO", 0.35, 0, 1)
    || result.unusualSymbolRatio > getThreshold("OCR_MAX_UNUSUAL_SYMBOL_RATIO", 0.2, 0, 1)
    || (result.confidence !== null && result.confidence < getThreshold("OCR_MIN_CONFIDENCE", 40, 0, 100));
}

function isDiagramPage(
  images: Array<{ width: number; height: number }>,
  page: { width: number; height: number } | undefined,
) {
  if (images.length !== 1 || !page || page.width <= 0 || page.height <= 0) return false;
  const image = images[0];
  const pageAspect = page.width / page.height;
  const imageAspect = image.width / image.height;
  const imageScaleX = image.width / page.width;
  const imageScaleY = image.height / page.height;
  const likelyFullPageScan = imageScaleX >= 0.7 && imageScaleY >= 0.7
    && Math.abs(imageScaleX - imageScaleY) / Math.max(imageScaleX, imageScaleY) < 0.18
    && Math.abs(imageAspect - pageAspect) / pageAspect < 0.12;
  const estimatedAreaRatio = (image.width * image.height) / (page.width * page.height);
  return !likelyFullPageScan && estimatedAreaRatio >= 0.45;
}

async function processStandaloneImage(bytes: Uint8Array, options: PdfOcrOptions) {
  const { default: sharp } = await import("sharp");
  const source = sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 });
  const metadata = await source.metadata();
  if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new Error("Choose a JPG, PNG, or WebP image.");
  }
  const { data: png } = await source.rotate().resize({ width: 3000, height: 3000, fit: "inside", withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
  const uploadHash = sha256Hex(bytes);
  const imageHash = sha256Hex(png);
  const cached = await readPageOcrCache(imageHash);
  const visionEnabled = options.visionMode !== "off";
  let vision = cached?.vision;

  // A vision pass can read text while also understanding diagrams and tables.
  // Its image is transient; only the extracted result is cached.
  if (visionEnabled && (!vision || vision.failed)) {
    vision = await runVision(png, 1, imageHash, uploadHash, options, false);
  }

  let tesseract = cached?.tesseract;
  if ((!vision || vision.failed) && !tesseract) {
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      worker = await createWorker("eng", undefined, { langPath: englishOcrDataPath, cacheMethod: "none" });
      const prepared = Buffer.from(await preprocessOcrImage(png));
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: "250", preserve_interword_spaces: "1" });
      const first = await worker.recognize(prepared);
      const firstResult = { ...scoreOcr(first.data.text.trim(), typeof first.data.confidence === "number" ? first.data.confidence : null), text: first.data.text.trim(), confidence: typeof first.data.confidence === "number" ? first.data.confidence : null, failed: false };
      firstResult.failed = poorOcr(firstResult);
      tesseract = firstResult;
      if (firstResult.failed) {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: "250", preserve_interword_spaces: "1" });
        const fallback = await worker.recognize(prepared);
        const fallbackResult = { ...scoreOcr(fallback.data.text.trim(), typeof fallback.data.confidence === "number" ? fallback.data.confidence : null), text: fallback.data.text.trim(), confidence: typeof fallback.data.confidence === "number" ? fallback.data.confidence : null, failed: false };
        fallbackResult.failed = poorOcr(fallbackResult);
        if (fallbackResult.quality > firstResult.quality) tesseract = fallbackResult;
      }
      await writePageOcrCache(imageHash, { ...cached, tesseract, ...(vision ? { vision } : {}) });
    } finally {
      if (worker) await worker.terminate().catch((error) => console.error("Could not terminate image OCR worker:", error));
    }
  }

  const text = [vision && !vision.failed ? vision.text : "", vision && !vision.failed ? vision.description && `[Diagram description] ${vision.description}` : "", tesseract && !poorOcr(tesseract) ? tesseract.text : ""].filter(Boolean).join("\n\n");
  if (!text.trim()) throw new Error("JAH couldn’t read text from this image clearly. Try a sharper JPG, PNG, or WebP image, or paste the text.");
  return { text, visionRead: Boolean(vision && !vision.failed) };
}

function getVisionPageLimit() {
  return Math.floor(getThreshold("VISION_MAX_PAGES", 6, 1, 300));
}

async function runVision(
  png: Uint8Array,
  pageNumber: number,
  imageHash: string,
  uploadHash: string,
  options: PdfOcrOptions,
  allowRetry: boolean,
): Promise<VisionPageResult> {
  const cached = await readPageOcrCache(imageHash);
  if (cached?.vision && !(allowRetry && cached.vision.failed)) return cached.vision;
  if (!options.visionOcr || !options.beforeVisionCall) {
    return { text: "", description: "", failed: true, limitReached: true };
  }
  if (!await reserveVisionPage(uploadHash, imageHash, getVisionPageLimit())) {
    return { text: "", description: "", failed: true, limitReached: true };
  }
  await options.beforeVisionCall(pageNumber);
  try {
    const result = await options.visionOcr(png, pageNumber);
    const vision: VisionPageResult = {
      text: result.text.trim(),
      description: result.description.trim(),
      failed: !result.text.trim() && !result.description.trim(),
    };
    await writePageOcrCache(imageHash, { ...cached, vision });
    return vision;
  } catch (error) {
    if (error instanceof UsageLimitError) {
      const limited: VisionPageResult = { text: "", description: "", failed: true, limitReached: true };
      await writePageOcrCache(imageHash, { ...cached, vision: limited });
      return limited;
    }
    console.error(`PDF page ${pageNumber} vision OCR failed:`, error);
    const failed: VisionPageResult = { text: "", description: "", failed: true };
    await writePageOcrCache(imageHash, { ...cached, vision: failed });
    return failed;
  }
}

async function recognizePdfPage(
  parser: PDFParse,
  pageNumber: number,
  uploadHash: string,
  isDiagram: boolean,
  mode: "tesseract" | "vision",
  visionEnabled: boolean,
  allowTesseract: boolean,
  options: PdfOcrOptions,
  worker: Awaited<ReturnType<typeof createWorker>> | null,
) {
  const rendered = await parser.getScreenshot({ partial: [pageNumber], scale: PDF_OCR_DPI / 72, imageBuffer: true, imageDataUrl: false });
  const png = rendered.pages[0]?.data;
  if (!png?.length) throw new Error("Could not render page image.");
  const imageHash = sha256Hex(png);
  let cached = await readPageOcrCache(imageHash);
  const retryPages = options.retryVisionPages ?? [];
  const retryThisPage = retryPages.includes(pageNumber);
  if (cached?.diagram !== isDiagram) {
    cached = { ...cached, diagram: isDiagram };
    await writePageOcrCache(imageHash, cached);
  }
  let tesseract = cached?.tesseract;

  if (!retryThisPage && allowTesseract && !tesseract && mode === "tesseract" && !isDiagram && worker) {
    const prepared = Buffer.from(await preprocessOcrImage(png));
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: String(PDF_OCR_DPI), preserve_interword_spaces: "1" });
    const first = await worker.recognize(prepared);
    const text = first.data.text.trim();
    const confidence = typeof first.data.confidence === "number" ? first.data.confidence : null;
    let score = { ...scoreOcr(text, confidence), text, confidence, failed: false };
    score.failed = poorOcr(score);
    if (score.failed) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: String(PDF_OCR_DPI), preserve_interword_spaces: "1" });
      const fallback = await worker.recognize(prepared);
      const fallbackText = fallback.data.text.trim();
      const fallbackConfidence = typeof fallback.data.confidence === "number" ? fallback.data.confidence : null;
      const fallbackScore = { ...scoreOcr(fallbackText, fallbackConfidence), text: fallbackText, confidence: fallbackConfidence, failed: false };
      fallbackScore.failed = poorOcr(fallbackScore);
      if (fallbackScore.quality > score.quality) score = fallbackScore;
    }
    tesseract = score;
    cached = { ...cached, tesseract };
    await writePageOcrCache(imageHash, cached);
  }

  const tesseractFailed = !tesseract || poorOcr(tesseract);
  const failed = isDiagram || mode === "vision" || retryThisPage || tesseractFailed;
  let vision: VisionPageResult | undefined;
  const shouldAttemptVision = retryPages.length ? retryThisPage : visionEnabled;
  if (failed && visionEnabled && shouldAttemptVision) vision = await runVision(png, pageNumber, imageHash, uploadHash, options, retryThisPage);
  const description = vision?.description ?? "";
  const text = [tesseract?.text, vision?.text, description ? `[Diagram description] ${description}` : ""].filter(Boolean).join("\n\n");
  const visionRead = Boolean(vision && !vision.failed);
  const unreadable = failed && !visionRead;
  return { text, unreadable, diagram: isDiagram, visionLimitReached: Boolean(vision?.limitReached) };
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

export async function extractSource(file: File | null, pastedText: string, ocrOptions: PdfOcrOptions = {}): Promise<ExtractedSource> {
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
    if (!["pdf", "docx", "pptx", "txt", "md", "png", "jpg", "jpeg", "webp"].includes(extension)) throw new Error("Choose a PDF, Word (.docx), PowerPoint (.pptx), JPG, PNG, WebP, .txt, or .md file.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
    const isLegacyOffice = bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    if ((extension === "pdf" && !isPdf) || (["docx", "pptx"].includes(extension) && !isZip) || (["txt", "md"].includes(extension) && (isPdf || isZip || isLegacyOffice))) {
      throw new Error("The file content does not match its extension. Choose the original file and try again.");
    }
    if (isLegacyOffice) throw new Error("This looks like an old Office .doc file. Save it as .docx, .pptx, .txt, or .md and try again.");
    name = file.name;
    sourceFormat = ["png", "jpg", "jpeg", "webp"].includes(extension) ? "image" : extension as SourceFormat;
    if (sourceFormat === "image") {
      try {
        const result = await processStandaloneImage(bytes, ocrOptions);
        sections = [{ ref: "Image 1", title: "Image 1", text: result.text }];
        const capped = capSections(sections);
        return {
          format: "image",
          name,
          sections: capped.sections,
          truncated: capped.truncated,
          notice: result.visionRead ? undefined : "JAH read this image with local text OCR. Diagram details may be missed.",
        };
      } catch (error) {
        if (error instanceof UsageLimitError) throw error;
        if (error instanceof Error && (error.message.startsWith("Choose a JPG") || error.message.startsWith("JAH couldn’t read"))) throw error;
        console.error("Standalone image reading failed:", error);
        throw new Error("JAH couldn’t read this image. Choose a clear JPG, PNG, or WebP image and try again.");
      }
    } else if (sourceFormat === "pdf") {
      const parser = new PDFParse({ data: Buffer.from(bytes) });
      try {
        const result = await parser.getText();
        if (result.pages.length > MAX_DOCUMENT_SECTIONS) throw new Error(`This PDF has more than ${MAX_DOCUMENT_SECTIONS} pages. Split it into smaller sections and try again.`);
        const pageTexts = new Map(result.pages.map((page) => [page.num, page.text.trim()]));
        const candidates = result.pages.map((page) => page.num);
        const imagesByPage = new Map<number, Array<{ width: number; height: number }>>();
        for (const page of candidates) {
          try {
            const imageResult = await parser.getImage({ partial: [page], imageThreshold: 0, imageBuffer: false, imageDataUrl: false });
            const images = imageResult.pages.find((item) => item.pageNumber === page)?.images ?? [];
            if (images.length) imagesByPage.set(page, images.map(({ width, height }) => ({ width, height })));
          } catch (error) {
            console.error(`Could not inspect PDF page ${page} for images:`, error);
          }
        }
        // Also inspect figures on text-heavy pages: diagrams often carry useful labels
        // that are absent from selectable PDF text.
        const imagePageNumbers = Array.from(imagesByPage.keys());
        const info = imagePageNumbers.length ? await parser.getInfo({ partial: imagePageNumbers, parsePageInfo: true }) : { pages: [] };
        const dimensionsByPage = new Map(info.pages.map((page) => [page.pageNumber, { width: page.width, height: page.height }]));
        const diagramPages = new Set(imagePageNumbers.filter((page) =>
          (pageTexts.get(page)?.length ?? 0) < 250
          && isDiagramPage(imagesByPage.get(page) ?? [], dimensionsByPage.get(page)),
        ));
        const uploadHash = sha256Hex(bytes);
        const ocrMode = ocrOptions.mode === "vision" ? "vision" : "tesseract";
        const visionEnabled = ocrOptions.visionMode !== "off";
        const retryPages = ocrOptions.retryVisionPages ?? [];
        const imageOnlyPages = imagePageNumbers.filter((page) => (pageTexts.get(page)?.length ?? 0) < 80);
        const pagesForOcr = imagePageNumbers.slice(0, MAX_PDF_OCR_PAGES);
        const diagramPagesForVision = visionEnabled ? Array.from(diagramPages).slice(0, getVisionPageLimit()) : [];
        const pagesToProcess = Array.from(new Set([...pagesForOcr, ...diagramPagesForVision])).sort((a, b) => a - b);
        const parsedOcr = new Map<number, { text: string; unreadable: boolean; diagram: boolean; visionLimitReached?: boolean }>();
        let visionLimitReached = false;
        let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
        try {
          if (ocrMode === "tesseract" && pagesToProcess.some((page) => !diagramPages.has(page) && !retryPages.includes(page))) {
            worker = await createWorker("eng", undefined, { langPath: englishOcrDataPath, cacheMethod: "none" });
          }
          for (const pageNumber of pagesToProcess) {
            try {
              const pageResult = await recognizePdfPage(
                parser,
                pageNumber,
                uploadHash,
                diagramPages.has(pageNumber),
                ocrMode,
                visionEnabled,
                pagesForOcr.includes(pageNumber),
                ocrOptions,
                worker,
              );
              parsedOcr.set(pageNumber, pageResult);
              visionLimitReached ||= pageResult.visionLimitReached;
            } catch (error) {
              if (error instanceof UsageLimitError) throw error;
              console.error(`PDF page ${pageNumber} OCR failed:`, error);
              parsedOcr.set(pageNumber, { text: "", unreadable: true, diagram: diagramPages.has(pageNumber), visionLimitReached: false });
            }
          }
        } catch (error) {
          if (error instanceof UsageLimitError) throw error;
          console.error("PDF OCR could not start:", error);
        } finally {
          if (worker) await worker.terminate().catch((error) => console.error("Could not terminate PDF OCR worker:", error));
        }
        for (const [pageNumber, pageResult] of parsedOcr) {
          const existing = pageTexts.get(pageNumber) ?? "";
          pageTexts.set(pageNumber, [existing, pageResult.text].filter(Boolean).join("\n\n[Text recognized in image]\n"));
        }
        const unreadablePages = Array.from(new Set([
          ...imageOnlyPages.filter((page) => !pagesForOcr.includes(page)),
          ...Array.from(parsedOcr, ([page, value]) => value.unreadable ? page : -1).filter((page) => page > 0),
        ])).sort((a, b) => a - b);
        const unreadableNotice = formatSkippedPages(unreadablePages);
        const notices = [unreadableNotice ? `${unreadableNotice}${visionEnabled && !visionLimitReached ? " Paste their text, or tap Read images more carefully." : " Paste their text if you need questions on them."}` : ""].filter(Boolean);
        sections = result.pages.map((page) => {
          const pageOcr = parsedOcr.get(page.num);
          const isDiagram = pageOcr?.diagram ?? diagramPages.has(page.num);
          return {
            ref: isDiagram ? `Page ${page.num}, diagram` : `Page ${page.num}`,
            title: isDiagram ? `Page ${page.num}, diagram` : `Page ${page.num}`,
            text: pageTexts.get(page.num) ?? "",
          };
        }).filter((section) => section.text);
        const capped = capSections(sections);
        if (!capped.sections.length) throw new Error(notices[0] || "I couldn't find readable text in this PDF. Try a clearer scan or paste the material instead.");
        return {
          format: sourceFormat,
          name,
          sections: capped.sections,
          truncated: capped.truncated,
          notice: notices.join(" ") || undefined,
          unreadablePages: unreadablePages.length ? unreadablePages : undefined,
          visionAvailable: visionEnabled && !visionLimitReached,
        };
      } catch (error) {
        if (error instanceof UsageLimitError) throw error;
        if (error instanceof Error && (error.message.startsWith("This PDF has more than") || error.message.startsWith("I couldn't find readable text") || error.message.startsWith("Page ") || error.message.startsWith("Pages "))) throw error;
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
