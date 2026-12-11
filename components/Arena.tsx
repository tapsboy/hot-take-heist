"use client";

import { useCallback, useState } from "react";
import HostView from "@/components/HostView";
import PlayerView from "@/components/PlayerView";
import { HOST_KEY_STORAGE } from "@/lib/client";

/**
 * Host mode is entered with /?host=<HOST_KEY> (or the corner button). The key
 * is moved into sessionStorage and stripped from the address bar so it never
 * shows on the projector.
 */
function readInitialHostKey(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get("host");
  if (fromUrl) {
    sessionStorage.setItem(HOST_KEY_STORAGE, fromUrl);
    url.searchParams.delete("host");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    return fromUrl;
  }
  return sessionStorage.getItem(HOST_KEY_STORAGE);
}

export default function Arena() {
  const [hostKey, setHostKey] = useState<string | null>(readInitialHostKey);
  const [joinUrl] = useState(() => window.location.origin);
  const [flash, setFlash] = useState<string | null>(null);

  const exitHost = useCallback((reason?: string) => {
    sessionStorage.removeItem(HOST_KEY_STORAGE);
    setHostKey(null);
    setFlash(reason ?? null);
  }, []);

  const requestHost = useCallback(() => {
    const key = window.prompt("Host key");
    if (key) {
      sessionStorage.setItem(HOST_KEY_STORAGE, key.trim());
      setFlash(null);
      setHostKey(key.trim());
    }
  }, []);

  return (
    <>
      {hostKey ? (
        <HostView hostKey={hostKey} joinUrl={joinUrl} onExit={exitHost} />
      ) : (
        <PlayerView onHostRequest={requestHost} />
      )}
      {flash && (
        <button
          onClick={() => setFlash(null)}
          className="fixed inset-x-4 top-4 z-50 rounded-xl bg-amber-400 px-4 py-3 font-semibold text-zinc-950 shadow-lg"
        >
          {flash}
        </button>
      )}
    </>
  );
}
