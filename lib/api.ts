import { timingSafeEqual } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";
import type { RpcResult } from "@/lib/types";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Logical rejections (stale round, too late…) come back as 409 with a reason. */
export function rpcResponse(result: RpcResult) {
  return json(result, result.ok ? 200 : 409);
}

export function serverError(err: unknown) {
  console.error(err);
  return json({ ok: false, reason: "server_error" }, 500);
}

export async function callRpc(fn: string, args?: Record<string, unknown>): Promise<RpcResult> {
  const { data, error } = await getServiceClient().rpc(fn, args);
  if (error) throw error;
  return data as RpcResult;
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** Constant-time check of the x-host-key header against HOST_KEY. */
export function isHost(req: Request): boolean {
  const expected = process.env.HOST_KEY;
  const provided = req.headers.get("x-host-key");
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const unauthorized = () => json({ ok: false, reason: "unauthorized" }, 401);
