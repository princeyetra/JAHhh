import { createHash } from "node:crypto";

const CACHE_TTL_SECONDS = 14 * 24 * 60 * 60;

export function questionCacheKey(source: string, options: unknown) {
  const digest = createHash("sha256").update(JSON.stringify({ version: 1, source, options })).digest("hex");
  return `jah:questions:v1:${digest}`;
}

export async function readQuestionCache(key: string) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const payload = await response.json() as { result?: string | null };
    return typeof payload.result === "string" ? JSON.parse(payload.result) as unknown : null;
  } catch (error) {
    console.warn("JAH question cache read failed; generating fresh questions:", error);
    return null;
  }
}

export async function writeQuestionCache(key: string, value: unknown) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return;
  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", key, JSON.stringify(value), "EX", CACHE_TTL_SECONDS]),
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!response.ok) console.warn("JAH could not save its question cache entry.");
  } catch (error) {
    console.warn("JAH question cache write failed:", error);
  }
}
