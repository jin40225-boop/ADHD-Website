-- 舊站親職諮詢。依賴 039、041、044、053 既有名額與權限機制。
-- 僅於既有在辦名額一致時切換，不改歷史報名，也不自動退回已扣名額。
begin;
set local lock_timeout='3s';
lock table public.projects, public.sessions, public.registrations in share row exclusive mode;
do $$
declare pid uuid;
begin
 select id into strict pid from public.projects where slug='parent';
 if exists(select 1 from public.sessions s where s.project_id=pid and s.ends_at>now()
   and (s.capacity<>1 or s.allow_waitlist or s.booked_count not in (0,1)
     or (s.status='open' and s.booked_count<>0) or (s.status='full' and s.booked_count<>1)
     or s.booked_count<>(select count(*) from public.registrations r where r.project_id=pid
       and s.id=any(r.session_ids) and r.capacity_released_at is null)))
 or exists(select 1 from public.registrations r where r.project_id=pid
   and exists(select 1 from public.sessions s where s.id=any(r.session_ids) and s.ends_at>now())
   and ((r.capacity_released_at is null)<>(r.status in ('confirmed','success'))
     or (r.capacity_released_at is null and cardinality(r.session_ids)<>1)))
 then raise exception 'PARENT_RECONCILE_FIRST'; end if;
 update public.projects set seat_policy='on_confirm' where id=pid;
end $$;

create or replace function public.parent_session_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog, public as $$
begin
 if new.ends_at>now() and exists(select from public.projects where id=new.project_id and slug='parent')
 and (new.capacity is distinct from 1 or new.allow_waitlist or new.booked_count not between 0 and 1
      or (new.status='open' and new.booked_count<>0) or (new.status='full' and new.booked_count<>1))
 then raise exception 'PARENT_SINGLE_SEAT'; end if;
 return new;
end $$;
create trigger trg_parent_single_seat before insert or update on public.sessions
 for each row execute function public.parent_session_guard();

-- 只對本版之後的新申請保留最初選擇。歷史資料不從表單文字推算。
alter table public.registrations add column parent_requested_slots uuid[];

-- 先鎖定場次，讓送件與錄取在相同順序下檢查，避免剛錄取又收到申請。
create or replace function public.parent_application_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog, public as $$
declare is_parent boolean; n integer; policy text;
begin
 if tg_op='UPDATE' and old.project_id is distinct from new.project_id and exists(
   select from public.projects where id in (old.project_id,new.project_id) and slug='parent')
 then raise exception 'PARENT_PROJECT_CHANGE'; end if;
 select slug='parent',seat_policy into is_parent,policy from public.projects where id=new.project_id;
 if not coalesce(is_parent,false) then
   new.parent_requested_slots:=null;
   return new;
 end if;
 if tg_op='INSERT' then
   new.parent_requested_slots:=new.session_ids;
 else
   new.parent_requested_slots:=old.parent_requested_slots;
 end if;
 if tg_op='UPDATE' and new.session_ids is not distinct from old.session_ids and
    not exists(select from public.sessions where id=any(new.session_ids) and ends_at>now())
 then return new; end if;
 if policy is distinct from 'on_confirm' then raise exception 'PARENT_POLICY_REQUIRED'; end if;
 if coalesce(cardinality(new.session_ids),0)=0 then raise exception 'PARENT_SELECT_SLOT'; end if;
 perform 1 from public.sessions where id=any(new.session_ids) order by id for update;
 select count(*) into n from public.sessions where id=any(new.session_ids) and project_id=new.project_id;
 if n<>cardinality(new.session_ids) then raise exception 'INVALID_PARENT_SLOTS'; end if;
 if tg_op='INSERT' then
   if new.status is distinct from 'pending' then raise exception 'PARENT_PENDING_ONLY'; end if;
   if exists(select from public.sessions where id=any(new.session_ids)
      and (status<>'open' or booked_count<>0 or ends_at<=now() or registration_deadline<=now()))
   then raise exception 'SESSION_FULL_OR_CLOSED'; end if;
   new.capacity_released_at:=now();
 elsif new.status in ('confirmed','success') then
   if cardinality(new.session_ids)<>1 then raise exception 'PARENT_SELECT_ONE'; end if;
   if new.capacity_released_at is not null or not exists(select from public.sessions where
     id=any(new.session_ids) and booked_count=1 and status='full' and ends_at>now())
   then raise exception 'SESSION_FULL_OR_CLOSED'; end if;
 elsif new.capacity_released_at is null then raise exception 'PARENT_NOT_APPROVED';
 end if;
 return new;
end $$;
create trigger trg_parent_application before insert or update of status,session_ids,project_id,capacity_released_at,parent_requested_slots on public.registrations
 for each row execute function public.parent_application_guard();

-- 拒絕繞過既有管理函式直接改狀態或扣額欄位。照常允許行政備註更新。
create or replace function public.parent_direct_edit_guard() returns trigger
language plpgsql security invoker set search_path=pg_catalog, public as $$
begin
 if current_user in ('anon','authenticated') and exists(
    select from public.projects where id in (old.project_id,new.project_id) and slug='parent')
 then raise exception 'PARENT_USE_REVIEW_RPC'; end if;
 return new;
