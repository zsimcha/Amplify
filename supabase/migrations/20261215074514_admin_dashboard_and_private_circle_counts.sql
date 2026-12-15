-- ============================================================================
-- Admin dashboard RPCs. Each checks is_admin() server-side before returning or
-- changing anything; the /admin page is presentation only.
-- ============================================================================

-- Settings ------------------------------------------------------------------
create or replace function public.admin_get_program_settings()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v json;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  select json_build_object(
    'drawing_day', s.drawing_day,
    'min_days_fill_to_first_drawing', s.min_days_fill_to_first_drawing,
    'backstop_months', s.backstop_months,
    'updated_at', s.updated_at
  ) into v
  from public.program_settings s where s.id;
  return v;
end;
$$;

create or replace function public.admin_update_program_settings(
  p_drawing_day smallint,
  p_min_days_fill_to_first_drawing smallint,
  p_backstop_months smallint
)
returns json
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  if p_drawing_day is null or p_drawing_day not between 1 and 28 then
    raise exception 'Drawing day must be between 1 and 28.';
  end if;
  if p_min_days_fill_to_first_drawing is null or p_min_days_fill_to_first_drawing < 0 or p_min_days_fill_to_first_drawing > 90 then
    raise exception 'Days from filling to first drawing must be between 0 and 90.';
  end if;
  if p_backstop_months is not null and p_backstop_months not between 1 and 36 then
    raise exception 'Backstop must be between 1 and 36 months, or blank.';
  end if;

  update public.program_settings
  set drawing_day = p_drawing_day,
      min_days_fill_to_first_drawing = p_min_days_fill_to_first_drawing,
      backstop_months = p_backstop_months,
      updated_at = now()
  where id;

  return public.admin_get_program_settings();
end;
$$;

-- Circles -------------------------------------------------------------------
create or replace function public.admin_list_circles()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v json;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  select coalesce(json_agg(row_to_json(x) order by x.tier_order, x.circle_number), '[]'::json) into v
  from (
    select
      c.id, c.tier, c.circle_number, c.status, c.current_members,
      c.created_at, c.filled_at, c.backstop_end_date, c.activated_at, c.retired_at,
      case c.tier when 'silver' then 0 when 'gold' then 1 else 2 end as tier_order,
      (select count(*) from public."Subscriptions" s where s.circle_id = c.id and s.status = 'active')::integer as active_members,
      (select count(*) from public."Subscriptions" s where s.circle_id = c.id and s.status = 'cancelling')::integer as ending_members,
      (select count(*) from public.seat_holds h where h.circle_id = c.id)::integer as held_seats,
      (select json_build_object('id', d.id, 'date', d.drawing_date, 'kind', d.kind)
         from public.drawings d
        where d.circle_id = c.id and d.status = 'scheduled'
        order by d.drawing_date nulls last
        limit 1) as next_drawing
    from public.circles c
  ) x;
  return v;
end;
$$;

-- Drawings ------------------------------------------------------------------
create or replace function public.admin_list_drawings()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v json;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  select coalesce(json_agg(row_to_json(x) order by x.sort_status, x.drawing_date nulls last, x.tier_order, x.circle_number), '[]'::json) into v
  from (
    select
      d.id, d.kind, d.drawing_date, d.status, d.held_at,
      c.id as circle_id, c.tier, c.circle_number, c.status as circle_status,
      case c.tier when 'silver' then 0 when 'gold' then 1 else 2 end as tier_order,
      case d.status when 'scheduled' then 0 else 1 end as sort_status,
      (select count(*) from public.drawing_entries e where e.drawing_id = d.id)::integer as paid_entries,
      (d.drawing_date is not null and d.drawing_date <= public.amplify_today()) as due
    from public.drawings d
    join public.circles c on c.id = d.circle_id
  ) x;
  return v;
end;
$$;

-- Cause requests --------------------------------------------------------------
create or replace function public.admin_set_cause_request_status(p_request_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'reviewing', 'approved', 'declined') then
    raise exception 'Unsupported status "%".', p_status;
  end if;
  update public.cause_requests set status = p_status where id = p_request_id;
  if not found then
    raise exception 'Request not found.';
  end if;
end;
$$;

revoke all on function public.admin_get_program_settings() from public, anon;
revoke all on function public.admin_update_program_settings(smallint, smallint, smallint) from public, anon;
revoke all on function public.admin_list_circles() from public, anon;
revoke all on function public.admin_list_drawings() from public, anon;
revoke all on function public.admin_set_cause_request_status(uuid, text) from public, anon;
grant execute on function public.admin_get_program_settings() to authenticated;
grant execute on function public.admin_update_program_settings(smallint, smallint, smallint) to authenticated;
grant execute on function public.admin_list_circles() to authenticated;
grant execute on function public.admin_list_drawings() to authenticated;
grant execute on function public.admin_set_cause_request_status(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- Keep circle member counts private for now. Circles stay publicly readable
-- (names, statuses and dates for the drawing schedule), but current_members
-- is no longer exposed to the browser API; admins see counts through
-- admin_list_circles(). To show counts publicly later, grant select on
-- current_members back to anon and authenticated.
-- (Community counters get the same treatment once the site no longer reads
-- them: the live site's community dropdown still selects those columns.)
-- ----------------------------------------------------------------------------
revoke select on public.circles from anon, authenticated;
grant select (id, tier, circle_number, status, created_at, filled_at, backstop_end_date, activated_at, retired_at)
  on public.circles to anon, authenticated;
