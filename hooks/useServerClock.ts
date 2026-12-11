"use client";

import { useEffect, useState } from "react";

/**
 * Current time on the server's clock, re-rendering every `tickMs`.
 * Phones' clocks can be seconds off; the countdown must agree with the
 * database deadline, so we estimate the offset once from /api/time.
 */
export function useServerClock(tickMs = 100): number {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const t0 = Date.now();
      const res = await fetch("/api/time", { cache: "no-store" });
      const { now: server } = (await res.json()) as { now: number };
      const t1 = Date.now();
      if (!cancelled) setOffset(server - (t0 + t1) / 2);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);

  return now + offset;
}

export function secondsLeft(
  roundStartedAt: string | null,
  durationSec: number,
  serverNow: number,
): number {
  if (!roundStartedAt) return 0;
  const end = Date.parse(roundStartedAt) + durationSec * 1000;
  return Math.max(0, (end - serverNow) / 1000);
}
