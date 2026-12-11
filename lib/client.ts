import type { RpcResult } from "@/lib/types";

export const HOST_KEY_STORAGE = "arena.hostKey";
export const PLAYER_STORAGE = "arena.player";

export type StoredPlayer = { playerId: string; username: string };

export async function postJson<T = RpcResult>(
  url: string,
  body?: unknown,
  hostKey?: string | null,
): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      ...(hostKey ? { "x-host-key": hostKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({ ok: false, reason: "bad_response" }))) as T;
  return { status: res.status, data };
}

export function readStoredPlayer(): StoredPlayer | null {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE);
    const parsed = raw ? (JSON.parse(raw) as StoredPlayer) : null;
    return parsed?.playerId && parsed.username ? parsed : null;
  } catch {
    return null;
  }
}

export function storePlayer(p: StoredPlayer | null) {
  if (p) localStorage.setItem(PLAYER_STORAGE, JSON.stringify(p));
  else localStorage.removeItem(PLAYER_STORAGE);
}

/** Midnight-UTC values are date-only placeholders in the source data. */
export function formatPostedAt(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const dateOnly =
    d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  return d.toLocaleString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  });
}

export const REASON_TEXT: Record<string, string> = {
  too_late: "Time's up!",
  round_closed: "This round is closed.",
  already_guessed: "You already locked in.",
  stale_round: "Someone already advanced the round.",
  wrong_status: "Not allowed right now.",
  game_over: "All rounds played: show the podium.",
  unauthorized: "Host key rejected.",
  server_error: "Server error, try again.",
};
