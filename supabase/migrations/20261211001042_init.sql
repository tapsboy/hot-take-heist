-- Who Tweeted This? — AI Builder Arena
-- Security model: the browser (anon/publishable key) may only SELECT data that
-- is safe to see. Every write goes through Next.js API routes that call the
-- security-definer functions below with the secret (service_role) key.

------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  name text not null,
  role text not null,
  text text not null,
  posted_at timestamptz,
  category text not null,
  played boolean not null default false,
  created_at timestamptz not null default now()
);
create index posts_played_idx on public.posts (played);
create index posts_category_idx on public.posts (category);

-- Public, single-row game state machine. Never contains the answer while a
-- question is open: revealed_post stays null until reveal_round().
create table public.game_state (
  id int primary key default 1 check (id = 1),
  status text not null default 'lobby'
    check (status in ('lobby', 'question', 'reveal', 'podium')),
  round_number int not null default 0,
  max_rounds int not null default 5,
  post_text text,
  options jsonb not null default '[]'::jsonb,
  revealed_post jsonb,
  round_started_at timestamptz,
  duration_sec int not null default 12,
  locked_in_count int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.game_state (id) values (1);

-- Server-only companion row holding the current answer.
create table public.game_secrets (
  id int primary key default 1 check (id = 1),
  current_post_id uuid references public.posts (id) on delete set null
);
insert into public.game_secrets (id) values (1);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (char_length(username) between 1 and 40),
  score int not null default 0,
  streak int not null default 0,
  created_at timestamptz not null default now()
);
create index players_score_idx on public.players (score desc);

create table public.guesses (
  id uuid primary key default gen_random_uuid(),
  round_number int not null,
  player_id uuid not null references public.players (id) on delete cascade,
  chosen_handle text not null,
  is_correct boolean not null,
  points_earned int not null default 0,
  created_at timestamptz not null default now(),
  unique (round_number, player_id)
);
create index guesses_player_idx on public.guesses (player_id);

------------------------------------------------------------------------------
-- Row Level Security: on for every table; read-only access for the browser
------------------------------------------------------------------------------

alter table public.posts        enable row level security;
alter table public.game_state   enable row level security;
alter table public.game_secrets enable row level security;
alter table public.players      enable row level security;
alter table public.guesses      enable row level security;

-- Defense in depth: the browser roles cannot write anywhere, regardless of policy.
revoke insert, update, delete, truncate on
  public.posts, public.game_state, public.game_secrets, public.players, public.guesses
  from anon, authenticated;

-- posts and game_secrets: no policies, so anon/authenticated see nothing.
revoke select on public.posts, public.game_secrets from anon, authenticated;

create policy "game_state is publicly readable"
  on public.game_state for select to anon, authenticated using (true);

create policy "players are publicly readable"
  on public.players for select to anon, authenticated using (true);

-- Guesses for the round that is currently open stay hidden until reveal, so
-- nobody can learn the answer from other players' guesses.
create policy "guesses are readable once their round is revealed"
  on public.guesses for select to anon, authenticated
  using (
    not exists (
      select 1 from public.game_state g
      where g.status = 'question' and g.round_number = guesses.round_number
    )
  );

------------------------------------------------------------------------------
-- Game logic (security definer; callable only by service_role)
------------------------------------------------------------------------------

-- Points for one guess. Default: 500 for a correct answer plus up to 500 for
-- speed; 0 when wrong. current_streak is passed in for future tuning.
create or replace function public.score_guess(
  elapsed_ms int, duration_ms int, is_correct boolean, current_streak int
) returns int
language sql immutable set search_path = ''
as $$
  select case
    when not is_correct then 0
    else 500 + round(500 * greatest(0, 1 - elapsed_ms::numeric / greatest(duration_ms, 1)))::int
  end;
$$;

