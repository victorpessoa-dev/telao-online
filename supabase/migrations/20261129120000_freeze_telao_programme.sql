-- Keep a paused programme on its exact shared cycle.  A pause must not create
-- a new seed, otherwise one or more sponsors can be skipped on resume.
alter table public.telao_schedules
  add column if not exists paused_at timestamptz;
alter table public.telao_schedules
  add column if not exists playlist jsonb not null default '[]'::jsonb,
  add column if not exists previous_playlist jsonb,
  add column if not exists cycle_duration_seconds integer not null default 0,
  add column if not exists previous_cycle_duration_seconds integer;

create or replace function public.build_telao_playlist(target_church_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with config as (select public.get_sponsor_settings(target_church_id) value)
  select coalesce(jsonb_agg(
    to_jsonb(s) || jsonb_build_object('duration_seconds', case s.media_type
      when 'video' then (config.value->'mediaDurations'->>'video')::integer
      else (config.value->'mediaDurations'->>'image')::integer end,
      'schedule_duration_seconds', case s.media_type
      when 'video' then (config.value->'mediaDurations'->>'video')::integer
      else (config.value->'mediaDurations'->>'image')::integer end)
    order by s.id
  ), '[]'::jsonb)
  from public.get_public_sponsors(target_church_id) s cross join config
$$;

update public.telao_schedules schedule set
  playlist = public.build_telao_playlist(schedule.church_id),
  cycle_duration_seconds = coalesce((
    select sum(greatest(3, (item->>'duration_seconds')::integer))
    from jsonb_array_elements(public.build_telao_playlist(schedule.church_id)) item
  ), 0)
where schedule.playlist = '[]'::jsonb;

create or replace function public.refresh_telao_schedule(target_church_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare next_start timestamptz; next_playlist jsonb; next_duration integer;
  active_start timestamptz; active_duration integer;
begin
  next_playlist := public.build_telao_playlist(target_church_id);
  select coalesce(sum(greatest(3, (item->>'duration_seconds')::integer)), 0)
  into next_duration from jsonb_array_elements(next_playlist) item;
  select case when starts_at > now() and previous_starts_at is not null
      then previous_starts_at else starts_at end,
    case when starts_at > now() and previous_cycle_duration_seconds is not null
      then previous_cycle_duration_seconds else cycle_duration_seconds end
  into active_start, active_duration
  from public.telao_schedules where church_id = target_church_id;
  next_start := case when active_start is null or active_duration <= 0 then now()
    else active_start + ((floor(extract(epoch from now() - active_start) / active_duration) + 1)
      * active_duration) * interval '1 second' end;
  insert into public.telao_schedules(church_id, version, seed, starts_at, playlist, cycle_duration_seconds)
  values(target_church_id, 1, gen_random_uuid()::text, now(), next_playlist, next_duration)
  on conflict (church_id) do update set
    previous_version = case when public.telao_schedules.starts_at > now()
      then public.telao_schedules.previous_version else public.telao_schedules.version end,
    previous_seed = case when public.telao_schedules.starts_at > now()
      then public.telao_schedules.previous_seed else public.telao_schedules.seed end,
    previous_starts_at = case when public.telao_schedules.starts_at > now()
      then public.telao_schedules.previous_starts_at else public.telao_schedules.starts_at end,
    previous_playlist = case when public.telao_schedules.starts_at > now()
      then public.telao_schedules.previous_playlist else public.telao_schedules.playlist end,
    previous_cycle_duration_seconds = case when public.telao_schedules.starts_at > now()
      then public.telao_schedules.previous_cycle_duration_seconds else public.telao_schedules.cycle_duration_seconds end,
    version = public.telao_schedules.version + 1, seed = gen_random_uuid()::text,
    starts_at = next_start, playlist = next_playlist,
    cycle_duration_seconds = next_duration, updated_at = now();
end $$;

create or replace function public.refresh_telao_schedule_from_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.key = 'sponsor_settings' then
    if coalesce((new.value->>'playbackPaused')::boolean, false) is distinct from (
      case when tg_op = 'INSERT' then false
        else coalesce((old.value->>'playbackPaused')::boolean, false)
      end
    ) then
      if coalesce((new.value->>'playbackPaused')::boolean, false) then
        update public.telao_schedules
        set paused_at = now(), updated_at = now()
        where church_id = new.church_id and paused_at is null;
      else
        update public.telao_schedules
        set starts_at = starts_at + (now() - paused_at),
            previous_starts_at = case when previous_starts_at is null then null
              else previous_starts_at + (now() - paused_at) end,
            paused_at = null, updated_at = now()
        where church_id = new.church_id and paused_at is not null;
      end if;
    else
      perform public.refresh_telao_schedule(new.church_id);
    end if;

    if not coalesce((new.value->>'metricsEnabled')::boolean, false) then
      update public.official_display_sessions set revoked_at = now()
      where church_id = new.church_id and revoked_at is null;
    end if;
  end if;
  return new;
end $$;

create or replace function public.get_active_telao_schedule(target_church_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'version', case when s.starts_at > now() and s.previous_version is not null then s.previous_version else s.version end,
    'seed', case when s.starts_at > now() and s.previous_seed is not null then s.previous_seed else s.seed end,
    'startsAt', case when s.starts_at > now() and s.previous_starts_at is not null then s.previous_starts_at else s.starts_at end,
    'playlist', case when s.starts_at > now() and s.previous_playlist is not null then s.previous_playlist else s.playlist end,
    'nextVersion', s.version, 'activatesAt', s.starts_at,
    'pausedAt', s.paused_at, 'updatedAt', s.updated_at, 'serverTime', now()
  ) from public.telao_schedules s where s.church_id = target_church_id
$$;

create or replace function public.get_public_telao_payload(slug_arg text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce((public.get_sponsor_settings(c.id)->>'metricsEnabled')::boolean, false)
    then jsonb_build_object(
      'active', true, 'churchId', c.id, 'slug', c.slug, 'version', c.content_version,
      'sponsors', coalesce(public.get_active_telao_schedule(c.id)->'playlist', '[]'::jsonb),
      'settings', public.get_sponsor_settings(c.id), 'schedule', public.get_active_telao_schedule(c.id)
    ) else jsonb_build_object('active', false, 'settings', public.get_sponsor_settings(c.id)) end
  from public.churches c where c.slug = lower(trim(slug_arg)) and c.is_active limit 1
$$;

create or replace function public.get_public_telao_version(slug_arg text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce((public.get_sponsor_settings(c.id)->>'metricsEnabled')::boolean, false)
    then jsonb_build_object(
      'active', true, 'churchId', c.id, 'version', c.content_version,
      'scheduleVersion', public.get_active_telao_schedule(c.id)->>'version',
      'scheduleUpdatedAt', public.get_active_telao_schedule(c.id)->>'updatedAt'
    ) else jsonb_build_object('active', false) end
  from public.churches c where c.slug = lower(trim(slug_arg)) and c.is_active limit 1
$$;

create or replace function public.log_sponsor_impressions(logs_arg jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare count_processed integer := 0; session_id_arg uuid; token_arg text; client_id_arg uuid;
begin
  if logs_arg is null or jsonb_typeof(logs_arg) <> 'array' or jsonb_array_length(logs_arg) = 0 then
    raise exception 'logs_arg must be a non-empty JSON array';
  end if;
  session_id_arg := (logs_arg->0->>'display_session_id')::uuid;
  token_arg := logs_arg->0->>'display_token';
  client_id_arg := (logs_arg->0->>'display_client_id')::uuid;
  if session_id_arg is null or token_arg is null or client_id_arg is null then return 0; end if;
  if not exists (
    select 1 from public.official_display_sessions ods
    where ods.id = session_id_arg and ods.token_hash = md5(token_arg)
      and ods.client_id = client_id_arg and ods.revoked_at is null and ods.expires_at > now()
  ) then return 0; end if;
  with logs as (
    select coalesce((item->>'event_id')::uuid, gen_random_uuid()) event_id,
      (item->>'sponsor_id')::uuid sponsor_id,
      greatest(coalesce((item->>'displayed_at')::timestamptz, now()), now() - interval '12 hours') displayed_at,
      least(greatest(coalesce((item->>'duration_seconds')::integer, 0), 0), 30) duration_seconds,
      1 views_count, coalesce(nullif(item->>'source', ''), 'telao') source
    from jsonb_array_elements(logs_arg) item
    where (item->>'display_session_id')::uuid = session_id_arg
      and item->>'display_token' = token_arg
      and (item->>'display_client_id')::uuid = client_id_arg
  ), eligible as (
    select l.*, ods.id official_display_session_id from logs l
    join public.official_display_sessions ods on ods.id = session_id_arg and ods.client_id = client_id_arg
    join public.sponsors s on s.id = l.sponsor_id and s.church_id = ods.church_id
    join lateral jsonb_array_elements(public.get_active_telao_schedule(ods.church_id)->'playlist') slot
      on slot->>'id' = l.sponsor_id::text
    join public.app_settings st on st.church_id = ods.church_id and st.key = 'sponsor_settings'
    where coalesce((st.value->>'metricsEnabled')::boolean, false)
      and not coalesce((st.value->>'playbackPaused')::boolean, false)
      and not coalesce((st.value->'metricsPaused'->>slot->>'kind')::boolean, false)
      and l.duration_seconds = greatest(3, coalesce((slot->>'schedule_duration_seconds')::integer, 3))
      and l.displayed_at >= ods.opened_at and l.displayed_at <= now() + interval '1 minute'
  ), inserted as (
    insert into public.sponsor_impressions(event_id, sponsor_id, displayed_at, duration_seconds, views_count, source, official_display_session_id)
    select event_id, sponsor_id, displayed_at, duration_seconds, views_count, source, official_display_session_id from eligible
    on conflict (event_id) do nothing returning sponsor_id, displayed_at, duration_seconds, views_count
  ), totals as (
    select sponsor_id, sum(views_count)::integer views, sum(duration_seconds)::integer total_seconds,
      max(displayed_at) last_displayed_at from inserted group by sponsor_id
  ), updated as (
    update public.sponsors s set views = s.views + t.views, total_seconds = s.total_seconds + t.total_seconds,
      last_displayed_at = greatest(coalesce(s.last_displayed_at, '-infinity'::timestamptz), t.last_displayed_at)
    from totals t where s.id = t.sponsor_id returning s.id
  ), rollups as (
    insert into public.sponsor_impression_daily_rollups(sponsor_id, displayed_on, views, total_seconds, last_displayed_at)
    select sponsor_id, displayed_at::date, sum(views_count)::integer, sum(duration_seconds)::integer, max(displayed_at)
    from inserted group by sponsor_id, displayed_at::date
    on conflict (sponsor_id, displayed_on) do update set
      views = public.sponsor_impression_daily_rollups.views + excluded.views,
      total_seconds = public.sponsor_impression_daily_rollups.total_seconds + excluded.total_seconds,
      last_displayed_at = greatest(coalesce(public.sponsor_impression_daily_rollups.last_displayed_at, '-infinity'::timestamptz), excluded.last_displayed_at)
  ) select count(*) into count_processed from inserted;
  return count_processed;
end $$;

notify pgrst, 'reload schema';
