import { networkInterfaces } from "node:os";
import { z } from "zod";
import { ChallengeLinkError, createStoredChallenge, readStoredChallenge, toPublicChallenge } from "@/lib/challenges";

export const runtime = "nodejs";

const createSchema = z.object({
  action: z.literal("create"),
  title: z.string().trim().min(1).max(200),
  ownerName: z.string().trim().max(32).optional(),
  ownerScore: z.number().int().nonnegative(),
  questions: z.array(z.object({
    type: z.enum(["multiple-choice", "short-answer", "true-false", "challenge"]),
    question: z.string().min(8).max(1000),
    topic: z.string().min(1).max(80),
    choices: z.array(z.string().min(1).max(500)).max(8).optional(),
    marks: z.number().int().min(1).max(10),
    answer: z.string().min(1).max(4000),
    explanation: z.string().min(1).max(4000),
  })).min(3).max(15),
});
const openSchema = z.object({ action: z.literal("open"), token: z.string().min(12).max(8_000) });

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT = 10;
const creationWindows = new Map<string, { start: number; count: number }>();

function isPrivateIPv4(address: string) {
  return address.startsWith("10.") || address.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(address);
}

function shareOrigin(request: Request) {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  const forwardedOrigin = request.headers.get("origin");
  const current = new URL(configured || forwardedOrigin || request.url);
  if (["localhost", "127.0.0.1", "::1"].includes(current.hostname)) {
    const addresses = Object.values(networkInterfaces()).flatMap((items) =>
      items?.filter((item) => item.family === "IPv4" && !item.internal && isPrivateIPv4(item.address)).map((item) => item.address) ?? [],
    );
    if (addresses[0]) current.hostname = addresses[0];
  }
  return current.origin;
}

function enforceCreationLimit(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",").at(-1)?.trim() || request.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const window = creationWindows.get(address);
  if (!window || now - window.start >= RATE_WINDOW_MS) {
    creationWindows.set(address, { start: now, count: 1 });
  } else if (window.count >= RATE_LIMIT) {
    throw new ChallengeLinkError("You have created a few challenge links. Wait a little and try again.");
  } else {
    window.count += 1;
  }
  if (creationWindows.size > 1000) {
    for (const [key, entry] of creationWindows) {
      if (now - entry.start >= RATE_WINDOW_MS) creationWindows.delete(key);
    }
  }
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const openRequest = openSchema.safeParse(body);
    if (openRequest.success) {
      return Response.json(toPublicChallenge(await readStoredChallenge(openRequest.data.token)), {
        headers: { "Cache-Control": "no-store, private" },
      });
    }
    const input = createSchema.safeParse(body);
    if (!input.success) return Response.json({ error: "This study set cannot be shared as a challenge." }, { status: 400 });
    enforceCreationLimit(request);

    const ownerMaxMarks = input.data.questions.reduce((sum, question) => sum + question.marks, 0);
    const challenge = await createStoredChallenge({
      title: input.data.title,
      ownerName: input.data.ownerName || "Your friend",
      ownerScore: Math.min(ownerMaxMarks, input.data.ownerScore),
      ownerMaxMarks,
      questions: input.data.questions,
    });
    const challengeUrl = new URL("/challenge", shareOrigin(request));
    challengeUrl.hash = challenge.id;
    const link = challengeUrl.toString();
    return Response.json({ link, expiresAt: challenge.expiresAt });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create a challenge link.";
    const status = message.includes("few challenge links") ? 429 : error instanceof ChallengeLinkError ? 400 : 500;
    return Response.json({ error: message }, { status });
  }
}