-- Four shuffled options for a post: the author plus 3 distinct other authors,
-- preferring the same category.
create or replace function public.build_options(p_post_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.posts%rowtype;
  result jsonb;
begin
  select * into p from public.posts where id = p_post_id;
  with authors as (
    select distinct on (handle) handle, name, role, category
    from public.posts
    where handle <> p.handle
    order by handle
  ),
  wrong as (
    select handle, name, role
    from authors
    order by (category = p.category) desc, random()
    limit 3
  ),
  all4 as (
    select handle, name, role from wrong
    union all
    select p.handle, p.name, p.role
  )
  select jsonb_agg(jsonb_build_object('handle', handle, 'name', name, 'role', role) order by random())
  into result
  from all4;
  return result;
end;
$$;

create or replace function public.next_round(expected_round int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  gs public.game_state%rowtype;
  v_post public.posts%rowtype;
begin
  select * into gs from public.game_state where id = 1 for update;

  -- A double-click sends the same expected_round twice; only the first matches.
  if gs.round_number <> expected_round then
    return jsonb_build_object('ok', false, 'reason', 'stale_round', 'round_number', gs.round_number);
  end if;
  if gs.status not in ('lobby', 'reveal') then
    return jsonb_build_object('ok', false, 'reason', 'wrong_status', 'status', gs.status);
  end if;
  if gs.round_number >= gs.max_rounds then
    return jsonb_build_object('ok', false, 'reason', 'game_over');
  end if;

  select * into v_post from public.posts
  where not played order by random() limit 1 for update skip locked;
  if not found then
    update public.posts set played = false where played;
    select * into v_post from public.posts
    order by random() limit 1 for update skip locked;
  end if;
  if v_post.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_posts');
  end if;

  update public.posts set played = true where id = v_post.id;
  update public.game_secrets set current_post_id = v_post.id where id = 1;
  update public.game_state set
    status = 'question',
    round_number = gs.round_number + 1,
    post_text = v_post.text,
    options = public.build_options(v_post.id),
    revealed_post = null,
    locked_in_count = 0,
    round_started_at = now(),
    updated_at = now()
  where id = 1;

  return jsonb_build_object('ok', true, 'round_number', gs.round_number + 1);
end;
$$;

create or replace function public.submit_guess(p_player_id uuid, p_round int, p_chosen text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  gs public.game_state%rowtype;
  v_answer text;
  v_streak int;
  v_elapsed_ms int;
  v_correct boolean;
  v_points int;
  v_inserted int;
begin
  -- Serializes with reveal_round(), so no guess lands after scores are applied.
  select * into gs from public.game_state where id = 1 for no key update;

  if gs.status <> 'question' or gs.round_number <> p_round then
    return jsonb_build_object('ok', false, 'reason', 'round_closed');
  end if;

  -- Database clock only: fair across phones and servers.
  v_elapsed_ms := floor(extract(epoch from (now() - gs.round_started_at)) * 1000);
  if v_elapsed_ms > gs.duration_sec * 1000 + 1000 then
    return jsonb_build_object('ok', false, 'reason', 'too_late');
  end if;

  if not exists (select 1 from jsonb_array_elements(gs.options) o where o ->> 'handle' = p_chosen) then
    return jsonb_build_object('ok', false, 'reason', 'invalid_choice');
  end if;

  select streak into v_streak from public.players where id = p_player_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_player');
  end if;

  select p.handle into v_answer
  from public.game_secrets s join public.posts p on p.id = s.current_post_id
  where s.id = 1;

  v_correct := (p_chosen = v_answer);
  v_points := public.score_guess(
    least(v_elapsed_ms, gs.duration_sec * 1000), gs.duration_sec * 1000, v_correct, v_streak
  );

  insert into public.guesses (round_number, player_id, chosen_handle, is_correct, points_earned)
  values (p_round, p_player_id, p_chosen, v_correct, v_points)
  on conflict (round_number, player_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_guessed');
  end if;

  update public.game_state
  set locked_in_count = locked_in_count + 1, updated_at = now()
  where id = 1;

  -- Deliberately no correctness or points here: those appear at reveal.
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.reveal_round()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  gs public.game_state%rowtype;
  v_revealed jsonb;
begin
  select * into gs from public.game_state where id = 1 for update;
  if gs.status = 'reveal' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if gs.status <> 'question' then
    return jsonb_build_object('ok', false, 'reason', 'wrong_status', 'status', gs.status);
  end if;

  update public.players p set
    score = p.score + g.points_earned,
    streak = case when g.is_correct then p.streak + 1 else 0 end
  from public.guesses g
  where g.player_id = p.id and g.round_number = gs.round_number;

  update public.players p set streak = 0
  where p.streak <> 0
    and not exists (
      select 1 from public.guesses g
      where g.player_id = p.id and g.round_number = gs.round_number
    );

  select jsonb_build_object('handle', p.handle, 'name', p.name, 'role', p.role, 'posted_at', p.posted_at)
  into v_revealed
  from public.game_secrets s join public.posts p on p.id = s.current_post_id
  where s.id = 1;

  update public.game_state
  set status = 'reveal', revealed_post = v_revealed, updated_at = now()
  where id = 1;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.podium()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_status text;
begin
  select status into v_status from public.game_state where id = 1 for update;
  if v_status = 'question' then
    perform public.reveal_round();
  end if;
  update public.game_state set status = 'podium', updated_at = now() where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.reset_game()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.game_state where id = 1 for update;
  delete from public.guesses where true;
  update public.players set score = 0, streak = 0 where score <> 0 or streak <> 0;
  update public.game_secrets set current_post_id = null where id = 1;
  update public.game_state set
    status = 'lobby',
    round_number = 0,
    post_text = null,
    options = '[]'::jsonb,
    revealed_post = null,
    round_started_at = null,
    locked_in_count = 0,
    updated_at = now()
  where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

-- Solo practice: never touches game_state or posts.played.
create or replace function public.solo_question()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
begin
  select * into v_post from public.posts order by random() limit 1;
  return jsonb_build_object(
    'post_id', v_post.id,
    'text', v_post.text,
    'options', public.build_options(v_post.id)
  );
end;
$$;

create or replace function public.solo_answer(p_post_id uuid, p_chosen text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'correct', p.handle = p_chosen,
    'revealed', jsonb_build_object('handle', p.handle, 'name', p.name, 'role', p.role, 'posted_at', p.posted_at)
  )
  from public.posts p where p.id = p_post_id;
$$;

-- Only the server (service_role) may call these.
revoke execute on function
  public.score_guess(int, int, boolean, int),
  public.build_options(uuid),
  public.next_round(int),
  public.submit_guess(uuid, int, text),
  public.reveal_round(),
  public.podium(),
  public.reset_game(),
  public.solo_question(),
  public.solo_answer(uuid, text)
  from public, anon, authenticated;

grant execute on function
  public.score_guess(int, int, boolean, int),
  public.build_options(uuid),
  public.next_round(int),
  public.submit_guess(uuid, int, text),
  public.reveal_round(),
  public.podium(),
  public.reset_game(),
  public.solo_question(),
  public.solo_answer(uuid, text)
  to service_role;

------------------------------------------------------------------------------
-- Realtime
------------------------------------------------------------------------------

alter publication supabase_realtime add table public.game_state, public.players, public.guesses;
