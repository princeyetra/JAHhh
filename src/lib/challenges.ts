import { createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { z } from "zod";

const challengeQuestionSchema = z.object({
  type: z.enum(["multiple-choice", "short-answer", "true-false", "challenge"]),
  question: z.string().min(8).max(1000),
  topic: z.string().min(1).max(80),
  choices: z.array(z.string().min(1).max(500)).max(8).optional(),
  marks: z.number().int().min(1).max(10),
  answer: z.string().min(1).max(4000),
  explanation: z.string().min(1).max(4000),
});

const challengePayloadSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{12}$/),
  title: z.string().min(1).max(200),
  ownerName: z.string().trim().min(1).max(32).default("Your friend"),
  expiresAt: z.number().int().positive(),
  ownerScore: z.number().int().nonnegative(),
  ownerMaxMarks: z.number().int().positive(),
  questions: z.array(challengeQuestionSchema).min(3).max(15),
});
const legacyChallengePayloadSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200),
  ownerName: z.string().trim().min(1).max(32).default("Your friend"),
  expiresAt: z.number().int().positive(),
  ownerScore: z.number().int().nonnegative(),
  ownerMaxMarks: z.number().int().positive(),
  questions: z.array(challengeQuestionSchema).min(3).max(15),
});

export type ChallengeQuestion = z.infer<typeof challengeQuestionSchema>;
export type ChallengePayload = z.infer<typeof challengePayloadSchema>;
export type PublicChallenge = Omit<ChallengePayload, "questions"> & {
  questions: Array<Omit<ChallengeQuestion, "answer" | "explanation">>;
};

const CHALLENGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CHALLENGE_BYTES = 200_000;
const MAX_LEGACY_TOKEN_LENGTH = 8_000;
const STORE_DIRECTORY = join(process.cwd(), ".data");
const STORE_FILE = join(STORE_DIRECTORY, "challenges.json");
let storeQueue: Promise<void> = Promise.resolve();

export class ChallengeLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChallengeLinkError";
  }
}

async function readStore() {
  let entries: unknown;
  try {
    entries = JSON.parse(await readFile(STORE_FILE, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") entries = [];
    else throw error;
  }
  const parsed = z.array(challengePayloadSchema).safeParse(entries);
  if (!parsed.success) throw new ChallengeLinkError("JAH could not read its saved challenge links.");
  return new Map(parsed.data.map((challenge) => [challenge.id, challenge]));
}

function runStoreOperation<T>(work: () => Promise<T>) {
  const operation = storeQueue.then(work);
  storeQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

async function persistStore(store: Map<string, ChallengePayload>) {
  await mkdir(STORE_DIRECTORY, { recursive: true });
  const temporaryFile = `${STORE_FILE}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(Array.from(store.values())), "utf8");
  await rename(temporaryFile, STORE_FILE);
}

function withStore<T>(work: (store: Map<string, ChallengePayload>) => Promise<T>) {
  return runStoreOperation(async () => work(await readStore()));
}

export async function createStoredChallenge(input: Omit<ChallengePayload, "id" | "expiresAt">) {
  return withStore(async (store) => {
    const now = Date.now();
    for (const [id, challenge] of store) {
      if (challenge.expiresAt <= now) store.delete(id);
    }

    let id = randomBytes(9).toString("base64url");
    while (store.has(id)) id = randomBytes(9).toString("base64url");
    const parsed = challengePayloadSchema.safeParse({ ...input, id, expiresAt: now + CHALLENGE_TTL_MS });
    if (!parsed.success) throw new ChallengeLinkError("This study set cannot be shared as a challenge.");
    if (Buffer.byteLength(JSON.stringify(parsed.data), "utf8") > MAX_CHALLENGE_BYTES) {
      throw new ChallengeLinkError("This question set is too large to share. Try a shorter set.");
    }
    store.set(id, parsed.data);
    await persistStore(store);
    return parsed.data;
  });
}

export async function readStoredChallenge(id: string) {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return readLegacyChallenge(id);
  return withStore(async (store) => {
    const challenge = store.get(id);
    if (!challenge) throw new ChallengeLinkError("This challenge link is invalid or has expired. Ask your friend to create a new one.");
    if (challenge.expiresAt <= Date.now()) {
      store.delete(id);
      await persistStore(store);
      throw new ChallengeLinkError("This challenge link has expired. Ask your friend to create a new one.");
    }
    return challenge;
  });
}

function readLegacyChallenge(token: string): ChallengePayload {
  try {
    if (!token || token.length > MAX_LEGACY_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error("Invalid link");
    const secret = process.env.CHALLENGE_SECRET || process.env.AI_API_KEY;
    if (!secret || secret === "your_key_here") throw new Error("Challenge key unavailable");
    const bytes = Buffer.from(token, "base64url");
    if (bytes.length <= 28) throw new Error("Invalid token");
    const decipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(`jah-challenge-v1:${secret}`).digest(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const compressed = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const parsed = legacyChallengePayloadSchema.safeParse(JSON.parse(inflateRawSync(compressed, { maxOutputLength: 128_000 }).toString("utf8")));
    if (!parsed.success) throw new Error("Invalid link");
    if (parsed.data.expiresAt <= Date.now()) {
      throw new ChallengeLinkError("This challenge link has expired. Ask your friend to create a new one.");
    }
    return { ...parsed.data, id: randomBytes(9).toString("base64url") };
  } catch (error) {
    if (error instanceof ChallengeLinkError) throw error;
    throw new ChallengeLinkError("This challenge link is invalid or has expired. Ask your friend to create a new one.");
  }
}

/* Stored links are read from disk for every request so a server restart does not invalidate them. */
/* Legacy stateless links remain readable until they expire. */
export function toPublicChallenge(challenge: ChallengePayload): PublicChallenge {
  return {
    ...challenge,
    questions: challenge.questions.map(({ type, question, topic, choices, marks }) => ({ type, question, topic, choices, marks })),
  };
}
