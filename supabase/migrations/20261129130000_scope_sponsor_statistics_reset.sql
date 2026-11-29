-- A reset belongs to one church. Expired sessions and activity from another
-- church must never keep its administrator from clearing its own statistics.
create or replace function public.reset_sponsor_display_statistics (church_id_arg uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  is_admin_check boolean;
  sponsor_settings jsonb;
  metrics_enabled boolean;
  active_session_count integer;
  recent_impression_count integer;
  sponsors_affected integer;
begin
  if church_id_arg is null then
    raise exception 'Não foi possível confirmar o estado do telão. Tente novamente.' using errcode = '42000';
  end if;
  is_admin_check := public.is_admin();
  if not is_admin_check then
    raise exception 'Usuário não tem permissão administrativa' using errcode = '42501';
  end if;
  select value into sponsor_settings from public.app_settings
  where church_id = church_id_arg and key = 'sponsor_settings';
  if sponsor_settings is null then
    raise exception 'Configurações de patrocinadores não encontradas para esta igreja' using errcode = '42P02';
  end if;
  metrics_enabled := coalesce((sponsor_settings->>'metricsEnabled')::boolean, false);
  if metrics_enabled then
    raise exception 'Desative o contador antes de zerar as estatísticas.' using errcode = '42000';
  end if;
  select count(*) into active_session_count from public.official_display_sessions
  where church_id = church_id_arg and revoked_at is null and expires_at > now();
  if active_session_count > 0 then
    raise exception 'Reset bloqueado: existem sessões de exibição ativas.' using errcode = '42000';
  end if;
  select count(*) into recent_impression_count from public.sponsor_impressions si
  join public.sponsors s on s.id = si.sponsor_id
  where s.church_id = church_id_arg and si.displayed_at >= now() - interval '1 minute';
  if recent_impression_count > 0 then
    raise exception 'Aguarde um minuto após desligar o contador para zerar as estatísticas.' using errcode = '42000';
  end if;
  update public.sponsors set views = 0, total_seconds = 0, last_displayed_at = null
  where church_id = church_id_arg;
  delete from public.sponsor_impressions si using public.sponsors s
  where si.sponsor_id = s.id and s.church_id = church_id_arg;
  delete from public.sponsor_impression_daily_rollups r using public.sponsors s
  where r.sponsor_id = s.id and s.church_id = church_id_arg;
  select count(*) into sponsors_affected from public.sponsors where church_id = church_id_arg;
  return format('Estatísticas de exibição zeradas para %s patrocinador(es).', sponsors_affected);
end $$;

grant execute on function public.reset_sponsor_display_statistics(uuid) to authenticated;
notify pgrst, 'reload schema';
