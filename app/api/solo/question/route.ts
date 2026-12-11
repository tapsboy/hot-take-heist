import { callRpc, json, serverError } from "@/lib/api";
import type { Option } from "@/lib/types";

export const dynamic = "force-dynamic";

/** A random practice question. Never touches the live game or posts.played. */
export async function GET() {
  try {
    const q = (await callRpc("solo_question")) as unknown as { post_id: string; text: string; options: Option[] };
    return json({ postId: q.post_id, text: q.text, options: q.options });
  } catch (err) {
    return serverError(err);
  }
}
