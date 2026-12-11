import { isHost, json, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return isHost(req) ? json({ ok: true }) : unauthorized();
}
