import { json } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Lets clients estimate their clock offset so countdowns agree across phones. */
export async function GET() {
  return json({ now: Date.now() });
}
