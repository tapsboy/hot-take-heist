import { z } from "zod";
import { callRpc, isHost, json, readJson, rpcResponse, serverError, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

const Body = z.object({ expectedRound: z.number().int().min(0) });

export async function POST(req: Request) {
  if (!isHost(req)) return unauthorized();
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return json({ ok: false, reason: "invalid_body" }, 400);
  try {
    return rpcResponse(await callRpc("next_round", { expected_round: parsed.data.expectedRound }));
  } catch (err) {
    return serverError(err);
  }
}
