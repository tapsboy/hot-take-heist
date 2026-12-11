# Who Tweeted This? — AI Builder Arena

A live multiplayer trivia game for a room full of builders. A projector shows a
real post from an AI leader; everyone guesses the author on their phone. Faster
correct answers score more. Five rounds, then a podium.

Built with Next.js (App Router), Tailwind CSS, Supabase Postgres + Realtime, and
Vercel.

## How it plays

- **Projector (host):** open `/?host=<HOST_KEY>`. Shows a QR code; players scan
  it and join with an auto-assigned builder name.
- **Phones (players):** open `/`, tap **Join the Arena**, then pick one of four
  authors for each post within 12 seconds.
- **Solo Practice Mode:** endless rounds for anyone visiting outside a live game;
  the score stays on the device.

## Architecture

| Concern | Where it lives |
|---|---|
| Game state machine | `public.game_state` (single row) + Postgres functions in `supabase/migrations/` |
| Round, guess, reveal logic | `next_round`, `submit_guess`, `reveal_round`, `podium`, `reset_game` (atomic, database clock) |
| Writes | Next.js route handlers in `app/api/*` using the Supabase secret key |
| Live updates | Supabase Realtime channel `room:arena`: Presence (who's online), Broadcast (instant phase hints), Postgres Changes (state, scores, votes) |

### Security model

The repo is public and the publishable key ships to every browser, so the
browser is **read-only**:

- Row Level Security is enabled on every table.
- `posts` and `game_secrets` (which holds the current answer) are not readable
  from the browser at all.
- Guesses for the open round are hidden until the reveal, and scores change only
  at the reveal, so nobody can learn the answer early.
- Every write goes through an API route; host routes also require `HOST_KEY`.

## Running it yourself

1. Create a Supabase project and apply `supabase/migrations/*_init.sql`.
2. Copy `.env.example` to `.env.local` and fill it in.
3. Seed the posts: `npm run seed` (imports `data/*.csv`).
4. `npm install && npm run dev`, then open `/?host=<HOST_KEY>` on one screen and
   `/` on your phone.

## Data

`data/*.csv` holds 348 public posts from 71 people in AI, with the columns
`handle, name, role, text, posted_at, category`. Some posts only have a known
date; those are stored at midnight UTC and shown as date-only.

## License

MIT — see [LICENSE](LICENSE).
