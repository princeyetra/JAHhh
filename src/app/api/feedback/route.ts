import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const runtime = "nodejs";

const feedbackInputSchema = z.object({
  kind: z.enum(["question", "marking"]),
  topic: z.string().trim().min(1).max(80),
  question: z.string().trim().min(8).max(1000),
  details: z.string().trim().max(1200).default(""),
});
const feedbackRecordSchema = feedbackInputSchema.extend({ id: z.string().uuid(), createdAt: z.string().datetime() });
const feedbackFile = join(process.cwd(), ".data", "feedback.json");
let queue: Promise<void> = Promise.resolve();
let rateWindow = new Map<string, { start: number; count: number }>();

function limitReports(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || request.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const current = rateWindow.get(ip);
  if (current && now - current.start < 10 * 60 * 1000 && current.count >= 10) {
    throw new Error("Thanks for the reports. Please wait a little before sending another.");
  }
  if (!current || now - current.start >= 10 * 60 * 1000) rateWindow.set(ip, { start: now, count: 1 });
  else current.count += 1;
  if (rateWindow.size > 1000) rateWindow = new Map(Array.from(rateWindow).filter(([, item]) => now - item.start < 10 * 60 * 1000));
}

async function saveFeedback(record: z.infer<typeof feedbackRecordSchema>) {
  const operation = queue.then(async () => {
    let stored: unknown = [];
    try { stored = JSON.parse(await readFile(feedbackFile, "utf8")); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    const parsed = z.array(feedbackRecordSchema).safeParse(stored);
    if (!parsed.success) throw new Error("The feedback file could not be read safely.");
    const next = [...parsed.data, record].slice(-500);
    const directory = join(process.cwd(), ".data");
    await mkdir(directory, { recursive: true });
    const temporaryFile = `${feedbackFile}.${randomUUID()}.tmp`;
    await writeFile(temporaryFile, JSON.stringify(next), "utf8");
    await rename(temporaryFile, feedbackFile);
  });
  queue = operation.then(() => undefined, () => undefined);
  await operation;
}

export async function POST(request: Request) {
  try {
    const input = feedbackInputSchema.safeParse(await request.json());
    if (!input.success) return Response.json({ error: "Add a short note about the issue." }, { status: 400 });
    limitReports(request);
    await saveFeedback({ ...input.data, id: randomUUID(), createdAt: new Date().toISOString() });
    return Response.json({ saved: true }, { status: 201, headers: { "Cache-Control": "no-store, private" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save your report. Please try again.";
    return Response.json({ error: message }, { status: message.startsWith("Thanks") ? 429 : 500 });
  }
}
