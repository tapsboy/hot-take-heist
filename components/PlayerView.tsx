"use client";

import { useEffect, useState } from "react";
import { useArena } from "@/hooks/useArena";
import { secondsLeft, useServerClock } from "@/hooks/useServerClock";
import { postJson, readStoredPlayer, REASON_TEXT, storePlayer, type StoredPlayer } from "@/lib/client";
import { getBrowserClient } from "@/lib/supabase/browser";
import type { RpcResult } from "@/lib/types";
import { ConnectionDot, CountdownBar, Leaderboard, OnlineBadge, OptionLabel, QuoteCard } from "@/components/ui";
import SoloMode from "@/components/SoloMode";

export default function PlayerView({ onHostRequest }: { onHostRequest: () => void }) {
  const [me, setMe] = useState<StoredPlayer | null>(() => readStoredPlayer());
  const [solo, setSolo] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A stored player may have been deleted; re-register instead of failing later.
  useEffect(() => {
    if (!me) return;
    void getBrowserClient()
      .from("players")
      .select("id")
      .eq("id", me.playerId)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (!err && !data) {
          storePlayer(null);
          setMe(null);
        }
      });
  }, [me]);

  async function join() {
    setJoining(true);
    setError(null);
    const { data } = await postJson<{ ok: boolean; playerId?: string; username?: string; reason?: string }>(
      "/api/player",
    );
    setJoining(false);
    if (data.ok && data.playerId && data.username) {
      const p = { playerId: data.playerId, username: data.username };
      storePlayer(p);
      setMe(p);
    } else {
      setError("Couldn't join right now. Try again.");
    }
  }

  if (solo) return <SoloMode onExit={() => setSolo(false)} />;

  if (!me) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-zinc-950 px-6 text-center text-zinc-100">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-emerald-400">AI Builder Arena</p>
          <h1 className="mt-3 text-5xl font-black leading-tight">Who Tweeted This?</h1>
          <p className="mt-4 text-lg text-zinc-400">
            Read the post. Guess which AI leader wrote it. Faster answers score more.
          </p>
        </div>
        <button
          onClick={join}
          disabled={joining}
          className="w-full max-w-sm rounded-2xl bg-emerald-400 py-5 text-2xl font-black text-zinc-950 shadow-lg shadow-emerald-500/30 transition active:scale-95 disabled:opacity-50"
        >
          {joining ? "Joining…" : "Join the Arena"}
        </button>
        <p className="-mt-4 text-sm text-zinc-500">You&apos;ll get a random builder name.</p>
        {error && <p className="text-rose-400">{error}</p>}
        <button
          onClick={() => setSolo(true)}
          className="w-full max-w-sm rounded-2xl border border-zinc-700 py-4 text-lg font-bold text-zinc-200 transition active:scale-95"
        >
          🎯 Solo Practice Mode
        </button>
        <HostCorner onClick={onHostRequest} />
      </main>
    );
  }

  return (
    <JoinedPlayer
      me={me}
      onSolo={() => setSolo(true)}
      onHostRequest={onHostRequest}
      onLeave={() => {
        storePlayer(null);
        setMe(null);
      }}
    />
  );
}

