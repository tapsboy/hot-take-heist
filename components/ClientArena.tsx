"use client";

import dynamic from "next/dynamic";

// The arena depends on window, localStorage and live Realtime state, so it
// renders only in the browser.
const Arena = dynamic(() => import("@/components/Arena"), {
  ssr: false,
  loading: () => (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-950 text-zinc-500">
      Loading the arena…
    </main>
  ),
});

export default function ClientArena() {
  return <Arena />;
}
