"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getBrowserClient } from "@/lib/supabase/browser";
import {
  GAME_COLUMNS,
  GUESS_COLUMNS,
  PLAYER_COLUMNS,
  PROGRESS_COLUMNS,
  type GameState,
  type GameStatus,
  type Guess,
  type Player,
  type PresenceMeta,
  type RoundProgress,
} from "@/lib/types";

function omit<T>(record: Record<string | number, T>, key: string | number) {
  const next = { ...record };
  delete next[key];
  return next;
}

type Identity ={ role: "host" | "player"; playerId?: string; username?: string };

const isNewer = (next: GameState, prev: GameState | null) =>
  !prev || Date.parse(next.updated_at) >= Date.parse(prev.updated_at);

/**
 * Connects to the `room:arena` channel and keeps game state, players,
 * revealed guesses and presence in sync.
 *
 * - Presence: who is online (players + host).
 * - Broadcast: `phase_change` hints from the host. They only trigger a
 *   re-fetch; the payload is never trusted.
 * - Postgres Changes: everyone gets game_state (it changes only on phase
 *   changes). Only the host also subscribes to players and round_progress,
 *   so per-guess and per-score writes reach one screen instead of every phone
 *   (avoids ~N² messages per round). Phones re-read players on phase changes.
 */
export function useArena({ role, playerId, username }: Identity) {
  const supabase = getBrowserClient();
  const channelRef = useRef<RealtimeChannel | null>(null);

  const [game, setGame] = useState<GameState | null>(null);
  const [playersById, setPlayersById] = useState<Record<string, Player>>({});
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [progress, setProgress] = useState<RoundProgress | null>(null);
  const [online, setOnline] = useState<PresenceMeta[]>([]);
  const [connected, setConnected] = useState(false);

  const applyGame = useCallback((next: GameState) => {
    setGame((prev) => (isNewer(next, prev) ? next : prev));
  }, []);

  const refetchGame = useCallback(async () => {
    const { data } = await supabase.from("game_state").select(GAME_COLUMNS).eq("id", 1).single();
    if (data) applyGame(data as GameState);
  }, [supabase, applyGame]);

  const refetchPlayers = useCallback(async () => {
    const { data } = await supabase
      .from("players")
      .select(PLAYER_COLUMNS)
      .order("score", { ascending: false })
      .limit(1000);
    if (data) setPlayersById(Object.fromEntries((data as Player[]).map((p) => [p.id, p])));
  }, [supabase]);

  const refetchProgress = useCallback(async () => {
    const { data } = await supabase.from("round_progress").select(PROGRESS_COLUMNS).eq("id", 1).single();
    if (data) setProgress(data as RoundProgress);
  }, [supabase]);

  useEffect(() => {
    const isHost = role === "host";
    const presenceKey = playerId ?? `host-${crypto.randomUUID()}`;
    const meta: PresenceMeta = { playerId: presenceKey, username: username ?? "Host", role };

    const channel = supabase.channel("room:arena", {
      config: { presence: { key: presenceKey }, broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<PresenceMeta>();
        setOnline(Object.values(state).flatMap((metas) => (metas[0] ? [metas[0]] : [])));
      })
      .on("broadcast", { event: "phase_change" }, () => {
        void refetchGame();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_state" }, (payload) => {
        applyGame(payload.new as GameState);
      });

    if (isHost) {
      channel
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "round_progress" }, (payload) => {
          setProgress(payload.new as RoundProgress);
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "players" }, (payload) => {
          if (payload.eventType === "DELETE") {
            const id = (payload.old as Partial<Player>).id;
            if (id) setPlayersById((prev) => omit(prev, id));
            return;
          }
          const p = payload.new as Player;
          setPlayersById((prev) => ({
            ...prev,
            [p.id]: { id: p.id, username: p.username, score: p.score, streak: p.streak },
          }));
        });
    }

    const refetchAll = () => {
      void refetchGame();
      void refetchPlayers();
      if (isHost) void refetchProgress();
    };

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setConnected(true);
        void channel.track(meta);
        refetchAll();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setConnected(false);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void channel.track(meta);
        refetchAll();
      } else {
        void channel.untrack();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [supabase, role, playerId, username, applyGame, refetchGame, refetchPlayers, refetchProgress]);

  const round = game?.round_number;
  const status = game?.status;

  // Phones don't subscribe to players; re-read them when the phase changes.
  const prevStatus = useRef<GameStatus | undefined>(undefined);
  useEffect(() => {
    if (!status || role === "host") return;
    if (shouldRefetchPlayers(prevStatus.current, status)) void refetchPlayers();
    prevStatus.current = status;
  }, [role, status, round, refetchPlayers]);

  // Guesses become readable once a round is revealed; load them then.
  useEffect(() => {
    if (!round || (status !== "reveal" && status !== "podium")) return;
    let active = true;
    void supabase
      .from("guesses")
      .select(GUESS_COLUMNS)
      .eq("round_number", round)
      .then(({ data }) => {
        if (!active || !data) return;
        setGuesses((prev) => [...prev.filter((g) => g.round_number !== round), ...(data as Guess[])]);
      });
    return () => {
      active = false;
    };
  }, [supabase, round, status]);

  /** Host-only: nudge every client to re-read game_state right away. */
  const announcePhase = useCallback(() => {
    void channelRef.current?.send({ type: "broadcast", event: "phase_change", payload: {} });
  }, []);

  const players = useMemo(
    () =>
      Object.values(playersById).sort(
        (a, b) => b.score - a.score || a.username.localeCompare(b.username),
      ),
    [playersById],
  );
  const onlinePlayers = useMemo(() => online.filter((m) => m.role === "player"), [online]);
  // Ignore a count left over from the previous round until next_round resets it.
  const lockedIn = progress && progress.round_number === round ? progress.locked_in_count : 0;
  const roundGuesses = useMemo(
    () => (round ? guesses.filter((g) => g.round_number === round) : []),
    [guesses, round],
  );

  return {
    game,
    players,
    playersById,
    roundGuesses,
    onlinePlayers,
    connected,
    lockedIn,
    announcePhase,
    refetchGame,
    refetchPlayers,
  };
}

/**
 * Phones don't get live `players` updates (that subscription is host-only, to
 * avoid N² Realtime fan-out). This decides on which phase changes a phone
 * re-reads the player list: its own score, its rank and the top-3 board.
 *
 * Facts to weigh:
 * - reveal_round() writes scores and sets status 'reveal' in one transaction,
 *   so a refetch on 'reveal' always sees the new scores.
 * - podium() may run reveal_round() itself (host skips straight to podium).
 * - reset_game() zeroes every score and returns to 'lobby'.
 * - Phones already refetch everything on (re)connect and when the tab becomes
 *   visible again, so this only covers phase changes while connected.
 * - Each refetch is one request per phone, all at once: N phones = N reads.
 *
 * @param prev status the phone saw before (undefined on first load)
 * @param next status it just moved to
 */
export function shouldRefetchPlayers(prev: GameStatus | undefined, next: GameStatus): boolean {
  // Scores only change on reveal, podium (which may reveal) and reset (lobby).
  // Entering a question never changes them; every other change is cheap here.
  return prev !== next && next !== "question";
}
