import { createHash } from "node:crypto";

const CACHE_TTL_SECONDS = 14 * 24 * 60 * 60;
type LocalQuestionEntry = { value: unknown; expiresAt: number };
const localCache = new Map<string, LocalQuestionEntry>();
const MAX_LOCAL_ENTRIES = 100;

function remember(key: string, value: unknown) {
  localCache.delete(key);
  localCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000 });
  for (const [cachedKey, entry] of localCache) {
    if (entry.expiresAt <= Date.now()) localCache.delete(cachedKey);
  }
  while (localCache.size > MAX_LOCAL_ENTRIES) localCache.delete(localCache.keys().next().value as string);
}

export function questionCacheKey(source: string, options: unknown) {
  const digest = createHash("sha256").update(JSON.stringify({ version: 1, source, options })).digest("hex");
  return `jah:questions:v1:${digest}`;
}

export async function readQuestionCache(key: string) {
  const local = localCache.get(key);
  if (local && local.expiresAt > Date.now()) {
    localCache.delete(key);
    localCache.set(key, local);
    return local.value;
  }
  if (local) localCache.delete(key);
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
    if (typeof payload.result !== "string") return null;
    const value = JSON.parse(payload.result) as unknown;
    remember(key, value);
    return value;
  } catch (error) {
    console.warn("JAH question cache read failed; generating fresh questions:", error);
    return null;
  }
}

export async function writeQuestionCache(key: string, value: unknown) {
  remember(key, value);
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
