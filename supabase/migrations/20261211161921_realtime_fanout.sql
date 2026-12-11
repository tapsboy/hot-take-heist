-- Realtime fan-out fix, step 1 of 2 (expand).
--
-- Before: every guess bumped game_state.locked_in_count, and every phone
-- subscribes to game_state, so one round cost ~N² Realtime messages.
-- After: the live lock-in count lives in round_progress, which only the host
-- (projector) subscribes to. game_state now changes only on phase changes.
--
-- game_state.locked_in_count is left in place (no longer written) so the
-- currently deployed client keeps working; step 2 drops it after deploy.

------------------------------------------------------------------------------
-- round_progress: single row, live lock-in count for the open round
------------------------------------------------------------------------------

create table public.round_progress (
  id int primary key default 1 check (id = 1),
  round_number int not null default 0,
  locked_in_count int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.round_progress (id, round_number, locked_in_count)
select 1, round_number, locked_in_count from public.game_state where id = 1;

alter table public.round_progress enable row level security;
revoke insert, update, delete, truncate on public.round_progress from anon, authenticated;

-- A bare count reveals nothing about the answer, so it is safe to read.
create policy "round_progress is publicly readable"
  on public.round_progress for select to anon, authenticated using (true);

------------------------------------------------------------------------------
-- Functions: write the count to round_progress instead of game_state
------------------------------------------------------------------------------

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
  update public.round_progress
  set round_number = gs.round_number + 1, locked_in_count = 0, updated_at = now()
  where id = 1;
  update public.game_state set
    status = 'question',
    round_number = gs.round_number + 1,
    post_text = v_post.text,
    options = public.build_options(v_post.id),
    revealed_post = null,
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

  -- Only the host subscribes to round_progress; game_state stays untouched.
  update public.round_progress
  set locked_in_count = locked_in_count + 1, updated_at = now()
  where id = 1;

  -- Deliberately no correctness or points here: those appear at reveal.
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
  update public.round_progress set round_number = 0, locked_in_count = 0, updated_at = now() where id = 1;
  update public.game_state set
    status = 'lobby',
    round_number = 0,
    post_text = null,
    options = '[]'::jsonb,
    revealed_post = null,
    round_started_at = null,
    updated_at = now()
  where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

-- create or replace keeps existing grants, but restate them for clarity.
revoke execute on function
  public.next_round(int), public.submit_guess(uuid, int, text), public.reset_game()
  from public, anon, authenticated;
grant execute on function
  public.next_round(int), public.submit_guess(uuid, int, text), public.reset_game()
  to service_role;

------------------------------------------------------------------------------
-- Realtime publication and indexes
------------------------------------------------------------------------------

-- Guess inserts are always hidden by RLS while a round is open, so publishing
-- them only cost an RLS check per subscriber for nothing.
alter publication supabase_realtime drop table public.guesses;
alter publication supabase_realtime add table public.round_progress;

-- Performance advisor: unindexed foreign key.
create index game_secrets_current_post_id_idx on public.game_secrets (current_post_id);