end $$;
create trigger trg_parent_direct_edit before update of status,session_ids,project_id,capacity_released_at,parent_requested_slots on public.registrations
 for each row execute function public.parent_direct_edit_guard();

-- 挑選單一候選及錄取於同一交易完成。原始複選留在 answers.sessionIds。
create or replace function public.admin_review_parent(p_id uuid,p_expected text,p_slots uuid[],p_status text,p_slot uuid)
returns void language plpgsql security definer set search_path=pg_catalog, public as $$
declare r public.registrations;
begin
 select a.* into r from public.registrations a join public.projects p on p.id=a.project_id
 where a.id=p_id and p.slug='parent' and p.seat_policy='on_confirm' for update of a;
 if not found or auth.uid() is null or not coalesce(public.is_system_owner(auth.uid()) or
    public.project_role(r.project_id,auth.uid()) in ('owner','admin_collab'),false)
 then raise exception 'FORBIDDEN'; end if;
 if p_status is null or p_status not in ('pending','reviewing','confirmed','success','rejected','withdrawn','cancelled','reschedule')
 then raise exception 'INVALID_PARENT_STATUS'; end if;
 if r.status is distinct from p_expected or r.session_ids is distinct from p_slots then
   raise exception 'PARENT_STALE_REVIEW'; end if;
 if p_status in ('confirmed','success') then
   if p_slot is null or not coalesce(p_slot=any(r.session_ids),false) then raise exception 'PARENT_SELECT_ONE'; end if;
   perform 1 from public.sessions where id=any(r.session_ids) order by id for update;
   if r.status=p_status and r.session_ids=array[p_slot] and r.capacity_released_at is null then return; end if;
   if not exists(select from public.sessions where id=p_slot and project_id=r.project_id and ends_at>now()
       and ((status='open' and booked_count=0) or (status='full' and r.capacity_released_at is null and r.session_ids=array[p_slot])))
   then raise exception 'SESSION_FULL_OR_CLOSED'; end if;
   if r.session_ids<>array[p_slot] then perform public.admin_move_registration_sessions(p_id,array[p_slot]); end if;
 elsif p_slot is not null then raise exception 'INVALID_PARENT_SLOTS';
 end if;
 -- 重審先釋額，再恢復最初複選。已被其他家庭錄取的時段只能查看，不能再次錄取。
 if p_status in ('pending','reviewing') and r.parent_requested_slots is not null then
   perform 1 from public.sessions where id=any(r.parent_requested_slots || r.session_ids) order by id for update;
 end if;
 perform public.admin_transition_registration(p_id,p_status);
 if p_status in ('pending','reviewing') and r.parent_requested_slots is not null
    and r.session_ids<>r.parent_requested_slots then
   perform public.admin_move_registration_sessions(p_id,r.parent_requested_slots);
 end if;
end $$;
revoke all on function public.admin_review_parent(uuid,text,uuid[],text,uuid) from public,anon;
grant execute on function public.admin_review_parent(uuid,text,uuid[],text,uuid) to authenticated;
-- 同一時間的重複送件先鎖定時段，交由既有重複檢查與名額觸發器處理。
-- 上午和下午都從伺服器檢查開放狀態、期限和服務歸屬。
create function public.service116_registration_guard() returns trigger
language plpgsql security definer set search_path=pg_catalog, public as $guard$
declare service text; policy text; published boolean; n integer;
begin
 select slug,seat_policy,is_public into service,policy,published from public.projects where id=new.project_id;
 if service not in ('parent','peer-group') then
   if exists(select from public.sessions s join public.projects p on p.id=s.project_id
             where s.id=any(new.session_ids) and p.slug in ('parent','peer-group')) then
     raise exception 'SESSION_FULL_OR_CLOSED';
   end if;
   return new;
 end if;
 if published is not true or (service='peer-group' and policy is distinct from 'on_submit')
   or (service='parent' and policy is distinct from 'on_confirm')
   or new.status is distinct from 'pending' or coalesce(cardinality(new.session_ids),0)=0
   or coalesce(trim(new.email),'') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
 then raise exception 'SESSION_FULL_OR_CLOSED'; end if;
 perform 1 from public.sessions where id=any(new.session_ids) order by id for update;
 select count(*) into n from public.sessions
   where id=any(new.session_ids) and project_id=new.project_id and status='open' and booked_count<capacity
    and registration_deadline>clock_timestamp() and starts_at>clock_timestamp();
 if n<>cardinality(new.session_ids) then raise exception 'SESSION_FULL_OR_CLOSED'; end if;
 return new;
end $guard$;
create trigger trg_precheck_service116 before insert on public.registrations
 for each row execute function public.service116_registration_guard();
revoke all on function public.service116_registration_guard() from public,anon,authenticated;
revoke all on function public.parent_direct_edit_guard() from public,anon,authenticated;
revoke all on function public.parent_session_guard() from public,anon,authenticated;
revoke all on function public.parent_application_guard() from public,anon,authenticated;
commit;
