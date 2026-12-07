import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { extractSource } from "../src/lib/source-material";

test("OCR reads the image-only networking scan", async () => {
  process.env.OCR_MODE = "tesseract";
  process.env.VISION_MODE = "off";
  const pdf = await readFile(join(process.cwd(), "tests", "fixtures", "Networking1_Image_Test.pdf"));
  const file = new File([pdf], "Networking1_Image_Test.pdf", { type: "application/pdf" });
  const source = await extractSource(file, "", { mode: "tesseract", visionMode: "off" });
  const extracted = source.sections.map((section) => section.text).join("\n");

  for (const expected of ["seq = 100", "ack = 101", "HTTPS 443", "Transport", "62", "192.168.1.1"]) {
    assert.ok(extracted.includes(expected), `Expected OCR text to contain ${JSON.stringify(expected)}. Extracted text:\n${extracted}`);
  }
});
