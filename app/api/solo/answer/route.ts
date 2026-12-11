import { z } from "zod";
import { callRpc, json, readJson, serverError } from "@/lib/api";

export const dynamic = "force-dynamic";

const Body = z.object({ postId: z.uuid(), chosenHandle: z.string().min(1).max(64) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return json({ ok: false, reason: "invalid_body" }, 400);
  try {
    const result = await callRpc("solo_answer", {
      p_post_id: parsed.data.postId,
      p_chosen: parsed.data.chosenHandle,
    });
    if (!result) return json({ ok: false, reason: "not_found" }, 404);
    return json(result);
  } catch (err) {
    return serverError(err);
  }
}
