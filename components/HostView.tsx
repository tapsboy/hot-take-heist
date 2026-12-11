"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useArena } from "@/hooks/useArena";
import { secondsLeft, useServerClock } from "@/hooks/useServerClock";
import { formatPostedAt, postJson, REASON_TEXT } from "@/lib/client";
import type { Player, RpcResult } from "@/lib/types";
import {
  ConnectionDot,
  CountdownBar,
  Leaderboard,
  OnlineBadge,
  OptionLabel,
  QuoteCard,
  VoteBars,
} from "@/components/ui";

export default function HostView({
  hostKey,
  joinUrl,
  onExit,
}: {
  hostKey: string;
  joinUrl: string;
  onExit: (reason?: string) => void;
}) {
  const { game, players, roundGuesses, onlinePlayers, connected, announcePhase, refetchGame } =
    useArena({ role: "host" });
  const serverNow = useServerClock(100);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Validate the host key once; a wrong key drops back to the player view.
  useEffect(() => {
    void postJson("/api/host/verify", undefined, hostKey).then(({ status }) => {
      if (status === 401) onExit("That host key was rejected.");
    });
  }, [hostKey, onExit]);

  const act = useCallback(
    async (path: string, body?: unknown) => {
      setBusy(true);
      setNotice(null);
      try {
        const { status, data } = await postJson<RpcResult>(path, body, hostKey);
        if (status === 401) return onExit("That host key was rejected.");
        if (!data.ok) setNotice(REASON_TEXT[data.reason ?? ""] ?? data.reason ?? "Something went wrong");
        announcePhase();
        await refetchGame();
      } finally {
        setBusy(false);
      }
    },
    [hostKey, onExit, announcePhase, refetchGame],
  );

  const status = game?.status ?? "lobby";
  const round = game?.round_number ?? 0;
  const maxRounds = game?.max_rounds ?? 5;
  const remaining = game ? secondsLeft(game.round_started_at, game.duration_sec, serverNow) : 0;
  const lockedIn = game?.locked_in_count ?? 0;
  const everyoneIn = onlinePlayers.length > 0 && lockedIn >= onlinePlayers.length;
  const shouldAutoReveal = status === "question" && (remaining <= 0 || everyoneIn);

  // Auto-reveal when the timer runs out (or everyone has locked in).
  const autoRevealedRound = useRef(0);
  useEffect(() => {
    if (!shouldAutoReveal || autoRevealedRound.current === round) return;
    const t = setTimeout(() => {
      autoRevealedRound.current = round;
      void act("/api/round/reveal");
    }, everyoneIn && remaining > 0 ? 900 : 0);
    return () => clearTimeout(t);
    // remaining/everyoneIn only shape the delay; re-scheduling every tick would starve the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAutoReveal, round, act]);

  const lastRound = round >= maxRounds;

  return (
    <main className="flex min-h-dvh flex-col bg-zinc-950 px-10 py-8 text-zinc-100">
      <header className="flex items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black tracking-tight">
            Who Tweeted This? <span className="text-emerald-400">— AI Builder Arena</span>
          </h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-zinc-500">
            <ConnectionDot connected={connected} />
            {status === "lobby" ? "Lobby" : `Round ${round} / ${maxRounds}`}
          </p>
        </div>
        <div className="flex items-center gap-5">
          <OnlineBadge count={onlinePlayers.length} large />
          {status !== "lobby" && joinUrl && (
            <div className="rounded-xl bg-white p-2">
              <QRCodeSVG value={joinUrl} size={84} />
            </div>
          )}
        </div>
      </header>

      <section className="flex flex-1 flex-col justify-center py-8">
        {!game && <p className="text-center text-2xl text-zinc-500">Connecting to the arena…</p>}

        {game && status === "lobby" && (
          <div className="grid items-center gap-12 lg:grid-cols-[auto_1fr]">
            <div className="mx-auto rounded-3xl bg-white p-6 shadow-2xl shadow-emerald-500/20">
              {joinUrl && <QRCodeSVG value={joinUrl} size={320} />}
            </div>
            <div>
              <p className="text-5xl font-black leading-tight">
                Scan to join.
                <br />
                <span className="text-emerald-400">Guess who tweeted it.</span>
              </p>
              <p className="mt-4 font-mono text-2xl text-zinc-400">{joinUrl.replace(/^https?:\/\//, "")}</p>
              <p className="mt-2 text-lg text-zinc-500">
                {maxRounds} rounds · {game.duration_sec}s each · faster answers score more
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                {onlinePlayers.map((p) => (
                  <span
                    key={p.playerId}
                    className="animate-[pop_300ms_ease-out] rounded-full bg-zinc-800 px-4 py-2 text-lg font-semibold text-zinc-100"
                  >
                    {p.username}
                  </span>
                ))}
                {onlinePlayers.length === 0 && (
                  <span className="text-xl text-zinc-600">Waiting for the first builder…</span>
                )}
              </div>
            </div>
          </div>
        )}

        {game && status === "question" && (
          <div className="mx-auto w-full max-w-6xl space-y-8">
            <QuoteCard text={game.post_text ?? ""} size="xl" />
            <CountdownBar remaining={remaining} total={game.duration_sec} />
            <div className="grid grid-cols-2 gap-4">
              {game.options.map((o, i) => (
                <div key={o.handle} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-xl">
                  <OptionLabel option={o} index={i} />
                </div>
              ))}
            </div>
            <p className="text-center text-3xl font-bold">
              <span className="text-emerald-400 tabular-nums">{lockedIn}</span>
              <span className="text-zinc-500"> / {onlinePlayers.length} locked in</span>
            </p>
          </div>
        )}

        {game && status === "reveal" && game.revealed_post && (
          <div className="mx-auto grid w-full max-w-7xl gap-10 lg:grid-cols-[3fr_2fr]">
            <div className="space-y-6">
              <div className="animate-[pop_400ms_ease-out] rounded-3xl border border-emerald-400/40 bg-emerald-400/10 p-8">
                <p className="text-sm font-semibold uppercase tracking-widest text-emerald-300">It was…</p>
                <p className="mt-2 text-5xl font-black">{game.revealed_post.name}</p>
                <p className="mt-1 text-2xl text-emerald-300">@{game.revealed_post.handle}</p>
                <p className="mt-2 text-xl text-zinc-300">{game.revealed_post.role}</p>
                {game.revealed_post.posted_at && (
                  <p className="mt-3 text-zinc-500">Posted {formatPostedAt(game.revealed_post.posted_at)}</p>
                )}
              </div>
              <QuoteCard text={game.post_text ?? ""} />
              <VoteBars
                options={game.options}
                guesses={roundGuesses}
                correctHandle={game.revealed_post.handle}
              />
            </div>
            <div>
              <h2 className="mb-4 text-2xl font-bold">Top 5</h2>
              <Leaderboard players={players} />
            </div>
          </div>
        )}

        {game && status === "podium" && <Podium players={players} />}
      </section>

      <footer className="flex flex-wrap items-center gap-3 border-t border-zinc-900 pt-5">
        {lastRound && status === "reveal" ? (
          <HostButton primary disabled={busy} onClick={() => act("/api/round/podium")}>
            🏆 Final Podium
          </HostButton>
        ) : (
          <HostButton
            primary
            disabled={busy || !game || !(status === "lobby" || status === "reveal") || lastRound}
            onClick={() => act("/api/round/next", { expectedRound: round })}
          >
            {status === "lobby" ? "▶ Start Game" : "Next Round →"}
          </HostButton>
        )}
        <HostButton disabled={busy || status !== "question"} onClick={() => act("/api/round/reveal")}>
          Reveal Now
        </HostButton>
        <HostButton
          disabled={busy || status === "podium" || status === "lobby"}
          onClick={() => act("/api/round/podium")}
        >
          Final Podium
        </HostButton>
        <HostButton
          disabled={busy}
          onClick={() => {
            if (window.confirm("Reset the game? Scores and guesses will be cleared.")) {
              void act("/api/round/reset");
            }
          }}
        >
          Reset
        </HostButton>
        {notice && <span className="text-amber-300">{notice}</span>}
        <button
          onClick={() => onExit()}
          className="ml-auto text-xs text-zinc-700 hover:text-zinc-400"
          title="Leave host mode on this device"
        >
          exit host
        </button>
      </footer>
    </main>
  );
}

function HostButton({
  children,
  primary = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      {...props}
      className={`rounded-xl px-5 py-3 text-lg font-bold transition disabled:cursor-not-allowed disabled:opacity-30 ${
        primary
          ? "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
          : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
      }`}
    >
      {children}
    </button>
  );
}

function Podium({ players }: { players: Player[] }) {
  const top = players.filter((p) => p.score > 0).slice(0, 3);

  useEffect(() => {
    let cancelled = false;
    void import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      const end = Date.now() + 2500;
      const frame = () => {
        confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0 }, colors: ["#34d399", "#fafafa", "#fbbf24"] });
        confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1 }, colors: ["#34d399", "#fafafa", "#fbbf24"] });
        if (Date.now() < end && !cancelled) requestAnimationFrame(frame);
      };
      frame();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (top.length === 0) {
    return <p className="text-center text-3xl text-zinc-500">No points scored this game.</p>;
  }

  // Visual order: 2nd, 1st, 3rd.
  const slots = [top[1], top[0], top[2]];
  const heights = ["h-48", "h-72", "h-36"];
  const medals = ["🥈", "🥇", "🥉"];

  return (
    <div className="mx-auto flex w-full max-w-5xl items-end justify-center gap-6">
      {slots.map((p, i) =>
        p ? (
          <div key={p.id} className="flex flex-1 animate-[pop_500ms_ease-out] flex-col items-center gap-3">
            <span className="text-6xl">{medals[i]}</span>
            <span className="text-center text-3xl font-black">{p.username}</span>
            <span className="font-mono text-2xl text-emerald-300">{p.score} pts</span>
            <div
              className={`${heights[i]} w-full rounded-t-3xl ${
                i === 1 ? "bg-emerald-400" : "bg-zinc-800"
              }`}
            />
          </div>
        ) : (
          <div key={i} className="flex-1" />
        ),
      )}
    </div>
  );
}
