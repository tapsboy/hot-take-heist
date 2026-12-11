import { callRpc, isHost, rpcResponse, serverError, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isHost(req)) return unauthorized();
  try {
    return rpcResponse(await callRpc("reveal_round"));
  } catch (err) {
    return serverError(err);
  }
}
