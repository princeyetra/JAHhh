import { createHash } from "node:crypto";

type LimitKind = "build" | "grade";
type Window = { day: string; count: number };

const localWindows = new Map<string, Window>();
const dayKey = () => new Date().toISOString().slice(0, 10);
const positiveInteger = (name: string, fallback: number) => {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

function requestAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function redisConsume(keys: string[], limits: number[], amounts: number[]) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    if (process.env.NODE_ENV === "production" && process.env.JAH_REQUIRE_SHARED_LIMITS === "true") {
      throw new UsageLimitError("JAH is temporarily protecting its AI service. Please try again shortly.", 503);
    }
    return null;
  }

  const script = `
    local count = {}
    for i, key in ipairs(KEYS) do
      count[i] = tonumber(redis.call('GET', key) or '0')
      if count[i] + tonumber(ARGV[i]) > tonumber(ARGV[i + #KEYS]) then
        return {0, i, count[i]}
      end
    end
    for i, key in ipairs(KEYS) do
      local next = redis.call('INCRBY', key, ARGV[i])
      if next == tonumber(ARGV[i]) then redis.call('EXPIRE', key, 172800) end
    end
    return {1}
  `;
  const response = await fetch(`${url.replace(/\/+$/, "")}/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", script, keys.length, ...keys, ...amounts, ...limits]),
    signal: AbortSignal.timeout(2500),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("The shared usage limit service is unavailable.");
  const payload = await response.json() as { result?: number[]; error?: string };
  if (payload.error || !Array.isArray(payload.result)) throw new Error("The shared usage limit service returned an invalid response.");
  return payload.result[0] === 1;
}

function localConsume(keys: string[], limits: number[], amounts: number[]) {
  const today = dayKey();
  const current = keys.map((key) => localWindows.get(key));
  if (current.some((window, index) => (window?.day === today ? window.count : 0) + amounts[index] > limits[index])) return false;
  keys.forEach((key, index) => {
    const window = current[index];
    localWindows.set(key, { day: today, count: (window?.day === today ? window.count : 0) + amounts[index] });
  });
  if (localWindows.size > 10_000) {
    for (const [key, window] of localWindows) if (window.day !== today) localWindows.delete(key);
  }
  return true;
}

export async function consumeAiUsage(request: Request, kind: LimitKind, cacheHit = false) {
  const day = dayKey();
  const address = requestAddress(request);
  const clientId = request.headers.get("x-jah-client-id") || `fallback:${address}`;
  const userLimit = kind === "build"
    ? positiveInteger("JAH_DAILY_BUILDS_PER_BROWSER", 15)
    : positiveInteger("JAH_DAILY_GRADES_PER_BROWSER", 30);
  const globalCalls = positiveInteger("JAH_DAILY_AI_CALLS_GLOBAL", 2000);
  const cost = cacheHit ? 0 : kind === "build" ? 2 : 1;
  const keys = [
    `jah:usage:${day}:${kind}:client:${digest(clientId).slice(0, 32)}`,
    `jah:usage:${day}:ip:${digest(address).slice(0, 32)}`,
    `jah:usage:${day}:global-ai-calls`,
  ];
  const limits = [userLimit, positiveInteger("JAH_DAILY_AI_REQUESTS_PER_IP", 60), globalCalls];
  const amounts = [1, 1, cost];

  let allowed: boolean;
  try {
    const sharedResult = await redisConsume(keys, limits, amounts);
    allowed = sharedResult ?? localConsume(keys, limits, amounts);
  } catch (error) {
    console.error("JAH shared usage limiter failed:", error);
    if (process.env.NODE_ENV === "production" && process.env.JAH_REQUIRE_SHARED_LIMITS === "true") {
      throw new UsageLimitError("JAH is temporarily protecting its AI service. Please try again shortly.", 503);
    }
    allowed = localConsume(keys, limits, amounts);
  }
  if (!allowed) throw new UsageLimitError("You’ve reached today’s practice limit. Come back tomorrow and keep going.", 429);
}

export async function consumeAiOcrUsage(request: Request) {
  const day = dayKey();
  const address = requestAddress(request);
  const keys = [
    `jah:usage:${day}:ip:${digest(address).slice(0, 32)}`,
    `jah:usage:${day}:global-ai-calls`,
  ];
  const limits = [
    positiveInteger("JAH_DAILY_AI_REQUESTS_PER_IP", 60),
    positiveInteger("JAH_DAILY_AI_CALLS_GLOBAL", 2000),
  ];
  const amounts = [1, 1];
  let allowed: boolean;
  try {
    const sharedResult = await redisConsume(keys, limits, amounts);
    allowed = sharedResult ?? localConsume(keys, limits, amounts);
  } catch (error) {
    console.error("JAH shared OCR usage limiter failed:", error);
    if (process.env.NODE_ENV === "production" && process.env.JAH_REQUIRE_SHARED_LIMITS === "true") {
      throw new UsageLimitError("JAH is temporarily protecting its AI service. Please try again shortly.", 503);
    }
    allowed = localConsume(keys, limits, amounts);
  }
  if (!allowed) throw new UsageLimitError("JAH has reached today's AI processing limit. Try again tomorrow.", 429);
}

export class UsageLimitError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "UsageLimitError";
  }
}
