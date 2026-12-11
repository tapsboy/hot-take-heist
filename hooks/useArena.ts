"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getBrowserClient } from "@/lib/supabase/browser";
import {
  GAME_COLUMNS,
  GUESS_COLUMNS,
  PLAYER_COLUMNS,
  type GameState,
  type Guess,
  type Player,
  type PresenceMeta,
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
 * - Postgres Changes: game_state, players and guesses rows (RLS applies, so
 *   guesses of the open round are never delivered).
 */
export function useArena({ role, playerId, username }: Identity) {
  const supabase = getBrowserClient();
  const channelRef = useRef<RealtimeChannel | null>(null);

  const [game, setGame] = useState<GameState | null>(null);
  const [playersById, setPlayersById] = useState<Record<string, Player>>({});
  const [guesses, setGuesses] = useState<Guess[]>([]);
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

  useEffect(() => {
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
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "guesses" }, (payload) => {
        const g = payload.new as Guess;
        setGuesses((prev) => (prev.some((x) => x.id === g.id) ? prev : [...prev, g]));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true);
          void channel.track(meta);
          void refetchGame();
          void refetchPlayers();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnected(false);
        }
      });

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void channel.track(meta);
        void refetchGame();
        void refetchPlayers();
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
  }, [supabase, role, playerId, username, applyGame, refetchGame, refetchPlayers]);

  // Guesses become readable once a round is revealed; load them then.
  const round = game?.round_number;
  const status = game?.status;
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
    announcePhase,
    refetchGame,
    refetchPlayers,
  };
}
