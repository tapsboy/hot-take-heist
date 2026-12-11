/**
 * Imports ./data/*.csv into the hosted Supabase `public.posts` table.
 *
 * Usage: npm run seed
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
 * Safe to re-run: existing posts are deleted first, so the table always ends up
 * with exactly the rows in ./data.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

type CsvRow = {
  handle: string;
  name: string;
  role: string;
  text: string;
  posted_at: string;
  category: string;
};

const REQUIRED_COLUMNS = ["handle", "name", "role", "text", "posted_at", "category"] as const;
const BATCH_SIZE = 200;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local`);
  return value;
}

async function main() {
  const supabase = createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const dataDir = path.join(process.cwd(), "data");
  const files = (await readdir(dataDir)).filter((f) => f.endsWith(".csv")).sort();
  if (files.length === 0) throw new Error("No CSV files found in ./data");

  const rows: CsvRow[] = [];
  for (const file of files) {
    const records: CsvRow[] = parse(await readFile(path.join(dataDir, file), "utf8"), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
    for (const [i, r] of records.entries()) {
      for (const col of REQUIRED_COLUMNS) {
        if (col !== "posted_at" && !r[col]) {
          throw new Error(`${file} row ${i + 2}: empty "${col}"`);
        }
      }
    }
    console.log(`${file}: ${records.length} rows`);
    rows.push(...records);
  }

  // game_secrets references posts; clear it so the delete below can't be blocked.
  await supabase.from("game_secrets").update({ current_post_id: null }).eq("id", 1);
  const { error: deleteError } = await supabase
    .from("posts")
    .delete()
    .not("id", "is", null);
  if (deleteError) throw deleteError;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map((r) => ({
      handle: r.handle.replace(/^@/, ""),
      name: r.name,
      role: r.role,
      text: r.text,
      posted_at: r.posted_at || null,
      category: r.category,
    }));
    const { error } = await supabase.from("posts").insert(batch);
    if (error) throw error;
  }

  const { count, error: countError } = await supabase
    .from("posts")
    .select("*", { count: "exact", head: true });
  if (countError) throw countError;

  console.log(`Inserted ${rows.length} rows; public.posts now has ${count} rows.`);
  if (count !== rows.length) {
    throw new Error(`Row count mismatch: expected ${rows.length}, found ${count}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
