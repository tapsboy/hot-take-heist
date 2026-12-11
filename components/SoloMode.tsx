"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPostedAt, postJson } from "@/lib/client";
import type { SoloAnswer, SoloQuestion } from "@/lib/types";
import { OptionLabel, QuoteCard } from "@/components/ui";

/** Endless practice rounds. Score lives only on this device; the live game is untouched. */
export default function SoloMode({ onExit }: { onExit: () => void }) {
  const [question, setQuestion] = useState<SoloQuestion | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<SoloAnswer | null>(null);
  const [stats, setStats] = useState({ score: 0, streak: 0, played: 0, correct: 0 });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/solo/question", { cache: "no-store" });
    if (!res.ok) {
      setError("Couldn't load a question.");
      return;
    }
    setQuestion((await res.json()) as SoloQuestion);
    setPicked(null);
    setAnswer(null);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/solo/question", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<SoloQuestion>) : Promise.reject(res.status)))
      .then((q) => active && setQuestion(q))
      .catch(() => active && setError("Couldn't load a question."));
    return () => {
      active = false;
    };
  }, []);

  async function choose(handle: string) {
    if (!question || picked) return;
    setPicked(handle);
    const { status, data } = await postJson<SoloAnswer>("/api/solo/answer", {
      postId: question.postId,
      chosenHandle: handle,
    });
    if (status !== 200) {
      setError("Couldn't check that answer.");
      setPicked(null);
      return;
    }
    setAnswer(data);
    setStats((s) => {
      const streak = data.correct ? s.streak + 1 : 0;
      return {
        score: s.score + (data.correct ? 100 + 25 * (streak - 1) : 0),
        streak,
        played: s.played + 1,
        correct: s.correct + (data.correct ? 1 : 0),
      };
    });
  }

  return (
    <main className="flex min-h-dvh flex-col bg-zinc-950 px-4 pb-8 pt-4 text-zinc-100">
      <header className="flex items-center justify-between">
        <button onClick={onExit} className="text-sm text-zinc-400">
          ← Back
        </button>
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-400">Solo Practice</p>
        <div className="text-right">
          <p className="font-mono text-xl font-bold tabular-nums">{stats.score}</p>
          <p className="text-xs text-zinc-500">
            {stats.correct}/{stats.played}
            {stats.streak >= 2 ? ` · 🔥 ${stats.streak}x` : ""}
          </p>
        </div>
      </header>

      <section className="flex flex-1 flex-col justify-center gap-5 py-6">
        {error && <p className="text-center text-rose-400">{error}</p>}
        {!question && !error && <p className="text-center text-zinc-500">Loading…</p>}
        {question && (
          <>
            <QuoteCard text={question.text} />
            <div className="grid gap-3">
              {question.options.map((o, i) => {
                const isAnswer = answer?.revealed.handle === o.handle;
                const isPicked = picked === o.handle;
                const style = answer
                  ? isAnswer
                    ? "border-emerald-400 bg-emerald-400/15"
                    : isPicked
                      ? "border-rose-500 bg-rose-500/15"
                      : "border-zinc-800 bg-zinc-900 opacity-40"
                  : isPicked
                    ? "border-emerald-400 bg-emerald-400/10"
                    : "border-zinc-800 bg-zinc-900";
                return (
                  <button
                    key={o.handle}
                    onClick={() => choose(o.handle)}
                    disabled={!!picked}
                    className={`min-h-20 rounded-2xl border p-4 transition active:scale-[0.98] ${style}`}
                  >
                    <OptionLabel option={o} index={i} />
                  </button>
                );
              })}
            </div>
            {answer && (
              <div className="space-y-4 text-center">
                <p className={`text-2xl font-black ${answer.correct ? "text-emerald-300" : "text-rose-400"}`}>
                  {answer.correct ? "Correct! 🎉" : `Nope, it was @${answer.revealed.handle}`}
                </p>
                {answer.revealed.posted_at && (
                  <p className="text-sm text-zinc-500">Posted {formatPostedAt(answer.revealed.posted_at)}</p>
                )}
                <button
                  onClick={load}
                  className="w-full rounded-2xl bg-emerald-400 py-4 text-xl font-black text-zinc-950 transition active:scale-95"
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