function JoinedPlayer({
  me,
  onSolo,
  onHostRequest,
  onLeave,
}: {
  me: StoredPlayer;
  onSolo: () => void;
  onHostRequest: () => void;
  onLeave: () => void;
}) {
  const { game, players, playersById, roundGuesses, onlinePlayers, connected } = useArena({
    role: "player",
    playerId: me.playerId,
    username: me.username,
  });
  const serverNow = useServerClock(100);
  const [picks, setPicks] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<{ round: number; text: string } | null>(null);

  const status = game?.status ?? "lobby";
  const round = game?.round_number ?? 0;
  const myPick = picks[round];
  const remaining = game ? secondsLeft(game.round_started_at, game.duration_sec, serverNow) : 0;
  const self = playersById[me.playerId];
  const rank = players.findIndex((p) => p.id === me.playerId) + 1;
  const myGuess = roundGuesses.find((g) => g.player_id === me.playerId);

  async function guess(handle: string) {
    if (!game || myPick || remaining <= 0) return;
    setPicks((p) => ({ ...p, [round]: handle }));
    const { data } = await postJson<RpcResult>("/api/guess", {
      playerId: me.playerId,
      roundNumber: round,
      chosenHandle: handle,
    });
    if (!data.ok) {
      if (data.reason === "unknown_player") return onLeave();
      if (data.reason !== "already_guessed") {
        setPicks((p) => {
          const next = { ...p };
          delete next[round];
          return next;
        });
      }
      setMessage({ round, text: REASON_TEXT[data.reason ?? ""] ?? "Couldn't lock in." });
    }
  }

  return (
    <main className="flex min-h-dvh flex-col bg-zinc-950 px-4 pb-8 pt-4 text-zinc-100">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs text-zinc-500">
            <ConnectionDot connected={connected} /> You are
          </p>
          <p className="truncate text-lg font-black text-emerald-300">{me.username}</p>
        </div>
        <div className="text-right">
          <p className="font-mono text-xl font-bold tabular-nums">{self?.score ?? 0}</p>
          <p className="text-xs text-zinc-500">
            pts{self && self.streak >= 2 ? ` · 🔥 ${self.streak}x` : ""}
          </p>
        </div>
      </header>

      <section className="flex flex-1 flex-col justify-center gap-5 py-6">
        {!game && <p className="text-center text-zinc-500">Connecting…</p>}

        {game && status === "lobby" && (
          <div className="space-y-6 text-center">
            <p className="text-4xl font-black">You&apos;re in! 🎉</p>
            <p className="text-zinc-400">Look up at the big screen. The game starts soon.</p>
            <OnlineBadge count={onlinePlayers.length} />
            <button onClick={onSolo} className="block w-full text-sm text-zinc-500 underline">
              Practice solo while you wait
            </button>
          </div>
        )}

        {game && status === "question" && (
          <>
            <p className="text-center text-xs font-semibold uppercase tracking-widest text-zinc-500">
              Round {round} / {game.max_rounds}
            </p>
            <CountdownBar remaining={remaining} total={game.duration_sec} />
            <QuoteCard text={game.post_text ?? ""} />
            <div className="grid gap-3">
              {game.options.map((o, i) => {
                const chosen = myPick === o.handle;
                return (
                  <button
                    key={o.handle}
                    onClick={() => guess(o.handle)}
                    disabled={!!myPick || remaining <= 0}
                    className={`min-h-20 rounded-2xl border p-4 transition active:scale-[0.98] ${
                      chosen
                        ? "border-emerald-400 bg-emerald-400/15 ring-2 ring-emerald-400"
                        : myPick
                          ? "border-zinc-800 bg-zinc-900 opacity-40"
                          : "border-zinc-800 bg-zinc-900 hover:border-zinc-600"
                    }`}
                  >
                    <OptionLabel option={o} index={i} />
                  </button>
                );
              })}
            </div>
            {myPick && <p className="text-center font-semibold text-emerald-300">🔒 Locked in. Wait for the reveal</p>}
            {!myPick && remaining <= 0 && <p className="text-center text-zinc-400">⏱ Time&apos;s up!</p>}
            {message?.round === round && <p className="text-center text-amber-300">{message.text}</p>}
          </>
        )}

        {game && status === "reveal" && game.revealed_post && (
          <div className="space-y-5">
            {myGuess?.is_correct ? (
              <div className="animate-[pop_400ms_ease-out] rounded-3xl bg-emerald-400 p-6 text-center text-zinc-950">
                <p className="text-4xl font-black">+{myGuess.points_earned} pts</p>
                {self && self.streak >= 2 && <p className="mt-1 text-xl font-bold">🔥 {self.streak}x Streak</p>}
              </div>
            ) : (
              <div className="animate-[pop_400ms_ease-out] rounded-3xl bg-rose-500 p-6 text-center text-white">
                <p className="text-3xl font-black">{myGuess ? "Missed" : "No answer"}</p>
                <p className="mt-1 text-lg">It was @{game.revealed_post.handle}</p>
              </div>
            )}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
              <p className="text-xl font-bold">{game.revealed_post.name}</p>
              <p className="text-sm text-zinc-400">{game.revealed_post.role}</p>
            </div>
            {rank > 0 && (self?.score ?? 0) > 0 && (
              <p className="text-center text-2xl font-bold">
                You&apos;re <span className="text-emerald-300">#{rank}</span> of {players.length}
              </p>
            )}
          </div>
        )}

        {game && status === "podium" && (
          <div className="space-y-6 text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-emerald-400">Final results</p>
            <p className="text-5xl font-black">
              {rank > 0 && (self?.score ?? 0) > 0 ? `#${rank}` : "Thanks for playing!"}
            </p>
            <p className="font-mono text-2xl text-emerald-300">{self?.score ?? 0} pts</p>
            <Leaderboard players={players} limit={3} highlightId={me.playerId} />
            <button
              onClick={onSolo}
              className="w-full rounded-2xl border border-zinc-700 py-4 text-lg font-bold transition active:scale-95"
            >
              🎯 Keep playing solo
            </button>
          </div>
        )}
      </section>
      <HostCorner onClick={onHostRequest} />
    </main>
  );
}

function HostCorner({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Host mode"
      title="Host mode"
      className="fixed bottom-2 right-2 size-6 rounded-full text-[10px] text-zinc-800 hover:text-zinc-500"
    >
      ⌘
    </button>
  );
}
