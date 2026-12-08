import { z } from "zod";

const eventSchema = z.object({
  type: z.enum(["screen_exit", "first_question"]),
  screen: z.enum(["home", "building", "quiz", "results", "review", "challenge"]),
  elapsedMs: z.number().int().min(0).max(86_400_000),
}).strict();

export async function POST(request: Request) {
  try {
    const result = eventSchema.safeParse(await request.json());
    if (!result.success) return Response.json({ ok: false }, { status: 400 });
    console.info("jah_anon_event", JSON.stringify(result.data));
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
}
