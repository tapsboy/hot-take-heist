import { json, serverError } from "@/lib/api";
import { getServiceClient } from "@/lib/supabase/server";
import { generateUsername } from "@/lib/usernames";

export const dynamic = "force-dynamic";

const UNIQUE_VIOLATION = "23505";
const MAX_ATTEMPTS = 10;

/** Creates a player with a server-assigned unique username. */
export async function POST() {
  try {
    const supabase = getServiceClient();
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const username = generateUsername(attempt >= 4);
      const { data, error } = await supabase
        .from("players")
        .insert({ username })
        .select("id, username")
        .single();
      if (!error) return json({ ok: true, playerId: data.id, username: data.username });
      if (error.code !== UNIQUE_VIOLATION) throw error;
    }
    return json({ ok: false, reason: "no_username_available" }, 503);
  } catch (err) {
    return serverError(err);
  }
}
