import { z } from "zod";
import { callRpc, json, readJson, rpcResponse, serverError } from "@/lib/api";

export const dynamic = "force-dynamic";

const Body = z.object({
  playerId: z.uuid(),
  roundNumber: z.number().int().min(1),
  chosenHandle: z.string().min(1).max(64),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return json({ ok: false, reason: "invalid_body" }, 400);
  const { playerId, roundNumber, chosenHandle } = parsed.data;
  try {
    return rpcResponse(
      await callRpc("submit_guess", { p_player_id: playerId, p_round: roundNumber, p_chosen: chosenHandle }),
    );
  } catch (err) {
    return serverError(err);
  }
}
