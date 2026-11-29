-- Keep a paused programme immutable. Sponsor edits made during the pause are
-- staged and first become visible on the next full cycle after resume.
create or replace function public.refresh_telao_schedule_from_content()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.telao_schedules
    where church_id = case when tg_op = 'DELETE' then old.church_id else new.church_id end
      and paused_at is not null
  ) then
    perform public.refresh_telao_schedule(case when tg_op = 'DELETE' then old.church_id else new.church_id end);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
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
        update public.telao_schedules set paused_at = now(), updated_at = now()
        where church_id = new.church_id and paused_at is null;
      else
        update public.telao_schedules
        set starts_at = starts_at + (now() - paused_at),
            previous_starts_at = case when previous_starts_at is null then null
              else previous_starts_at + (now() - paused_at) end,
            paused_at = null, updated_at = now()
        where church_id = new.church_id and paused_at is not null;
        perform public.refresh_telao_schedule(new.church_id);
      end if;
    else
      if not exists (
        select 1 from public.telao_schedules
        where church_id = new.church_id and paused_at is not null
      ) then
        perform public.refresh_telao_schedule(new.church_id);
      end if;
    end if;
    if not coalesce((new.value->>'metricsEnabled')::boolean, false) then
      update public.official_display_sessions set revoked_at = now()
      where church_id = new.church_id and revoked_at is null;
    end if;
  end if;
  return new;
end $$;

create or replace function public.guard_sponsor_impression_cycle()
returns trigger language plpgsql security definer set search_path = public as $$
declare active_start timestamptz; active_duration integer; cycle_start timestamptz;
begin
  if new.official_display_session_id is null then return new; end if;
  if new.displayed_at > now() then return null; end if;
  select
    case when starts_at > now() and previous_starts_at is not null then previous_starts_at else starts_at end,
    greatest(case when starts_at > now() and previous_cycle_duration_seconds is not null
      then previous_cycle_duration_seconds else cycle_duration_seconds end, 3)
  into active_start, active_duration
  from public.telao_schedules s
  join public.official_display_sessions ods on ods.church_id = s.church_id
  where ods.id = new.official_display_session_id;
  if active_start is null or new.displayed_at < active_start then return null; end if;
  cycle_start := active_start + floor(extract(epoch from new.displayed_at - active_start) / active_duration)
    * active_duration * interval '1 second';
  if exists (
    select 1 from public.sponsor_impressions prior
    where prior.official_display_session_id = new.official_display_session_id
      and prior.sponsor_id = new.sponsor_id
      and prior.displayed_at >= cycle_start
      and prior.displayed_at < cycle_start + active_duration * interval '1 second'
  ) then return null; end if;
  return new;
end $$;

drop trigger if exists sponsor_impressions_guard_cycle on public.sponsor_impressions;
create trigger sponsor_impressions_guard_cycle before insert on public.sponsor_impressions
for each row execute function public.guard_sponsor_impression_cycle();

-- Reset is a tenant-owned destructive operation, never a generic admin one.
create or replace function public.reset_sponsor_display_statistics (church_id_arg uuid)
returns text language plpgsql security definer set search_path = public as $$
declare sponsor_settings jsonb; active_session_count integer;
  recent_impression_count integer; sponsors_affected integer;
begin
  if church_id_arg is null or not public.owns_church(church_id_arg) then
    raise exception 'Igreja não encontrada ou sem permissão' using errcode = '42501';
  end if;
  select value into sponsor_settings from public.app_settings
  where church_id = church_id_arg and key = 'sponsor_settings';
  if sponsor_settings is null then
    raise exception 'Configurações de patrocinadores não encontradas para esta igreja' using errcode = '42P02';
  end if;
  if coalesce((sponsor_settings->>'metricsEnabled')::boolean, false) then
    raise exception 'Desative o contador antes de zerar as estatísticas.' using errcode = '42000';
  end if;
  select count(*) into active_session_count from public.official_display_sessions
  where church_id = church_id_arg and revoked_at is null and expires_at > now();
  if active_session_count > 0 then raise exception 'Reset bloqueado: existem sessões de exibição ativas.' using errcode = '42000'; end if;
  select count(*) into recent_impression_count from public.sponsor_impressions si
  join public.sponsors s on s.id = si.sponsor_id
  where s.church_id = church_id_arg and si.displayed_at >= now() - interval '1 minute';
  if recent_impression_count > 0 then raise exception 'Aguarde um minuto após desligar o contador para zerar as estatísticas.' using errcode = '42000'; end if;
  update public.sponsors set views = 0, total_seconds = 0, last_displayed_at = null where church_id = church_id_arg;
  delete from public.sponsor_impressions si using public.sponsors s where si.sponsor_id = s.id and s.church_id = church_id_arg;
  delete from public.sponsor_impression_daily_rollups r using public.sponsors s where r.sponsor_id = s.id and s.church_id = church_id_arg;
  select count(*) into sponsors_affected from public.sponsors where church_id = church_id_arg;
  return format('Estatísticas de exibição zeradas para %s patrocinador(es).', sponsors_affected);
end $$;

revoke execute on function public.reset_sponsor_display_statistics(uuid) from anon, public;
grant execute on function public.reset_sponsor_display_statistics(uuid) to authenticated;
notify pgrst, 'reload schema';
