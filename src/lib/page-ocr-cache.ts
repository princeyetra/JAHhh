import { createHash } from "node:crypto";

const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

export type TesseractPageResult = {
  text: string;
  confidence: number | null;
  wordRatio: number;
  unusualSymbolRatio: number;
  quality: number;
  failed: boolean;
};
export type VisionPageResult = { text: string; description: string; failed: boolean; limitReached?: boolean };
export type CachedPageOcr = { tesseract?: TesseractPageResult; vision?: VisionPageResult; diagram?: boolean };
type LocalEntry = { value: CachedPageOcr; expiresAt: number };
const localCache = new Map<string, LocalEntry>();
const localVisionSlots = new Map<string, Set<string>>();

export function sha256Hex(value: Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

function cacheKey(imageHash: string) {
  return `jah:ocr:v2:image:${imageHash}`;
}

export async function readPageOcrCache(imageHash: string): Promise<CachedPageOcr | null> {
  const key = cacheKey(imageHash);
  const local = localCache.get(key);
  if (local && local.expiresAt > Date.now()) return local.value;
  if (local) localCache.delete(key);
  const config = redisConfig();
  if (!config) return null;
  try {
    const response = await fetch(`${config.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const payload = await response.json() as { result?: unknown };
    if (typeof payload.result !== "string") return null;
    const value = JSON.parse(payload.result) as CachedPageOcr;
    if (!value || typeof value !== "object") return null;
    localCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000 });
    return value;
  } catch (error) {
    console.warn("JAH OCR cache read failed:", error);
    return null;
  }
}

export async function writePageOcrCache(imageHash: string, value: CachedPageOcr) {
  const key = cacheKey(imageHash);
  localCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000 });
  if (localCache.size > 500) {
    const now = Date.now();
    for (const [cachedKey, entry] of localCache) if (entry.expiresAt <= now) localCache.delete(cachedKey);
    while (localCache.size > 500) localCache.delete(localCache.keys().next().value as string);
  }
  const config = redisConfig();
  if (!config) return;
  try {
    await fetch(config.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", key, JSON.stringify(value), "EX", CACHE_TTL_SECONDS]),
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
  } catch (error) {
    console.warn("JAH OCR cache write failed:", error);
  }
}

export async function reserveVisionPage(uploadHash: string, imageHash: string, maxPages: number) {
  const key = `jah:ocr:v2:vision-slots:${uploadHash}`;
  const config = redisConfig();
  if (!config) {
    const used = localVisionSlots.get(key) ?? new Set<string>();
    if (used.has(imageHash)) return true;
    if (used.size >= maxPages) return false;
    used.add(imageHash);
    localVisionSlots.set(key, used);
    return true;
  }
  try {
    const script = "local exists = redis.call('SISMEMBER', KEYS[1], ARGV[1]); if exists == 1 then return 1 end; local count = redis.call('SCARD', KEYS[1]); if count >= tonumber(ARGV[2]) then return 0 end; redis.call('SADD', KEYS[1], ARGV[1]); redis.call('EXPIRE', KEYS[1], 2592000); return 1";
    const response = await fetch(config.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", script, 1, key, imageHash, maxPages]),
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Vision page budget unavailable.");
    const payload = await response.json() as { result?: number };
    return payload.result === 1;
  } catch (error) {
    console.warn("JAH shared vision page budget failed:", error);
    throw new Error("JAH could not check the vision page limit. Try again shortly.");
  }
}
