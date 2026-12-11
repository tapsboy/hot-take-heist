"use client";

import type { Guess, Option, Player } from "@/lib/types";

export function OnlineBadge({ count, large = false }: { count: number; large?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 font-semibold text-emerald-300 ${
        large ? "px-5 py-2 text-xl" : "px-3 py-1 text-sm"
      }`}
    >
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
      </span>
      {count} {count === 1 ? "Builder" : "Builders"} Online
    </span>
  );
}

export function CountdownBar({ remaining, total }: { remaining: number; total: number }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
  const urgent = remaining <= 3;
  return (
    <div className="flex items-center gap-3">
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
            urgent ? "bg-rose-500" : "bg-emerald-400"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={`w-10 text-right font-mono text-lg font-bold tabular-nums ${
          urgent ? "text-rose-400" : "text-zinc-300"
        }`}
      >
        {Math.ceil(remaining)}s
      </span>
    </div>
  );
}

export function QuoteCard({ text, size = "md" }: { text: string; size?: "md" | "xl" }) {
  const long = text.length > 280;
  const cls =
    size === "xl"
      ? long
        ? "text-3xl leading-snug"
        : "text-5xl leading-tight"
      : long
        ? "text-base leading-relaxed"
        : "text-xl leading-snug";
  return (
    <blockquote
      className={`relative rounded-3xl border border-zinc-800 bg-zinc-900/70 p-6 font-medium text-zinc-50 shadow-2xl shadow-emerald-950/30 ${cls}`}
    >
      <span aria-hidden className="absolute -top-5 left-5 text-6xl leading-none text-emerald-400">
        &ldquo;
      </span>
      <p className="whitespace-pre-line break-words">{text}</p>
    </blockquote>
  );
}

const LETTERS = ["A", "B", "C", "D"];

export function OptionLabel({ option, index }: { option: Option; index: number }) {
  return (
    <span className="flex items-start gap-3 text-left">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-800 font-mono text-sm font-bold text-emerald-300">
        {LETTERS[index]}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold text-zinc-50">{option.name}</span>
        <span className="block truncate text-sm text-emerald-300/90">@{option.handle}</span>
        <span className="block truncate text-xs text-zinc-400">{option.role}</span>
      </span>
    </span>
  );
}

export function VoteBars({
  options,
  guesses,
  correctHandle,
}: {
  options: Option[];
  guesses: Guess[];
  correctHandle: string | null;
}) {
  const total = guesses.length;
  return (
    <div className="space-y-3">
      {options.map((o, i) => {
        const votes = guesses.filter((g) => g.chosen_handle === o.handle).length;
        const pct = total ? Math.round((votes / total) * 100) : 0;
        const correct = o.handle === correctHandle;
        return (
          <div key={o.handle}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-lg">
              <span className={`truncate font-semibold ${correct ? "text-emerald-300" : "text-zinc-300"}`}>
                {LETTERS[i]}. {o.name} {correct && "✓"}
              </span>
              <span className="font-mono tabular-nums text-zinc-400">
                {votes} · {pct}%
              </span>
            </div>
            <div className="h-4 overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-[width] duration-1000 ease-out ${
                  correct ? "bg-emerald-400" : "bg-zinc-600"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
      {total === 0 && <p className="text-zinc-500">No guesses this round.</p>}
    </div>
  );
}

export function Leaderboard({
  players,
  limit = 5,
  highlightId,
}: {
  players: Player[];
  limit?: number;
  highlightId?: string;
}) {
  const top = players.filter((p) => p.score > 0).slice(0, limit);
  if (top.length === 0) return <p className="text-zinc-500">No points on the board yet.</p>;
  return (
    <ol className="space-y-2">
      {top.map((p, i) => (
        <li
          key={p.id}
          className={`flex items-center gap-3 rounded-xl px-4 py-2 transition-colors ${
            p.id === highlightId ? "bg-emerald-400/15 ring-1 ring-emerald-400/40" : "bg-zinc-900"
          }`}
        >
          <span className="w-6 font-mono font-bold text-zinc-500">{i + 1}</span>
          <span className="flex-1 truncate font-semibold text-zinc-100">{p.username}</span>
          {p.streak >= 2 && <span className="text-sm text-orange-300">🔥{p.streak}</span>}
          <span className="font-mono font-bold tabular-nums text-emerald-300">{p.score}</span>
        </li>
      ))}
    </ol>
  );
}

export function ConnectionDot({ connected }: { connected: boolean }) {
  return (
    <span
      title={connected ? "Live" : "Reconnecting…"}
      className={`inline-block size-2 rounded-full ${connected ? "bg-emerald-400" : "animate-pulse bg-amber-400"}`}
    />
  );
}
